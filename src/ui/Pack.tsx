import { useState } from 'react';
import { ArrowDown, ArrowUp, Coins, Gem, Shirt, Sword } from 'lucide-react';
import { Item, ItemSlot } from '../entities/item';
import { getSellPrice } from '../entities/itemDatabase';
import { isConsumable } from '../game/gameStore';
import { Dialog, ItemArt, PackSorter } from './bits';
import { useGame } from './game';
import { RARITIES, itemLines } from './labels';
import { compare, isUpgrade, sortPack } from './packSort';

const SLOTS = [['weapon', 'Weapon', Sword], ['armor', 'Armor', Shirt], ['accessory', 'Accessory', Gem]] as const;

/** The pack as an open case: what you wear, a tray for each kind of thing, and a closer look at one of them. */
export function Pack({ onClose }: { onClose: () => void }) {
    const game = useGame();
    const { player } = game.run!;
    const [picked, setPicked] = useState<string>();
    const trays = sortPack(player.inventory, game.profile.settings.packSort);
    const stacks = trays.flatMap(t => t.stacks);

    const wornFor = (item: Item) => player.equipment[item.slot as 'weapon' | 'armor' | 'accessory'] ?? null;
    const changesFor = (item: Item) => compare(item, wornFor(item), player.getModifier('Dexterity'));
    const wearable = (item: Item) => SLOTS.some(([slot]) => slot === item.slot);

    // Using up or moving the picked thing leaves nothing behind it, so fall back to the first thing there is.
    const slot = SLOTS.map(([s]) => s).find(s => s === picked && player.equipment[s]);
    const stack = slot ? undefined : stacks.find(s => s.key === picked) ?? stacks[0];
    const wornSlot = slot ?? (stack ? undefined : SLOTS.map(([s]) => s).find(s => player.equipment[s]));
    const item = stack?.item ?? (wornSlot && player.equipment[wornSlot]);

    const canDrink = game.combat ? game.canAct && !game.itemUsed : !game.busy;
    const changes = stack && wearable(stack.item) ? changesFor(stack.item) : [];
    const worn = stack && wearable(stack.item) ? wornFor(stack.item) : null;

    return (
        <Dialog title="Pack" onClose={onClose} wide>
            <div className="case">
                <ul className="worn-slots" aria-label="In use">
                    {SLOTS.map(([name, label, Empty]) => {
                        const held = player.equipment[name];
                        return (
                            <li key={name} data-rarity={held?.rarity}>
                                <button type="button" disabled={!held} aria-label={held ? held.name : `${label}: nothing`} aria-pressed={!!held && wornSlot === name} onClick={() => setPicked(name)}>
                                    {held ? <ItemArt item={held} /> : <Empty aria-hidden />}
                                </button>
                                <span><small>{label}</small> {held ? held.name : 'Nothing'}</span>
                            </li>
                        );
                    })}
                </ul>

                <div className="trays">
                    <div className="heading">
                        <p><Coins aria-hidden /> <b>{player.gold}</b> gold</p>
                        {stacks.length > 1 && <PackSorter />}
                    </div>
                    {trays.length === 0 && <p className="tray-empty">Nothing carried. Win fights and open chests to fill it.</p>}
                    {trays.map(tray => (
                        <section key={tray.name}>
                            <h3>{tray.name}</h3>
                            <ul className="tray">
                                {tray.stacks.map(s => {
                                    const upgrade = wearable(s.item) && isUpgrade(changesFor(s.item));
                                    return (
                                        <li key={s.key} data-rarity={s.item.rarity}>
                                            <button type="button" aria-pressed={s === stack} title={s.item.name} onClick={() => setPicked(s.key)}
                                                aria-label={`${s.item.name}${s.count > 1 ? `, ${s.count} of them` : ''}, ${RARITIES[s.item.rarity].toLowerCase()}${upgrade ? ', better than what you are using' : ''}`}>
                                                <ItemArt item={s.item} />
                                                {s.count > 1 && <b className="count">{s.count}</b>}
                                                {upgrade && <ArrowUp className="upgrade" aria-hidden />}
                                            </button>
                                        </li>
                                    );
                                })}
                            </ul>
                        </section>
                    ))}
                </div>

                {item && (
                    <section className="closer" data-rarity={item.rarity} aria-live="polite">
                        <ItemArt item={item} />
                        <div className="closer-text">
                            <h3>{item.name}</h3>
                            <small>{RARITIES[item.rarity]}{stack && `, sells for ${getSellPrice(item)}`}</small>
                            <ul>{itemLines(item).map(line => <li key={line}>{line}</li>)}</ul>
                            {item.description && <p className="flavor">{item.description}</p>}
                            {stack && wearable(item) && (
                                <div className="swap">
                                    <h4>{worn ? `Instead of ${worn.name}` : 'If you put it on'}</h4>
                                    {changes.length === 0 && <p>No difference.</p>}
                                    <ul>
                                        {changes.map(c => <li key={c.text} data-better={c.better}>{c.better ? <ArrowUp aria-label="Better:" /> : <ArrowDown aria-label="Worse:" />}{c.text}</li>)}
                                    </ul>
                                </div>
                            )}
                        </div>
                        <div className="closer-action">
                            {stack && isConsumable(item) && <button type="button" className="primary" disabled={!canDrink} onClick={() => game.useItem(item.id)}>Drink</button>}
                            {stack && wearable(item) && <button type="button" className="primary" disabled={!game.canManageGear} onClick={() => { game.equip(item.id); setPicked(item.slot); }}>Equip</button>}
                            {wornSlot && <button type="button" disabled={!game.canManageGear} onClick={() => game.unequip(wornSlot as ItemSlot)}>Take off</button>}
                            {game.combat && (
                                <p className="muted">{!isConsumable(item) ? 'Gear can’t be changed mid-fight.' : game.itemUsed ? 'You have used an item this turn.' : 'One per turn. It doesn’t end your turn.'}</p>
                            )}
                        </div>
                    </section>
                )}
            </div>
        </Dialog>
    );
}
