import { Player, PlayerClass, Ability } from '../entities/player';
import { Enemy, EnemyIntent, SIGNATURE_MOVES } from '../entities/enemy';
import { getRNG, isRNGInitialized } from './seed';
import { OnHitEffectType, rollDice } from '../entities/item';
import { CombatModifierType, PassiveEffectType } from '../entities/relic';
import type { BloodAssassin } from '../entities/bloodAssassin';
import type { Zephyr } from '../entities/zephyr';
import type { Warlock } from '../entities/warlock';

// ============================================================================
// STATUS EFFECTS
// ============================================================================

export enum StatusEffectCategory {
    DOT = 'dot',
    BUFF = 'buff',
    DEBUFF = 'debuff',
    INCAPACITATION = 'incapacitation',
    HOT = 'hot'
}

export enum StatusEffectType {
    POISON = 'poison',
    BURN = 'burn',
    BLEED = 'bleed',
    STUN = 'stun',
    FREEZE = 'freeze',
    SLEEP = 'sleep',
    KNOCKDOWN = 'knockdown',
    SLOW = 'slow',
    WEAKEN = 'weaken',
    VULNERABLE = 'vulnerable',
    HASTE = 'haste',
    STRENGTHEN = 'strengthen',
    FORTIFY = 'fortify',
    REGENERATION = 'regeneration'
}

/** Name, category, default modifier and player-facing explanation of every effect. */
export const EFFECTS: Record<StatusEffectType, {
    name: string; category: StatusEffectCategory; modifier?: number; description: string;
}> = {
    poison: { name: 'Poison', category: StatusEffectCategory.DOT, description: 'Loses 5% of max health each turn.' },
    burn: { name: 'Burn', category: StatusEffectCategory.DOT, description: 'Takes fire damage each turn.' },
    bleed: { name: 'Bleed', category: StatusEffectCategory.DOT, description: 'Loses health each turn.' },
    stun: { name: 'Stunned', category: StatusEffectCategory.INCAPACITATION, description: 'Loses its next turn.' },
    freeze: { name: 'Frozen', category: StatusEffectCategory.INCAPACITATION, description: 'Loses its next turn.' },
    sleep: { name: 'Asleep', category: StatusEffectCategory.INCAPACITATION, description: 'Cannot act until it wakes or takes damage.' },
    knockdown: { name: 'Knocked Down', category: StatusEffectCategory.INCAPACITATION, description: 'Loses its next turn.' },
    slow: { name: 'Slowed', category: StatusEffectCategory.DEBUFF, modifier: -50, description: 'Half speed and -3 to hit.' },
    weaken: { name: 'Weakened', category: StatusEffectCategory.DEBUFF, modifier: -25, description: 'Deals 25% less damage.' },
    vulnerable: { name: 'Vulnerable', category: StatusEffectCategory.DEBUFF, modifier: 25, description: 'Takes more damage.' },
    haste: { name: 'Haste', category: StatusEffectCategory.BUFF, modifier: 50, description: 'Faster, with a 15% chance to dodge.' },
    strengthen: { name: 'Strengthened', category: StatusEffectCategory.BUFF, modifier: 25, description: 'Deals more damage.' },
    fortify: { name: 'Fortified', category: StatusEffectCategory.BUFF, modifier: 25, description: 'Takes less damage.' },
    regeneration: { name: 'Regeneration', category: StatusEffectCategory.HOT, description: 'Heals each turn.' }
};

const HASTE_DODGE = 15;
const SLOW_HIT_PENALTY = 3;
/** A boss that has just lost a turn cannot lose another for this many rounds. */
const BOSS_RESOLVE_ROUNDS = 3;

export interface StatusEffect {
    id: string;
    type: StatusEffectType;
    name: string;
    remainingTurns: number;
    /** Damage or healing per turn */
    valuePerTurn?: number;
    /** Percentage modifier for buffs and debuffs */
    percentModifier?: number;
    source: string;
    sourceLevel: number;
    /** Set on buffs and debuffs so the turn they were applied in doesn't count */
    fresh?: boolean;
    /** Health the bearer pays each turn to keep this up (Blood Frenzy) */
    drain?: number;
}

export interface StatusEffectTickResult {
    processedEffects: StatusEffect[];
    dotDamage: number;
    hotHealing: number;
    expiredEffects: StatusEffect[];
    isIncapacitated: boolean;
    messages: string[];
}

// ============================================================================
// COMBAT STATE
// ============================================================================

export interface Combatant {
    id: string;
    name: string;
    health: number;
    maxHealth: number;
    speed: number;
    defense: number;
    isPlayer: boolean;
    statusEffects: StatusEffect[];
}

export interface AttackRollResult {
    roll: number;
    total: number;
    targetDefense: number;
    isHit: boolean;
    isNatural20: boolean;
    isNatural1: boolean;
}

export interface DamageResult {
    weaponDiceNotation: string;
    weaponDamageRoll: number;
    attackBonus: number;
    baseDamage: number;
    damageAfterCrit: number;
    damageReduction: number;
    finalDamage: number;
    isCritical: boolean;
    critMultiplier?: number;
}

export interface AttackResult {
    attacker: Combatant;
    defender: Combatant;
    attackRoll: AttackRollResult;
    /** null if the attack missed or was dodged */
    damage: DamageResult | null;
    defenderDied: boolean;
}

export interface TurnOrderEntry {
    combatant: Combatant;
    initiative: number;
}

export enum CombatStatus {
    IN_PROGRESS = 'in_progress',
    VICTORY = 'victory',
    DEFEAT = 'defeat',
    FLED = 'fled'
}

/** How a log line should be coloured. */
export type LogTone = 'plain' | 'good' | 'bad' | 'crit' | 'miss' | 'status' | 'loot';
export interface LogEntry { text: string; tone: LogTone }

export interface CombatState {
    round: number;
    currentTurnIndex: number;
    turnOrder: TurnOrderEntry[];
    status: CombatStatus;
    log: LogEntry[];
}

export interface ApplyEffectResult {
    applied: boolean;
    refreshed: boolean;
    upgraded: boolean;
    message: string;
}

export interface AbilityResult {
    abilityName: string;
    /** false means nothing was spent and the turn should not end */
    success: boolean;
    damage?: number;
    healing?: number;
    isAoe?: boolean;
    effectApplied?: string;
    enemiesKilled: string[];
    message: string;
}

/** Something visible that happened to a combatant; the UI turns these into floating text and sound. */
export interface CombatEvent {
    seq: number;
    targetId: string;
    kind: 'damage' | 'crit' | 'heal' | 'miss' | 'dodge' | 'status' | 'mana' | 'enrage';
    text: string;
}

const signed = (n: number) => (n >= 0 ? `+${n}` : `${n}`);
const parseDice = (dice: string) => {
    const [count, die] = dice.split('d').map(Number);
    return { count: count || 1, die };
};

/**
 * Turn-based combat.
 *
 * To hit:  d20 + bonus >= armor class. 20 always hits and crits, 1 always misses.
 * Damage:  (dice + bonus) x crit x effects, minus up to 5 for the target's armor (weapons only).
 */
export class CombatEngine {
    private player: Player;
    private enemies: Enemy[];
    private state: CombatState;
    private eventSeq = 0;
    /** Halves damage taken until the player's next turn */
    private guarding = false;
    private invulnerable = false;
    private lastIncapacitated = new Map<string, number>();

    readonly events: CombatEvent[] = [];

    constructor(player: Player, enemies: Enemy[]) {
        this.player = player;
        this.enemies = [...enemies];
        this.state = {
            round: 1,
            currentTurnIndex: 0,
            turnOrder: [this.playerToCombatant(), ...this.enemies.map(e => this.enemyToCombatant(e))]
                .map(combatant => ({ combatant, initiative: combatant.speed })),
            status: CombatStatus.IN_PROGRESS,
            log: [{ text: 'Combat begins.', tone: 'plain' }]
        };
        this.sortTurnOrder();
        for (const enemy of this.enemies) enemy.intent = this.planIntent(enemy);
    }

    getPlayer(): Player {
        return this.player;
    }

    /** Fastest first; the player wins ties. */
    private sortTurnOrder(): void {
        for (const entry of this.state.turnOrder) {
            const base = entry.combatant.isPlayer ? this.player.getSpeed() : entry.combatant.speed;
            const percent = entry.combatant.statusEffects
                .filter(e => e.type === StatusEffectType.HASTE || e.type === StatusEffectType.SLOW)
                .reduce((sum, e) => sum + (e.percentModifier ?? 0), 0);
            entry.initiative = Math.max(1, Math.floor(base * (1 + percent / 100)));
        }
        this.state.turnOrder.sort((a, b) =>
            b.initiative - a.initiative || Number(b.combatant.isPlayer) - Number(a.combatant.isPlayer));
    }

    private playerToCombatant(): Combatant {
        return {
            id: this.player.id,
            name: this.player.name,
            health: this.player.stats.health,
            maxHealth: this.player.getMaxHealth(),
            speed: this.player.getSpeed(),
            defense: this.player.getDefense(),
            isPlayer: true,
            statusEffects: []
        };
    }

    private enemyToCombatant(enemy: Enemy): Combatant {
        return {
            id: enemy.id,
            name: enemy.name,
            health: enemy.health,
            maxHealth: enemy.maxHealth,
            speed: enemy.speed,
            defense: enemy.defense,
            isPlayer: false,
            statusEffects: []
        };
    }

    getCombatantById(id: string): Combatant | undefined {
        return this.state.turnOrder.find(e => e.combatant.id === id)?.combatant;
    }

    private findEnemy(id: string | undefined): Enemy | undefined {
        return this.enemies.find(e => e.id === id);
    }

    private log(text: string, tone: LogTone = 'plain'): void {
        this.state.log.push({ text, tone });
    }

    private emit(targetId: string, kind: CombatEvent['kind'], text: string): void {
        this.events.push({ seq: ++this.eventSeq, targetId, kind, text });
    }

    // ========================================================================
    // DICE
    // ========================================================================

    private rollD20(): number {
        return isRNGInitialized() ? getRNG().nextInt(1, 20) : Math.floor(Math.random() * 20) + 1;
    }

    /** True `percent` percent of the time. */
    private chance(percent: number): boolean {
        if (percent <= 0) return false;
        return isRNGInitialized() ? getRNG().percentChance(percent) : Math.random() * 100 < percent;
    }

    rollAttack(attackBonus: number, targetDefense: number): AttackRollResult {
        const roll = this.rollD20();
        const total = roll + attackBonus;
        return {
            roll,
            total,
            targetDefense,
            isHit: roll === 20 || (roll !== 1 && total >= targetDefense),
            isNatural20: roll === 20,
            isNatural1: roll === 1
        };
    }

    private describeRoll(r: AttackRollResult): string {
        return `(rolled ${r.roll}${signed(r.total - r.roll)} against armor class ${r.targetDefense})`;
    }

    rollEnemySavingThrow(enemy: Enemy, saveType: string, dc: number): { roll: number; modifier: number; total: number; dc: number; success: boolean } {
        const roll = this.rollD20();
        const score = enemy.abilityScores?.[saveType as keyof typeof enemy.abilityScores];
        const modifier = score !== undefined
            ? Math.floor((score - 10) / 2)
            : Math.floor(enemy.challengeRating / 4);
        const total = roll + modifier;
        return { roll, modifier, total, dc, success: roll === 20 || (roll !== 1 && total >= dc) };
    }

    // ========================================================================
    // DAMAGE
    // ========================================================================

    /** Armor soaks 1 damage per 2 points of armor class above 10, up to 5. */
    private static reduction(defense: number): number {
        return Math.min(5, Math.max(0, Math.floor((defense - 10) / 2)));
    }

    calculateDamage(
        attackBonus: number,
        weaponDice: string | null,
        targetDefense: number,
        critChance: number,
        critMultiplier: number,
        isNatural20: boolean,
        /** Applied before the crit and armor: ability power, buffs, slayer relics */
        multiplier: number = 1
    ): DamageResult {
        const weaponDiceNotation = weaponDice ?? '1d4';
        const weaponDamageRoll = rollDice(weaponDiceNotation);
        const baseDamage = weaponDamageRoll + attackBonus;
        const isCritical = isNatural20 || this.chance(critChance);
        const damageAfterCrit = Math.floor(baseDamage * multiplier * (isCritical ? critMultiplier : 1));
        const damageReduction = CombatEngine.reduction(targetDefense);
        return {
            weaponDiceNotation,
            weaponDamageRoll,
            attackBonus,
            baseDamage,
            damageAfterCrit,
            damageReduction,
            finalDamage: Math.max(1, damageAfterCrit - damageReduction),
            isCritical,
            critMultiplier: isCritical ? critMultiplier : undefined
        };
    }

    /** Damage multiplier from the player's own effects and slayer relics. */
    private playerDamageMultiplier(target: Enemy): number {
        const slayer = this.player.getCombatModifierValue(CombatModifierType.SLAYER, target.type);
        return (1 + this.getEffectiveAttackModifier(this.player.id) / 100) * (1 + slayer / 100);
    }

    /** The one place where the player's hits land. Returns the damage dealt. */
    private hitEnemy(target: Enemy, amount: number, isCritical: boolean): number {
        const damage = Math.max(1, Math.floor(amount * this.getDamageReceivedModifier(target.id)));
        this.breakSleepOnDamage(target.id);
        this.setEnemyHealth(target, target.health - damage);
        this.emit(target.id, isCritical ? 'crit' : 'damage', `${damage}`);

        const lifesteal = this.player.getPassiveEffectValue(PassiveEffectType.LIFESTEAL);
        if (lifesteal > 0) this.healPlayer(Math.floor(damage * lifesteal / 100));

        if (target.health <= 0) {
            this.log(`${target.name} is defeated.`, 'good');
            this.removeDeadEnemy(target.id);
        } else {
            this.checkEnrage(target);
        }
        return damage;
    }

    private setEnemyHealth(enemy: Enemy, health: number): void {
        enemy.health = Math.min(enemy.maxHealth, Math.max(0, health));
        const combatant = this.getCombatantById(enemy.id);
        if (combatant) combatant.health = enemy.health;
    }

    private syncPlayer(): void {
        const combatant = this.getCombatantById(this.player.id);
        if (combatant) {
            combatant.health = this.player.stats.health;
            combatant.maxHealth = this.player.getMaxHealth();
        }
    }

    private healPlayer(amount: number): number {
        const healed = this.player.heal(amount);
        if (healed > 0) this.emit(this.player.id, 'heal', `+${healed}`);
        this.syncPlayer();
        return healed;
    }

    private hurtPlayer(amount: number, isCritical = false): void {
        this.player.takeDamageRaw(amount);
        this.emit(this.player.id, isCritical ? 'crit' : 'damage', `${amount}`);
        this.syncPlayer();
    }

    private checkEnrage(enemy: Enemy): void {
        if (!enemy.isBoss || enemy.enraged || enemy.health > enemy.maxHealth / 2) return;
        enemy.enraged = true;
        enemy.damageMultiplier = (enemy.damageMultiplier ?? 1) * 1.25;
        const combatant = this.getCombatantById(enemy.id);
        if (combatant) combatant.statusEffects = [];
        enemy.intent = { kind: 'heavy', name: 'Wrath', power: 1.8 };
        this.emit(enemy.id, 'enrage', 'Enraged');
        this.log(`${enemy.name} throws off every effect and flies into a rage. It now deals 25% more damage.`, 'bad');
    }

    // ========================================================================
    // STATUS EFFECTS
    // ========================================================================

    applyStatusEffect(
        targetId: string,
        effectType: StatusEffectType,
        duration: number,
        source: string,
        sourceLevel: number,
        valueOverride?: number
    ): ApplyEffectResult {
        const combatant = this.getCombatantById(targetId);
        if (!combatant) return { applied: false, refreshed: false, upgraded: false, message: 'Target not found' };

        const { name, category, modifier } = EFFECTS[effectType];
        const perTurn = category === StatusEffectCategory.DOT || category === StatusEffectCategory.HOT;
        const percent = category === StatusEffectCategory.BUFF || category === StatusEffectCategory.DEBUFF;
        const value = valueOverride ?? (perTurn ? this.effectValue(effectType, sourceLevel, combatant.maxHealth) : 0);
        // Fortify protects from the moment it's raised, so its first turn does count.
        const skipsFirstTick = percent && effectType !== StatusEffectType.FORTIFY;
        const harmful = category !== StatusEffectCategory.BUFF && category !== StatusEffectCategory.HOT;

        const blocked = (message: string): ApplyEffectResult => {
            this.log(message, combatant.isPlayer ? 'good' : 'miss');
            this.emit(targetId, 'status', 'Resisted');
            return { applied: false, refreshed: false, upgraded: false, message };
        };
        if (category === StatusEffectCategory.INCAPACITATION && this.findEnemy(targetId)?.isBoss
            && this.state.round - (this.lastIncapacitated.get(targetId) ?? -Infinity) < BOSS_RESOLVE_ROUNDS) {
            return blocked(`${combatant.name} has steeled itself and ignores ${name}.`);
        }
        if (harmful && combatant.isPlayer
            && this.chance(this.player.getPassiveEffectValue(PassiveEffectType.STATUS_RESISTANCE))) {
            return blocked(`${combatant.name} shrugs off ${name}.`);
        }

        const existing = combatant.statusEffects.find(e => e.type === effectType);
        if (existing) {
            existing.remainingTurns = Math.max(existing.remainingTurns, duration);
            if (skipsFirstTick) existing.fresh = true;
            const upgraded = existing.valuePerTurn !== undefined && value > existing.valuePerTurn;
            if (upgraded) existing.valuePerTurn = value;
            const message = upgraded ? `${combatant.name}'s ${name} grows stronger.` : `${combatant.name}'s ${name} is renewed.`;
            this.log(message, 'status');
            return { applied: true, refreshed: true, upgraded, message };
        }

        combatant.statusEffects.push({
            id: crypto.randomUUID(),
            type: effectType,
            name,
            remainingTurns: duration,
            source,
            sourceLevel,
            ...(perTurn && { valuePerTurn: value }),
            ...(percent && { percentModifier: valueOverride ?? modifier }),
            ...(skipsFirstTick && { fresh: true })
        });
        const message = harmful
            ? `${combatant.name} is afflicted with ${name}.`
            : `${combatant.name} gains ${name}.`;
        this.log(message, 'status');
        this.emit(targetId, 'status', name);
        return { applied: true, refreshed: false, upgraded: false, message };
    }

    removeStatusEffect(targetId: string, effectId: string): boolean {
        const combatant = this.getCombatantById(targetId);
        const effect = combatant?.statusEffects.find(e => e.id === effectId);
        if (!combatant || !effect) return false;
        combatant.statusEffects = combatant.statusEffects.filter(e => e !== effect);
        this.log(`${combatant.name}'s ${effect.name} has worn off.`);
        return true;
    }

    removeEffectsByType(targetId: string, effectType: StatusEffectType): number {
        const combatant = this.getCombatantById(targetId);
        if (!combatant) return 0;
        const before = combatant.statusEffects.length;
        combatant.statusEffects = combatant.statusEffects.filter(e => e.type !== effectType);
        return before - combatant.statusEffects.length;
    }

    getStatusEffects(targetId: string): StatusEffect[] {
        return this.getCombatantById(targetId)?.statusEffects ?? [];
    }

    hasStatusEffect(targetId: string, effectType: StatusEffectType): boolean {
        return this.getStatusEffects(targetId).some(e => e.type === effectType);
    }

    isIncapacitated(targetId: string): boolean {
        return this.getStatusEffects(targetId).some(e => EFFECTS[e.type].category === StatusEffectCategory.INCAPACITATION);
    }

    /** Runs at the start of a combatant's turn: damage, healing, countdown, expiry. */
    processStatusEffects(combatantId: string): StatusEffectTickResult {
        const result: StatusEffectTickResult = {
            processedEffects: [], dotDamage: 0, hotHealing: 0, expiredEffects: [], isIncapacitated: false, messages: []
        };
        const combatant = this.getCombatantById(combatantId);
        if (!combatant) return result;
        const say = (text: string, tone: LogTone) => { result.messages.push(text); this.log(text, tone); };
        const hurtTone: LogTone = combatant.isPlayer ? 'bad' : 'good';

        for (const effect of combatant.statusEffects) {
            const { category } = EFFECTS[effect.type];
            if (category === StatusEffectCategory.DOT && effect.valuePerTurn) {
                let damage = effect.valuePerTurn;
                if (combatant.isPlayer && effect.type === StatusEffectType.BURN) {
                    const resist = this.player.getCombatModifierValue(CombatModifierType.RESISTANCE, 'fire');
                    damage = Math.max(1, Math.floor(damage * (1 - Math.min(100, resist) / 100)));
                }
                result.dotDamage += damage;
                say(`${combatant.name} takes ${damage} ${effect.name} damage.`, hurtTone);
            }
            if (category === StatusEffectCategory.HOT && effect.valuePerTurn) result.hotHealing += effect.valuePerTurn;
            if (effect.drain) {
                const drained = Math.min(effect.drain, this.player.stats.health - 1);
                if (drained > 0) {
                    say(`${effect.source} costs ${combatant.name} ${drained} health.`, 'bad');
                    this.hurtPlayer(drained);
                }
            }
            if (category === StatusEffectCategory.INCAPACITATION) {
                result.isIncapacitated = true;
                this.lastIncapacitated.set(combatantId, this.state.round);
                say(`${combatant.name} is ${effect.name.toLowerCase()} and cannot act.`, combatant.isPlayer ? 'bad' : 'good');
            }
            if (effect.fresh) effect.fresh = false;
            else effect.remainingTurns--;
            if (effect.remainingTurns <= 0) result.expiredEffects.push(effect);
        }

        combatant.statusEffects = combatant.statusEffects.filter(e => !result.expiredEffects.includes(e));
        for (const effect of result.expiredEffects) say(`${combatant.name}'s ${effect.name} has worn off.`, 'plain');
        result.processedEffects = [...combatant.statusEffects];

        const enemy = this.findEnemy(combatantId);
        if (result.dotDamage > 0) {
            if (enemy) {
                this.breakSleepOnDamage(enemy.id);
                this.setEnemyHealth(enemy, enemy.health - result.dotDamage);
                this.emit(enemy.id, 'damage', `${result.dotDamage}`);
                if (enemy.health <= 0) {
                    this.log(`${enemy.name} succumbs to its wounds.`, 'good');
                    this.removeDeadEnemy(enemy.id);
                } else {
                    this.checkEnrage(enemy);
                }
            } else {
                this.hurtPlayer(result.dotDamage);
            }
        }
        if (result.hotHealing > 0) {
            if (enemy && enemy.health > 0) this.setEnemyHealth(enemy, enemy.health + result.hotHealing);
            // The dead stay dead.
            else if (!enemy && this.player.isAlive()) this.healPlayer(result.hotHealing);
            say(`${combatant.name} regenerates ${result.hotHealing} health.`, combatant.isPlayer ? 'good' : 'bad');
        }
        this.checkCombatEnd();
        return result;
    }

    private effectValue(type: StatusEffectType, sourceLevel: number, targetMaxHealth: number): number {
        switch (type) {
            case StatusEffectType.POISON: return Math.max(1, Math.floor(targetMaxHealth * 0.05));
            case StatusEffectType.BURN: return 3 + 2 * sourceLevel;
            case StatusEffectType.BLEED: return 5;
            case StatusEffectType.REGENERATION: return 5 + Math.floor(sourceLevel / 2);
            default: return 0;
        }
    }

    /** Percentage change to damage dealt, from weaken and strengthen. */
    getEffectiveAttackModifier(combatantId: string): number {
        return this.getStatusEffects(combatantId)
            .filter(e => e.type === StatusEffectType.WEAKEN || e.type === StatusEffectType.STRENGTHEN)
            .reduce((sum, e) => sum + (e.percentModifier ?? 0), 0);
    }

    /** Multiplier on damage taken, from vulnerable and fortify. Never below a quarter. */
    getDamageReceivedModifier(combatantId: string): number {
        let modifier = 1;
        for (const effect of this.getStatusEffects(combatantId)) {
            if (effect.type === StatusEffectType.VULNERABLE) modifier += (effect.percentModifier ?? 0) / 100;
            if (effect.type === StatusEffectType.FORTIFY) modifier -= (effect.percentModifier ?? 0) / 100;
        }
        return Math.max(0.25, modifier);
    }

    private breakSleepOnDamage(targetId: string): void {
        if (this.removeEffectsByType(targetId, StatusEffectType.SLEEP) > 0) {
            this.log(`${this.getCombatantById(targetId)?.name} wakes up.`);
        }
    }

    private hitPenalty(combatantId: string): number {
        return this.hasStatusEffect(combatantId, StatusEffectType.SLOW) ? SLOW_HIT_PENALTY : 0;
    }

    // ========================================================================
    // PLAYER ACTIONS
    // ========================================================================

    /** A basic weapon attack. Restores a little mana whether or not it lands. */
    playerAttack(targetId: string): AttackResult {
        const target = this.findEnemy(targetId);
        if (!target) throw new Error(`Enemy with ID ${targetId} not found`);

        this.player.restoreMana(this.player.playerClass === PlayerClass.FIGHTER ? 2 : 3);
        const result = this.weaponStrike(target, 1, 'attacks');
        if (!result.defenderDied && result.damage
            && this.chance(this.player.getPassiveEffectValue(PassiveEffectType.DOUBLE_STRIKE))) {
            this.log('The strike echoes.', 'status');
            result.defenderDied = this.weaponStrike(target, 1, 'strikes again at').defenderDied;
        }
        this.checkCombatEnd();
        return result;
    }

    private weaponStrike(target: Enemy, power: number, verb: string): AttackResult {
        const player = this.player;
        const attacker = this.playerToCombatant();
        const defender = this.enemyToCombatant(target);
        const attackRoll = this.rollAttack(player.getWeaponHitBonus() - this.hitPenalty(player.id), target.defense);
        const missed: AttackResult = { attacker, defender, attackRoll, damage: null, defenderDied: false };

        if (!attackRoll.isHit) {
            this.log(`${player.name} ${verb} ${target.name} and misses ${this.describeRoll(attackRoll)}.`, 'miss');
            this.emit(target.id, 'miss', 'Miss');
            return missed;
        }
        if (target.affix === 'swift' && !attackRoll.isNatural20 && this.chance(10)) {
            this.log(`${target.name} slips away from the blow.`, 'miss');
            this.emit(target.id, 'dodge', 'Dodge');
            return missed;
        }

        const pierce = player.getCombatModifierValue(CombatModifierType.ARMOR_PIERCE);
        const damage = this.calculateDamage(
            player.getAttackBonus(),
            player.equipment.weapon?.damage?.dice ?? null,
            target.defense - pierce * 2,
            player.getCritChance(),
            player.getCritMultiplier(),
            attackRoll.isNatural20,
            power * this.playerDamageMultiplier(target)
        );
        // Announce the hit before hitEnemy logs its consequences.
        const line = this.state.log.length;
        damage.finalDamage = this.hitEnemy(target, damage.finalDamage, damage.isCritical);
        this.state.log.splice(line, 0, {
            text: `${player.name} ${verb} ${target.name} for ${damage.finalDamage}${damage.isCritical ? ', a critical hit' : ''} ${this.describeRoll(attackRoll)}.`,
            tone: damage.isCritical ? 'crit' : 'good'
        });

        const alive = target.health > 0;
        for (const onHit of player.processOnHitEffects()) {
            if (onHit.type === OnHitEffectType.LIFESTEAL) this.healPlayer(onHit.value ?? 5);
            else if (onHit.type === OnHitEffectType.MANA_STEAL) player.restoreMana(onHit.value ?? 5);
            else if (alive) {
                this.applyStatusEffect(target.id, onHit.type as StatusEffectType, onHit.duration ?? 2,
                    player.equipment.weapon?.name ?? 'Weapon', player.level, onHit.value);
            }
        }
        if (target.affix === 'thorned') {
            const thorns = 2 + Math.floor(player.level / 4);
            this.hurtPlayer(thorns);
            this.log(`Thorns tear at ${player.name} for ${thorns}.`, 'bad');
        }
        return { attacker, defender, attackRoll, damage, defenderDied: !alive };
    }

    /** Halve damage until the next turn and recover mana. The answer to a telegraphed heavy blow. */
    playerGuard(): void {
        this.guarding = true;
        const mana = this.player.restoreMana(Math.max(4, Math.floor(this.player.getMaxMana() * 0.15)));
        if (mana > 0) this.emit(this.player.id, 'mana', `+${mana} mana`);
        this.log(`${this.player.name} braces, halving damage until next turn${mana > 0 ? ` and recovering ${mana} mana` : ''}.`, 'status');
    }

    isGuarding(): boolean {
        return this.guarding;
    }

    /** Why an ability can't be used right now, or null if it can. The UI and the engine share this. */
    abilityBlockedReason(ability: Ability): string | null {
        const player = this.player;
        if (ability.currentCooldown > 0) {
            return `Ready in ${ability.currentCooldown} turn${ability.currentCooldown === 1 ? '' : 's'}`;
        }
        if (player.stats.mana < ability.manaCost) return `Needs ${ability.manaCost} mana`;
        if (ability.resourceCost?.type === 'health' && player.stats.health <= this.healthCost(ability)) return 'Not enough health';
        if (ability.effect === 'soul_harvest' && (player as Warlock).soulShards < 1) return 'Needs a soul shard';
        if (ability.consumesBloodPoints && (player as BloodAssassin).bloodPoints < 1) return 'Needs a blood point';
        if (ability.consumesGustPoints && (player as Zephyr).gustPoints < 1) return 'Needs a gust point';
        return null;
    }

    private healthCost(ability: Ability): number {
        const cost = ability.resourceCost;
        if (cost?.type !== 'health') return 0;
        return cost.percent ? Math.floor(this.player.stats.health * cost.percent / 100) : cost.flat ?? 0;
    }

    /** Uses an ability by interpreting its data; see the Ability interface for the fields. */
    playerUseAbility(abilityId: string, targetId?: string): AbilityResult {
        const ability = this.player.getAbilityById(abilityId);
        const fail = (message: string): AbilityResult =>
            ({ abilityName: ability?.name ?? 'Unknown', success: false, enemiesKilled: [], message });
        if (!ability) return fail('Ability not found');
        const blocked = this.abilityBlockedReason(ability);
        if (blocked) return fail(`${ability.name}: ${blocked}`);

        // Validate the target before anything is spent.
        const targetType = ability.targetType ?? 'enemy';
        const targets = targetType === 'all_enemies' ? [...this.enemies]
            : targetType === 'enemy' ? this.enemies.filter(e => e.id === targetId) : [];
        if (targetType !== 'self' && targets.length === 0) return fail('Target not found');

        const player = this.player;
        const healthCost = this.healthCost(ability);
        player.useMana(ability.manaCost);
        ability.currentCooldown = ability.cooldown;
        this.log(`${player.name} uses ${ability.name}.`);
        if (healthCost > 0) {
            this.log(`${player.name} gives up ${healthCost} health.`, 'bad');
            this.hurtPlayer(healthCost);
        }

        const result: AbilityResult = {
            abilityName: ability.name, success: true, isAoe: targetType === 'all_enemies', enemiesKilled: [],
            message: `${player.name} uses ${ability.name}.`
        };
        let healing = 0;

        const gain = ability.resourceGain;
        if (gain) {
            const max = gain.type === 'mana' ? player.getMaxMana() : player.getMaxHealth();
            const amount = gain.percent ? Math.floor(max * gain.percent / 100) : gain.flat ?? 0;
            if (gain.type === 'mana') {
                const restored = player.restoreMana(amount);
                this.emit(player.id, 'mana', `+${restored} mana`);
                this.log(`${player.name} recovers ${restored} mana.`, 'good');
            } else {
                healing += this.healPlayer(amount);
            }
        }
        if (ability.fullRestore) {
            healing += this.healPlayer(player.getMaxHealth());
            player.restoreMana(player.getMaxMana());
            for (const other of player.getAllAbilities()) if (other !== ability) other.currentCooldown = 0;
            this.log(`${player.name} is fully restored.`, 'good');
        }
        if (ability.invulnerable) {
            this.invulnerable = true;
            result.effectApplied = 'invulnerable';
            this.log(`Nothing can hurt ${player.name} until next turn.`, 'good');
        }
        if (ability.selfBuff) {
            const type = ability.selfBuff.type as StatusEffectType;
            this.applyStatusEffect(player.id, type, ability.selfBuff.duration, ability.name, player.level, ability.selfBuff.value);
            result.effectApplied = type;
            if (ability.resourceCost?.type === 'health_per_turn') {
                const effect = this.getStatusEffects(player.id).find(e => e.type === type);
                if (effect) effect.drain = Math.floor(player.getMaxHealth() * (ability.resourceCost.percent ?? 0) / 100);
            }
        }
        if (ability.healing) {
            healing += this.healPlayer(ability.healingCalc === 'percent_max_hp'
                ? Math.floor(player.getMaxHealth() * ability.healing / 100)
                : ability.healing);
        }
        if (healing > 0) {
            result.healing = healing;
            this.log(`${player.name} recovers ${healing} health.`, 'good');
        }

        if (targets.length > 0) {
            const damage = this.strikeWithAbility(ability, targets, result);
            if (damage > 0) {
                result.damage = damage;
                if (ability.lifestealPercent) {
                    const drained = this.healPlayer(Math.floor(damage * ability.lifestealPercent / 100));
                    result.healing = (result.healing ?? 0) + drained;
                    if (drained > 0) this.log(`${player.name} drains ${drained} health.`, 'good');
                }
            }
            // Points are earned by landing a hit, not by swinging.
            if (damage > 0) this.gainPoint(ability);
        } else {
            this.gainPoint(ability);
        }

        this.checkCombatEnd();
        return result;
    }

    private gainPoint(ability: Ability): void {
        const player = this.player;
        if (ability.effect === 'gain_blood_point' && (player as BloodAssassin).gainBloodPoint()) {
            this.log(`${player.name} gains a blood point.`, 'status');
        }
        if (ability.effect === 'gain_gust_point' && (player as Zephyr).gainGustPoint()) {
            this.log(`${player.name} gains a gust point.`, 'status');
        }
    }

    /** Rolls an ability's damage once, spending any class resource it consumes. */
    private rollAbilityDamage(ability: Ability): number {
        const player = this.player;
        const levelDice = Math.floor(player.level / 4);
        if (ability.spellDamageDice) {
            const { count, die } = parseDice(ability.spellDamageDice);
            const bonus = player.getSpellDamageBonus();
            const spend = (points: number) => rollDice(`${count * points + levelDice}d${die}`) + bonus;

            if (ability.consumesBloodPoints) {
                const assassin = player as BloodAssassin;
                const points = assassin.bloodPoints;
                assassin.bloodPoints = 0;
                return spend(points);
            }
            if (ability.consumesGustPoints) {
                const zephyr = player as Zephyr;
                const points = zephyr.gustPoints;
                zephyr.gustPoints = 0;
                return spend(points);
            }
            if (ability.consumesShards) {
                const warlock = player as Warlock;
                const shards = warlock.soulShards;
                warlock.soulShards = 0;
                if (ability.effect === 'soul_harvest') return (rollDice(`${count + levelDice}d${die}`) + bonus) * shards;
                return spend(1) + (shards > 0 ? rollDice(`${shards}d${die}`) : 0);
            }
            return spend(1);
        }
        if (ability.damage) return ability.damage + Math.floor(player.level * (ability.levelScaling ?? 1)) + player.getSpellDamageBonus();
        return 0;
    }

    /** Resolves an ability against its targets. Returns total damage dealt. */
    private strikeWithAbility(ability: Ability, targets: Enemy[], result: AbilityResult): number {
        const player = this.player;
        const isWeapon = ability.damageCalc === 'multiplier';
        const hasDamage = isWeapon || !!ability.damage || !!ability.spellDamageDice;
        const rolled = hasDamage && !isWeapon ? this.rollAbilityDamage(ability) : 0;
        let total = 0;

        for (const target of targets) {
            let landed = true;
            if (isWeapon) {
                const strike = this.weaponStrike(target, ability.damage ?? 1, 'strikes');
                landed = strike.damage !== null;
                total += strike.damage?.finalDamage ?? 0;
            } else if (hasDamage) {
                const roll = this.rollAttack(player.getSpellAttackBonus() - this.hitPenalty(player.id), target.defense);
                landed = roll.isHit;
                if (!landed) {
                    this.log(`${ability.name} misses ${target.name} ${this.describeRoll(roll)}.`, 'miss');
                    this.emit(target.id, 'miss', 'Miss');
                } else {
                    const isCrit = roll.isNatural20 || this.chance(player.getCritChance());
                    const line = this.state.log.length;
                    const damage = this.hitEnemy(target, Math.floor(
                        rolled * this.playerDamageMultiplier(target) * (isCrit ? player.getCritMultiplier() : 1)), isCrit);
                    this.state.log.splice(line, 0, {
                        text: `${ability.name} hits ${target.name} for ${damage}${isCrit ? ', a critical hit' : ''} ${this.describeRoll(roll)}.`,
                        tone: isCrit ? 'crit' : 'good'
                    });
                    total += damage;
                }
            }
            if (target.health <= 0) result.enemiesKilled.push(target.id);
            else if (landed && ability.statusEffect) this.inflict(ability, target, result);
        }
        return total;
    }

    private inflict(ability: Ability, target: Enemy, result: AbilityResult): void {
        const effect = ability.statusEffect!;
        const type = effect.type as StatusEffectType;
        if (ability.saveType) {
            const dc = ability.abilityType === 'physical' ? this.player.getPhysicalSaveDC() : this.player.getSpellSaveDC();
            const save = this.rollEnemySavingThrow(target, ability.saveType, dc);
            if (save.success) {
                this.log(`${target.name} resists ${EFFECTS[type].name} (rolled ${save.total} against ${dc}).`, 'miss');
                this.emit(target.id, 'status', 'Resisted');
                return;
            }
        }
        // Flat damage over time from abilities keeps pace with the player.
        const value = effect.value && EFFECTS[type].category === StatusEffectCategory.DOT
            ? effect.value + Math.floor(this.player.level * 0.75)
            : effect.value || undefined;
        if (this.applyStatusEffect(target.id, type, effect.duration, ability.name, this.player.level, value).applied) {
            result.effectApplied = effect.type;
        }
    }

    // ========================================================================
    // ENEMY ACTIONS
    // ========================================================================

    /** Chooses what an enemy will do next. Never repeats a special action. */
    private planIntent(enemy: Enemy): EnemyIntent {
        const attack: EnemyIntent = { kind: 'attack', name: 'Attack', power: 1 };
        // The weakest creatures only bite. Early floors should teach, not surprise.
        if (enemy.challengeRating < 0.25) return attack;
        if (enemy.intent && enemy.intent.kind !== 'attack') return attack;

        const roll = isRNGInitialized() ? getRNG().nextFloat() : Math.random();
        const special = enemy.isBoss ? 0.6 : 0.42;
        if (roll > special) return attack;
        if (roll < special * 0.4) return { kind: 'heavy', name: 'Heavy blow', power: 1.8 };
        if (roll < special * 0.85) return { kind: 'afflict', ...SIGNATURE_MOVES[enemy.type] };
        return { kind: 'guard', name: 'Brace', power: 0 };
    }

    /** Expected damage range of an enemy's next action before dodges, for the intent display. */
    previewIntent(enemy: Enemy): { min: number; max: number } | null {
        const intent = enemy.intent;
        if (!intent || intent.power === 0) return null;
        const { count, die } = parseDice(this.getEnemyDamageDice(enemy));
        const scale = intent.power * this.enemyDamageMultiplier(enemy);
        const reduction = CombatEngine.reduction(this.player.getDefense());
        const range = (roll: number) => Math.max(1, Math.floor(
            Math.max(1, Math.floor((roll + enemy.attackPower) * scale) - reduction) * this.playerDamageTaken()));
        return { min: range(count), max: range(count * die) };
    }

    private enemyDamageMultiplier(enemy: Enemy): number {
        return (enemy.damageMultiplier ?? 1) * (1 + this.getEffectiveAttackModifier(enemy.id) / 100);
    }

    private playerDamageTaken(): number {
        return this.getDamageReceivedModifier(this.player.id) * (this.guarding ? 0.5 : 1);
    }

    /** Runs the current enemy's whole turn: effects, action, next intent. */
    enemyTurn(enemyId: string): AttackResult | null {
        const { isIncapacitated } = this.startTurn();
        const enemy = this.findEnemy(enemyId);
        if (!enemy || this.state.status !== CombatStatus.IN_PROGRESS) return null;

        if (enemy.affix === 'regenerating' && enemy.health < enemy.maxHealth) {
            const amount = Math.max(1, Math.floor(enemy.maxHealth * 0.04));
            this.setEnemyHealth(enemy, enemy.health + amount);
            this.emit(enemy.id, 'heal', `+${amount}`);
            this.log(`${enemy.name} knits itself together, healing ${amount}.`, 'bad');
        }
        // A stunned enemy loses the action it was preparing.
        if (isIncapacitated) {
            enemy.intent = this.planIntent(enemy);
            return null;
        }

        const intent = enemy.intent ?? { kind: 'attack', name: 'Attack', power: 1 };
        let result: AttackResult | null = null;
        if (intent.kind === 'guard') {
            this.log(`${enemy.name} braces itself.`, 'status');
            this.applyStatusEffect(enemy.id, StatusEffectType.FORTIFY, 1, intent.name, 1, 40);
        } else {
            result = this.enemyAttack(enemyId, intent);
        }
        enemy.intent = this.planIntent(enemy);
        return result;
    }

    /** An enemy attacks the player, using `intent` if given or a plain attack otherwise. */
    enemyAttack(enemyId: string, intent: EnemyIntent = { kind: 'attack', name: 'Attack', power: 1 }): AttackResult {
        const enemy = this.findEnemy(enemyId);
        if (!enemy) throw new Error(`Enemy with ID ${enemyId} not found`);
        const player = this.player;
        const attacker = this.enemyToCombatant(enemy);
        const defender = this.playerToCombatant();
        const attackRoll = this.rollAttack(enemy.attackPower - this.hitPenalty(enemy.id), player.getDefense());
        const avoided: AttackResult = { attacker, defender, attackRoll, damage: null, defenderDied: false };
        const verb = intent.kind === 'attack' ? 'attacks' : `uses ${intent.name} on`;

        if (this.invulnerable) {
            this.log(`${enemy.name} ${verb} ${player.name}, but nothing gets through.`, 'good');
            this.emit(player.id, 'dodge', 'Immune');
            return avoided;
        }
        if (!attackRoll.isHit) {
            this.log(`${enemy.name} ${verb} ${player.name} and misses ${this.describeRoll(attackRoll)}.`, 'miss');
            this.emit(player.id, 'miss', 'Miss');
            return avoided;
        }
        if (this.chance(this.getDodgeChance())) {
            this.log(`${player.name} dodges ${enemy.name}.`, 'good');
            this.emit(player.id, 'dodge', 'Dodge');
            return avoided;
        }

        const damage = this.calculateDamage(enemy.attackPower, this.getEnemyDamageDice(enemy), player.getDefense(),
            5, 1.5, attackRoll.isNatural20, intent.power * this.enemyDamageMultiplier(enemy));
        damage.finalDamage = Math.max(1, Math.floor(damage.finalDamage * this.playerDamageTaken()));
        this.breakSleepOnDamage(player.id);
        this.log(`${enemy.name} ${verb} ${player.name} for ${damage.finalDamage}${damage.isCritical ? ', a critical hit' : ''} ${this.describeRoll(attackRoll)}.`,
            'bad');
        this.hurtPlayer(damage.finalDamage, damage.isCritical);

        if (player.isAlive()) {
            if (intent.effect) {
                this.applyStatusEffect(player.id, intent.effect as StatusEffectType, intent.duration ?? 2, intent.name,
                    Math.max(1, Math.floor(enemy.challengeRating / 2)));
            } else if (enemy.affix === 'venomous') {
                this.applyStatusEffect(player.id, StatusEffectType.POISON, 2, enemy.name, 1);
            }
        } else {
            this.log(`${player.name} has fallen.`, 'bad');
        }
        if (enemy.affix === 'vampiric') {
            const drained = Math.floor(damage.finalDamage / 2);
            this.setEnemyHealth(enemy, enemy.health + drained);
            this.emit(enemy.id, 'heal', `+${drained}`);
        }
        const reflected = player.getPassiveEffectValue(PassiveEffectType.THORNS)
            + Math.floor(damage.finalDamage * player.getPassiveEffectValue(PassiveEffectType.DAMAGE_REFLECT) / 100);
        if (reflected > 0) {
            this.log(`${enemy.name} takes ${reflected} in return.`, 'good');
            this.setEnemyHealth(enemy, enemy.health - reflected);
            this.emit(enemy.id, 'damage', `${reflected}`);
            if (enemy.health <= 0) {
                this.log(`${enemy.name} is defeated.`, 'good');
                this.removeDeadEnemy(enemy.id);
            } else {
                this.checkEnrage(enemy);
            }
        }
        this.checkCombatEnd();
        return { attacker, defender, attackRoll, damage, defenderDied: !player.isAlive() };
    }

    /** The player's chance to dodge an attack that would otherwise hit, in percent. */
    getDodgeChance(): number {
        const player = this.player;
        return player.getPassiveEffectValue(PassiveEffectType.EVASION)
            + (this.hasStatusEffect(player.id, StatusEffectType.HASTE) ? HASTE_DODGE : 0)
            + (player.playerClass === PlayerClass.ZEPHYR ? (player as Zephyr).getGustDodgeBonus() : 0);
    }

    private getEnemyDamageDice(enemy: Enemy): string {
        const cr = enemy.challengeRating;
        if (cr <= 0.5) return '1d4';
        if (cr <= 1) return '1d6';
        if (cr <= 2) return '1d8';
        if (cr <= 4) return '1d10';
        if (cr <= 8) return '2d6';
        if (cr <= 12) return '2d8';
        if (cr <= 16) return '2d10';
        return '2d12';
    }

    // ========================================================================
    // TURNS
    // ========================================================================

    getCurrentTurn(): TurnOrderEntry | null {
        if (this.state.status !== CombatStatus.IN_PROGRESS) return null;
        return this.state.turnOrder[this.state.currentTurnIndex] ?? null;
    }

    /** Begins the current combatant's turn. Call once per turn, before it acts. */
    startTurn(): StatusEffectTickResult {
        const current = this.getCurrentTurn();
        if (!current) {
            return { processedEffects: [], dotDamage: 0, hotHealing: 0, expiredEffects: [], isIncapacitated: false, messages: [] };
        }
        if (current.combatant.isPlayer) {
            this.guarding = false;
            this.invulnerable = false;
            this.player.endTurn();
            const regen = this.player.processPassiveEffects();
            if (regen.healthRegen > 0) this.emit(this.player.id, 'heal', `+${regen.healthRegen}`);
            this.syncPlayer();
        }
        return this.processStatusEffects(current.combatant.id);
    }

    nextTurn(): TurnOrderEntry | null {
        if (this.state.status !== CombatStatus.IN_PROGRESS) return null;
        this.state.currentTurnIndex++;
        if (this.state.currentTurnIndex >= this.state.turnOrder.length) {
            this.state.currentTurnIndex = 0;
            this.state.round++;
            this.sortTurnOrder();
        }
        return this.getCurrentTurn();
    }

    /** Puts every enemy ahead of the player for the first round. */
    ambush(): void {
        this.state.turnOrder.sort((a, b) => Number(a.combatant.isPlayer) - Number(b.combatant.isPlayer));
        this.log('They were waiting for you.', 'bad');
    }

    private removeDeadEnemy(enemyId: string): void {
        if (this.player.playerClass === PlayerClass.WARLOCK && (this.player as Warlock).gainSoulShard()) {
            this.log(`${this.player.name} gains a soul shard.`, 'status');
        }
        this.enemies = this.enemies.filter(e => e.id !== enemyId);
        const index = this.state.turnOrder.findIndex(e => e.combatant.id === enemyId);
        if (index === -1) return;
        this.state.turnOrder.splice(index, 1);
        // Step back so the next nextTurn() lands on whoever follows the dead combatant.
        if (index <= this.state.currentTurnIndex) this.state.currentTurnIndex--;
    }

    private checkCombatEnd(): void {
        if (this.state.status !== CombatStatus.IN_PROGRESS) return;
        if (!this.player.isAlive()) this.state.status = CombatStatus.DEFEAT;
        else if (this.enemies.length === 0) this.state.status = CombatStatus.VICTORY;
    }

    // ========================================================================
    // QUERIES
    // ========================================================================

    getState(): CombatState {
        return { ...this.state };
    }

    getStatus(): CombatStatus {
        return this.state.status;
    }

    getLog(): string[] {
        return this.state.log.map(entry => entry.text);
    }

    getLogEntries(): LogEntry[] {
        return this.state.log;
    }

    getEnemies(): Enemy[] {
        return [...this.enemies];
    }

    isPlayerTurn(): boolean {
        return this.getCurrentTurn()?.combatant.isPlayer ?? false;
    }

    getValidTargets(): string[] {
        return this.enemies.map(e => e.id);
    }
}
