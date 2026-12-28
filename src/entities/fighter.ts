/**
 * @fileoverview Fighter Class Implementation for Dungeon Roguelike
 * 
 * The Fighter is a melee-focused warrior class with:
 * - High base health and defense
 * - Strong physical attacks
 * - Abilities that enhance survivability and damage
 * - "Last Stand" passive for increased defense at low health
 * 
 * @module entities/fighter
 */

import { ItemType, ItemSlot, ItemRarity, DamageType, createItem } from './item';
import { Player, PlayerClass } from './player';

/**
 * Fighter class - melee-focused warrior with high health and defense.
 * 
 * **Strengths:**
 * - High base health (120) and defense (10)
 * - Strong physical attacks
 * - Abilities that enhance survivability and damage
 * - "Last Stand" passive: +25% armor class at or below 25% health
 * 
 * **Weaknesses:**
 * - Low mana pool (30)
 * - Limited ranged options
 * - Abilities cost health or have long cooldowns
 * 
 * **Abilities:**
 * - Power Strike: 150% weapon damage (10 mana, 2 turn CD)
 * - Shield Bash: 75% damage + stun (15 mana, 3 turn CD)
 * - Battle Cry: +25% attack for 3 turns (20 mana, 5 turn CD)
 * - Second Wind: Heal 30% max HP (25 mana, 6 turn CD)
 * - Whirlwind: 75% damage to all enemies (30 mana, 4 turn CD)
 * 
 * @extends Player
 */
export class Fighter extends Player {
    /**
     * Creates a new Fighter with the specified name.
     * 
     * @param name - The fighter's display name
     */
    constructor(name: string) {
        super(name, PlayerClass.FIGHTER);
    }

    /**
     * Initializes Fighter-specific abilities and starting equipment.
     * @protected
     */
    protected initializeAbilities(): void {
        // Equip starting weapon
        this.equipStartingWeapon();
        
        this.abilities = [
            {
                id: 'power_strike',
                name: 'Power Strike',
                description: 'A devastating blow that deals 150% weapon damage.',
                manaCost: 10,
                cooldown: 1,
                currentCooldown: 0,
                source: 'class',
                abilityType: 'physical',
                targetType: 'enemy',
                damage: 1.5,
                damageCalc: 'multiplier'
            },
            {
                id: 'shield_bash',
                name: 'Shield Bash',
                description: 'Bash the enemy, dealing moderate damage and stunning them for 1 turn (CON save).',
                manaCost: 15,
                cooldown: 3,
                currentCooldown: 0,
                source: 'class',
                abilityType: 'physical',
                targetType: 'enemy',
                damage: 0.75,
                damageCalc: 'multiplier',
                statusEffect: { type: 'stun', duration: 1 },
                saveType: 'constitution'
            },
            {
                id: 'battle_cry',
                name: 'Battle Cry',
                description: 'Let out a fierce cry, increasing attack by 25% for 3 turns.',
                manaCost: 20,
                cooldown: 5,
                currentCooldown: 0,
                source: 'class',
                abilityType: 'status_buff',
                targetType: 'self',
                selfBuff: { type: 'strengthen', duration: 3, value: 25 }
            },
            {
                id: 'second_wind',
                name: 'Second Wind',
                description: 'Catch your breath and recover 30% of max health.',
                manaCost: 25,
                cooldown: 6,
                currentCooldown: 0,
                source: 'class',
                abilityType: 'status_buff',
                targetType: 'self',
                healing: 30,
                healingCalc: 'percent_max_hp'
            },
            {
                id: 'whirlwind',
                name: 'Whirlwind',
                description: 'Spin and strike all enemies for 75% weapon damage.',
                manaCost: 30,
                cooldown: 4,
                currentCooldown: 0,
                source: 'class',
                abilityType: 'physical',
                targetType: 'all_enemies',
                damage: 0.75,
                damageCalc: 'multiplier'
            }
        ];
    }

    /**
     * Checks if Last Stand passive is active.
     * Last Stand activates when health drops below 25%, granting +25% armor class.
     * 
     * @returns Object with defense bonus and active status
     */
    checkLastStand(): { defenseBonus: number; active: boolean } {
        const healthPercent = this.stats.health / this.getMaxHealth();
        if (healthPercent <= 0.25) {
            return { defenseBonus: Math.floor(super.getDefense() * 0.25), active: true };
        }
        return { defenseBonus: 0, active: false };
    }

    /**
     * Gets effective defense including Last Stand passive.
     * Overrides base Player.getDefense() to include passive bonus.
     * 
     * @returns Total defense value
     */
    override getDefense(): number {
        const baseDefense = super.getDefense();
        const lastStand = this.checkLastStand();
        return baseDefense + lastStand.defenseBonus;
    }

    // =========================================================================
    // STARTING EQUIPMENT
    // =========================================================================

    /**
     * Equips the Fighter's starting weapon - an Iron Longsword.
     * @private
     */
    private equipStartingWeapon(): void {
        this.equipment.weapon = createItem({
            id: 'fighter_starting_sword',
            name: 'Iron Longsword',
            type: ItemType.WEAPON,
            slot: ItemSlot.WEAPON,
            rarity: ItemRarity.COMMON,
            description: 'A sturdy blade, well-balanced for both offense and defense.',
            damage: { dice: '1d8', type: DamageType.SLASHING },
            value: 15
        });
    }
}
