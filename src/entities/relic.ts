/**
 * @fileoverview Relic System for Dungeon Roguelike
 * 
 * Relics are powerful permanent rewards obtained from successfully disarming traps.
 * They can grant:
 * - New abilities/spells
 * - Permanent stat bonuses
 * - Passive effects
 * - Special combat modifiers
 * 
 * @module entities/relic
 */

import { Ability } from './player';
import { StatBonus, DamageType } from './item';
import { getRNG, isRNGInitialized } from '../game/seed';

/**
 * Types of relics that can be obtained.
 * @enum {string}
 */
export enum RelicType {
    /** Grants a new usable ability */
    ABILITY = 'ability',
    /** Provides permanent stat bonuses */
    STAT_BOOST = 'stat_boost',
    /** Grants a passive effect that triggers automatically */
    PASSIVE = 'passive',
    /** Modifies combat mechanics */
    COMBAT_MODIFIER = 'combat_modifier'
}

/**
 * Rarity levels for relics.
 * @enum {string}
 */
export enum RelicRarity {
    /** Common relics with minor bonuses */
    COMMON = 'common',
    /** Uncommon relics with moderate effects */
    UNCOMMON = 'uncommon',
    /** Rare relics with significant powers */
    RARE = 'rare',
    /** Legendary relics with game-changing abilities */
    LEGENDARY = 'legendary'
}

/**
 * Passive effect types that relics can grant.
 * @enum {string}
 */
export enum PassiveEffectType {
    /** Regenerate health each turn */
    HEALTH_REGEN = 'health_regen',
    /** Regenerate mana each turn */
    MANA_REGEN = 'mana_regen',
    /** Chance to reflect damage */
    DAMAGE_REFLECT = 'damage_reflect',
    /** Chance to dodge attacks */
    EVASION = 'evasion',
    /** Lifesteal on attacks */
    LIFESTEAL = 'lifesteal',
    /** Extra gold from enemies */
    GOLD_BONUS = 'gold_bonus',
    /** Extra experience from enemies */
    XP_BONUS = 'xp_bonus',
    /** Resistance to status effects */
    STATUS_RESISTANCE = 'status_resistance',
    /** Chance to act twice */
    DOUBLE_STRIKE = 'double_strike',
    /** Thorns damage when hit */
    THORNS = 'thorns'
}

/**
 * Combat modifier types.
 * @enum {string}
 */
export enum CombatModifierType {
    /** Bonus damage against certain enemy types */
    SLAYER = 'slayer',
    /** Reduced damage from certain sources */
    RESISTANCE = 'resistance',
    /** Bonus to initiative/speed */
    INITIATIVE_BONUS = 'initiative_bonus',
    /** Ignore portion of enemy defense */
    ARMOR_PIERCE = 'armor_pierce',
    /** Bonus damage on critical hits */
    CRIT_DAMAGE = 'crit_damage',
    /** Bonus critical hit chance */
    CRIT_CHANCE = 'crit_chance'
}

/**
 * Passive effect configuration.
 * @interface
 */
export interface PassiveEffect {
    /** Type of passive effect */
    type: PassiveEffectType;
    /** Value/magnitude of the effect */
    value: number;
}

/**
 * Combat modifier configuration.
 * @interface
 */
export interface CombatModifier {
    /** Type of combat modifier */
    type: CombatModifierType;
    /** Value/magnitude of the modifier */
    value: number;
    /** Target type (for slayer/resistance) */
    targetType?: string;
}

/**
 * Represents a relic that can be collected by the player.
 * @interface
 */
export interface Relic {
    /** Unique identifier */
    id: string;
    /** Display name */
    name: string;
    /** Flavor description */
    description: string;
    /** Type of relic */
    type: RelicType;
    /** Rarity level */
    rarity: RelicRarity;
    /** Ability granted (for ABILITY type) */
    grantedAbility?: Ability;
    /** Stat bonuses (for STAT_BOOST type) */
    statBonus?: StatBonus;
    /** Passive effect (for PASSIVE type) */
    passiveEffect?: PassiveEffect;
    /** Combat modifier (for COMBAT_MODIFIER type) */
    combatModifier?: CombatModifier;
    /** Icon/image identifier */
    icon?: string;
}

// =============================================================================
// RELIC DATABASE
// =============================================================================

/**
 * All available relics in the game.
 * @const
 */
export const RELIC_DATABASE: Relic[] = [
    // =========================================================================
    // ABILITY RELICS - Grant new spells/abilities
    // =========================================================================
    {
        id: 'relic_shadow_step',
        name: 'Shadow Step Amulet',
        description: 'Grants Shadow Step, a 200% weapon strike.',
        type: RelicType.ABILITY,
        rarity: RelicRarity.RARE,
        grantedAbility: {
            id: 'shadow_step',
            name: 'Shadow Step',
            description: 'Step behind an enemy and strike for 200% weapon damage.',
            manaCost: 15,
            cooldown: 4,
            currentCooldown: 0,
            abilityType: 'physical',
            targetType: 'enemy',
            damage: 2,
            damageCalc: 'multiplier',
            source: 'Shadow Step Amulet'
        }
    },
    {
        id: 'relic_healing_light',
        name: 'Sunstone Pendant',
        description: 'Grants Healing Light, which restores 35% of max health.',
        type: RelicType.ABILITY,
        rarity: RelicRarity.UNCOMMON,
        grantedAbility: {
            id: 'healing_light',
            name: 'Healing Light',
            description: 'Restore 35% of max health.',
            manaCost: 20,
            cooldown: 3,
            currentCooldown: 0,
            abilityType: 'status_buff',
            targetType: 'self',
            healing: 35,
            healingCalc: 'percent_max_hp',
            source: 'Sunstone Pendant'
        }
    },
    {
        id: 'relic_frost_nova',
        name: 'Frozen Heart Crystal',
        description: 'Grants Frost Nova, which hurts and slows every enemy.',
        type: RelicType.ABILITY,
        rarity: RelicRarity.RARE,
        grantedAbility: {
            id: 'frost_nova',
            name: 'Frost Nova',
            description: '2d8 cold damage to all enemies and slows them for 2 turns (CON save).',
            manaCost: 25,
            cooldown: 5,
            currentCooldown: 0,
            abilityType: 'spell',
            targetType: 'all_enemies',
            spellDamageDice: '2d8',
            statusEffect: { type: 'slow', duration: 2 },
            saveType: 'constitution',
            source: 'Frozen Heart Crystal'
        }
    },
    {
        id: 'relic_chain_lightning',
        name: 'Stormcaller\'s Shard',
        description: 'Grants Chain Lightning, heavy damage to every enemy.',
        type: RelicType.ABILITY,
        rarity: RelicRarity.LEGENDARY,
        grantedAbility: {
            id: 'chain_lightning',
            name: 'Chain Lightning',
            description: '3d8 lightning damage to all enemies.',
            manaCost: 30,
            cooldown: 4,
            currentCooldown: 0,
            abilityType: 'spell',
            targetType: 'all_enemies',
            spellDamageDice: '3d8',
            source: 'Stormcaller\'s Shard'
        }
    },
    {
        id: 'relic_life_drain',
        name: 'Vampire\'s Fang',
        description: 'Grants Life Drain, which heals you for half the damage it deals.',
        type: RelicType.ABILITY,
        rarity: RelicRarity.RARE,
        grantedAbility: {
            id: 'life_drain',
            name: 'Life Drain',
            description: '2d8 damage, healing you for half of it.',
            manaCost: 18,
            cooldown: 3,
            currentCooldown: 0,
            abilityType: 'spell',
            targetType: 'enemy',
            spellDamageDice: '2d8',
            lifestealPercent: 50,
            source: 'Vampire\'s Fang'
        }
    },
    {
        id: 'relic_berserk',
        name: 'Berserker\'s Totem',
        description: 'Grants Berserk: health now, 40% more damage for 3 turns.',
        type: RelicType.ABILITY,
        rarity: RelicRarity.UNCOMMON,
        grantedAbility: {
            id: 'berserk',
            name: 'Berserk',
            description: 'Give up 10% of current health to deal 40% more damage for 3 turns.',
            manaCost: 15,
            cooldown: 6,
            currentCooldown: 0,
            abilityType: 'status_buff',
            targetType: 'self',
            selfBuff: { type: 'strengthen', duration: 3, value: 40 },
            resourceCost: { type: 'health', percent: 10 },
            source: 'Berserker\'s Totem'
        }
    },
    {
        id: 'relic_stone_skin',
        name: 'Earth Guardian\'s Core',
        description: 'Grants Stone Skin: 60% less damage for 2 turns.',
        type: RelicType.ABILITY,
        rarity: RelicRarity.LEGENDARY,
        grantedAbility: {
            id: 'stone_skin',
            name: 'Stone Skin',
            description: 'Take 60% less damage for 2 turns.',
            manaCost: 25,
            cooldown: 8,
            currentCooldown: 0,
            abilityType: 'status_buff',
            targetType: 'self',
            selfBuff: { type: 'fortify', duration: 2, value: 60 },
            source: 'Earth Guardian\'s Core'
        }
    },
    {
        id: 'relic_poison_cloud',
        name: 'Plague Doctor\'s Vial',
        description: 'Grants Poison Cloud, which poisons every enemy.',
        type: RelicType.ABILITY,
        rarity: RelicRarity.UNCOMMON,
        grantedAbility: {
            id: 'poison_cloud',
            name: 'Poison Cloud',
            description: '1d6 damage to all enemies and poisons them for 3 turns (CON save).',
            manaCost: 20,
            cooldown: 4,
            currentCooldown: 0,
            abilityType: 'spell',
            targetType: 'all_enemies',
            spellDamageDice: '1d6',
            statusEffect: { type: 'poison', duration: 3 },
            saveType: 'constitution',
            source: 'Plague Doctor\'s Vial'
        }
    },

    // =========================================================================
    // STAT BOOST RELICS - Permanent stat increases
    // =========================================================================
    {
        id: 'relic_warriors_heart',
        name: 'Warrior\'s Heart',
        description: '+25 max health.',
        type: RelicType.STAT_BOOST,
        rarity: RelicRarity.RARE,
        statBonus: {
            maxHealth: 25
        }
    },
    {
        id: 'relic_mages_focus',
        name: 'Mage\'s Focus',
        description: '+20 max mana.',
        type: RelicType.STAT_BOOST,
        rarity: RelicRarity.RARE,
        statBonus: {
            maxMana: 20
        }
    },
    {
        id: 'relic_iron_will',
        name: 'Iron Will Medallion',
        description: '+2 armor class.',
        type: RelicType.STAT_BOOST,
        rarity: RelicRarity.UNCOMMON,
        statBonus: {
            defense: 2
        }
    },
    {
        id: 'relic_strength_band',
        name: 'Band of Strength',
        description: '+3 attack.',
        type: RelicType.STAT_BOOST,
        rarity: RelicRarity.UNCOMMON,
        statBonus: {
            attack: 3
        }
    },
    {
        id: 'relic_swift_boots_essence',
        name: 'Essence of Swiftness',
        description: '+3 speed.',
        type: RelicType.STAT_BOOST,
        rarity: RelicRarity.UNCOMMON,
        statBonus: {
            speed: 3
        }
    },
    {
        id: 'relic_lucky_coin',
        name: 'Lucky Coin',
        description: '+5% critical chance.',
        type: RelicType.STAT_BOOST,
        rarity: RelicRarity.COMMON,
        statBonus: {
            critChance: 5
        }
    },
    {
        id: 'relic_titans_blessing',
        name: 'Titan\'s Blessing',
        description: '+3 attack, +2 armor class, +15 max health, +2 speed.',
        type: RelicType.STAT_BOOST,
        rarity: RelicRarity.LEGENDARY,
        statBonus: {
            attack: 3,
            defense: 2,
            maxHealth: 15,
            speed: 2
        }
    },
    {
        id: 'relic_assassins_mark',
        name: 'Assassin\'s Mark',
        description: '+10% critical chance and +25% critical damage.',
        type: RelicType.STAT_BOOST,
        rarity: RelicRarity.RARE,
        statBonus: {
            critChance: 10,
            critMultiplier: 0.25
        }
    },

    // =========================================================================
    // PASSIVE RELICS - Automatic effects
    // =========================================================================
    {
        id: 'relic_regeneration_ring',
        name: 'Ring of Regeneration',
        description: 'Heal 3 health at the start of each of your turns.',
        type: RelicType.PASSIVE,
        rarity: RelicRarity.UNCOMMON,
        passiveEffect: {
            type: PassiveEffectType.HEALTH_REGEN,
            value: 3
        }
    },
    {
        id: 'relic_mana_spring',
        name: 'Mana Spring Charm',
        description: 'Recover 5 mana at the start of each of your turns.',
        type: RelicType.PASSIVE,
        rarity: RelicRarity.UNCOMMON,
        passiveEffect: {
            type: PassiveEffectType.MANA_REGEN,
            value: 5
        }
    },
    {
        id: 'relic_mirror_shield',
        name: 'Mirror Shield Fragment',
        description: 'Attackers take 20% of the damage they deal to you.',
        type: RelicType.PASSIVE,
        rarity: RelicRarity.RARE,
        passiveEffect: {
            type: PassiveEffectType.DAMAGE_REFLECT,
            value: 20
        }
    },
    {
        id: 'relic_shadow_cloak',
        name: 'Shadow Cloak Essence',
        description: '10% chance to dodge any attack.',
        type: RelicType.PASSIVE,
        rarity: RelicRarity.RARE,
        passiveEffect: {
            type: PassiveEffectType.EVASION,
            value: 10
        }
    },
    {
        id: 'relic_vampiric_essence',
        name: 'Vampiric Essence',
        description: 'Heal for 10% of the damage you deal.',
        type: RelicType.PASSIVE,
        rarity: RelicRarity.RARE,
        passiveEffect: {
            type: PassiveEffectType.LIFESTEAL,
            value: 10
        }
    },
    {
        id: 'relic_gold_magnet',
        name: 'Gold Magnet',
        description: '25% more gold from fights.',
        type: RelicType.PASSIVE,
        rarity: RelicRarity.COMMON,
        passiveEffect: {
            type: PassiveEffectType.GOLD_BONUS,
            value: 25
        }
    },
    {
        id: 'relic_wisdom_stone',
        name: 'Stone of Wisdom',
        description: '15% more experience.',
        type: RelicType.PASSIVE,
        rarity: RelicRarity.COMMON,
        passiveEffect: {
            type: PassiveEffectType.XP_BONUS,
            value: 15
        }
    },
    {
        id: 'relic_thorns_aura',
        name: 'Thorns Aura Crystal',
        description: 'Attackers take 5 damage whenever they hit you.',
        type: RelicType.PASSIVE,
        rarity: RelicRarity.UNCOMMON,
        passiveEffect: {
            type: PassiveEffectType.THORNS,
            value: 5
        }
    },
    {
        id: 'relic_double_strike',
        name: 'Echo Strike Gem',
        description: '15% chance for a basic attack to strike twice.',
        type: RelicType.PASSIVE,
        rarity: RelicRarity.LEGENDARY,
        passiveEffect: {
            type: PassiveEffectType.DOUBLE_STRIKE,
            value: 15
        }
    },
    {
        id: 'relic_status_ward',
        name: 'Ward of Purity',
        description: '30% chance to shrug off any harmful effect.',
        type: RelicType.PASSIVE,
        rarity: RelicRarity.UNCOMMON,
        passiveEffect: {
            type: PassiveEffectType.STATUS_RESISTANCE,
            value: 30
        }
    },

    // =========================================================================
    // COMBAT MODIFIER RELICS - Change combat mechanics
    // =========================================================================
    {
        id: 'relic_undead_slayer',
        name: 'Undead Slayer\'s Badge',
        description: '25% more damage to undead.',
        type: RelicType.COMBAT_MODIFIER,
        rarity: RelicRarity.UNCOMMON,
        combatModifier: {
            type: CombatModifierType.SLAYER,
            value: 25,
            targetType: 'undead'
        }
    },
    {
        id: 'relic_beast_hunter',
        name: 'Beast Hunter\'s Trophy',
        description: '25% more damage to beasts.',
        type: RelicType.COMBAT_MODIFIER,
        rarity: RelicRarity.UNCOMMON,
        combatModifier: {
            type: CombatModifierType.SLAYER,
            value: 25,
            targetType: 'beast'
        }
    },
    {
        id: 'relic_dragon_scale',
        name: 'Dragon Scale',
        description: 'Burning hurts you half as much.',
        type: RelicType.COMBAT_MODIFIER,
        rarity: RelicRarity.RARE,
        combatModifier: {
            type: CombatModifierType.RESISTANCE,
            value: 50,
            targetType: 'fire'
        }
    },
    {
        id: 'relic_armor_piercer',
        name: 'Armor Piercing Rune',
        description: 'Your weapon ignores 3 points of enemy armor.',
        type: RelicType.COMBAT_MODIFIER,
        rarity: RelicRarity.RARE,
        combatModifier: {
            type: CombatModifierType.ARMOR_PIERCE,
            value: 3
        }
    },
    {
        id: 'relic_quick_reflexes',
        name: 'Reflex Enhancer',
        description: '+5 speed, so you usually act first.',
        type: RelicType.COMBAT_MODIFIER,
        rarity: RelicRarity.COMMON,
        combatModifier: {
            type: CombatModifierType.INITIATIVE_BONUS,
            value: 5
        }
    },
    {
        id: 'relic_brutal_strikes',
        name: 'Brutal Strike Sigil',
        description: '+50% critical damage.',
        type: RelicType.COMBAT_MODIFIER,
        rarity: RelicRarity.RARE,
        combatModifier: {
            type: CombatModifierType.CRIT_DAMAGE,
            value: 50
        }
    },
    {
        id: 'relic_precision_lens',
        name: 'Precision Lens',
        description: '+8% critical chance.',
        type: RelicType.COMBAT_MODIFIER,
        rarity: RelicRarity.UNCOMMON,
        combatModifier: {
            type: CombatModifierType.CRIT_CHANCE,
            value: 8
        }
    }
];

// =============================================================================
// RELIC GENERATION FUNCTIONS
// =============================================================================

/**
 * Gets relics filtered by rarity.
 * 
 * @param rarity - The rarity to filter by
 * @returns Array of relics with the specified rarity
 */
export function getRelicsByRarity(rarity: RelicRarity): Relic[] {
    return RELIC_DATABASE.filter(r => r.rarity === rarity);
}

/**
 * Gets relics filtered by type.
 * 
 * @param type - The type to filter by
 * @returns Array of relics with the specified type
 */
export function getRelicsByType(type: RelicType): Relic[] {
    return RELIC_DATABASE.filter(r => r.type === type);
}

/**
 * Gets a relic by its ID.
 * 
 * @param id - The relic ID to find
 * @returns The relic or undefined if not found
 */
export function getRelicById(id: string): Relic | undefined {
    return RELIC_DATABASE.find(r => r.id === id);
}

/**
 * Generates a random relic appropriate for the given dungeon level.
 * Higher levels have better chances for rare relics.
 * 
 * @param level - The dungeon level (affects rarity chances)
 * @param excludeIds - Array of relic IDs to exclude (already owned)
 * @returns A random relic appropriate for the level
 */
export function generateRandomRelic(level: number, excludeIds: string[] = []): Relic {
    const rng = isRNGInitialized() ? getRNG() : null;
    
    // Determine rarity based on level
    const roll = rng ? rng.nextFloat() : Math.random();
    let rarity: RelicRarity;
    
    // Rarity chances scale with level
    const legendaryChance = Math.min(0.05 + (level * 0.01), 0.15); // 5% at L1, up to 15% at L10+
    const rareChance = Math.min(0.15 + (level * 0.02), 0.35);      // 15% at L1, up to 35% at L10+
    const uncommonChance = Math.min(0.35 + (level * 0.02), 0.50);  // 35% at L1, up to 50% at L8+
    
    if (roll < legendaryChance) {
        rarity = RelicRarity.LEGENDARY;
    } else if (roll < legendaryChance + rareChance) {
        rarity = RelicRarity.RARE;
    } else if (roll < legendaryChance + rareChance + uncommonChance) {
        rarity = RelicRarity.UNCOMMON;
    } else {
        rarity = RelicRarity.COMMON;
    }
    
    // Get available relics of this rarity (excluding already owned)
    let availableRelics = getRelicsByRarity(rarity).filter(r => !excludeIds.includes(r.id));
    
    // If no relics available at this rarity, try lower rarities
    if (availableRelics.length === 0) {
        const rarityOrder = [RelicRarity.LEGENDARY, RelicRarity.RARE, RelicRarity.UNCOMMON, RelicRarity.COMMON];
        for (const fallbackRarity of rarityOrder) {
            availableRelics = getRelicsByRarity(fallbackRarity).filter(r => !excludeIds.includes(r.id));
            if (availableRelics.length > 0) break;
        }
    }
    
    // If still no relics (player has all of them), return a random one anyway
    if (availableRelics.length === 0) {
        availableRelics = RELIC_DATABASE;
    }
    
    // Select a random relic
    const index = rng 
        ? rng.nextInt(0, availableRelics.length - 1)
        : Math.floor(Math.random() * availableRelics.length);
    
    return availableRelics[index];
}

/**
 * Generates a relic specifically for trap disarm rewards.
 * Trap type and difficulty affect the relic quality.
 * 
 * @param trapDC - The difficulty class of the disarmed trap
 * @param level - The dungeon level
 * @param excludeIds - Array of relic IDs to exclude
 * @returns A relic appropriate for the trap difficulty
 */
export function generateTrapRelic(trapDC: number, level: number, excludeIds: string[] = []): Relic {
    // Higher DC traps give better relic chances
    // DC 8-10: standard chances
    // DC 11-14: +1 effective level
    // DC 15-17: +2 effective levels
    // DC 18+: +3 effective levels and guaranteed at least uncommon
    
    let effectiveLevel = level;
    if (trapDC >= 18) effectiveLevel += 3;
    else if (trapDC >= 15) effectiveLevel += 2;
    else if (trapDC >= 11) effectiveLevel += 1;
    
    return generateRandomRelic(effectiveLevel, excludeIds);
}

/**
 * Creates a deep copy of a relic.
 * Used when adding relics to player inventory.
 * 
 * @param relic - The relic to clone
 * @returns A new Relic instance with copied properties
 */
export function cloneRelic(relic: Relic): Relic {
    return { ...structuredClone(relic), id: `${relic.id}-${crypto.randomUUID().slice(0, 8)}` };
}

