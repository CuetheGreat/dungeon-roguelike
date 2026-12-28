import { BedDouble, Coins, Dumbbell } from 'lucide-react';
import { RoomState } from '../dungeon/room';
import { InteractableType } from '../dungeon/Interactable';
import type { Item } from '../entities/item';
import { getSellPrice } from '../entities/itemDatabase';
import { TRAIN_HEAL } from '../game/gameStore';
import { ItemRow, PackSorter } from './bits';
import { useGame } from './game';
import { ROOMS } from './labels';
import { sortPack } from './packSort';

const wornIn = (item: Item, equipment: Record<string, Item | null>) => equipment[item.slot] ?? null;

function Shop() {
    const game = useGame();
    const { player } = game.run!;
    const stock = game.room.shopInventory ?? [];
    return (
        <div className="columns">
            <section>
                <h3>For sale</h3>
                {stock.length === 0 && <p>Sold out. You have cleaned out the stall.</p>}
                <ul className="items">
                    {stock.map(({ item, buyPrice }) => (
                        <ItemRow key={item.id} item={item} worn={wornIn(item, { ...player.equipment })}>
                            <button type="button" disabled={player.gold < buyPrice} onClick={() => game.buy(item.id)} aria-label={`Buy ${item.name} for ${buyPrice} gold`}>
                                Buy for {buyPrice}
                            </button>
                        </ItemRow>
                    ))}
                </ul>
            </section>
            <section>
                <div className="heading"><h3>Your pack</h3>{player.inventory.length > 1 && <PackSorter />}</div>
                {player.inventory.length === 0 && <p>Nothing to sell. What you find on the way down goes here.</p>}
                {sortPack(player.inventory, game.profile.settings.packSort).map(({ name, stacks }) => (
                    <div key={name}>
                        <h4 className="tray-name">{name}</h4>
                        <ul className="items">
                            {stacks.map(({ key, item, count }) => (
                                <ItemRow key={key} item={item} count={count}>
                                    <button type="button" onClick={() => game.sell(item.id)} aria-label={`Sell ${item.name} for ${getSellPrice(item)} gold`}>Sell for {getSellPrice(item)}</button>
                                </ItemRow>
                            ))}
                        </ul>
                    </div>
                ))}
            </section>
        </div>
    );
}

function Rest() {
    const game = useGame();
    if (game.room.state !== RoomState.ACTIVE) return <p>The fire has burned down. Time to move on.</p>;
    return (
        <div className="choices">
            <button type="button" onClick={() => game.rest('sleep')}>
                <BedDouble aria-hidden /><b>Sleep</b><span>Recover all health and mana. Every ability is ready again.</span>
            </button>
            <button type="button" onClick={() => game.rest('train')}>
                <Dumbbell aria-hidden /><b>Train</b>
                <span>Recover {TRAIN_HEAL * 100}% of your health. {game.trainingStats.join(', ')} go up by 1 for the rest of the run.</span>
            </button>
        </div>
    );
}

function Encounter() {
    const game = useGame();
    const { event } = game.room;
    const outcome = game.run!.eventOutcome;
    if (!event) return null;
    if (outcome) return <p className="outcome" data-good={outcome.isPositive || undefined}><b>{outcome.name}.</b> {outcome.description}</p>;
    if (game.room.state !== RoomState.ACTIVE) return <p>Whatever was here has gone.</p>;
    const cost = game.offeringCost;
    return (
        <>
            <p><b>{event.title}.</b> {event.description}</p>
            <div className="choices">
                <button type="button" onClick={() => game.faceEvent(false)}><b>Take your chances</b><span>It could be a gift, or a curse.</span></button>
                <button type="button" disabled={game.run!.player.gold < cost} onClick={() => game.faceEvent(true)}>
                    <Coins aria-hidden /><b>Leave {cost} gold first</b><span>An offering rules out anything bad.</span>
                </button>
            </div>
        </>
    );
}

function PuzzleRoom() {
    const game = useGame();
    const { puzzle } = game.room;
    if (!puzzle) return null;
    if (game.room.state !== RoomState.ACTIVE) {
        return <p>{puzzle.solved ? 'Solved. The mechanism falls quiet.' : `The mechanism locks. The answer was “${puzzle.options[puzzle.correctIndex]}”.`}</p>;
    }
    const left = puzzle.maxAttempts - puzzle.attempts;
    return (
        <>
            <p className="question">{puzzle.question}</p>
            <div className="answers">
                {puzzle.options.map((option, i) => <button key={i} type="button" onClick={() => game.answerPuzzle(i)}>{option}</button>)}
            </div>
            <p className="muted" role="status">
                {puzzle.attempts > 0 && `Not that. Hint: ${puzzle.hint} `}
                {left === 1 ? 'One guess left.' : `${left} guesses left.`}
            </p>
        </>
    );
}

function RelicChoice() {
    const game = useGame();
    const offer = game.run!.relicOffers[0];
    return (
        <>
            <p>Relics work for the rest of the run. You can only carry one of these away.</p>
            <div className="choices relics">
                {offer.map(relic => (
                    <button key={relic.id} type="button" data-rarity={relic.rarity} onClick={() => game.chooseRelic(relic.id)}>
                        <b>{relic.name}</b><small>{relic.rarity[0].toUpperCase() + relic.rarity.slice(1)}</small><span>{relic.description}</span>
                    </button>
                ))}
            </div>
            <button type="button" className="quiet" onClick={() => game.chooseRelic(null)}>Take none</button>
        </>
    );
}

/** Chests, altars and spotted traps in a safe room. */
function Contents() {
    const game = useGame();
    const things = game.room.interactables.filter(i =>
        i.type === InteractableType.CHEST || i.type === InteractableType.ALTAR || (i.type === InteractableType.TRAP && i.detected));
    if (things.length === 0) return null;
    const armed = things.some(i => i.type === InteractableType.TRAP && !i.used && !i.disarmed);
    return (
        <section className="contents">
            <h3>In this room</h3>
            <ul>
                {things.map(thing => {
                    if (thing.type === InteractableType.TRAP) {
                        // Mirrors disarmTrap: d20 + bonus against the trap, and a 20 always works.
                        const chance = Math.max(5, Math.min(100, (21 + game.disarmBonus - (thing.disarmDC ?? 10)) * 5));
                        const spent = thing.used || thing.disarmed;
                        return (
                            <li key={thing.id}>
                                <span>{thing.name} <small>{thing.disarmed ? 'disarmed' : thing.used ? 'sprung' : 'guards any chest here'}</small></span>
                                {!spent && <button type="button" onClick={() => game.disarm(thing.id)}>Disarm, {chance}% chance</button>}
                            </li>
                        );
                    }
                    const chest = thing.type === InteractableType.CHEST;
                    return (
                        <li key={thing.id}>
                            <span>{thing.name} {thing.used && <small>{chest ? 'empty' : 'silent'}</small>}</span>
                            {!thing.used && <button type="button" onClick={() => game.open(thing.id)}>{chest ? armed ? 'Open and spring the trap' : 'Open' : 'Pray'}</button>}
                        </li>
                    );
                })}
            </ul>
        </section>
    );
}

function Exits() {
    const game = useGame();
    if (game.exits.length === 0) return null;
    return (
        <nav className="exits" aria-label="Ways down">
            <h3>Ways down</h3>
            <div>
                {game.exits.map((room, i) => {
                    const { name, hint, icon: Icon } = ROOMS[room.type];
                    return (
                        <button key={room.id} type="button" onClick={() => game.move(room.id)}>
                            <Icon aria-hidden /><b>{name}</b><span>{hint}</span><kbd>{i + 1}</kbd>
                        </button>
                    );
                })}
            </div>
        </nav>
    );
}

export function RoomScene() {
    const game = useGame();
    const { phase } = game.run!;
    if (phase === 'relic') return <RelicChoice />;
    return (
        <>
            {phase === 'shop' && <Shop />}
            {phase === 'rest' && <Rest />}
            {phase === 'event' && <Encounter />}
            {phase === 'puzzle' && <PuzzleRoom />}
            {phase === 'explore' && game.room.type === 'rest' && <Rest />}
            <Contents />
            <Exits />
        </>
    );
}
