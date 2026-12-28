import { ReactNode, useEffect, useId, useLayoutEffect, useRef } from 'react';
import { CircleDot, X } from 'lucide-react';
import type { CombatEngine, StatusEffect } from '../game/combatEngine';
import { EFFECTS } from '../game/combatEngine';
import { Item } from '../entities/item';
import { useGame } from './game';
import { artOf, tintOf } from './itemArt';
import { EFFECT_ICONS, RARITIES, itemLines } from './labels';
import type { PackSort } from './packSort';

export function Meter({ label, value, max, tone }: { label: string; value: number; max: number; tone: string }) {
    return (
        <div className="meter" data-tone={tone} role="meter" aria-label={label} aria-valuenow={value} aria-valuemin={0} aria-valuemax={max}
            style={{ '--fill': max ? Math.max(0, Math.min(1, value / max)) : 0 } as React.CSSProperties}>
            <span>{label}</span><span>{value}/{max}</span>
        </div>
    );
}

/** A term that explains itself when pressed. The native popover handles dismissal and stacking. */
export function Explain({ children, text, className = '' }: { children: ReactNode; text: string; className?: string }) {
    const id = useId();
    return (
        <>
            <button type="button" className={`chip ${className}`} popoverTarget={id}>{children}</button>
            <div id={id} popover="auto" className="explain">{text}</div>
        </>
    );
}

export function StatusChips({ effects }: { effects: StatusEffect[] }) {
    return effects.map(effect => {
        const Icon = EFFECT_ICONS[effect.type] ?? CircleDot;
        const { category, description } = EFFECTS[effect.type];
        const good = category === 'buff' || category === 'hot';
        const turns = `${effect.remainingTurns} turn${effect.remainingTurns === 1 ? '' : 's'}`;
        return (
            <Explain key={effect.id} className={good ? 'good' : 'bad'} text={`${description} ${turns} left.`}>
                <Icon aria-hidden /> {EFFECTS[effect.type].name} {effect.remainingTurns}
            </Explain>
        );
    });
}

/** Damage numbers. Each event keeps its key, so its animation plays once and stays finished. */
export function Floats({ engine, targetId }: { engine: CombatEngine; targetId: string }) {
    const events = engine.events.filter(e => e.targetId === targetId).slice(-5);
    return (
        <div className="floats" aria-hidden>
            {events.filter(e => e.kind === 'damage' || e.kind === 'crit').map(e => (
                <svg key={`cut${e.seq}`} className="cut" data-kind={e.kind} viewBox="0 0 100 100" preserveAspectRatio="none" style={{ '--turn': `${(e.seq * 67) % 90 - 45}deg` } as React.CSSProperties}>
                    <path d="M2 52C30 44 70 44 98 48 70 50 30 53 2 52Z" />
                </svg>
            ))}
            {events.map(e => <span key={e.seq} data-kind={e.kind} style={{ '--lane': e.seq % 4 } as React.CSSProperties}>{e.text}</span>)}
        </div>
    );
}

/** Jolts an element each time its owner is hurt. */
export function useHitShake(engine: CombatEngine | null, targetId: string) {
    const ref = useRef<HTMLDivElement>(null);
    const lastHit = engine?.events.findLast(e => e.targetId === targetId && (e.kind === 'damage' || e.kind === 'crit'))?.seq ?? 0;
    useEffect(() => {
        if (!lastHit || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        ref.current?.animate(
            [{ translate: '0' }, { translate: '-7px 2px' }, { translate: '6px -2px' }, { translate: '-3px' }, { translate: '0' }],
            { duration: 260, easing: 'ease-out' });
    }, [lastHit]);
    return ref;
}

export function Dialog({ title, onClose, wide, children }: { title: string; onClose: () => void; wide?: boolean; children: ReactNode }) {
    const ref = useRef<HTMLDialogElement>(null);
    const heading = useId();
    // Before children's effects run, so they can measure and scroll what they show.
    useLayoutEffect(() => {
        const dialog = ref.current!;
        dialog.showModal();
        return () => dialog.close();
    }, []);
    return (
        <dialog ref={ref} className={wide ? 'wide' : undefined} aria-labelledby={heading} onCancel={e => { e.preventDefault(); onClose(); }}
            onClick={e => { if (e.target === ref.current) onClose(); }}>
            <div className="dialog-body">
                <header>
                    <h2 id={heading}>{title}</h2>
                    <button type="button" className="icon-button" onClick={onClose} aria-label="Close"><X aria-hidden /></button>
                </header>
                {children}
            </div>
        </dialog>
    );
}

export function ItemArt({ item }: { item: Item }) {
    return (
        <svg className="item-art" viewBox="-17 -17 34 34" data-lean={item.type === 'weapon' || undefined} style={{ '--tint': tintOf(item) } as React.CSSProperties} aria-hidden>
            {artOf(item).map(([paint, d]) => <path key={d} className={paint} d={d} fillRule="evenodd" />)}
        </svg>
    );
}

export function PackSorter() {
    const game = useGame();
    const { packSort } = game.profile.settings;
    const group = useId(); // the merchant's sorter can be on the page behind the pack's
    return (
        <fieldset className="segments small" aria-label="Sort by">
            {([['best', 'Best'], ['newest', 'Newest'], ['name', 'Name']] as [PackSort, string][]).map(([value, name]) => (
                <label key={value}><input type="radio" name={group} checked={packSort === value} onChange={() => game.updateSettings({ packSort: value })} />{name}</label>
            ))}
        </fieldset>
    );
}

export function ItemRow({ item, worn, count = 1, children }: { item: Item; worn?: Item | null; count?: number; children?: ReactNode }) {
    return (
        <li className="item" data-rarity={item.rarity}>
            <ItemArt item={item} />
            <div>
                <h4>{item.name} {count > 1 && `×${count} `}<small>{RARITIES[item.rarity]}</small></h4>
                <p>{itemLines(item).join('. ') || item.description}</p>
                {worn && <p className="worn">You are using {worn.name}: {itemLines(worn).join('. ')}</p>}
            </div>
            {children && <div className="item-actions">{children}</div>}
        </li>
    );
}
