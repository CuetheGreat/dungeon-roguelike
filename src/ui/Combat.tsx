import { useState } from 'react';
import { Droplets, Hammer, Shield, Sword } from 'lucide-react';
import { AFFIXES, Enemy, EnemyIntent } from '../entities/enemy';
import type { CombatEngine } from '../game/combatEngine';
import { Explain, Floats, Meter, StatusChips, useHitShake } from './bits';
import { useGame } from './game';
import { ENEMY_ICONS, effectName } from './labels';

const INTENT_ICONS: Record<EnemyIntent['kind'], typeof Sword> = { attack: Sword, heavy: Hammer, afflict: Droplets, guard: Shield };

function Intent({ enemy, engine }: { enemy: Enemy; engine: CombatEngine }) {
    if (engine.isIncapacitated(enemy.id)) return <p className="intent">Loses its turn</p>;
    const { intent } = enemy;
    if (!intent) return null;
    const Icon = INTENT_ICONS[intent.kind];
    const range = engine.previewIntent(enemy);
    return (
        <p className="intent" data-kind={intent.kind}>
            <Icon aria-hidden />
            <span>
                {intent.name}
                {range && <b> {range.min === range.max ? range.min : `${range.min} to ${range.max}`} damage</b>}
                {intent.effect && ` and ${effectName(intent.effect)}`}
            </span>
        </p>
    );
}

function EnemyNiche({ enemy, engine, selected, acting, onSelect }: {
    enemy: Enemy; engine: CombatEngine; selected: boolean; acting: boolean; onSelect: () => void;
}) {
    const [image, setImage] = useState<'loading' | 'shown' | 'failed'>('loading');
    const shake = useHitShake(engine, enemy.id);
    const Icon = ENEMY_ICONS[enemy.type] ?? ENEMY_ICONS.monstrosity;
    const dead = enemy.health <= 0;
    return (
        <article className="niche" data-dead={dead || undefined} data-acting={acting || undefined} data-boss={enemy.isBoss} data-enraged={enemy.enraged}>
            {dead ? <p className="intent">Slain</p> : <Intent enemy={enemy} engine={engine} />}
            <div className="niche-frame" ref={shake}>
                <button type="button" className="niche-arch" aria-pressed={selected} aria-label={`Target ${enemy.name}`} aria-disabled={dead} onClick={() => !dead && onSelect()}>
                    {image !== 'shown' && <Icon aria-hidden />}
                    {enemy.imageUrl && image !== 'failed' && (
                        <img src={enemy.imageUrl} alt="" hidden={image === 'loading'} onLoad={() => setImage('shown')} onError={() => setImage('failed')} />
                    )}
                </button>
                <Floats engine={engine} targetId={enemy.id} />
            </div>
            <h3>{enemy.name}</h3>
            <Meter label="Health" value={Math.max(0, enemy.health)} max={enemy.maxHealth} tone="blood" />
            <div className="chips">
                <Explain text={`Attacks must roll ${enemy.defense} or more to hit it.`}><Shield aria-hidden /> {enemy.defense}</Explain>
                {enemy.affix && <Explain className="bad" text={AFFIXES[enemy.affix].description}>{AFFIXES[enemy.affix].name}</Explain>}
                {enemy.enraged && <Explain className="bad" text="Below half health it hits 25% harder.">Enraged</Explain>}
                {!dead && <StatusChips effects={engine.getStatusEffects(enemy.id)} />}
            </div>
        </article>
    );
}

export function Combat({ target, onTarget }: { target: string | undefined; onTarget: (id: string) => void }) {
    const game = useGame();
    const engine = game.combat;
    if (!engine) return <p className="waiting" role="status">Something stirs in the dark…</p>;
    const order = engine.getState().turnOrder;
    const acting = order[engine.getState().currentTurnIndex]?.combatant.id;
    return (
        <>
            <ol className="turn-order" aria-label={`Round ${engine.getState().round}, turn order`}>
                {order.map(({ combatant }) => (
                    <li key={combatant.id} aria-current={combatant.id === acting ? 'step' : undefined} data-player={combatant.isPlayer || undefined}>
                        {combatant.isPlayer ? 'You' : combatant.name}
                    </li>
                ))}
            </ol>
            <div className="niches">
                {game.room.enemies!.map(enemy => (
                    <EnemyNiche key={enemy.id} enemy={enemy} engine={engine} selected={enemy.id === target}
                        acting={enemy.id === game.actingId} onSelect={() => onTarget(enemy.id)} />
                ))}
            </div>
        </>
    );
}
