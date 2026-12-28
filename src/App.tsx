import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { BookOpen, Gem, Map as MapIcon, Settings, Trophy } from 'lucide-react';
import { TOTAL_FLOORS } from './game/constants';
import type { Notice } from './game/gameStore';
import { Combat } from './ui/Combat';
import { DialogName, Guide, HeroSheet, Pack, Records, SettingsDialog } from './ui/Dialogs';
import { DungeonMap } from './ui/DungeonMap';
import { Ending } from './ui/Ending';
import { Hero, combatActions, keyFor } from './ui/Hero';
import { RoomScene } from './ui/Rooms';
import { Title } from './ui/Title';
import { Dialog } from './ui/bits';
import { useGame } from './ui/game';
import { ROOMS } from './ui/labels';
import { playCue, playHit } from './ui/sound';

function Toast({ notice }: { notice: Notice }) {
    const game = useGame();
    useEffect(() => {
        const timer = setTimeout(() => game.dismissNotice(notice.id), 4500);
        return () => clearTimeout(timer);
    }, [game, notice.id]);
    return <button type="button" data-kind={notice.kind} onClick={() => game.dismissNotice(notice.id)}><b>{notice.title}</b> {notice.body}</button>;
}

function Log({ latest }: { latest?: number }) {
    const { log } = useGame().run!;
    const end = useRef<HTMLOListElement>(null);
    useEffect(() => { end.current?.scrollTo({ top: end.current.scrollHeight }); }, [log.at(-1)]);
    const entries = latest ? log.slice(-latest) : log;
    return (
        <ol className={latest ? 'ticker' : 'log'} ref={end} aria-label="What happened" {...(latest ? {} : { tabIndex: 0, role: 'log' })}>
            {entries.map((entry, i) => <li key={log.length - entries.length + i} data-tone={entry.tone}>{entry.text}</li>)}
        </ol>
    );
}

export default function App() {
    const game = useGame();
    const { run, combat } = game;
    const [dialog, setDialog] = useState<DialogName | null>(null);
    const [picked, setPicked] = useState<string>();
    const close = () => setDialog(null);
    const playing = !!run && run.phase !== 'dead' && run.phase !== 'won';

    // A dead target passes the aim on to the next enemy standing.
    const targets = combat?.getValidTargets() ?? [];
    const target = picked && targets.includes(picked) ? picked : targets[0];

    useEffect(() => {
        game.onCue = playCue;
        return () => { game.onCue = () => {}; };
    }, [game]);

    const lastEvent = combat?.events.at(-1)?.seq ?? 0;
    const heard = useRef<{ combat: typeof combat; seq: number }>({ combat: null, seq: 0 });
    useEffect(() => {
        if (heard.current.combat !== combat) heard.current = { combat, seq: 0 };
        for (const event of combat?.events ?? []) if (event.seq > heard.current.seq) playHit(event, event.targetId === run?.player.id);
        heard.current.seq = lastEvent;
    }, [combat, lastEvent, run]);

    // The first run opens with the guide.
    useEffect(() => {
        if (!playing || game.profile.seenGuide) return;
        setDialog('guide');
        game.markGuideSeen();
    }, [game, playing]);

    // Death can come while a dialog is open.
    useEffect(() => { if (!playing) setDialog(null); }, [playing]);

    const onKey = useEffectEvent((e: KeyboardEvent) => {
        if (!playing || dialog || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
        if (e.target instanceof HTMLInputElement) return;
        const key = e.key.toUpperCase();
        if (key === 'P') setDialog('pack');
        else if (key === 'H') setDialog('hero');
        else if (combat) {
            if ((key === 'ARROWLEFT' || key === 'ARROWRIGHT') && targets.length > 0) {
                const step = key === 'ARROWLEFT' ? -1 : 1;
                setPicked(targets.at((targets.indexOf(target!) + step) % targets.length));
            }
            const action = combatActions(game, target).find((a, i) => keyFor(a, i) === key);
            if (action && !action.blocked && game.canAct) action.run();
        } else if (game.canMove && game.exits[Number(key) - 1]) {
            void game.move(game.exits[Number(key) - 1].id);
        } else return;
        e.preventDefault();
    });
    useEffect(() => {
        const listener = (e: KeyboardEvent) => onKey(e);
        addEventListener('keydown', listener);
        return () => removeEventListener('keydown', listener);
    }, []);

    const depth = run ? (run.floor - 1) / (TOTAL_FLOORS - 1) : 0;
    useEffect(() => { document.documentElement.style.setProperty('--depth', `${depth}`); }, [depth]);

    // Room objects keep their identity for a whole run, so the layout only needs computing once.
    const [layers, setLayers] = useState<{ run: typeof run; rooms: ReturnType<typeof roomsByFloor> }>();
    if (run && layers?.run !== run) setLayers({ run, rooms: roomsByFloor(run) });

    const RoomIcon = !run || run.phase === 'relic' ? Gem : ROOMS[game.room.type].icon;
    const map = run && layers?.run === run && (
        <DungeonMap layers={layers.rooms} currentId={run.currentRoomId} exits={game.canMove ? game.exits : []}
            onPick={id => { close(); void game.move(id); }} />
    );

    return (
        <>
            {!run && <Title onOpen={setDialog} />}
            {run && !playing && <Ending />}
            {playing && (
                <div className="game" data-fighting={!!combat || undefined}>
                    <aside className="side-map">{dialog !== 'map' && map}</aside>
                    <header className="bar">
                        <p>Floor {run.floor} <small>of {TOTAL_FLOORS}</small></p>
                        <button type="button" className="icon-button only-narrow" onClick={() => setDialog('map')} aria-label="Map"><MapIcon aria-hidden /></button>
                        <button type="button" className="icon-button" onClick={() => setDialog('guide')} aria-label="How to play"><BookOpen aria-hidden /></button>
                        <button type="button" className="icon-button" onClick={() => setDialog('records')} aria-label="Records"><Trophy aria-hidden /></button>
                        <button type="button" className="icon-button" onClick={() => setDialog('settings')} aria-label="Settings"><Settings aria-hidden /></button>
                    </header>
                    <main className="stage" key={run.currentRoomId}>
                        {run.phase === 'combat' ? (
                            <><h1>{ROOMS[game.room.type].name}</h1><Combat target={target} onTarget={setPicked} /></>
                        ) : (
                            <div className="scene">
                                <div className="scene-head">
                                    <div className="alcove"><RoomIcon aria-hidden /></div>
                                    <div>
                                        <h1>{run.phase === 'relic' ? 'Choose a relic' : ROOMS[game.room.type].name}</h1>
                                        {run.phase !== 'relic' && <p className="lede">{game.room.description}</p>}
                                    </div>
                                </div>
                                <RoomScene />
                            </div>
                        )}
                        <Log latest={3} />
                    </main>
                    <aside className="side-log"><Log /></aside>
                    <Hero target={target} onOpen={setDialog} />
                </div>
            )}
            {dialog === 'pack' && playing && <Pack onClose={close} />}
            {dialog === 'hero' && playing && <HeroSheet onClose={close} />}
            {dialog === 'map' && playing && <Dialog title="Map" onClose={close}>{map}</Dialog>}
            {dialog === 'settings' && <SettingsDialog onClose={close} onGuide={() => setDialog('guide')} />}
            {dialog === 'guide' && <Guide onClose={close} />}
            {dialog === 'records' && <Records onClose={close} />}
            <div className="toasts" role="status">{game.notices.map(n => <Toast key={n.id} notice={n} />)}</div>
        </>
    );
}

const roomsByFloor = (run: NonNullable<ReturnType<typeof useGame>['run']>) => run.layers.map(ids => ids.map(id => run.rooms.get(id)!));
