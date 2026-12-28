/**
 * @fileoverview Room System for Dungeon Roguelike
 * 
 * This module defines the Room class and related types that form the core
 * structure of the dungeon. Rooms are the primary navigation and interaction
 * points in the game, containing enemies, interactables, and rewards.
 * 
 * Room Types:
 * - ENTRANCE: Starting room
 * - COMBAT: Standard enemy encounters
 * - ELITE: Difficult encounters with better rewards
 * - BOSS: Final challenge room
 * - TREASURE: Guaranteed loot rooms
 * - REST: Safe rooms for healing
 * - SHOP: Purchase items and equipment
 * - EVENT: Random events with various outcomes
 * - PUZZLE: Logic/skill challenges
 * 
 * @module dungeon/room
 */

import { Enemy, EnemyAffix, MonsterAPI, AFFIXES } from '../entities/enemy';
import { Difficulty, DIFFICULTIES, FLOOR_CR } from '../game/constants';
import { Item } from '../entities/item';
import { generateLootForLevel, cloneItem, generateShopInventory, ShopItem } from '../entities/itemDatabase';
import { Interactable, InteractableType, createInteractable, interact, InteractionResult } from './Interactable';
import { getRNG, isRNGInitialized } from '../game/seed';
import { MysteriousEvent, generateMysteriousEvent } from '../events/mysteriousEvent';
import { Puzzle, generatePuzzle } from '../puzzles/puzzle';

/**
 * Types of rooms that can appear in the dungeon.
 * Each type has different contents, rewards, and player interactions.
 * @enum {string}
 */
export enum RoomType {
    /** Final challenge room with powerful boss enemy */
    BOSS = 'boss',
    /** Standard combat encounter */
    COMBAT = 'combat',
    /** Difficult combat with stronger enemies and better rewards */
    ELITE = 'elite',
    /** Starting room of the dungeon */
    ENTRANCE = 'entrance',
    /** Random event with various outcomes */
    EVENT = 'event',
    /** Logic/skill challenge room */
    PUZZLE = 'puzzle',
    /** Safe room for healing and upgrades */
    REST = 'rest',
    /** Purchase items and equipment */
    SHOP = 'shop',
    /** Loot room with guaranteed rewards */
    TREASURE = 'treasure'
}

/**
 * Possible states a room can be in during gameplay.
 * @enum {string}
 */
export enum RoomState {
    /** Player is currently in this room */
    ACTIVE = 'active',
    /** Room can be entered (connected to a cleared room) */
    AVAILABLE = 'available',
    /** Room has been completed */
    CLEARED = 'cleared',
    /** Room cannot be entered yet (not connected to cleared room) */
    LOCKED = 'locked'
}

/**
 * Reward configuration for completing a room.
 * @interface
 */
export interface Reward {
    /** Items dropped upon completion */
    items: Item[];
    /** Gold awarded */
    gold: number;
    /** Experience points awarded */
    experience: number;
    /** Optional health restoration (for rest rooms) */
    healthRestore?: number;
}

/** Health a monster of this rating is expected to have in this game. */
const TYPICAL_HEALTH = (cr: number) => 9 + cr * 13;

/** Extra enemy health and damage per floor below the fourth. */
const DEPTH_GROWTH = 0.045;

/**
 * Reward multiplier constants for different room types.
 * @const
 */
const REWARD_CONSTANTS = {
    /** Base gold reward per level */
    BASE_GOLD: 25,
    /** Base XP reward per level */
    BASE_XP: 100,
    /** Gold multiplier for treasure rooms */
    TREASURE_GOLD_MULTIPLIER: 3,
    /** XP/gold multiplier for elite rooms */
    ELITE_MULTIPLIER: 1.5,
    /** XP multiplier for boss rooms */
    BOSS_XP_MULTIPLIER: 3,
    /** Gold multiplier for boss rooms */
    BOSS_GOLD_MULTIPLIER: 2,
    /** Health restored in rest rooms */
    REST_HEALTH_RESTORE: 100,
    /** XP multiplier for combat rooms */
    COMBAT_XP_MULTIPLIER: 1.2,
    /** Gold multiplier for puzzle rooms */
    PUZZLE_GOLD_MULTIPLIER: 0.5,
    /** XP multiplier for puzzle rooms */
    PUZZLE_XP_MULTIPLIER: 1.5,
    /** Gold multiplier for event rooms */
    EVENT_GOLD_MULTIPLIER: 0.75,
    /** XP multiplier for event rooms */
    EVENT_XP_MULTIPLIER: 0.75
} as const;

/**
 * Represents a single room in the dungeon.
 * 
 * Rooms are the fundamental building blocks of the dungeon, containing:
 * - A type that determines behavior and contents
 * - Connections to other rooms forming the dungeon graph
 * - Enemies (for hostile rooms)
 * - Interactable objects (chests, traps, altars, etc.)
 * - Rewards for completion
 * 
 * Use the static `create()` factory method to instantiate rooms, as it
 * handles async operations like fetching enemies from the API.
 * 
 * @example
 * ```typescript
 * const room = Room.create(RoomType.COMBAT, 5);
 * if (room.canEnter()) {
 *   room.enter();
 *   // ... player fights enemies ...
 *   const rewards = room.complete();
 * }
 * ```
 */
export class Room {
    /** Unique identifier for the room */
    public readonly id: string = crypto.randomUUID();

    /** The type of room (combat, treasure, shop, etc.) */
    public type: RoomType;

    /** The dungeon level this room is on (1-20) */
    public level: number;

    /** Current state of the room (locked, available, active, cleared) */
    public state: RoomState;

    /** IDs of rooms connected to this one */
    public connections: string[];

    /** Rewards granted upon completing the room */
    public reward: Reward;

    /** Enemies present in hostile rooms */
    public enemies?: Enemy[];

    /** Whether enemies have been loaded from API (for lazy loading) */
    private enemiesLoaded: boolean = false;

    /** Interactable objects in the room (chests, traps, altars, etc.) */
    public interactables: Interactable[] = [];

    /** Flavor text description of the room */
    public description: string;

    /** Mysterious event for EVENT rooms (generated on first enter) */
    public event?: MysteriousEvent;

    /** Shop inventory for SHOP rooms (generated on first enter) */
    public shopInventory?: ShopItem[];

    /** Puzzle for PUZZLE rooms (generated on first enter) */
    public puzzle?: Puzzle;

    /**
     * Private constructor - use Room.create() factory method instead.
     * 
     * @param type - The type of room to create
     * @param level - The dungeon level (affects difficulty and rewards)
     * @private
     */
    private constructor(type: RoomType, level: number) {
        this.type = type ?? RoomType.ENTRANCE;
        this.level = Math.max(1, level ?? 1);
        this.state = RoomState.LOCKED;
        this.connections = [];
        this.interactables = [];
        this.reward = this.generateReward();
        this.description = this.generateDescription();
    }

    /**
     * Factory method to create a new Room instance.
     * Creates the room synchronously without fetching enemy data.
     * Enemy data is loaded lazily when entering the room via ensureEnemiesLoaded().
     * 
     * @param type - The type of room to create
     * @param level - The dungeon level (affects difficulty and rewards)
     * @returns The created Room (synchronous)
     * 
     * @example
     * ```typescript
     * const combatRoom = Room.create(RoomType.COMBAT, 5);
     * const shopRoom = Room.create(RoomType.SHOP, 10);
     * // Later, when entering:
     * await combatRoom.ensureEnemiesLoaded();
     * ```
     */
    static create(type: RoomType, level: number): Room {
        const room = new Room(type, level);
        room.populateInteractables();
        return room;
    }

    /**
     * Creates a bidirectional connection between this room and another room.
     * Both rooms will have each other in their connections array.
     * 
     * @param room - The room to connect to
     */
    connectTo(room: Room): void {
        if (!this.connections.includes(room.id)) {
            this.connections.push(room.id);
        }
        if (!room.connections.includes(this.id)) {
            room.connections.push(this.id);
        }
    }

    /**
     * Checks if the room can be entered based on its current state.
     * 
     * A room can be entered if:
     * - It's the entrance room (always accessible)
     * - Its state is AVAILABLE (connected to a cleared room)
     * 
     * @returns true if the room can be entered
     */
    canEnter(): boolean {
        // Can't enter if locked or already cleared
        if (this.state === RoomState.LOCKED || this.state === RoomState.CLEARED) {
            return false;
        }

        // Entrance is always available
        if (this.type === RoomType.ENTRANCE) {
            return true;
        }

        // Available if marked as available
        if (this.state === RoomState.AVAILABLE) {
            return true;
        }

        return false;
    }

    /**
     * Enters the room, setting its state to ACTIVE.
     * For EVENT rooms, generates the mysterious event if not already present.
     * For SHOP rooms, generates the shop inventory if not already present.
     * 
     * @throws Error if the room is locked
     */
    enter(): void {
        if (this.state === RoomState.LOCKED) {
            throw new Error('Room is locked');
        }

        this.state = RoomState.ACTIVE;

        // Generate event for EVENT rooms on first enter
        if (this.type === RoomType.EVENT && !this.event) {
            this.event = generateMysteriousEvent(this.level);
        }

        // Generate shop inventory for SHOP rooms on first enter
        if (this.type === RoomType.SHOP && !this.shopInventory) {
            this.shopInventory = generateShopInventory(this.level);
        }

        // Generate puzzle for PUZZLE rooms on first enter
        if (this.type === RoomType.PUZZLE && !this.puzzle) {
            this.puzzle = generatePuzzle(this.level);
        }
    }

    /**
     * Ensures enemies are loaded for hostile rooms.
     * This method implements lazy loading - enemies are only fetched from the API
     * when this method is called, not during room creation.
     * 
     * Safe to call multiple times - will only fetch once.
     * 
     * @param playerLevel - The player's current level (used for enemy CR scaling). Defaults to room level.
     * @returns Promise that resolves when enemies are loaded (or immediately if not needed)
     * 
     * @example
     * ```typescript
     * // Before entering combat, ensure enemies are loaded based on player level
     * await room.ensureEnemiesLoaded(player.level);
     * const enemies = room.enemies; // Now populated
     * ```
     */
    async ensureEnemiesLoaded(difficulty: Difficulty = 'normal'): Promise<void> {
        // Skip if already loaded or not a hostile room
        if (this.enemiesLoaded || !this.isHostileRoom()) {
            return;
        }

        await this.populateEnemies(difficulty);
        this.enemiesLoaded = true;
    }

    /**
     * Checks if enemies have been loaded for this room.
     * Useful for UI to show loading state.
     * 
     * @returns true if enemies have been loaded (or room doesn't need enemies)
     */
    areEnemiesLoaded(): boolean {
        return this.enemiesLoaded || !this.isHostileRoom();
    }

    /**
     * Marks the room as completed and returns its rewards.
     * 
     * @returns The Reward object containing items, gold, and experience
     * @throws Error if the room is not currently active
     */
    complete(): Reward {
        if (this.state !== RoomState.ACTIVE) {
            throw new Error('Room is not active');
        }

        this.state = RoomState.CLEARED;
        return this.reward;
    }

    /**
     * Checks if this room type contains enemies.
     * 
     * @returns true if the room is COMBAT, ELITE, or BOSS type
     */
    isHostileRoom(): boolean {
        return [RoomType.COMBAT, RoomType.ELITE, RoomType.BOSS].includes(this.type);
    }

    /**
     * Generates rewards based on room type and level.
     * 
     * @returns The calculated Reward object
     * @private
     */
    private generateReward(): Reward {
        const { BASE_GOLD, BASE_XP } = REWARD_CONSTANTS;

        let goldMultiplier = 1;
        let xpMultiplier = 1;

        switch (this.type) {
            case RoomType.TREASURE:
                goldMultiplier = REWARD_CONSTANTS.TREASURE_GOLD_MULTIPLIER;
                break;
            case RoomType.ELITE:
                xpMultiplier = REWARD_CONSTANTS.ELITE_MULTIPLIER;
                goldMultiplier = REWARD_CONSTANTS.ELITE_MULTIPLIER;
                break;
            case RoomType.BOSS:
                xpMultiplier = REWARD_CONSTANTS.BOSS_XP_MULTIPLIER;
                goldMultiplier = REWARD_CONSTANTS.BOSS_GOLD_MULTIPLIER;
                break;
            case RoomType.REST:
                return {
                    items: [],
                    gold: 0,
                    experience: 0,
                    healthRestore: REWARD_CONSTANTS.REST_HEALTH_RESTORE
                };
            case RoomType.SHOP:
                return {
                    items: [],
                    gold: BASE_GOLD * this.level,
                    experience: 0
                };
            case RoomType.COMBAT:
                xpMultiplier = REWARD_CONSTANTS.COMBAT_XP_MULTIPLIER;
                break;
            case RoomType.PUZZLE:
                goldMultiplier = REWARD_CONSTANTS.PUZZLE_GOLD_MULTIPLIER;
                xpMultiplier = REWARD_CONSTANTS.PUZZLE_XP_MULTIPLIER;
                break;
            case RoomType.EVENT:
                goldMultiplier = REWARD_CONSTANTS.EVENT_GOLD_MULTIPLIER;
                xpMultiplier = REWARD_CONSTANTS.EVENT_XP_MULTIPLIER;
                break;
            case RoomType.ENTRANCE:
            default:
                // Entrance and any unknown types get minimal rewards
                goldMultiplier = 0;
                xpMultiplier = 0;
                break;
        }

        const gold = Math.floor(BASE_GOLD * goldMultiplier * this.level);
        const experience = Math.floor(BASE_XP * xpMultiplier * this.level);

        const reward: Reward = {
            items: this.generateItems(),
            gold,
            experience
        };


        return reward;
    }

    /**
     * Generates item drops based on room type and level.
     * 
     * @returns Array of items to drop
     * @private
     */
    private generateItems(): Item[] {
        // Generate loot based on room type and level
        switch (this.type) {
            case RoomType.TREASURE:
                // Treasure rooms guarantee equipment and give more items
                return [
                    ...generateLootForLevel(this.level, undefined, true), // Guarantee equipment
                    ...generateLootForLevel(this.level)
                ].map(item => cloneItem(item));

            case RoomType.BOSS:
                // Boss rooms guarantee multiple pieces of equipment
                return [
                    ...generateLootForLevel(this.level + 2, undefined, true), // Guarantee equipment
                    ...generateLootForLevel(this.level + 1, undefined, true), // Guarantee equipment
                    ...generateLootForLevel(this.level)
                ].map(item => cloneItem(item));

            case RoomType.ELITE:
                // Elite rooms guarantee equipment
                return generateLootForLevel(this.level + 1, undefined, true).map(item => cloneItem(item));

            case RoomType.COMBAT:
                // Combat rooms now have better equipment chances
                // First combat room (level 1-2) guarantees a weapon to help players get started
                const guaranteeEquip = this.level <= 2;
                return generateLootForLevel(this.level, undefined, guaranteeEquip).map(item => cloneItem(item));

            case RoomType.PUZZLE:
            case RoomType.EVENT:
                // Puzzle/Event rooms have a chance for loot
                const shouldDropLoot = isRNGInitialized()
                    ? getRNG().chance(0.5)
                    : Math.random() < 0.5;
                if (shouldDropLoot) {
                    return generateLootForLevel(this.level).map(item => cloneItem(item));
                }
                return [];

            default:
                return [];
        }
    }

    /** Rolls this room's enemies. Strength depends on the floor, not on the player. */
    async populateEnemies(difficulty: Difficulty = 'normal'): Promise<void> {
        if (!this.isHostileRoom()) return;
        const rng = isRNGInitialized() ? getRNG() : null;
        const solo = this.type !== RoomType.COMBAT;
        const maxEnemies = Math.min(3, Math.floor(this.level / 3) + 1);
        const count = solo ? 1 : rng ? rng.nextInt(1, maxEnemies) : 1 + Math.floor(Math.random() * maxEnemies);

        // Walk the rating ladder rather than adding numbers: 1/8 -> 1/4 -> 1/2 -> 1 are single steps.
        const ladder = [...new Set(FLOOR_CR)];
        const floorCR = FLOOR_CR[Math.min(this.level, FLOOR_CR.length - 1)];
        const step = ladder.indexOf(floorCR) + (this.type === RoomType.ELITE ? 1 : 0) - (count - 1) * 2;
        const cr = ladder[Math.max(0, Math.min(ladder.length - 1, step))];

        const { enemyHealth, enemyDamage } = DIFFICULTIES[difficulty];
        // Heroes gather gear, relics and levels faster than the rating ladder climbs.
        const depth = 1 + Math.max(0, this.level - 4) * DEPTH_GROWTH;
        const enemies = await MonsterAPI.getRandomMonstersByCR(cr, count);
        this.enemies = enemies.map(enemy => {
            // Published monsters vary wildly within a rating; pull health toward what the floor calls for.
            const typical = TYPICAL_HEALTH(cr);
            const base = (enemy.maxHealth + typical * 2) / 3;
            const role = this.type === RoomType.BOSS ? 1.5 : this.type === RoomType.ELITE ? 1.15 : 1;
            const health = Math.max(4, Math.round(base * role * enemyHealth * depth));
            return {
                ...enemy,
                health,
                maxHealth: health,
                defense: Math.min(enemy.defense, 12 + Math.floor(this.level / 3)),
                damageMultiplier: enemyDamage * depth,
                isBoss: this.type === RoomType.BOSS || undefined
            };
        });

        if (this.type === RoomType.ELITE && this.enemies[0]) {
            const elite = this.enemies[0];
            const names = Object.keys(AFFIXES) as EnemyAffix[];
            elite.affix = rng ? rng.choice(names) : names[Math.floor(Math.random() * names.length)];
            if (elite.affix === 'armored') elite.defense += 3;
            if (elite.affix === 'swift') elite.speed += 12;
        }
        const seen = new Map<string, number>();
        for (const enemy of this.enemies) {
            const n = (seen.get(enemy.name) ?? 0) + 1;
            seen.set(enemy.name, n);
            if (this.enemies.filter(e => e.name.replace(/ [ABC]$/, '') === enemy.name).length > 1 || n > 1) {
                enemy.name = `${enemy.name} ${'ABC'[n - 1]}`;
            }
        }
    }

    private populateInteractables(): void {
        const rng = isRNGInitialized() ? getRNG() : null;
        const chance = (p: number) => rng ? rng.chance(p) : Math.random() < p;
        const add = (type: InteractableType, level = this.level) => {
            const made = createInteractable(type, level);
            this.interactables.push(made);
            return made;
        };

        switch (this.type) {
            case RoomType.TREASURE: {
                // The hoard itself sits in the first chest.
                const hoard = add(InteractableType.CHEST);
                hoard.contents = this.reward.items;
                hoard.gold = this.reward.gold;
                if (chance(0.4)) add(InteractableType.CHEST);
                if (chance(0.5)) add(InteractableType.TRAP);
                break;
            }
            case RoomType.COMBAT:
            case RoomType.ELITE:
                if (chance(0.3)) {
                    add(InteractableType.CHEST);
                    if (chance(0.4)) add(InteractableType.TRAP);
                }
                break;
            case RoomType.BOSS:
                add(InteractableType.CHEST, this.level + 2);
                break;
            case RoomType.REST:
                add(InteractableType.ALTAR);
                break;
            case RoomType.SHOP:
                add(InteractableType.NPC);
                break;
            case RoomType.EVENT:
                add(chance(0.5) ? InteractableType.CHEST : InteractableType.ALTAR);
                break;
        }
    }

    /**
     * Interacts with an interactable object in the room by its ID.
     * 
     * @param interactableId - The ID of the interactable to interact with
     * @returns The result of the interaction, or null if not found
     */
    interactWith(interactableId: string): InteractionResult | null {
        const interactable = this.interactables.find(i => i.id === interactableId);
        if (!interactable) {
            return null;
        }
        return interact(interactable);
    }

    /**
     * Gets all interactables that haven't been used yet.
     * NPCs are always considered available (can interact multiple times).
     * 
     * @returns Array of unused interactables
     */
    getAvailableInteractables(): Interactable[] {
        return this.interactables.filter(i => !i.used || i.type === InteractableType.NPC);
    }

    /**
     * Checks if the room has any unused interactables.
     * 
     * @returns true if there are available interactables
     */
    hasAvailableInteractables(): boolean {
        return this.getAvailableInteractables().length > 0;
    }

    /**
     * Generates a flavor text description for the room.
     * Uses seeded RNG for reproducible descriptions.
     * 
     * @returns A description string based on room type and level
     */
    generateDescription(): string {
        const rng = isRNGInitialized() ? getRNG() : null;
        const pick = <T>(arr: T[]): T => {
            const idx = rng ? rng.nextInt(0, arr.length - 1) : Math.floor(Math.random() * arr.length);
            return arr[idx];
        };

        // Atmosphere modifiers based on level depth
        const depthAtmosphere = this.level <= 5
            ? pick(['dimly lit', 'musty', 'damp', 'echoing', 'shadowy'])
            : this.level <= 12
                ? pick(['ominous', 'foreboding', 'ancient', 'crumbling', 'haunted'])
                : pick(['malevolent', 'corrupted', 'suffocating', 'nightmarish', 'abyssal']);

        const descriptions: Record<RoomType, string[]> = {
            [RoomType.ENTRANCE]: [
                'Stone steps descend into the darkness below. The air grows cold as you enter the dungeon.',
                'A weathered archway marks the entrance to the depths. Ancient runes flicker faintly on the walls.',
                'The heavy iron gates creak open, revealing a passage into the unknown darkness.',
                'Torchlight barely penetrates the gloom of this ancient entryway. Your adventure begins here.',
            ],
            [RoomType.COMBAT]: [
                `A ${depthAtmosphere} chamber opens before you. Hostile eyes gleam in the darkness.`,
                `Bones crunch underfoot in this ${depthAtmosphere} room. You are not alone.`,
                `The stench of danger fills this ${depthAtmosphere} hall. Enemies lurk in the shadows.`,
                `Scratching sounds echo from the ${depthAtmosphere} corners. Prepare for battle.`,
                `This ${depthAtmosphere} room bears the marks of countless battles. Another awaits.`,
            ],
            [RoomType.ELITE]: [
                `A powerful presence dominates this ${depthAtmosphere} chamber. A formidable foe awaits.`,
                `The air crackles with dark energy in this ${depthAtmosphere} hall. A champion guards this room.`,
                `Trophies of fallen adventurers line the walls of this ${depthAtmosphere} lair. Beware.`,
                `An unnatural chill pervades this ${depthAtmosphere} sanctum. Something powerful stirs within.`,
            ],
            [RoomType.BOSS]: [
                'The final chamber looms before you. Darkness incarnate awaits your challenge.',
                'Ancient power thrums through the air. The master of this dungeon awaits.',
                'Massive pillars support a vaulted ceiling lost in shadow. Your ultimate test begins.',
                'The heart of the dungeon pulses with malevolent energy. Face your destiny.',
            ],
            [RoomType.TREASURE]: [
                `Glittering gold catches the torchlight in this ${depthAtmosphere} vault.`,
                `Chests and coffers fill this ${depthAtmosphere} chamber. Riches await the bold.`,
                `The gleam of precious metals illuminates this ${depthAtmosphere} room.`,
                `Ancient treasures lie scattered across this ${depthAtmosphere} treasury.`,
            ],
            [RoomType.REST]: [
                'A peaceful alcove offers respite from the dangers of the dungeon. A warm fire crackles.',
                'Soft moss covers the floor of this sanctuary. The air feels lighter here.',
                'An ancient shrine radiates calming energy. Rest and recover your strength.',
                'A hidden campsite provides shelter. The dungeon\'s dangers seem distant here.',
            ],
            [RoomType.SHOP]: [
                'A mysterious merchant has set up shop in this unlikely location. Wares glitter on display.',
                'Lanterns illuminate a small bazaar. A hooded figure beckons you to browse.',
                'A traveling trader offers goods in this protected alcove. Gold for gear, adventurer?',
                'Shelves of potions and equipment line the walls. A shopkeeper awaits your patronage.',
            ],
            [RoomType.EVENT]: [
                `Something unusual catches your attention in this ${depthAtmosphere} chamber.`,
                `The air shimmers with possibility in this ${depthAtmosphere} room. Fate awaits.`,
                `An otherworldly presence permeates this ${depthAtmosphere} space. Choose wisely.`,
                `Strange energies swirl in this ${depthAtmosphere} alcove. Destiny calls.`,
            ],
            [RoomType.PUZZLE]: [
                `Intricate mechanisms line the walls of this ${depthAtmosphere} chamber. A test of wit awaits.`,
                `Ancient symbols cover every surface of this ${depthAtmosphere} room. Solve the riddle.`,
                `Mysterious contraptions fill this ${depthAtmosphere} hall. Logic is your weapon here.`,
                `The room hums with arcane energy. A puzzle blocks your path forward.`,
            ],
        };

        const roomDescriptions = descriptions[this.type] || [`A ${depthAtmosphere} chamber stretches before you.`];
        return pick(roomDescriptions).replace(/\b([Aa]) (?=[aeiou])/g, '$1n ');
    }

    /** Plain copy of the room's state. Saves restore it with fromJSON. */
    toJSON() {
        return { ...this, enemies: this.enemies };
    }

    static fromJSON(data: object): Room {
        return Object.assign(Object.create(Room.prototype), data);
    }
}
