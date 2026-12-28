import {
    Biohazard, Bird, Bug, Cog, Crown, DoorOpen, Droplet, Eye, Flame, FlaskConical, Gem, Ghost, Hexagon, LucideIcon,
    Mountain, PawPrint, Puzzle, Shield, Shirt, ShoppingBag, Skull, Snowflake, Sparkles, Star, Sun, Sword, Swords, TreePine, User, Wind, Zap
} from 'lucide-react';
import { RoomType } from '../dungeon/room';
import { EnemyType } from '../entities/enemy';
import { Item, ItemRarity, ItemType, StatBonus } from '../entities/item';
import { PlayerClass } from '../entities/player';
import { EFFECTS, StatusEffectType } from '../game/combatEngine';

/** `sides` is the shape the room is cut in on the map. */
export const ROOMS: Record<RoomType, { name: string; hint: string; icon: LucideIcon; sides: number }> = {
    entrance: { name: 'Entrance', hint: 'The way in', icon: DoorOpen, sides: 4 },
    combat: { name: 'Fight', hint: 'Experience, gold and gear', icon: Swords, sides: 4 },
    elite: { name: 'Elite fight', hint: 'Dangerous, and guards a relic', icon: Skull, sides: 8 },
    boss: { name: 'The last chamber', hint: 'Whatever rules this place', icon: Crown, sides: 12 },
    treasure: { name: 'Treasure', hint: 'A chest, perhaps a trap', icon: Gem, sides: 4 },
    rest: { name: 'Campfire', hint: 'Sleep or train', icon: Flame, sides: 40 },
    shop: { name: 'Merchant', hint: 'Buy and sell', icon: ShoppingBag, sides: 6 },
    event: { name: 'Strange encounter', hint: 'A gift or a curse', icon: Sparkles, sides: 5 },
    puzzle: { name: 'Puzzle', hint: 'Answer for experience and gold', icon: Puzzle, sides: 6 },
};

export const CLASSES: Record<PlayerClass, { name: string; icon: LucideIcon; pitch: string; trait: string }> = {
    fighter: {
        name: 'Fighter', icon: Sword,
        pitch: 'Heavy blows, thick armor, and a second wind when it goes wrong.',
        trait: 'Last Stand: 25% more armor class at a quarter health or less.',
    },
    warlock: {
        name: 'Warlock', icon: Eye,
        pitch: 'Fragile. Burns mana for damage and trades health to get it back.',
        trait: 'Soul Shards: kills feed Shadow Bolt and Soul Harvest.',
    },
    blood_assassin: {
        name: 'Blood Assassin', icon: Droplet,
        pitch: 'Spends its own health to hit harder, then drains it back.',
        trait: 'Blood Points: build them with strikes, spend them on Exsanguinate.',
    },
    zephyr: {
        name: 'Zephyr', icon: Wind,
        pitch: 'Fast and frail. Strikes whole rooms and is rarely where the blow lands.',
        trait: 'Gust Points: each one raises dodge until Tempest spends them all.',
    },
};

export const ENEMY_ICONS: Record<EnemyType, LucideIcon> = {
    aberration: Eye, beast: PawPrint, celestial: Sun, construct: Cog, dragon: Flame, elemental: Zap, fey: Star,
    fiend: Biohazard, giant: Mountain, humanoid: User, monstrosity: Bug, ooze: Droplet, plant: TreePine, undead: Ghost,
};

export const EFFECT_ICONS: Partial<Record<StatusEffectType, LucideIcon>> = {
    poison: Biohazard, burn: Flame, bleed: Droplet, freeze: Snowflake, haste: Bird, fortify: Shield, strengthen: Sword,
};

export const effectName = (type: string) => EFFECTS[type as StatusEffectType]?.name.toLowerCase() ?? type;

export function itemIcon(item: Item): LucideIcon {
    switch (item.type) {
        case ItemType.WEAPON: return Sword;
        case ItemType.ARMOR: return Shirt;
        case ItemType.CONSUMABLE: return FlaskConical;
        case ItemType.ACCESSORY: return Hexagon;
        default: return Gem;
    }
}

export const RARITIES: Record<ItemRarity, string> = {
    common: 'Common', uncommon: 'Uncommon', rare: 'Rare', very_rare: 'Very rare', legendary: 'Legendary',
};

const STATS: Record<keyof StatBonus, (n: string) => string> = {
    maxHealth: n => `${n} max health`, attack: n => `${n} attack`, defense: n => `${n} armor class`, mana: n => `${n} mana`,
    maxMana: n => `${n} max mana`, speed: n => `${n} speed`, critChance: n => `${n}% critical chance`,
    critMultiplier: n => `${n}× critical damage`, spellPower: n => `${n} spell power`,
};

export const bonusLines = (bonuses: StatBonus = {}): string[] =>
    (Object.entries(bonuses) as [keyof StatBonus, number][]).filter(([, n]) => n).map(([key, n]) => STATS[key](n > 0 ? `+${n}` : `${n}`));

const ON_HIT: Record<string, string> = {
    poison: 'poison', burn: 'burn', freeze: 'freeze', lifesteal: 'steal life', manaSteal: 'steal mana', stun: 'stun', bleed: 'cause bleeding',
};

/** Everything an item does, one fact per line. */
export function itemLines(item: Item): string[] {
    const effect = item.consumeEffect;
    return [
        item.damage && `${item.damage.dice} ${item.damage.type} damage`,
        item.armorClass && `Armor class ${item.armorClass}${item.dexBonus === false ? '' : item.maxDexBonus !== undefined ? `, plus Dexterity up to ${item.maxDexBonus}` : ', plus Dexterity'}`,
        ...bonusLines(item.bonuses),
        item.onHit && `${item.onHit.chance}% chance to ${ON_HIT[item.onHit.type]} on hit`,
        item.grantedAbility && `Grants ${item.grantedAbility.name}: ${item.grantedAbility.description}`,
        effect?.healing && `Restores ${effect.healing.dice}${effect.healing.bonus ? ` + ${effect.healing.bonus}` : ''} health`,
        effect?.manaRestore && `Restores ${effect.manaRestore} mana`,
        effect?.buff && `${bonusLines(effect.buff).join(', ')} for ${effect.buffDuration} turns`,
    ].filter((line): line is string => !!line);
}
