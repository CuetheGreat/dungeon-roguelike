/**
 * @fileoverview Shared Game Constants
 * 
 * Central location for game-wide constants to avoid duplication
 * and ensure consistency across modules.
 * 
 * @module game/constants
 */

/**
 * Experience required to reach each level.
 * Index corresponds to level (XP_PER_LEVEL[1] = XP needed for level 2).
 * @const
 */
export const XP_PER_LEVEL: readonly number[] = [
    0,      // Level 1
    100,    // Level 2
    300,    // Level 3
    600,    // Level 4
    1000,   // Level 5
    1500,   // Level 6
    2100,   // Level 7
    2800,   // Level 8
    3600,   // Level 9
    4500,   // Level 10
    5500,   // Level 11
    6600,   // Level 12
    7800,   // Level 13
    9100,   // Level 14
    10500,  // Level 15
    12000,  // Level 16
    13600,  // Level 17
    15300,  // Level 18
    17100,  // Level 19
    19000   // Level 20
] as const;

/**
 * Maximum player level.
 * @const
 */
export const MAX_LEVEL = 20;

/**
 * Gets the XP required to reach the next level.
 * 
 * @param currentLevel - The player's current level (1-20)
 * @returns XP needed for next level, or 0 if at max level
 */
export function getXPForNextLevel(currentLevel: number): number {
    if (currentLevel >= MAX_LEVEL) return XP_PER_LEVEL[MAX_LEVEL - 1];
    return XP_PER_LEVEL[currentLevel];
}

/**
 * Gets the XP progress percentage toward next level.
 * 
 * @param currentLevel - The player's current level
 * @param currentXP - The player's current total XP
 * @returns Progress percentage (0-100)
 */
export function getXPProgress(currentLevel: number, currentXP: number): number {
    if (currentLevel >= MAX_LEVEL) return 100;
    const currentLevelXP = currentLevel > 1 ? XP_PER_LEVEL[currentLevel - 1] : 0;
    const nextLevelXP = XP_PER_LEVEL[currentLevel];
    const progress = currentXP - currentLevelXP;
    const needed = nextLevelXP - currentLevelXP;
    return Math.min(100, (progress / needed) * 100);
}

/** The boss floor. */
export const TOTAL_FLOORS = 20;

export type Difficulty = 'story' | 'normal' | 'nightmare';

export const DIFFICULTIES: Record<Difficulty, {
    name: string; description: string; enemyHealth: number; enemyDamage: number; score: number;
}> = {
    story: { name: 'Story', description: 'Enemies have less health and hit softly.', enemyHealth: 0.75, enemyDamage: 0.65, score: 0.5 },
    normal: { name: 'Normal', description: 'Plan your route or die trying.', enemyHealth: 1, enemyDamage: 1, score: 1 },
    nightmare: { name: 'Nightmare', description: 'Tougher enemies that hit much harder.', enemyHealth: 1.2, enemyDamage: 1.3, score: 2 },
};

/**
 * Challenge rating of a lone enemy on each floor (index = floor).
 * Groups drop one step per extra enemy, elites climb two. Tuned with tests/game/simulation.test.ts.
 */
export const FLOOR_CR: readonly number[] = [
    0, 0, 0.125, 0.25, 0.25, 0.5, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 7, 8, 9, 13
];
