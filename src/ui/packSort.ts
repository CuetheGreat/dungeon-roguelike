import { Item, ItemRarity, ItemSlot, ItemType, StatBonus, calculateAverageDamage } from '../entities/item';
import { bonusLines, itemLines } from './labels';

/** Trays in the pack, in the order they are laid out. */
export const TRAYS: [ItemType, string][] = [
    [ItemType.CONSUMABLE, 'Potions'], [ItemType.WEAPON, 'Weapons'], [ItemType.ARMOR, 'Armor'], [ItemType.ACCESSORY, 'Accessories'], [ItemType.TREASURE, 'Valuables'],
];

export type PackSort = 'best' | 'newest' | 'name';

/** Things that are alike in every way share a stack. */
export interface Stack { key: string; item: Item; count: number }

const RANK = Object.values(ItemRarity);
const ORDER: Record<PackSort, (a: Item, b: Item) => number> = {
    best: (a, b) => RANK.indexOf(b.rarity) - RANK.indexOf(a.rarity) || b.value - a.value || a.name.localeCompare(b.name),
    newest: () => 0,
    name: (a, b) => a.name.localeCompare(b.name),
};

export function sortPack(items: Item[], sort: PackSort): { name: string; stacks: Stack[] }[] {
    const stacks = new Map<string, Stack>();
    for (const item of items.toReversed()) { // the pack fills from the end
        const key = JSON.stringify({ ...item, id: '' });
        const stack = stacks.get(key);
        if (stack) stack.count++;
        else stacks.set(key, { key, item, count: 1 });
    }
    const sorted = [...stacks.values()].sort((a, b) => ORDER[sort](a.item, b.item));
    return TRAYS.map(([type, name]) => ({ name, stacks: sorted.filter(s => s.item.type === type) })).filter(tray => tray.stacks.length > 0);
}

export interface Change { text: string; better: boolean }

/** Armor class as the player would have it, before anything else they wear. */
function armorOf(item: Item | null, slot: ItemSlot, dexterity: number): number {
    const worn = item?.bonuses?.defense ?? 0;
    if (slot !== ItemSlot.ARMOR) return worn;
    if (!item?.armorClass) return 10 + dexterity + worn;
    return item.armorClass + (item.dexBonus === false ? 0 : Math.min(dexterity, item.maxDexBonus ?? 99)) + worn;
}

/** What changes if `item` takes the place of `worn`. */
export function compare(item: Item, worn: Item | null, dexterity: number): Change[] {
    const changes: Change[] = [];
    const hit = (i: Item | null) => (i?.damage ? calculateAverageDamage(i.damage.dice) : 0);
    const damage = hit(item) - hit(worn);
    if (damage) changes.push({ text: `${damage > 0 ? '+' : ''}${damage} average damage`, better: damage > 0 });

    const stats = new Set([...Object.keys(item.bonuses ?? {}), ...Object.keys(worn?.bonuses ?? {}), 'defense']) as Set<keyof StatBonus>;
    for (const stat of stats) {
        const by = stat === 'defense'
            ? armorOf(item, item.slot, dexterity) - armorOf(worn, item.slot, dexterity)
            : Math.round(((item.bonuses?.[stat] ?? 0) - (worn?.bonuses?.[stat] ?? 0)) * 100) / 100;
        changes.push(...bonusLines({ [stat]: by }).map(text => ({ text, better: by > 0 })));
    }

    // Powers have no number to compare, so they are gained or lost whole.
    const powers = (i: Item | null) => (i ? itemLines({ ...i, damage: undefined, armorClass: undefined, bonuses: undefined }) : []);
    const [now, then] = [powers(worn), powers(item)];
    changes.push(...then.filter(p => !now.includes(p)).map(text => ({ text, better: true })));
    changes.push(...now.filter(p => !then.includes(p)).map(p => ({ text: `Loses: ${p}`, better: false })));
    return changes.sort((a, b) => Number(b.better) - Number(a.better));
}

/** Better in at least one way and worse in none. */
export const isUpgrade = (changes: Change[]) => changes.length > 0 && changes.every(c => c.better);
