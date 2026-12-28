import { useState } from 'react';
import { Backpack, Coins, LogOut, Shield, Sword } from 'lucide-react';
import type { Ability } from '../entities/player';
import { getXPForNextLevel, getXPProgress } from '../game/constants';
import { Explain, Floats, Meter, StatusChips, useHitShake } from './bits';
import { useGame } from './game';
import { CLASSES } from './labels';

export interface Action {
    id: string;
    name: string;
    detail: string;
    cost?: string;
    blocked: string | null;
    icon?: typeof Sword;
    run: () => void;
}

/** The combat actions in key order: 1 to 9, then G and F. */
export function combatActions(game: ReturnType<typeof useGame>, target: string | undefined): Action[] {
    const engine = game.combat;
    if (!engine || !game.run) return [];
    const cost = (a: Ability) => [
        a.manaCost ? `${a.manaCost} mana` : '',
        a.resourceCost?.type === 'health' && a.resourceCost.percent ? `${a.resourceCost.percent}% health` : '',
    ].filter(Boolean).join(', ');
    const flee = game.fleeChance;
    return [
        { id: 'attack', name: 'Attack', icon: Sword, detail: 'Strike with your weapon. Costs nothing.', blocked: null, run: () => target && game.attack(target) },
        ...game.run.player.getAllAbilities().map((a): Action => ({
            id: a.id, name: a.name, cost: cost(a), blocked: engine.abilityBlockedReason(a),
            detail: `${a.description}${a.cooldown ? ` Then rests ${a.cooldown} turn${a.cooldown === 1 ? '' : 's'}.` : ''}`,
            run: () => game.useAbility(a.id, target),
        })),
        { id: 'guard', name: 'Guard', icon: Shield, detail: 'Halve all damage until your next turn and recover some mana.', blocked: null, run: () => game.guard() },
        {
            id: 'flee', name: 'Flee', icon: LogOut, cost: flee ? `${flee}%` : undefined,
            detail: flee ? 'Leave the fight with no reward. If it fails, you lose your turn.' : 'There is no way out of this chamber.',
            blocked: flee ? null : 'No escape', run: () => game.flee(),
        },
    ];
}

export const keyFor = (action: Action, index: number) =>
    action.id === 'guard' ? 'G' : action.id === 'flee' ? 'F' : index < 9 ? `${index + 1}` : null;

export function Hero({ target, onOpen }: { target: string | undefined; onOpen: (dialog: 'pack' | 'hero') => void }) {
    const game = useGame();
    const { player } = game.run!;
    const [described, setDescribed] = useState<string | null>(null);
    const shake = useHitShake(game.combat, player.id);
    const { icon: ClassIcon, name: className } = CLASSES[player.playerClass];
    const resource = player.getClassResource();
    const actions = combatActions(game, target);
    const shown = actions.find(a => a.id === described);
    const potions = player.inventory.filter(i => i.consumeEffect).length;
    return (
        <section className="hero" aria-label="Your hero" ref={shake} data-hurt={player.stats.health <= player.getMaxHealth() * 0.25 || undefined}>
            <div className="hero-self">
                <button type="button" className="hero-name" onClick={() => onOpen('hero')}>
                    <ClassIcon aria-hidden />
                    <span><b>{player.name}</b><small>Level {player.level} {className}</small></span>
                </button>
                <div className="hero-meters">
                    <Meter label="Health" value={player.stats.health} max={player.getMaxHealth()} tone="blood" />
                    <Meter label="Mana" value={player.stats.mana} max={player.getMaxMana()} tone="mana" />
                    {resource && (
                        <div className="pips" role="img" aria-label={`${resource.name}: ${resource.current} of ${resource.max}`}>
                            <span>{resource.name}</span>
                            {Array.from({ length: resource.max }, (_, i) => <i key={i} data-full={i < resource.current || undefined} />)}
                        </div>
                    )}
                    <div className="xp" style={{ '--fill': getXPProgress(player.level, player.experience) / 100 } as React.CSSProperties}
                        role="img" aria-label={`${player.experience} of ${getXPForNextLevel(player.level)} experience`} />
                </div>
                <div className="chips">
                    <Explain text={`Enemies must roll ${player.getDefense()} or more to hit you.`}><Shield aria-hidden /> {player.getDefense()}</Explain>
                    <Explain text="Spend it with merchants, or leave it as an offering."><Coins aria-hidden /> {player.gold}</Explain>
                    <button type="button" className="chip" onClick={() => onOpen('pack')}><Backpack aria-hidden /> Pack {player.inventory.length}{potions > 0 && `, ${potions} to drink`}</button>
                    {game.combat?.isGuarding() && <Explain className="good" text="Damage is halved until your next turn.">Guarding</Explain>}
                    {game.combat && <StatusChips effects={game.combat.getStatusEffects(player.id)} />}
                </div>
                {game.combat && <Floats engine={game.combat} targetId={player.id} />}
            </div>
            {game.combat && (
                <div className="actions" data-waiting={!game.canAct || undefined}>
                    <div className="action-list">
                        {actions.map((action, i) => {
                            const key = keyFor(action, i);
                            const off = !game.canAct || !!action.blocked;
                            return (
                                // aria-disabled, not disabled: keyboard focus must survive the enemy's turn
                                <button key={action.id} type="button" aria-disabled={off} data-blocked={!!action.blocked || undefined}
                                    aria-describedby="action-detail"
                                    onClick={() => (off ? setDescribed(action.id) : action.run())}
                                    onPointerEnter={() => setDescribed(action.id)} onFocus={() => setDescribed(action.id)}>
                                    {action.icon && <action.icon aria-hidden />}
                                    <b>{action.name}</b>
                                    <small>{action.blocked ?? action.cost}</small>
                                    {key && <kbd>{key}</kbd>}
                                </button>
                            );
                        })}
                    </div>
                    <p id="action-detail">
                        {shown ? shown.detail : game.canAct ? 'Your turn. Pick a target, then an action.' : 'Wait for your turn.'}
                    </p>
                </div>
            )}
        </section>
    );
}
