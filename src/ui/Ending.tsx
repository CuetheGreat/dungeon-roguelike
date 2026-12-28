import { useState } from 'react';
import { DIFFICULTIES } from '../game/constants';
import { recordLine } from './Dialogs';
import { useGame } from './game';

export function Ending() {
    const game = useGame();
    const run = game.run!;
    const { stats, player } = run;
    const won = run.phase === 'won';
    const record = game.profile.history[0];
    const best = Math.max(0, ...game.profile.history.slice(1).map(r => r.score));
    const [copied, setCopied] = useState('');
    const facts: [string, number][] = [
        ['Floor', run.floor], ['Level', player.level], ['Enemies killed', stats.enemiesDefeated], ['Elites killed', stats.elitesDefeated],
        ['Relics', player.relics.length], ['Gold collected', stats.goldCollected], ['Traps disarmed', stats.trapsDisarmed],
    ];
    const copy = () => navigator.clipboard
        .writeText(`Dungeon Roguelike${run.daily ? `, daily ${run.daily}` : ''}\n${recordLine(record)}\nScore ${run.score} (${DIFFICULTIES[run.difficulty].name}, seed ${run.seed})`)
        .then(() => setCopied('Result copied'), () => setCopied('The browser blocked copying'));
    return (
        <main className="ending" data-won={won || undefined}>
            <h1>{won ? 'The dungeon is yours' : `${player.name} died on floor ${run.floor}`}</h1>
            <p className="lede">
                {won ? `${player.name} climbs back into daylight. Few people do.` : `Killed by ${run.cause}. ${run.floor >= 15 ? 'The bottom was close.' : 'The dungeon keeps what you carried.'}`}
            </p>
            <p className="score"><b>{run.score}</b> points{run.score! > best && best > 0 && ', your best yet'}</p>
            <dl className="facts">{facts.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
            <div className="dialog-actions">
                <button type="button" className="primary" onClick={() => game.startRun({ playerClass: player.playerClass, name: player.name, difficulty: run.difficulty })}>Go down again</button>
                {!run.daily && <button type="button" onClick={() => game.startRun({ playerClass: player.playerClass, name: player.name, difficulty: run.difficulty, seed: run.seed })}>Retry this dungeon</button>}
                <button type="button" onClick={copy}>Copy result</button>
                <button type="button" onClick={() => game.leaveRun()}>Go to title</button>
            </div>
            <p role="status">{copied}</p>
        </main>
    );
}
