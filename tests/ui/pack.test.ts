import { expect, it } from 'vitest';
import { ALL_ITEMS, ARMOR, CONSUMABLES, WEAPONS, cloneItem } from '../../src/entities/itemDatabase';
import { artOf } from '../../src/ui/itemArt';
import { compare, isUpgrade, sortPack } from '../../src/ui/packSort';

const get = (id: string) => cloneItem(ALL_ITEMS.find(i => i.id === id)!);

it('stacks what is alike, groups by kind and keeps every item', () => {
    const items = ['potion-of-healing', 'dagger', 'potion-of-mana', 'potion-of-healing', 'vorpal-sword', 'ruby'].map(get);
    const best = sortPack(items, 'best');
    expect(best.map(t => t.name)).toEqual(['Potions', 'Weapons', 'Valuables']);
    expect(best[1].stacks.map(s => s.item.name)).toEqual(['Vorpal Sword', 'Dagger']);
    expect(best[0].stacks.find(s => s.item.name === 'Potion of Healing')!.count).toBe(2);
    expect(best.flatMap(t => t.stacks).reduce((n, s) => n + s.count, 0)).toBe(items.length);
    expect(sortPack(items, 'newest')[0].stacks[0].item).toBe(items[3]);
    expect(sortPack(items, 'name')[1].stacks[0].item.name).toBe('Dagger');
});

it('compares gear by what would really change', () => {
    // Chain mail ignores Dexterity, so a nimble hero gains nothing from it over leather.
    const [leather, mail] = [get('leather-armor'), get('chain-mail')];
    expect(compare(mail, leather, 0)).toEqual([{ text: '+3 armor class', better: true }]);
    expect(compare(mail, leather, 3)).toEqual([]);
    expect(isUpgrade(compare(get('longsword'), get('shortsword'), 0))).toBe(true);
    // More damage, but the fire goes out.
    expect(isUpgrade(compare(get('vorpal-sword'), get('flame-tongue'), 0))).toBe(false);
    expect(isUpgrade(compare(WEAPONS[0], WEAPONS[0], 0))).toBe(false);
});

it('every item has a drawing', () => {
    for (const item of [...ALL_ITEMS, ...ARMOR, ...CONSUMABLES]) expect(artOf(item).length, item.name).toBeGreaterThan(0);
});
