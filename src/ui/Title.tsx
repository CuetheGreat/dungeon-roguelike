import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { DungeonGenerator } from '../integration/dungeonGenerator';
import { PlayerClass } from '../entities/player';
import { DIFFICULTIES, Difficulty } from '../game/constants';
import { today } from '../game/gameStore';
import { DungeonMap } from './DungeonMap';
import type { DialogName } from './Dialogs';
import { Gateway } from './Scenery';
import { Dialog } from './bits';
import { useGame } from './game';
import { CLASSES } from './labels';
import { playGate } from './sound';

/** Bar down, gates open, walk in. Matches the timing in gate3d.ts. */
const ENTER_MS = 4300;

const randomSeed = () => Math.random().toString(36).slice(2, 10);

export function Title({ onOpen }: { onOpen: (dialog: DialogName) => void }) {
    const game = useGame();
    const [save] = useState(() => game.peekSave());
    const [playerClass, setPlayerClass] = useState(PlayerClass.FIGHTER);
    const [name, setName] = useState('');
    const [difficulty, setDifficulty] = useState<Difficulty>('normal');
    const [seed, setSeed] = useState(randomSeed);
    const [daily, setDaily] = useState(false);
    const [failed, setFailed] = useState(false);
    const [drawn, setDrawn] = useState(false);
    const [entering, setEntering] = useState(false);
    const [showMap, setShowMap] = useState(false);

    // The map beside the form is the dungeon you are about to enter.
    const mapSeed = useDeferredValue(daily ? `daily-${today()}` : seed.trim() || 'empty');
    const layers = useMemo(() => {
        const generator = new DungeonGenerator(mapSeed);
        generator.generate();
        return generator.getLayers().map(layer => layer.rooms);
    }, [mapSeed]);
    const playedToday = game.profile.history.find(r => r.daily === today());

    const start = () => game.startRun({ playerClass, name, seed, difficulty, daily });
    const descend = () => {
        if (!drawn || matchMedia('(prefers-reduced-motion: reduce)').matches) return start();
        setEntering(true);
        playGate();
    };
    // The run starts when the walk ends, or as soon as the player presses anything.
    useEffect(() => {
        if (!entering) return;
        const timer = setTimeout(start, ENTER_MS);
        const skip = (e: Event) => { if (!(e as KeyboardEvent).repeat) start(); }; // Enter may still be held from the button
        addEventListener('pointerdown', skip);
        addEventListener('keydown', skip);
        return () => {
            clearTimeout(timer);
            removeEventListener('pointerdown', skip);
            removeEventListener('keydown', skip);
        };
        // The form is locked while entering, so what `start` captured cannot change.
    }, [entering]);

    return (
        <main className="title" data-scenery={drawn || undefined} data-entering={entering || undefined}>
            {game.profile.settings.scenery && <Gateway opening={entering} onReady={setDrawn} />}
            <div className="title-map" inert={entering}><DungeonMap layers={layers} /></div>
            <div className="title-gate" />
            {entering && <p className="skip">Press anything to skip</p>}
            {showMap && <Dialog title="Map" onClose={() => setShowMap(false)}><DungeonMap layers={layers} /></Dialog>}
            <form inert={entering} onSubmit={e => { e.preventDefault(); if (!entering) descend(); }}>
                <h1>Dungeon Roguelike</h1>
                <p className="lede">Twenty floors down, one life, and a map you can see from the start.</p>

                {save && (
                    <div className="resume">
                        <button type="button" className="primary" onClick={() => setFailed(!game.continueRun())}>Continue as {save.name}</button>
                        <p>Level {save.level} {CLASSES[save.playerClass].name} on floor {save.floor}. Starting a new run replaces it.</p>
                        {failed && <p role="alert">That save can’t be read. Start a new run below.</p>}
                    </div>
                )}

                <fieldset className="classes">
                    <legend>Who goes down?</legend>
                    {Object.values(PlayerClass).map(id => {
                        const { name: label, icon: Icon, pitch, trait } = CLASSES[id];
                        return (
                            <label key={id}>
                                <input type="radio" name="class" checked={playerClass === id} onChange={() => setPlayerClass(id)} />
                                <Icon aria-hidden /><b>{label}</b><span>{pitch}</span>
                                {playerClass === id && <span className="trait">{trait}</span>}
                            </label>
                        );
                    })}
                    <p className="class-note">{CLASSES[playerClass].pitch} <b>{CLASSES[playerClass].trait}</b></p>
                </fieldset>

                <label className="field">Name
                    <input value={name} onChange={e => setName(e.target.value)} maxLength={24} placeholder="Nameless" autoComplete="off" />
                </label>

                <div className="setup">
                    <fieldset className="segments">
                        <legend>Dungeon</legend>
                        <label><input type="radio" name="daily" checked={!daily} onChange={() => setDaily(false)} />A new one</label>
                        <label><input type="radio" name="daily" checked={daily} onChange={() => setDaily(true)} />Today’s</label>
                    </fieldset>
                    {!daily && (
                        <fieldset className="segments">
                            <legend>Difficulty</legend>
                            {(Object.keys(DIFFICULTIES) as Difficulty[]).map(id => (
                                <label key={id}><input type="radio" name="difficulty" checked={difficulty === id} onChange={() => setDifficulty(id)} />{DIFFICULTIES[id].name}</label>
                            ))}
                        </fieldset>
                    )}
                </div>
                <p className="muted">
                    {daily ? `The same dungeon for everyone today, on Normal.${playedToday ? ` You last scored ${playedToday.score}.` : ''}` : DIFFICULTIES[difficulty].description}
                </p>
                {!daily && (
                    <div className="field">
                        <label htmlFor="seed">Seed</label>
                        <span className="with-button">
                            <input id="seed" value={seed} onChange={e => setSeed(e.target.value)} maxLength={40} autoComplete="off" spellCheck={false} />
                            <button type="button" onClick={() => setSeed(randomSeed())}>Draw another</button>
                        </span>
                    </div>
                )}

                <button type="submit" className={save ? '' : 'primary'}>Start the descent</button>
                <p className="title-links">
                    <button type="button" className="quiet see-map" onClick={() => setShowMap(true)}>See the map</button>
                    <button type="button" className="quiet" onClick={() => onOpen('guide')}>How to play</button>
                    <button type="button" className="quiet" onClick={() => onOpen('records')}>Records</button>
                    <button type="button" className="quiet" onClick={() => onOpen('settings')}>Settings</button>
                </p>
            </form>
        </main>
    );
}
