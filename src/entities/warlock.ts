/**
 * @fileoverview Warlock Class Implementation for Dungeon Roguelike
 * 
 * The Warlock is a magic-focused spellcaster class with:
 * - Large mana pool for sustained spellcasting
 * - High damage spells
 * - Life drain and utility abilities
 * - Soul Shard mechanic for empowering abilities
 * 
 * @module entities/warlock
 */

import { Player, PlayerClass } from './player';
import { ItemType, ItemSlot, ItemRarity, DamageType, createItem } from './item';

/**
 * Warlock class - magic-focused spellcaster with powerful abilities.
 * 
 * **Strengths:**
 * - Large mana pool (100)
 * - High damage spells
 * - Life drain and utility abilities
 * - Higher crit multiplier (1.75x)
 * - Soul Shard mechanic for bonus damage
 * 
 * **Weaknesses:**
 * - Low health (80) and defense (6)
 * - Relies on mana management
 * - Weaker basic attacks
 * 
 * **Abilities:**
 * - Eldritch Blast: Magic damage (6 mana, 1 turn CD)
 * - Drain Life: Damage + 40% lifesteal (15 mana, 3 turn CD)
 * - Hex: +20% damage taken debuff for 3 turns (12 mana, 4 turn CD)
 * - Shadow Bolt: Damage + soul shard bonus (18 mana, 2 turn CD)
 * - Dark Pact: Sacrifice 15% HP for 30% mana (0 mana, 5 turn CD)
 * - Soul Harvest: Consume shards for damage (25 mana, 6 turn CD)
 * 
 * **Soul Shards:**
 * - Gain 1 shard when killing an enemy (max 3)
 * - Shadow Bolt consumes all shards for +4 damage each
 * - Soul Harvest consumes all shards for 10+ damage per shard
 * 
 * @extends Player
 */
export class Warlock extends Player {
    /** Current number of soul shards (0-3) */
    public soulShards: number = 0;
    
    /** Maximum soul shards that can be held */
    public readonly maxSoulShards: number = 3;

    /**
     * Creates a new Warlock with the specified name.
     * 
     * @param name - The warlock's display name
     */
    constructor(name: string) {
        super(name, PlayerClass.WARLOCK);
    }

    /**
     * Initializes Warlock-specific abilities and starting equipment.
     * @protected
     */
    protected initializeAbilities(): void {
        // Equip starting weapon
        this.equipStartingWeapon();
        
        this.abilities = [
            {
                id: 'eldritch_blast',
                name: 'Eldritch Blast',
                description: 'Fire a beam of crackling energy. Damage scales with level (+1d10 every 4 levels).',
                manaCost: 6,
                cooldown: 2,
                currentCooldown: 0,
                source: 'class',
                abilityType: 'spell',
                targetType: 'enemy',
                spellDamageDice: '1d10' // Level 1-4: 1d10, 5-8: 2d10, 9-12: 3d10, etc.
            },
            {
                id: 'drain_life',
                name: 'Drain Life',
                description: 'Siphon life from an enemy, healing for 40% of damage dealt. Scales with level.',
                manaCost: 15,
                cooldown: 3,
                currentCooldown: 0,
                source: 'class',
                abilityType: 'spell',
                targetType: 'enemy',
                spellDamageDice: '1d8', // Slightly lower than Eldritch Blast due to lifesteal
                lifestealPercent: 40
            },
            {
                id: 'hex',
                name: 'Hex',
                description: 'Curse an enemy (WIS save), increasing damage they take by 20% for 3 turns.',
                manaCost: 12,
                cooldown: 4,
                currentCooldown: 0,
                source: 'class',
                abilityType: 'status_debuff',
                targetType: 'enemy',
                saveType: 'wisdom',
                statusEffect: { type: 'vulnerable', duration: 3, value: 20 }
            },
            {
                id: 'shadow_bolt',
                name: 'Shadow Bolt',
                description: 'Hurl a bolt of shadow energy. Consumes soul shards for +1d6 bonus damage each.',
                manaCost: 18,
                cooldown: 2,
                currentCooldown: 0,
                source: 'class',
                abilityType: 'spell',
                targetType: 'enemy',
                spellDamageDice: '2d6', // Higher base but slower scaling
                consumesShards: true,
                damagePerShard: 4 // +4 per shard consumed
            },
            {
                id: 'dark_pact',
                name: 'Dark Pact',
                description: 'Sacrifice 15% of current health to restore 30% of max mana.',
                manaCost: 0,
                cooldown: 5,
                currentCooldown: 0,
                source: 'class',
                abilityType: 'status_buff',
                targetType: 'self',
                resourceCost: { type: 'health', percent: 15 },
                resourceGain: { type: 'mana', percent: 30 }
            },
            {
                id: 'soul_harvest',
                name: 'Soul Harvest',
                description: 'Consume all soul shards to deal 1d12 damage per shard. Scales with level.',
                manaCost: 25,
                cooldown: 6,
                currentCooldown: 0,
                source: 'class',
                abilityType: 'spell',
                targetType: 'enemy',
                spellDamageDice: '1d12', // High damage die, multiplied by shards
                levelScaling: 1.5,
                consumesShards: true,
                damagePerShard: 0, // Base damage IS per shard for this ability
                effect: 'soul_harvest' // Special flag for "damage = base * shards"
            }
        ];
    }

    /**
     * Gains a soul shard (called when enemy is killed).
     * Soul shards are used to empower Shadow Bolt and Soul Harvest.
     * 
     * @returns true if shard was gained, false if already at max
     */
    gainSoulShard(): boolean {
        if (this.soulShards < this.maxSoulShards) {
            this.soulShards++;
            return true;
        }
        return false;
    }

    /**
     * Returns Soul Shards resource for UI display.
     */
    override getClassResource() {
        return {
            name: 'Soul Shards',
            current: this.soulShards,
            max: this.maxSoulShards,
            color: '#9932CC', // Dark orchid (purple)
            icon: '💀'
        };
    }

    // =========================================================================
    // STARTING EQUIPMENT
    // =========================================================================

    /**
     * Equips the Warlock's starting weapon - an Eldritch Focus.
     * A magical focus that channels dark energy.
     * @private
     */
    private equipStartingWeapon(): void {
        this.equipment.weapon = createItem({
            id: 'warlock_starting_focus',
            name: 'Eldritch Focus',
            type: ItemType.WEAPON,
            slot: ItemSlot.WEAPON,
            rarity: ItemRarity.COMMON,
            description: 'A dark crystal orb that channels eldritch energy.',
            damage: { dice: '1d6', type: DamageType.MAGIC },
            bonuses: { maxMana: 5 },
            value: 15
        });
    }
}
