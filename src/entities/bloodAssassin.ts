/**
 * @fileoverview Blood Assassin Class Implementation for Dungeon Roguelike
 * 
 * The Blood Assassin is a hybrid melee/magic class that uses hemomancy (blood magic):
 * - Medium health pool with high damage potential
 * - Sacrifices health to empower abilities (high risk, high reward)
 * - Life steal mechanics to sustain in combat
 * - Bleed effects and assassination techniques
 * - Blood Points resource that builds from dealing damage
 * 
 * Inspired by the D&D 5e Blood Assassin homebrew class.
 * 
 * @module entities/bloodAssassin
 */

import { ItemType, ItemSlot, ItemRarity, DamageType, createItem } from './item';
import { Player, PlayerClass } from './player';

/**
 * Blood Assassin class - hemomancy-focused hybrid with health sacrifice mechanics.
 * 
 * **Strengths:**
 * - High single-target damage
 * - Life steal to sustain health
 * - Blood Points mechanic for empowered abilities
 * - Bleed effects for damage over time
 * - Critical hit bonuses
 * 
 * **Weaknesses:**
 * - Medium health pool (90)
 * - Abilities cost health as well as mana
 * - Risky playstyle - must manage health carefully
 * - Low defense (8)
 * 
 * **Abilities:**
 * - Crimson Strike: Deal damage and gain Blood Points (5 mana, 1 turn CD)
 * - Blood Blade: Sacrifice HP for massive damage (10 mana + 10% HP, 2 turn CD)
 * - Sanguine Drain: Damage + 50% lifesteal (15 mana, 3 turn CD)
 * - Hemorrhage: Apply bleed DOT (12 mana, 3 turn CD)
 * - Blood Frenzy: Buff that increases damage but costs HP per turn (20 mana, 5 turn CD)
 * - Exsanguinate: Consume all Blood Points for massive damage (25 mana, 6 turn CD)
 * 
 * **Blood Points:**
 * - Gain 1 point when dealing damage with Crimson Strike
 * - Gain 1 point when an enemy dies from bleed
 * - Max 5 Blood Points
 * - Exsanguinate consumes all points for bonus damage
 * 
 * @extends Player
 */
export class BloodAssassin extends Player {
    /** Current Blood Points (0-5) */
    public bloodPoints: number = 0;
    
    /** Maximum Blood Points that can be held */
    public readonly maxBloodPoints: number = 5;
    

    /**
     * Creates a new Blood Assassin with the specified name.
     * 
     * @param name - The assassin's display name
     */
    constructor(name: string) {
        super(name, PlayerClass.BLOOD_ASSASSIN);
    }

    /**
     * Initializes Blood Assassin-specific abilities and starting equipment.
     * @protected
     */
    protected initializeAbilities(): void {
        // Equip starting weapon
        this.equipStartingWeapon();
        
        this.abilities = [
            {
                id: 'crimson_strike',
                name: 'Crimson Strike',
                description: 'A swift strike that draws blood. Deals weapon damage and grants 1 Blood Point.',
                manaCost: 5,
                cooldown: 1,
                currentCooldown: 0,
                source: 'class',
                abilityType: 'physical',
                targetType: 'enemy',
                damage: 1.0,
                damageCalc: 'multiplier',
                effect: 'gain_blood_point'
            },
            {
                id: 'blood_blade',
                name: 'Blood Blade',
                description: 'Sacrifice 10% of your HP to coat your blade in blood, dealing 200% weapon damage.',
                manaCost: 10,
                cooldown: 2,
                currentCooldown: 0,
                source: 'class',
                abilityType: 'physical',
                targetType: 'enemy',
                damage: 2.0,
                damageCalc: 'multiplier',
                resourceCost: { type: 'health', percent: 10 }
            },
            {
                id: 'sanguine_drain',
                name: 'Sanguine Drain',
                description: 'Drain the life force from your target. Deals 1d8 damage and heals for 50% of damage dealt.',
                manaCost: 15,
                cooldown: 3,
                currentCooldown: 0,
                source: 'class',
                abilityType: 'spell',
                targetType: 'enemy',
                spellDamageDice: '1d8',
                lifestealPercent: 50
            },
            {
                id: 'hemorrhage',
                name: 'Hemorrhage',
                description: 'Cause the target to bleed profusely (CON save). Deals 1d4 damage per turn for 3 turns.',
                manaCost: 12,
                cooldown: 3,
                currentCooldown: 0,
                source: 'class',
                abilityType: 'status_debuff',
                targetType: 'enemy',
                saveType: 'constitution',
                statusEffect: { type: 'bleed', duration: 3, value: 4 } // 1d4 per turn
            },
            {
                id: 'blood_frenzy',
                name: 'Blood Frenzy',
                description: 'Enter a blood frenzy, increasing damage by 30% but losing 5% HP per turn for 3 turns.',
                manaCost: 20,
                cooldown: 5,
                currentCooldown: 0,
                source: 'class',
                abilityType: 'status_buff',
                targetType: 'self',
                selfBuff: { type: 'strengthen', duration: 3, value: 30 },
                // the engine turns this into a drain that lasts as long as the buff
                resourceCost: { type: 'health_per_turn', percent: 5 }
            },
            {
                id: 'exsanguinate',
                name: 'Exsanguinate',
                description: 'Consume all Blood Points to deal 2d6 damage per point. Requires at least 1 Blood Point.',
                manaCost: 25,
                cooldown: 6,
                currentCooldown: 0,
                source: 'class',
                abilityType: 'spell',
                targetType: 'enemy',
                spellDamageDice: '2d6',
                consumesBloodPoints: true,
                effect: 'exsanguinate'
            }
        ];
    }

    /**
     * Gains a Blood Point.
     * Blood Points are used to empower Exsanguinate.
     * 
     * @returns true if point was gained, false if already at max
     */
    gainBloodPoint(): boolean {
        if (this.bloodPoints < this.maxBloodPoints) {
            this.bloodPoints++;
            return true;
        }
        return false;
    }

    /**
     * Blood Assassin passive: Increased crit chance and crit damage.
     * +5% base crit chance, +0.25 crit multiplier.
     */
    override getCritChance(): number {
        return super.getCritChance() + 5;
    }

    override getCritMultiplier(): number {
        return super.getCritMultiplier() + 0.25;
    }

    /**
     * Returns Blood Points resource for UI display.
     */
    override getClassResource() {
        return {
            name: 'Blood Points',
            current: this.bloodPoints,
            max: this.maxBloodPoints,
            color: '#8B0000', // Dark red
            icon: '🩸'
        };
    }

    // =========================================================================
    // STARTING EQUIPMENT
    // =========================================================================

    /**
     * Equips the Blood Assassin's starting weapon - Bloodletter Dagger.
     * A curved dagger designed to cause bleeding wounds.
     * @private
     */
    private equipStartingWeapon(): void {
        this.equipment.weapon = createItem({
            id: 'blood_assassin_starting_dagger',
            name: 'Bloodletter Dagger',
            type: ItemType.WEAPON,
            slot: ItemSlot.WEAPON,
            rarity: ItemRarity.COMMON,
            description: 'A curved dagger with serrated edges, designed to cause bleeding wounds.',
            damage: { dice: '1d6', type: DamageType.PIERCING },
            bonuses: { critChance: 2 },
            value: 15
        });
    }
}

