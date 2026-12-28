/**
 * @fileoverview Enemy Entity System for Dungeon Roguelike
 * 
 * This module defines the Enemy interface and MonsterAPI service for
 * fetching enemy data from the D&D 5e API. Enemies are the hostile
 * entities that players encounter in combat rooms.
 * 
 * The MonsterAPI provides:
 * - Fetching individual monsters by name
 * - Fetching monsters by challenge rating (CR)
 * - Automatic caching to reduce API calls
 * - Rate limiting to avoid 429 errors
 * - Level-appropriate monster selection for dungeon rooms
 * 
 * @see https://www.dnd5eapi.co/docs
 * @module entities/enemy
 */

import { getRNG, isRNGInitialized } from '../game/seed';

/**
 * Enemy category/type for classification.
 * Based on D&D 5e creature types.
 * @enum {string}
 */
export enum EnemyType {
    /** Alien beings from the Far Realm */
    ABERRATION = 'aberration',
    /** Natural animals and creatures */
    BEAST = 'beast',
    /** Divine beings from the Upper Planes */
    CELESTIAL = 'celestial',
    /** Magically animated objects */
    CONSTRUCT = 'construct',
    /** Powerful reptilian creatures */
    DRAGON = 'dragon',
    /** Beings from the Elemental Planes */
    ELEMENTAL = 'elemental',
    /** Magical creatures from the Feywild */
    FEY = 'fey',
    /** Evil beings from the Lower Planes */
    FIEND = 'fiend',
    /** Massive humanoid creatures */
    GIANT = 'giant',
    /** Human-like creatures */
    HUMANOID = 'humanoid',
    /** Unnatural creatures, often magical hybrids */
    MONSTROSITY = 'monstrosity',
    /** Amorphous creatures */
    OOZE = 'ooze',
    /** Animated plant creatures */
    PLANT = 'plant',
    /** Creatures animated by dark magic */
    UNDEAD = 'undead'
}

/**
 * Represents an enemy entity with combat statistics.
 * @interface
 */
/**
 * Enemy ability scores (D&D-style).
 * Used for saving throws and ability checks.
 */
export interface EnemyAbilityScores {
    strength: number;
    dexterity: number;
    constitution: number;
    intelligence: number;
    wisdom: number;
    charisma: number;
}

/**
 * Represents an enemy entity in combat.
 * @interface
 */
export interface Enemy {
    /** Unique identifier for the enemy instance */
    id: string;
    /** Display name of the enemy */
    name: string;
    /** Current health points */
    health: number;
    /** Maximum health points */
    maxHealth: number;
    /** Base attack power value (attack bonus) */
    attackPower: number;
    /** Defense/armor class value */
    defense: number;
    /** Experience points awarded upon defeat */
    experience: number;
    /** Challenge rating indicating difficulty (D&D CR scale) */
    challengeRating: number;
    /** Enemy classification type */
    type: EnemyType;
    /** Initiative/speed modifier for turn order */
    speed: number;
    /** URL to the monster's image (from D&D 5e API) */
    imageUrl?: string;
    /** Enemy ability scores for saving throws */
    abilityScores?: EnemyAbilityScores;
    /** Proficiency bonus (derived from CR in D&D) */
    proficiencyBonus?: number;
    /** Elite trait, if any */
    affix?: EnemyAffix;
    /** Final boss: enrages at half health and shrugs off repeated stuns */
    isBoss?: boolean;
    enraged?: boolean;
    /** Multiplies all damage dealt (difficulty, enrage) */
    damageMultiplier?: number;
    /** What this enemy will do on its next turn. Always visible to the player. */
    intent?: EnemyIntent;
}

/** A telegraphed enemy action. */
export interface EnemyIntent {
    kind: 'attack' | 'heavy' | 'afflict' | 'guard';
    name: string;
    /** Damage multiplier relative to a plain attack */
    power: number;
    /** Status inflicted if the attack lands (see StatusEffectType) */
    effect?: string;
    duration?: number;
}

/** Traits that make an elite fight differently. */
export type EnemyAffix = 'armored' | 'vampiric' | 'thorned' | 'swift' | 'venomous' | 'regenerating';

export const AFFIXES: Record<EnemyAffix, { name: string; description: string }> = {
    armored: { name: 'Armored', description: '+3 armor class.' },
    vampiric: { name: 'Vampiric', description: 'Heals for half the damage it deals.' },
    thorned: { name: 'Thorned', description: 'Weapon hits against it cost you 2 health plus 1 per 4 levels.' },
    swift: { name: 'Swift', description: 'Acts before you and dodges one attack in ten.' },
    venomous: { name: 'Venomous', description: 'Its plain attacks also poison.' },
    regenerating: { name: 'Regenerating', description: 'Heals 4% of its health each turn.' },
};

type Move = Omit<EnemyIntent, 'kind'>;

/** The signature move of each creature type. */
export const SIGNATURE_MOVES: Record<EnemyType, Move> = {
    [EnemyType.ABERRATION]: { name: 'Mind lash', power: 0.7, effect: 'weaken', duration: 2 },
    [EnemyType.BEAST]: { name: 'Rending bite', power: 0.8, effect: 'bleed', duration: 3 },
    [EnemyType.CELESTIAL]: { name: 'Searing light', power: 0.8, effect: 'burn', duration: 2 },
    [EnemyType.CONSTRUCT]: { name: 'Crushing grip', power: 0.8, effect: 'slow', duration: 2 },
    [EnemyType.DRAGON]: { name: 'Fire breath', power: 1.1, effect: 'burn', duration: 3 },
    [EnemyType.ELEMENTAL]: { name: 'Elemental surge', power: 0.8, effect: 'burn', duration: 2 },
    [EnemyType.FEY]: { name: 'Bewitch', power: 0.4, effect: 'weaken', duration: 3 },
    [EnemyType.FIEND]: { name: 'Hellfire', power: 0.8, effect: 'burn', duration: 3 },
    [EnemyType.GIANT]: { name: 'Ground slam', power: 0.9, effect: 'knockdown', duration: 1 },
    [EnemyType.HUMANOID]: { name: 'Dirty trick', power: 0.6, effect: 'vulnerable', duration: 2 },
    [EnemyType.MONSTROSITY]: { name: 'Venom sting', power: 0.7, effect: 'poison', duration: 3 },
    [EnemyType.OOZE]: { name: 'Acid splash', power: 0.7, effect: 'vulnerable', duration: 3 },
    [EnemyType.PLANT]: { name: 'Grasping roots', power: 0.6, effect: 'slow', duration: 3 },
    [EnemyType.UNDEAD]: { name: 'Grave chill', power: 0.7, effect: 'weaken', duration: 2 },
};

/**
 * Response structure from the D&D 5e API for armor class.
 * @interface
 * @private
 */
interface APIArmorClass {
    type: string;
    value: number;
}

/**
 * Response structure from the D&D 5e API for monsters.
 * @interface
 * @private
 */
interface MonsterAPIResponse {
    index: string;
    name: string;
    hit_points: number;
    armor_class: APIArmorClass[];
    challenge_rating: number;
    xp: number;
    type: string;
    speed: {
        walk?: string;
        fly?: string;
        swim?: string;
    };
    actions?: Array<{
        name: string;
        attack_bonus?: number;
    }>;
    /** Path to monster image (relative to API base) */
    image?: string;
    /** Ability scores from D&D 5e API */
    strength?: number;
    dexterity?: number;
    constitution?: number;
    intelligence?: number;
    wisdom?: number;
    charisma?: number;
    /** Proficiency bonus from D&D 5e API */
    proficiency_bonus?: number;
}

/**
 * Response structure for monster list queries.
 * @interface
 * @private
 */
interface MonsterListResponse {
    count: number;
    results: Array<{
        index: string;
        name: string;
        url: string;
    }>;
}

/**
 * Error thrown when monster API operations fail.
 * Includes additional context about the failure.
 */
export class MonsterAPIError extends Error {
    /**
     * Creates a new Error.
     * 
     * @param message - Error description
     * @param statusCode - HTTP status code (if applicable)
     * @param monsterName - Name of the monster that failed (if applicable)
     */
    constructor(
        message: string,
        public readonly statusCode?: number,
        public readonly monsterName?: string
    ) {
        super(message);
        this.name = 'MonsterAPIError';
    }
}

const API_TIMEOUT_MS = 4000;

/** D&D speeds are in feet per round; players roll around 10-20, so scale to match. */
export function toInitiative(feet: number): number {
    return Math.round(feet / 3);
}

/**
 * Fetches monsters from the D&D 5e API, with an in-memory cache.
 * Falls back to the bundled monsters if the network is unavailable.
 *
 * @see https://www.dnd5eapi.co/docs
 */
export class MonsterAPI {
    /** Base URL for the D&D 5e API monsters endpoint */
    private static readonly BASE_URL = 'https://www.dnd5eapi.co/api/2014/monsters';
    
    
    /** In-memory cache for monster data (keyed by monster index) */
    private static monsterCache: Map<string, Enemy> = new Map();
    
    
    /** In-memory cache for monster name lists by CR (lightweight, just indexes) */
    private static crNameListCache: Map<number, string[]> = new Map();

    /**
     * Fetches a monster by its index/name from the D&D 5e API.
     * Uses cache to avoid redundant API calls.
     * 
     * @param name - The monster's index name (e.g., 'goblin', 'adult-red-dragon')
     * @returns A promise that resolves to an Enemy object
     * @throws {MonsterAPIError} If the fetch fails or the monster is not found
     * 
     * @example
     * ```typescript
     * const dragon = await MonsterAPI.getMonsterByName('adult-red-dragon');
     * console.log(dragon.health, dragon.attackPower);
     * ```
     */
    static async getMonsterByName(name: string): Promise<Enemy> {
        const normalizedName = name.toLowerCase().replace(/\s+/g, '-');
        
        // Check cache first
        const cached = this.monsterCache.get(normalizedName);
        if (cached) {
            return cached;
        }
        
        let response: Response;
        try {
            response = await fetch(`${this.BASE_URL}/${normalizedName}`, { signal: AbortSignal.timeout(API_TIMEOUT_MS) });
        } catch (error) {
            throw new MonsterAPIError(
                `Network error fetching monster: ${error instanceof Error ? error.message : 'Unknown error'}`,
                undefined,
                name
            );
        }

        if (!response.ok) {
            throw new MonsterAPIError(
                `Monster '${name}' not found or API error`,
                response.status,
                name
            );
        }

        let data: MonsterAPIResponse;
        try {
            data = await response.json() as MonsterAPIResponse;
        } catch {
            throw new MonsterAPIError(
                'Failed to parse API response',
                response.status,
                name
            );
        }

        const enemy = this.mapToEnemy(data);
        
        // Store in cache
        this.monsterCache.set(normalizedName, enemy);
        
        return enemy;
    }

    /** Base URL for the D&D 5e API (for constructing image URLs) */
    private static readonly API_BASE = 'https://www.dnd5eapi.co';

    /**
     * Maps the D&D 5e API response to our Enemy interface.
     * 
     * @param data - The raw API response
     * @returns A properly structured Enemy object
     * @private
     */
    private static mapToEnemy(data: MonsterAPIResponse): Enemy {
        // Extract the first armor class value (most monsters have one)
        const defense = data.armor_class?.[0]?.value ?? 10;

        // Extract attack bonus from first action with an attack, or default to 0
        // Some API creatures list no attack roll; give them one that fits their rating.
        const attackPower = data.actions?.find(a => a.attack_bonus !== undefined)?.attack_bonus
            ?? 3 + Math.floor((data.challenge_rating ?? 0) / 2);

        // Parse speed from walk speed string (e.g., "30 ft." -> 30)
        const speedString = data.speed?.walk ?? '30 ft.';
        const speed = parseInt(speedString, 10) || 30;

        // Map API type string to our EnemyType enum
        const type = this.mapEnemyType(data.type);

        // Construct full image URL if image path is provided
        const imageUrl = data.image ? `${this.API_BASE}${data.image}` : undefined;

        // Extract ability scores if available from API
        const abilityScores: EnemyAbilityScores | undefined = 
            (data.strength !== undefined) ? {
                strength: data.strength ?? 10,
                dexterity: data.dexterity ?? 10,
                constitution: data.constitution ?? 10,
                intelligence: data.intelligence ?? 10,
                wisdom: data.wisdom ?? 10,
                charisma: data.charisma ?? 10
            } : undefined;

        return {
            id: data.index,
            name: data.name.replace(/, .* Form$/, ''), // "Vampire, Bat Form" is just a vampire here
            health: data.hit_points,
            maxHealth: data.hit_points,
            attackPower,
            defense,
            experience: data.xp ?? 0,
            challengeRating: data.challenge_rating ?? 0,
            type,
            speed: toInitiative(speed),
            imageUrl,
            abilityScores,
            proficiencyBonus: data.proficiency_bonus
        };
    }

    /**
     * Maps a D&D 5e API type string to our EnemyType enum.
     * 
     * @param apiType - The type string from the API
     * @returns The corresponding EnemyType enum value
     * @private
     */
    private static mapEnemyType(apiType: string): EnemyType {
        const typeMap: Record<string, EnemyType> = {
            'aberration': EnemyType.ABERRATION,
            'beast': EnemyType.BEAST,
            'celestial': EnemyType.CELESTIAL,
            'construct': EnemyType.CONSTRUCT,
            'dragon': EnemyType.DRAGON,
            'elemental': EnemyType.ELEMENTAL,
            'fey': EnemyType.FEY,
            'fiend': EnemyType.FIEND,
            'giant': EnemyType.GIANT,
            'humanoid': EnemyType.HUMANOID,
            'monstrosity': EnemyType.MONSTROSITY,
            'ooze': EnemyType.OOZE,
            'plant': EnemyType.PLANT,
            'undead': EnemyType.UNDEAD
        };

        return typeMap[apiType.toLowerCase()] ?? EnemyType.MONSTROSITY;
    }

    private static async getMonsterNamesByCR(cr: number): Promise<string[]> {
        const cached = this.crNameListCache.get(cr);
        if (cached) return cached;
        const response = await fetch(`${this.BASE_URL}?challenge_rating=${cr}`, { signal: AbortSignal.timeout(API_TIMEOUT_MS) });
        if (!response.ok) throw new MonsterAPIError(`Failed to fetch monsters with CR ${cr}`, response.status);
        const data = await response.json() as MonsterListResponse;
        const names = data.results.map(m => m.index);
        this.crNameListCache.set(cr, names);
        return names;
    }

    /** Skip the network and use the bundled monsters (daily runs and tests). */
    static localOnly = false;
    /** Set after a failed request, so an offline player waits for one timeout, not one per room. */
    private static offline = false;

    /** Picks `count` random monsters of a challenge rating, each with its own id. */
    static async getRandomMonstersByCR(cr: number, count: number = 1): Promise<Enemy[]> {
        if (!this.localOnly && !this.offline) {
            try {
                const names = await this.getMonsterNamesByCR(cr);
                if (names.length > 0) {
                    const picks = Array.from({ length: count }, () => isRNGInitialized()
                        ? getRNG().choice(names)
                        : names[Math.floor(Math.random() * names.length)]);
                    const enemies = await Promise.all(picks.map(name => this.getMonsterByName(name)));
                    return enemies.map(enemy => ({ ...enemy, id: `${enemy.id}-${crypto.randomUUID().slice(0, 8)}` }));
                }
            } catch (error) {
                console.warn('Monster API unavailable, using bundled monsters for the rest of the session:', error);
                this.offline = true;
            }
        }
        // Dynamic because monsterDatabase imports EnemyType from this file.
        const { getRandomLocalMonsters } = await import('./monsterDatabase');
        return getRandomLocalMonsters(cr, count, isRNGInitialized() ? getRNG() : undefined);
    }
}
