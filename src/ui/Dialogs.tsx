import { Check, Lock } from 'lucide-react';
import { ACHIEVEMENTS } from '../game/achievements';
import { DIFFICULTIES, getXPForNextLevel } from '../game/constants';
import type { RunRecord } from '../game/storage';
import { Dialog } from './bits';
import { useGame } from './game';
import { CLASSES, bonusLines } from './labels';
import { playCue } from './sound';

export type DialogName = 'pack' | 'hero' | 'settings' | 'guide' | 'records' | 'map';
type Close = { onClose: () => void };

export function HeroSheet({ onClose }: Close) {
    const { run } = useGame();
    const { player } = run!;
    const signed = (n: number) => (n >= 0 ? `+${n}` : `${n}`);
    const facts: [string, string | number][] = [
        ['Attack bonus', signed(player.getWeaponHitBonus())], ['Armor class', player.getDefense()], ['Speed', player.getSpeed()],
        ['Critical chance', `${player.getCritChance()}%`], ['Critical damage', `${player.getCritMultiplier()}×`],
        ['Experience', `${player.experience} of ${getXPForNextLevel(player.level)}`],
    ];
    return (
        <Dialog title={player.name} onClose={onClose} wide>
            <p>{CLASSES[player.playerClass].trait}</p>
            <div className="columns">
                <section>
                    <h3>Scores</h3>
                    <dl className="facts">
                        {Object.entries(player.stats.abilityScores).map(([name, score]) => (
                            <div key={name}><dt>{name}</dt><dd>{score} <small>{signed(player.getAbilityScoreModifier(score))}</small></dd></div>
                        ))}
                        {facts.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}
                    </dl>
                    {player.activeBuffs.length > 0 && <h3>Blessings and curses</h3>}
                    <ul className="plain">
                        {player.activeBuffs.map(b => <li key={b.name}><b>{b.name}</b> {bonusLines(b.bonuses).join(', ')}, {b.remainingTurns} turns left</li>)}
                    </ul>
                </section>
                <section>
                    <h3>Abilities</h3>
                    <ul className="plain">
                        {player.getAllAbilities().map(a => (
                            <li key={a.id}><b>{a.name}</b> {a.description} <small>{[a.manaCost && `${a.manaCost} mana`, a.cooldown && `${a.cooldown} turn cooldown`].filter(Boolean).join(', ')}</small></li>
                        ))}
                    </ul>
                    <h3>Relics</h3>
                    {player.relics.length === 0 && <p>None yet. Every third level and every elite offers a choice of three.</p>}
                    <ul className="plain">{player.relics.map(r => <li key={r.id}><b>{r.name}</b> {r.description}</li>)}</ul>
                </section>
            </div>
        </Dialog>
    );
}

export function SettingsDialog({ onClose, onGuide }: Close & { onGuide: () => void }) {
    const game = useGame();
    const { sound, pace, scenery } = game.profile.settings;
    return (
        <Dialog title="Settings" onClose={onClose}>
            <label className="field">Sound
                <input type="range" min={0} max={1} step={0.1} value={sound} aria-valuetext={sound ? `${Math.round(sound * 100)}%` : 'Off'}
                    onChange={e => { game.updateSettings({ sound: Number(e.target.value) }); playCue('coin'); }} />
            </label>
            <fieldset className="segments">
                <legend>Enemy turns</legend>
                {[[1.6, 'Slow'], [1, 'Normal'], [0.35, 'Fast']].map(([value, name]) => (
                    <label key={name}><input type="radio" name="pace" checked={pace === value} onChange={() => game.updateSettings({ pace: Number(value) })} />{name}</label>
                ))}
            </fieldset>
            <fieldset className="segments">
                <legend>Rooms</legend>
                <label><input type="radio" name="scenery" checked={scenery} onChange={() => game.updateSettings({ scenery: true })} />3D</label>
                <label><input type="radio" name="scenery" checked={!scenery} onChange={() => game.updateSettings({ scenery: false })} />Plain</label>
            </fieldset>
            <p className="muted">Choose plain if the game runs slowly or drains your battery.</p>
            <div className="dialog-actions">
                <button type="button" onClick={onGuide}>How to play</button>
                {game.run && <button type="button" onClick={() => { onClose(); game.leaveRun(); }}>Save and go to title</button>}
            </div>
            {game.run && <p className="muted">Seed {game.run.seed}, {DIFFICULTIES[game.run.difficulty].name}. The run is saved after every room. Leave mid-fight and that fight starts over.</p>}
        </Dialog>
    );
}

export function Guide({ onClose }: Close) {
    return (
        <Dialog title="How to play" onClose={onClose}>
            <div className="prose">
                <p>Get to floor 20 and kill what lives there. When you die, the run is over.</p>
                <h3>Choose a way down</h3>
                <p>The map shows every room from the start. Each step takes you one floor deeper and closes the rooms you passed, so look a few floors ahead for a campfire or a merchant.</p>
                <h3>Read your enemies</h3>
                <p>Above each enemy is what it will do next and how much it will hurt. Guard against a heavy blow. Stun an enemy and it loses the turn.</p>
                <h3>Spend what you have</h3>
                <p>A won fight gives back a tenth of your health and a third of your mana. Potions can be drunk once per turn without ending it.</p>
                <h3>Search the room</h3>
                <p>Once a room is safe, open its chests. A trap guards the chests in its room, so disarm it first or take the hit.</p>
                <h3>Keys</h3>
                <dl className="keys">
                    <div><dt><kbd>1</kbd> to <kbd>9</kbd></dt><dd>Use an action, or take a way down</dd></div>
                    <div><dt><kbd>←</kbd> <kbd>→</kbd></dt><dd>Change target</dd></div>
                    <div><dt><kbd>G</kbd> <kbd>F</kbd></dt><dd>Guard, flee</dd></div>
                    <div><dt><kbd>P</kbd> <kbd>H</kbd></dt><dd>Pack, hero</dd></div>
                </dl>
            </div>
        </Dialog>
    );
}

export const recordLine = (r: RunRecord) =>
    `${r.name}, level ${r.level} ${CLASSES[r.playerClass]?.name ?? r.playerClass}: ${r.won ? 'cleared the dungeon' : `died on floor ${r.floor}${r.cause ? ` to ${r.cause}` : ''}`}`;

export function Records({ onClose }: Close) {
    const { profile } = useGame();
    return (
        <Dialog title="Records" onClose={onClose} wide>
            <div className="columns">
                <section>
                    <h3>Past runs</h3>
                    {profile.history.length === 0 && <p>No runs yet. They are listed here when they end.</p>}
                    <ol className="plain">
                        {profile.history.map(r => (
                            <li key={r.endedAt}><b>{r.score}</b> {recordLine(r)} <small>{DIFFICULTIES[r.difficulty].name}, {r.daily ? `daily ${r.daily}` : `seed ${r.seed}`}</small></li>
                        ))}
                    </ol>
                </section>
                <section>
                    <h3>Achievements, {profile.achievements.length} of {ACHIEVEMENTS.length}</h3>
                    <ul className="plain achievements">
                        {ACHIEVEMENTS.map(a => {
                            const earned = profile.achievements.includes(a.id);
                            return (
                                <li key={a.id} data-earned={earned || undefined}>
                                    {earned ? <Check aria-label="Earned" /> : <Lock aria-label="Not earned" />}<span><b>{a.name}</b> {a.description}</span>
                                </li>
                            );
                        })}
                    </ul>
                </section>
            </div>
        </Dialog>
    );
}
