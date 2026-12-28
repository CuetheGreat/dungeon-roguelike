import { CLASS_ATTACK_STAT, Player, PlayerClass, AbilityScores } from '../entities/player';
import { Fighter } from '../entities/fighter';
import { Warlock } from '../entities/warlock';
import { BloodAssassin } from '../entities/bloodAssassin';
import { Zephyr } from '../entities/zephyr';
import { Item, ItemSlot, ItemType } from '../entities/item';
import { getSellPrice } from '../entities/itemDatabase';
import { PassiveEffectType, Relic, cloneRelic, generateRandomRelic } from '../entities/relic';
import { MonsterAPI } from '../entities/enemy';
import { Room, RoomState, RoomType } from '../dungeon/room';
import { InteractableType, TrapEffect, detectTrap, disarmTrap, interact, triggerTrap } from '../dungeon/Interactable';
import { EventOutcome, EventOutcomeType, generateMysteriousEvent } from '../events/mysteriousEvent';
import { attemptPuzzle } from '../puzzles/puzzle';
import { DungeonGenerator } from '../integration/dungeonGenerator';
import { CombatEngine, CombatStatus, LogEntry, LogTone, StatusEffectType } from './combatEngine';
import { ACHIEVEMENTS } from './achievements';
import { DIFFICULTIES, Difficulty } from './constants';
import { getRNG, initializeRNG } from './seed';
import { Profile, RunRecord, clearRun, loadProfile, loadRun, saveProfile, saveRun } from './storage';

export type Phase = 'explore' | 'combat' | 'shop' | 'rest' | 'event' | 'puzzle' | 'relic' | 'dead' | 'won';

export interface RunStats {
    roomsCleared: number;
    enemiesDefeated: number;
    elitesDefeated: number;
    fightsWon: number;
    flawlessFights: number;
    trapsDisarmed: number;
    goldCollected: number;
    itemsFound: number;
}

/** An effect picked up outside combat (a trap, an alarm) that lands when the next fight starts. */
type Lingering = NonNullable<TrapEffect['statusEffect']> | { type: 'ambush' };

/** Everything about the current run. Plain data apart from Player and Room, which know how to serialize themselves. */
export interface Run {
    seed: string;
    difficulty: Difficulty;
    daily?: string;
    player: Player;
    rooms: Map<string, Room>;
    /** Room ids by floor, left to right */
    layers: string[][];
    currentRoomId: string;
    floor: number;
    phase: Phase;
    /** Relic choices waiting to be made, oldest first */
    relicOffers: Relic[][];
    /** Next level that earns a relic choice */
    nextRelicLevel: number;
    lingering: Lingering[];
    stats: RunStats;
    log: LogEntry[];
    /** What the last event did, shown until the player moves on */
    eventOutcome?: EventOutcome;
    cause?: string;
    score?: number;
}

export interface Notice { id: number; kind: 'achievement' | 'level'; title: string; body: string }

/** Moments the sound layer reacts to. Combat hits arrive through CombatEngine.events instead. */
export type Cue = 'step' | 'door' | 'coin' | 'equip' | 'potion' | 'trap' | 'level' | 'relic' | 'victory' | 'death' | 'win' | 'wrong';

const SAVE_VERSION = 2;
const LOG_LIMIT = 200;
const TURN_PAUSE_MS = 480;
const RELIC_LEVEL_STEP = 3;
/** Share of the maximum recovered after each won fight. */
const VICTORY_HEAL = 0.1;
const VICTORY_MANA = 0.35;
export const TRAIN_HEAL = 0.3;

const CLASSES: Record<PlayerClass, new (name: string) => Player> = {
    [PlayerClass.FIGHTER]: Fighter,
    [PlayerClass.WARLOCK]: Warlock,
    [PlayerClass.BLOOD_ASSASSIN]: BloodAssassin,
    [PlayerClass.ZEPHYR]: Zephyr,
};

export const today = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

/**
 * Owns the run and every rule for changing it. Game objects are mutated in place, so React
 * reads a version number through useSyncExternalStore and re-renders whenever it moves.
 */
export class GameStore {
    run: Run | null = null;
    combat: CombatEngine | null = null;
    /** Enemy currently taking its turn, for highlighting */
    actingId: string | null = null;
    /** Waiting on the network or an enemy turn; input is ignored */
    busy = false;
    /** One consumable per turn, which doesn't end the turn */
    itemUsed = false;
    notices: Notice[] = [];
    profile: Profile;
    onCue: (cue: Cue) => void = () => {};

    private version = 0;
    private listeners = new Set<() => void>();
    /** Bumped whenever a run starts or ends, so a paused enemy turn knows to stop */
    private generation = 0;
    private noticeId = 0;
    private logCursor = 0;
    private healthAtFightStart = 0;

    /** Tests pass a no-op pause and stay off the network. */
    constructor(private readonly pause: (ms: number) => Promise<void> = sleep, private readonly bundledMonsters = false) {
        this.profile = loadProfile();
    }

    // ------------------------------------------------------------------ React

    subscribe = (listener: () => void): (() => void) => {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    };

    getVersion = (): number => this.version;

    private changed(): void {
        this.version++;
        for (const listener of this.listeners) listener();
    }

    // ------------------------------------------------------------------ Run lifecycle

    startRun(options: { playerClass: PlayerClass; name: string; seed?: string; difficulty?: Difficulty; daily?: boolean }): void {
        const daily = options.daily ? today() : undefined;
        const difficulty = daily ? 'normal' : options.difficulty ?? 'normal';
        const seed = daily ? `daily-${daily}` : options.seed?.trim() || Math.random().toString(36).slice(2, 10);
        MonsterAPI.localOnly = this.bundledMonsters || !!daily; // on a daily, everyone meets the same monsters

        const player = new CLASSES[options.playerClass](options.name.trim() || 'Nameless');
        const generator = new DungeonGenerator(seed);
        const rooms = generator.generate();
        const entrance = rooms[0];
        this.generation++;
        this.combat = null;
        this.actingId = null;
        this.busy = false;
        this.notices = [];
        this.run = {
            seed, difficulty, daily, player,
            rooms: new Map(rooms.map(room => [room.id, room])),
            layers: generator.getLayers().map(layer => layer.rooms.map(room => room.id)),
            currentRoomId: entrance.id,
            floor: 1,
            phase: 'explore',
            relicOffers: [],
            nextRelicLevel: RELIC_LEVEL_STEP,
            lingering: [],
            stats: {
                roomsCleared: 0, enemiesDefeated: 0, elitesDefeated: 0, fightsWon: 0,
                flawlessFights: 0, trapsDisarmed: 0, goldCollected: 0, itemsFound: 0
            },
            log: [],
        };
        entrance.enter();
        this.unlockExits(entrance);
        this.log(entrance.description);
        this.save();
        this.changed();
    }

    /** Reads the saved run without resuming it. Null if there is none or it can't be read. */
    peekSave(): { name: string; playerClass: PlayerClass; level: number; floor: number } | null {
        const saved = loadRun() as SavedRun | null;
        if (saved?.version !== SAVE_VERSION || !saved.player || !CLASSES[saved.player.playerClass]) return null;
        return {
            name: saved.player.name, playerClass: saved.player.playerClass,
            level: saved.player.level, floor: saved.floor
        };
    }

    continueRun(): boolean {
        const saved = loadRun() as SavedRun | null;
        if (saved?.version !== SAVE_VERSION) return false;
        try {
            const { version: _version, rng, player, rooms, ...rest } = saved;
            const run: Run = {
                ...rest,
                player: new CLASSES[player.playerClass](player.name).restore(player),
                rooms: new Map(rooms.map(data => [data.id, Room.fromJSON(data)]))
            };
            if (!run.rooms.has(run.currentRoomId)) return false;
            this.generation++;
            this.run = run;
            this.combat = null;
            this.actingId = null;
            this.busy = false;
            MonsterAPI.localOnly = this.bundledMonsters || !!run.daily;
            initializeRNG(rng);
            // Saves are taken as a fight begins, so resuming one starts it over.
            if (run.phase === 'combat') void this.beginCombat();
            this.changed();
            return true;
        } catch (error) {
            console.warn('Could not restore the saved run:', error);
            return false;
        }
    }

    private save(): void {
        const run = this.run;
        if (!run || run.phase === 'dead' || run.phase === 'won') return;
        saveRun({ ...run, version: SAVE_VERSION, rng: getRNG().getState(), rooms: [...run.rooms.values()] });
    }

    /** Back to the title. The run stays saved unless it has ended. */
    leaveRun(): void {
        this.generation++;
        this.run = null;
        this.combat = null;
        this.actingId = null;
        this.busy = false;
        this.notices = [];
        this.changed();
    }

    abandonRun(): void {
        clearRun();
        this.leaveRun();
    }

    private endRun(phase: 'dead' | 'won', cause?: string): void {
        const run = this.run!;
        run.phase = phase;
        run.cause = cause;
        this.combat = null;
        this.actingId = null;
        const { stats, player } = run;
        run.score = Math.round(DIFFICULTIES[run.difficulty].score * (
            run.floor * 100 + stats.enemiesDefeated * 20 + stats.elitesDefeated * 100
            + player.relics.length * 25 + Math.floor(stats.goldCollected / 10) + (phase === 'won' ? 2000 : 0)));
        const record: RunRecord = {
            endedAt: Date.now(), name: player.name, playerClass: player.playerClass, level: player.level,
            floor: run.floor, won: phase === 'won', score: run.score, difficulty: run.difficulty,
            seed: run.seed, daily: run.daily, cause
        };
        this.profile.history.unshift(record);
        this.checkAchievements();
        saveProfile(this.profile);
        clearRun();
        this.onCue(phase === 'won' ? 'win' : 'death');
    }

    // ------------------------------------------------------------------ Helpers

    get room(): Room {
        const run = this.run!;
        return run.rooms.get(run.currentRoomId)!;
    }

    private log(text: string, tone: LogTone = 'plain'): void {
        const log = this.run!.log;
        log.push({ text, tone });
        if (log.length > LOG_LIMIT) log.splice(0, log.length - LOG_LIMIT);
    }

    private notify(kind: Notice['kind'], title: string, body: string): void {
        this.notices = [...this.notices.slice(-1), { id: ++this.noticeId, kind, title, body }];
    }

    dismissNotice(id: number): void {
        this.notices = this.notices.filter(n => n.id !== id);
        this.changed();
    }

    updateSettings(settings: Partial<Profile['settings']>): void {
        Object.assign(this.profile.settings, settings);
        saveProfile(this.profile);
        this.changed();
    }

    markGuideSeen(): void {
        this.profile.seenGuide = true;
        saveProfile(this.profile);
        this.changed();
    }

    private checkAchievements(): void {
        const run = this.run!;
        for (const achievement of ACHIEVEMENTS) {
            if (this.profile.achievements.includes(achievement.id) || !achievement.earned(run)) continue;
            this.profile.achievements.push(achievement.id);
            this.notify('achievement', achievement.name, achievement.description);
            saveProfile(this.profile);
        }
    }

    private gainGold(amount: number): number {
        if (amount <= 0) return 0;
        this.run!.player.addGold(amount);
        this.run!.stats.goldCollected += amount;
        return amount;
    }

    private gainItems(items: Item[]): void {
        for (const item of items) this.run!.player.addToInventory(item);
        this.run!.stats.itemsFound += items.length;
    }

    private gainExperience(amount: number): number {
        const run = this.run!;
        const { player } = run;
        const total = Math.floor(amount * (1 + player.getPassiveEffectValue(PassiveEffectType.XP_BONUS) / 100));
        const { levelsGained, newLevel } = player.addExperience(total);
        if (levelsGained > 0) {
            this.log(`${player.name} reaches level ${newLevel} and is fully healed.`, 'good');
            this.notify('level', `Level ${newLevel}`, 'Health and mana are full.');
            this.onCue('level');
            while (newLevel >= run.nextRelicLevel) {
                this.offerRelics();
                run.nextRelicLevel += RELIC_LEVEL_STEP;
            }
        }
        return total;
    }

    /** Queues a choice of three relics the player doesn't already hold. */
    private offerRelics(): void {
        const run = this.run!;
        const taken = run.player.getOwnedRelicBaseIds();
        const offer: Relic[] = [];
        for (let i = 0; i < 3; i++) {
            const relic = generateRandomRelic(run.floor, taken);
            if (taken.includes(relic.id)) break; // every relic is owned
            taken.push(relic.id);
            offer.push(cloneRelic(relic));
        }
        if (offer.length > 0) run.relicOffers.push(offer);
    }

    /** Moves to 'relic' while choices are pending, otherwise to `next`. */
    private settle(next: Phase): void {
        const run = this.run!;
        run.phase = run.relicOffers.length > 0 ? 'relic' : next;
        this.checkAchievements();
        this.save();
        this.changed();
    }

    // ------------------------------------------------------------------ Moving

    get exits(): Room[] {
        const run = this.run!;
        return (run.layers[run.floor] ?? [])
            .map(id => run.rooms.get(id)!)
            .filter(room => this.room.connections.includes(room.id) && room.canEnter());
    }

    get canMove(): boolean {
        return !!this.run && !this.busy && !['combat', 'relic', 'dead', 'won'].includes(this.run.phase);
    }

    private unlockExits(room: Room): void {
        for (const id of room.connections) {
            const next = this.run!.rooms.get(id)!;
            if (next.level > room.level && next.state === RoomState.LOCKED) next.state = RoomState.AVAILABLE;
        }
    }

    async move(roomId: string): Promise<void> {
        const run = this.run;
        const target = this.canMove ? this.exits.find(room => room.id === roomId) : undefined;
        if (!run || !target) return;
        const generation = this.generation;
        this.busy = true;
        this.onCue('step');

        const from = this.room;
        if (from.state === RoomState.ACTIVE) from.state = RoomState.CLEARED;
        run.stats.roomsCleared++;
        // The way not taken closes behind you.
        for (const room of run.rooms.values()) if (room.state === RoomState.AVAILABLE && room !== target) room.state = RoomState.LOCKED;
        run.currentRoomId = target.id;
        run.floor = target.level;
        run.eventOutcome = undefined;
        target.enter();
        this.unlockExits(target);
        this.log(`Floor ${target.level}. ${target.description}`);

        if (target.isHostileRoom()) {
            this.changed();
            await target.ensureEnemiesLoaded(run.difficulty);
            if (generation !== this.generation) return;
        }
        this.busy = false;
        this.noticeTraps(target);

        if (target.enemies?.length) {
            run.phase = 'combat';
            this.checkAchievements();
            this.save();
            await this.beginCombat();
            return;
        }
        const phases: Partial<Record<RoomType, Phase>> = {
            [RoomType.SHOP]: 'shop', [RoomType.REST]: 'rest', [RoomType.EVENT]: 'event', [RoomType.PUZZLE]: 'puzzle'
        };
        this.onCue('door');
        this.settle(phases[target.type] ?? 'explore');
    }

    // ------------------------------------------------------------------ Combat

    private async beginCombat(): Promise<void> {
        const run = this.run!;
        const alive = this.room.enemies!.filter(e => e.health > 0);
        this.combat = new CombatEngine(run.player, alive);
        this.logCursor = 0;
        this.itemUsed = false;
        this.healthAtFightStart = run.player.stats.health;

        for (const effect of run.lingering) {
            if (effect.type === 'ambush') {
                this.combat.ambush();
            } else {
                this.combat.applyStatusEffect(run.player.id, effect.type as StatusEffectType, effect.duration, 'Trap', 1, effect.damagePerTurn);
            }
        }
        run.lingering = [];
        await this.runTurns();
    }

    private pullCombatLog(): void {
        const entries = this.combat?.getLogEntries() ?? [];
        for (const { text, tone } of entries.slice(this.logCursor)) this.log(text, tone);
        this.logCursor = entries.length;
    }

    /** Plays turns until the player can act or the fight is over. */
    private async runTurns(): Promise<void> {
        const engine = this.combat!;
        const generation = this.generation;
        const wait = async () => {
            this.pullCombatLog();
            this.changed();
            await this.pause(TURN_PAUSE_MS * this.profile.settings.pace);
            return generation === this.generation;
        };

        this.busy = true;
        while (engine.getStatus() === CombatStatus.IN_PROGRESS) {
            const turn = engine.getCurrentTurn();
            if (!turn) { // whoever was acting died on their own turn
                engine.nextTurn();
            } else if (turn.combatant.isPlayer) {
                this.actingId = null;
                const { isIncapacitated } = engine.startTurn();
                if (engine.getStatus() !== CombatStatus.IN_PROGRESS) break;
                if (!isIncapacitated) {
                    this.itemUsed = false;
                    this.busy = false;
                    this.pullCombatLog();
                    this.changed();
                    return;
                }
                if (!await wait()) return;
                engine.nextTurn();
            } else {
                this.actingId = turn.combatant.id;
                if (!await wait()) return;
                engine.enemyTurn(turn.combatant.id);
                if (!await wait()) return;
                engine.nextTurn();
            }
        }
        this.actingId = null;
        this.pullCombatLog();
        this.changed();
        // Let the last blow land on screen before the scene changes.
        if (!await wait()) return;
        this.busy = false;
        this.finishCombat(engine);
    }

    private finishCombat(engine: CombatEngine): void {
        const run = this.run!;
        const { player, stats } = run;
        const room = this.room;
        if (engine.getStatus() === CombatStatus.DEFEAT) {
            const killers = engine.getEnemies().map(e => e.name);
            this.endRun('dead', killers.length > 0 ? killers.join(' and ') : 'wounds');
            this.changed();
            return;
        }

        const isElite = room.type === RoomType.ELITE;
        stats.fightsWon++;
        stats.enemiesDefeated += room.enemies?.length ?? 0;
        if (isElite) stats.elitesDefeated++;
        if (run.floor >= 5 && player.stats.health >= this.healthAtFightStart) stats.flawlessFights++;
        this.combat = null;

        const reward = room.complete();
        if (room.type === RoomType.BOSS) {
            this.gainGold(reward.gold);
            this.endRun('won');
            this.changed();
            return;
        }
        const gold = this.gainGold(Math.floor(reward.gold * (1 + player.getPassiveEffectValue(PassiveEffectType.GOLD_BONUS) / 100)));
        this.gainItems(reward.items);
        player.heal(Math.floor(player.getMaxHealth() * VICTORY_HEAL));
        player.restoreMana(Math.floor(player.getMaxMana() * VICTORY_MANA));
        if (isElite) this.offerRelics();
        const experience = this.gainExperience(reward.experience);
        const loot = reward.items.map(i => i.name).join(', ');
        this.log(`Victory. You gain ${experience} experience and ${gold} gold${loot ? `, and find ${loot}` : ''}.`, 'loot');
        this.onCue('victory');
        this.settle('explore');
    }

    get canAct(): boolean {
        return !!this.combat && !this.busy && this.combat.isPlayerTurn();
    }

    private async endPlayerTurn(): Promise<void> {
        this.pullCombatLog();
        this.combat!.nextTurn();
        await this.runTurns();
    }

    async attack(targetId: string): Promise<void> {
        if (!this.canAct || !this.combat!.getValidTargets().includes(targetId)) return;
        this.combat!.playerAttack(targetId);
        await this.endPlayerTurn();
    }

    async useAbility(abilityId: string, targetId?: string): Promise<void> {
        if (!this.canAct) return;
        const result = this.combat!.playerUseAbility(abilityId, targetId);
        if (!result.success) {
            this.log(result.message, 'miss');
            this.onCue('wrong');
            this.changed();
            return;
        }
        await this.endPlayerTurn();
    }

    async guard(): Promise<void> {
        if (!this.canAct) return;
        this.combat!.playerGuard();
        await this.endPlayerTurn();
    }

    /** Percent chance to escape, better the faster you are than the fastest enemy. */
    get fleeChance(): number {
        if (!this.combat || this.room.type === RoomType.BOSS) return 0;
        const fastest = Math.max(...this.combat.getEnemies().map(e => e.speed));
        return Math.max(20, Math.min(85, 50 + (this.run!.player.getSpeed() - fastest) * 3));
    }

    async flee(): Promise<void> {
        if (!this.canAct || this.fleeChance === 0) return;
        if (getRNG().percentChance(this.fleeChance)) {
            this.pullCombatLog();
            this.combat = null;
            this.room.state = RoomState.CLEARED;
            this.log('You get away with your life and nothing else.', 'miss');
            this.settle('explore');
            return;
        }
        this.log('You look for a way out and find none.', 'bad');
        await this.endPlayerTurn();
    }

    // ------------------------------------------------------------------ Items

    /** Changing gear mid-fight would dodge cooldowns and enemy turns. */
    get canManageGear(): boolean {
        return !!this.run && !this.combat && !this.busy;
    }

    useItem(itemId: string): void {
        const run = this.run;
        const item = run?.player.inventory.find(i => i.id === itemId);
        if (!run || !item || this.busy || (this.combat && (this.itemUsed || !this.canAct))) return;
        const { health, mana } = run.player.stats;
        if (!run.player.useConsumable(item)) return;
        const healed = run.player.stats.health - health;
        const restored = run.player.stats.mana - mana;
        this.itemUsed = true;
        this.log(`You drink the ${item.name}${healed > 0 ? ` and recover ${healed} health` : ''}${restored > 0 ? ` and recover ${restored} mana` : ''}.`, 'good');
        this.onCue('potion');
        if (!this.combat) this.save();
        this.changed();
    }

    equip(itemId: string): void {
        const player = this.run?.player;
        const item = player?.inventory.find(i => i.id === itemId);
        if (!player || !item || !this.canManageGear) return;
        player.equipItem(item);
        this.log(`You equip the ${item.name}.`);
        this.onCue('equip');
        this.save();
        this.changed();
    }

    unequip(slot: ItemSlot): void {
        if (!this.canManageGear) return;
        const item = this.run!.player.unequipSlot(slot);
        if (!item) return;
        this.log(`You put away the ${item.name}.`);
        this.onCue('equip');
        this.save();
        this.changed();
    }

    buy(itemId: string): void {
        const run = this.run;
        const stock = this.room.shopInventory;
        const entry = stock?.find(s => s.item.id === itemId);
        if (!run || run.phase !== 'shop' || !stock || !entry || !run.player.spendGold(entry.buyPrice)) return;
        this.room.shopInventory = stock.filter(s => s !== entry);
        this.gainItems([entry.item]);
        this.log(`You buy the ${entry.item.name} for ${entry.buyPrice} gold.`, 'loot');
        this.onCue('coin');
        this.save();
        this.changed();
    }

    sell(itemId: string): void {
        const run = this.run;
        if (!run || run.phase !== 'shop') return;
        const item = run.player.removeFromInventory(itemId);
        if (!item) return;
        const price = this.gainGold(getSellPrice(item));
        this.log(`You sell the ${item.name} for ${price} gold.`, 'loot');
        this.onCue('coin');
        this.save();
        this.changed();
    }

    // ------------------------------------------------------------------ Rooms

    /** Objects can be searched once the room is safe. */
    get canSearch(): boolean {
        return this.canMove;
    }

    /** Wisdom decides whether a hidden trap is spotted on the way in. */
    private noticeTraps(room: Room): void {
        for (const trap of room.interactables) {
            if (trap.type !== InteractableType.TRAP || trap.detected) continue;
            const { success, message } = detectTrap(trap, this.run!.player.getModifier('Wisdom') + 3);
            if (success) this.log(message, 'status');
        }
    }

    open(interactableId: string): void {
        const run = this.run;
        const object = run && this.room.interactables.find(i => i.id === interactableId);
        if (!run || !object || !this.canSearch || object.used || ![InteractableType.CHEST, InteractableType.ALTAR].includes(object.type)) return;

        // A trap in the room guards whatever is in it.
        const trap = this.room.interactables.find(i => i.type === InteractableType.TRAP && !i.used && !i.disarmed);
        if (trap && object.type === InteractableType.CHEST) {
            trap.used = true;
            trap.detected = true;
            if (this.suffer(triggerTrap(trap), trap.name)) return;
        }

        const { player } = run;
        const result = interact(object);
        const gold = this.gainGold(result.gold ?? 0);
        this.gainItems(result.items ?? []);
        player.heal(result.healing ?? 0);
        if (result.statBonus) player.applyBuff('Blessing', result.statBonus, result.duration ?? 5);
        this.log(result.message, result.damage ? 'bad' : gold || result.items?.length ? 'loot' : 'good');
        this.onCue(gold ? 'coin' : 'door');
        if (result.damage) {
            player.takeDamage(result.damage);
            if (!player.isAlive()) return this.die(object.name);
        }
        if (this.room.type === RoomType.TREASURE && this.room.state === RoomState.ACTIVE) this.room.complete();
        this.settle(run.phase);
    }

    disarm(interactableId: string): void {
        const run = this.run;
        const trap = run && this.room.interactables.find(i => i.id === interactableId);
        if (!run || !trap || !this.canSearch || trap.type !== InteractableType.TRAP) return;
        const { player } = run;
        const result = disarmTrap(trap, this.disarmBonus, run.floor, player.getOwnedRelicBaseIds());
        this.log(result.message, result.success ? 'good' : 'bad');
        if (result.success) {
            run.stats.trapsDisarmed++;
            this.onCue('equip');
        }
        if (result.relic) this.takeRelic(result.relic);
        if (trap.used && this.suffer(result, trap.name, true)) return;
        this.settle(run.phase);
    }

    get disarmBonus(): number {
        return this.run!.player.getModifier('Dexterity') + 2 + Math.floor(this.run!.player.level / 4);
    }

    /** Applies a sprung trap. Returns true if the room changed underneath the player. */
    private suffer(trap: { message: string; damage?: number; trapEffect?: TrapEffect }, name: string, quiet = false): boolean {
        const run = this.run!;
        const { player } = run;
        const effect = trap.trapEffect;
        if (!quiet) this.log(trap.message, 'bad');
        this.onCue('trap');
        if (trap.damage) player.takeDamage(trap.damage);
        if (effect?.goldLost) player.gold = Math.max(0, player.gold - effect.goldLost);
        if (effect?.statusEffect) run.lingering.push(effect.statusEffect);
        if (effect?.alarmTriggered) run.lingering.push({ type: 'ambush' });
        if (!player.isAlive()) {
            this.die(name);
            return true;
        }
        if (effect?.teleport && this.exits.length > 0) {
            void this.move(getRNG().choice(this.exits).id);
            return true;
        }
        return false;
    }

    private die(cause: string): void {
        this.endRun('dead', cause);
        this.changed();
    }

    /** Sleep restores everything. Training trades most of that for permanent ability scores. */
    rest(choice: 'sleep' | 'train'): void {
        const run = this.run;
        if (!run || run.phase !== 'rest' || this.room.state !== RoomState.ACTIVE) return;
        const { player } = run;
        if (choice === 'sleep') {
            player.rest();
            this.log('You sleep by the fire and wake fully healed.', 'good');
        } else {
            for (const stat of this.trainingStats) player.stats.abilityScores[stat]++;
            player.heal(Math.floor(player.getMaxHealth() * TRAIN_HEAL));
            this.log(`You train until your arms shake. ${this.trainingStats.join(' and ')} increase by 1.`, 'good');
        }
        this.room.complete();
        this.onCue('potion');
        this.settle('explore');
    }

    get trainingStats(): (keyof AbilityScores)[] {
        const main = CLASS_ATTACK_STAT[this.run!.player.playerClass];
        return main === 'Dexterity' ? [main, 'Constitution', 'Intelligence'] : [main, 'Constitution'];
    }

    get offeringCost(): number {
        return 25 * this.run!.floor;
    }

    /** Resolves the room's event. An offering costs gold and rules out curses. */
    faceEvent(offering: boolean): void {
        const run = this.run;
        const event = run && this.room.event;
        if (!run || !event || run.phase !== 'event' || this.room.state !== RoomState.ACTIVE) return;
        if (offering) {
            if (!run.player.spendGold(this.offeringCost)) return;
            event.outcome = generateMysteriousEvent(this.room.level, true).outcome;
        }
        const { player } = run;
        const { outcome } = event;
        let text = outcome.description;
        if (outcome.statBonus) player.applyBuff(outcome.name, outcome.statBonus, outcome.duration ?? 5);
        if (outcome.item) this.gainItems([outcome.item]);
        if (outcome.gold) this.gainGold(outcome.gold);
        if (outcome.type === EventOutcomeType.HEAL) {
            text += ` You recover ${player.heal(Math.floor(player.getMaxHealth() * outcome.healthChange!))} health.`;
        }
        if (outcome.type === EventOutcomeType.DAMAGE) {
            const damage = Math.floor(player.getMaxHealth() * -outcome.healthChange!);
            player.takeDamageRaw(damage);
            text += ` You lose ${damage} health.`;
        }
        this.log(text, outcome.isPositive ? 'good' : 'bad');
        run.eventOutcome = { ...outcome, description: text };
        if (!player.isAlive()) return this.die(event.title);
        const { experience } = this.room.complete();
        this.gainExperience(experience);
        this.onCue(outcome.isPositive ? 'relic' : 'trap');
        this.settle('event');
    }

    answerPuzzle(index: number): void {
        const run = this.run;
        const puzzle = run && this.room.puzzle;
        if (!run || !puzzle || run.phase !== 'puzzle' || this.room.state !== RoomState.ACTIVE) return;
        const result = attemptPuzzle(puzzle, index);
        this.log(result.message, result.correct ? 'good' : 'bad');
        this.onCue(result.correct ? 'relic' : 'wrong');
        if (!result.complete) {
            this.save();
            this.changed();
            return;
        }
        this.room.complete();
        if (result.correct) {
            const experience = this.gainExperience(Math.floor(80 * run.floor * puzzle.rewardMultiplier));
            const gold = this.gainGold(Math.floor(30 * run.floor * puzzle.rewardMultiplier));
            this.log(`You gain ${experience} experience and ${gold} gold.`, 'loot');
        }
        this.settle('puzzle');
    }

    private takeRelic(relic: Relic): void {
        this.run!.player.addRelic(relic);
        this.log(`You claim the ${relic.name}. ${relic.description}`, 'loot');
        this.onCue('relic');
    }

    /** Takes one relic from the oldest offer, or none. */
    chooseRelic(relicId: string | null): void {
        const run = this.run;
        if (!run || run.phase !== 'relic') return;
        const relic = run.relicOffers[0].find(r => r.id === relicId);
        if (relicId && !relic) return;
        run.relicOffers.shift();
        if (relic) this.takeRelic(relic);
        this.settle('explore');
    }
}

type SavedRun = Omit<Run, 'rooms'> & { version: number; rng: number; rooms: Room[] };

export const isConsumable = (item: Item) => item.type === ItemType.CONSUMABLE;
