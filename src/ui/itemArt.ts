import { DamageType, Item, ItemType, OnHitEffectType } from '../entities/item';

/** One coloured, inked shape. 'tint' takes the item's own colour, 'line' is ink only, 'cord' a bare gold thread. */
export type Part = ['tint' | 'steel' | 'gold' | 'wood' | 'glass' | 'line' | 'cord', string];

const TUNIC = 'M-5-13C-3-9 3-9 5-13L10-11 14-3 10 0 8-3 9 13H-9L-8-3-10 0-14-3-10-11Z';
const scales = [-4, 0, 4, 8].map((y, i) => `M${i % 2 ? -7 : -8.5} ${y}${'q1.7 3 3.4 0'.repeat(i % 2 ? 4 : 5)}`).join('');
const RING = 'M-8 5A8 8 0 1 1 8 5 8 8 0 1 1-8 5ZM-5.5 5A5.5 5.5 0 1 0 5.5 5 5.5 5.5 0 1 0-5.5 5Z';

/** Centred on 0,0 and about 30 units across. Weapons stand upright; the page leans them. */
const ART = {
    sword: [['tint', 'M-2.2 5V-11L0-15 2.2-11V5Z'], ['line', 'M0-10V3'], ['gold', 'M-6.5 5H6.5V7.3H-6.5Z'], ['wood', 'M-1.3 7.3H1.3V12.5H-1.3Z'], ['gold', 'M-2 14A2 2 0 1 0 2 14 2 2 0 1 0-2 14Z']],
    dagger: [['tint', 'M-3 3-2.4-7 0-13 2.4-7 3 3Z'], ['line', 'M0-8V1'], ['gold', 'M-5.5 3H5.5V5.3H-5.5Z'], ['wood', 'M-1.5 5.3H1.5V11H-1.5Z'], ['gold', 'M-2 12.5A2 2 0 1 0 2 12.5 2 2 0 1 0-2 12.5Z']],
    axe: [['wood', 'M-1.2-14H1.2V15H-1.2Z'], ['tint', 'M1.2-10C5-11 7-13 9-14 13-9 13-3 9 2 7 1 5-1 1.2-2ZM-1.2-10C-5-11-7-13-9-14-13-9-13-3-9 2-7 1-5-1-1.2-2Z'], ['line', 'M9-10C10-8 10-4 9-2M-9-10C-10-8-10-4-9-2']],
    mace: [['wood', 'M-1.3-3H1.3V15H-1.3Z'], ['tint', 'M-3-14H3L6-11V-5L3-2H-3L-6-5V-11Z'], ['line', 'M-3-14V-2M3-14V-2M-6-8H-9M6-8H9M0-14V-16']],
    bow: [['wood', 'M-3-15C8-9 8 9-3 15L-4 13C4 7 4-7-4-13Z'], ['line', 'M-3.5-14V14M-10 0H9M6-2.5 9.5 0 6 2.5M-10-2-7.5 0-10 2']],
    staff: [['wood', 'M-1.2-4H1.2V16H-1.2Z'], ['gold', 'M-1.2-3C-8-5-7-14-2-16-4-12-4-8 0-6 4-8 4-12 2-16 7-14 8-5 1.2-3Z'], ['tint', 'M-3-11A3 3 0 1 0 3-11 3 3 0 1 0-3-11Z'], ['line', 'M-1.2 4 1.2 6M-1.2 8 1.2 10']],
    orb: [['gold', 'M-8 7H8L10 14H-10Z'], ['tint', 'M-10-2A10 10 0 1 0 10-2 10 10 0 1 0-10-2Z'], ['line', 'M-6-3A6 6 0 0 1-1-8M-4 3C0 0 2 6 6 1M-8 10.5H8']],
    robes: [['tint', 'M-4-13 0-9 4-13 9-10 15 2 10 5 7 0 11 14H-11L-7 0-10 5-15 2-9-10Z'], ['line', 'M0-9V14M-4 5-6 13M4 5 6 13'], ['gold', 'M-7 1H7V3.5H-7Z']],
    leather: [['tint', 'M-5-13C-3-8 3-8 5-13L9-12C8-7 9-4 11-2L9 13H-9L-11-2C-9-4-8-7-9-12Z'], ['line', 'M0-9V7M-2.5-6 2.5-4M-2.5-2 2.5 0M-2.5 2 2.5 4'], ['gold', 'M-9.7 7.5H9.7L9.4 10H-9.4Z']],
    mail: [['tint', TUNIC], ['line', scales]],
    plate: [['tint', 'M-5-13C-3-9 3-9 5-13L11-11 13-4 9-1 9 5 7 13H-7L-9 5-9-1-13-4-11-11Z'], ['line', 'M0-10V5M-9-1C-5 3-1 2 0-1 1 2 5 3 9-1M-9 5H9M-8 9H8'], ['gold', 'M-2-6 0-9 2-6 0-3Z']],
    ring: [['gold', RING], ['tint', 'M-5.5-7-2.8-12H2.8L5.5-7 0 0Z'], ['line', 'M-5.5-7H5.5M-1.8-7 0-1 1.8-7']],
    amulet: [['cord', 'M-11-15C-10-5-4-1 0 1 4-1 10-5 11-15'], ['gold', 'M-7 8A7 7 0 1 0 7 8 7 7 0 1 0-7 8Z'], ['tint', 'M-4 8 0 3 4 8 0 13Z']],
    boots: [['tint', 'M-5-13H4V2C7 5 13 5 13 10V12H-5Z'], ['wood', 'M-5 11H13V14H-5Z'], ['line', 'M-5-9H4M4 2 0 3M6 5 3 6.5'], ['gold', 'M-5-3C-11-3-14-7-14-12-11-10-8-10-5-8Z']],
    cloak: [['tint', 'M-5-12C-2-14 2-14 5-12L13 12C9 11 6 14 0 12-6 14-9 11-13 12Z'], ['line', 'M-2-8-5 11M2-8 5 11M-5-9-10 9M5-9 10 9'], ['gold', 'M-2.5-10A2.5 2.5 0 1 0 2.5-10 2.5 2.5 0 1 0-2.5-10Z']],
    belt: [['wood', 'M-15-3C-6 0 6 0 15-3V4C6 7-6 7-15 4Z'], ['gold', 'M-6-5H6V9H-6Z'], ['tint', 'M-3-2H3V6H-3Z'], ['line', 'M-11-1V4M11-1V4']],
    potion: [['glass', 'M-2.5-12H2.5V-6C9-4 11 1 10.5 6 10 12 5 14 0 14S-10 12-10.5 6C-11 1-9-4-2.5-6Z'], ['tint', 'M-10.3 3C-7 1-3 5 0 3S7 1 10.3 3C11 10 7 13.2 0 13.2S-11 10-10.3 3Z'], ['wood', 'M-3.2-16H3.2V-11.5H-3.2Z'], ['line', 'M-6.5 1C-6-1-5-2.5-3.5-3.5M3 8h.1M-3 10h.1']],
    elixir: [['glass', 'M-2.5-11H2.5V-5L9 14H-9L-2.5-5Z'], ['tint', 'M-4 0H4L8.6 13.2H-8.6Z'], ['gold', 'M-4-16H4L2.5-11H-2.5Z'], ['line', 'M-3.5-5H3.5M-1 5h.1M3 9h.1M-4 10h.1']],
    gem: [['tint', 'M-12-4-7-11H7L12-4 0 13Z'], ['line', 'M-12-4H12M-7-11-4-4 0 13 4-4 7-11M-4-4 0-11 4-4']],
    coins: [['gold', 'M-10 9A7 3 0 0 1 4 9V12A7 3 0 0 1-10 12ZM-8 3A7 3 0 0 1 6 3V6A7 3 0 0 1-8 6ZM-10-3A7 3 0 0 1 4-3V0A7 3 0 0 1-10 0Z'], ['gold', 'M3-8A6 6 0 1 0 15-8 6 6 0 1 0 3-8Z'], ['line', 'M9-11V-5']],
} satisfies Record<string, Part[]>;

type Shape = keyof typeof ART;

// Names carry the shape: the database has no field for it, and events make up new items.
const SHAPES: Partial<Record<ItemType, [RegExp, Shape][]>> = {
    [ItemType.WEAPON]: [[/dagger|knife|fang|dirk/, 'dagger'], [/axe/, 'axe'], [/mace|hammer|club|maul/, 'mace'], [/bow/, 'bow'], [/staff|wand|rod/, 'staff'], [/focus|orb|tome/, 'orb'], [/./, 'sword']],
    [ItemType.ARMOR]: [[/robe|cloth|vestment/, 'robes'], [/leather|hide/, 'leather'], [/cloak|shroud/, 'cloak'], [/chain|mail|scale/, 'mail'], [/./, 'plate']],
    [ItemType.ACCESSORY]: [[/boots/, 'boots'], [/cloak/, 'cloak'], [/belt/, 'belt'], [/amulet|necklace|pendant/, 'amulet'], [/./, 'ring']],
    [ItemType.CONSUMABLE]: [[/elixir|greater|superior/, 'elixir'], [/./, 'potion']],
    [ItemType.TREASURE]: [[/coin/, 'coins'], [/./, 'gem']],
};

const RED = '#d2493f';
const BLUE = '#5b93d6';
const GREEN = '#7db560';
const COLOURS: [RegExp, string][] = [
    [/ruby|blood|vampir|fire|flame|health/, RED], [/sapphire|mana|frost|ice|arcane|archmagi/, BLUE], [/emerald|poison|precision/, GREEN],
    [/diamond|silver|mithral/, '#dfe8ee'], [/void|shadow|soul|eldritch/, '#8564b8'], [/dragon/, '#b8543a'], [/wish|holy|sun/, '#f0d068'],
];

export function artOf(item: Item): Part[] {
    const name = item.name.toLowerCase();
    return ART[SHAPES[item.type]!.find(([pattern]) => pattern.test(name))![1]];
}

/** What fills the 'tint' parts: what is in the bottle, what the blade does, what the thing is made of. */
export function tintOf(item: Item): string {
    const { consumeEffect: drink, onHit, damage } = item;
    if (drink) return drink.healing ? RED : drink.manaRestore ? BLUE : drink.buff?.attack && drink.buff.defense ? '#e8a13c' : drink.buff?.defense ? '#9aa9b4' : GREEN;
    if (onHit?.type === OnHitEffectType.FREEZE) return '#8fd0ea';
    if (onHit?.type === OnHitEffectType.BURN) return '#f08a3c';
    const named = COLOURS.find(([pattern]) => pattern.test(item.name.toLowerCase()));
    if (named) return named[1];
    if (damage?.type === DamageType.MAGIC) return '#9a7fd0';
    if (item.type === ItemType.ARMOR && /leather|hide/i.test(item.name)) return '#8d6239';
    if (item.type === ItemType.ARMOR && /robe|cloth/i.test(item.name)) return '#8a7f9c';
    return '#a9b3b8';
}
