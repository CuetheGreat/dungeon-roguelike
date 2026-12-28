import type { CombatEvent } from '../game/combatEngine';
import type { Cue } from '../game/gameStore';
import { game } from './game';

// Every sound is synthesised, so there are no audio files to load.
let context: AudioContext | undefined;
let output: GainNode;

function ready(): AudioContext | null {
    const volume = game.profile.settings.sound;
    if (volume === 0) return null;
    if (!context) {
        // Browsers only allow audio after a click or key press; before that there is nothing to play.
        if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return null;
        context = new AudioContext();
        output = context.createGain();
        output.connect(context.destination);
    }
    if (context.state === 'suspended') void context.resume();
    output.gain.value = volume * 0.5;
    return context;
}

function shape(ctx: AudioContext, start: number, length: number, peak: number): GainNode {
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(peak, start + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
    gain.connect(output);
    return gain;
}

function tone(from: number, to: number, length: number, { delay = 0, peak = 0.3, type = 'triangle' as OscillatorType } = {}): void {
    const ctx = ready();
    if (!ctx) return;
    const start = ctx.currentTime + delay;
    const oscillator = ctx.createOscillator();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(from, start);
    oscillator.frequency.exponentialRampToValueAtTime(to, start + length);
    oscillator.connect(shape(ctx, start, length, peak));
    oscillator.start(start);
    oscillator.stop(start + length);
}

function noise(cutoff: number, length: number, { delay = 0, peak = 0.3 } = {}): void {
    const ctx = ready();
    if (!ctx) return;
    const start = ctx.currentTime + delay;
    const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * length), ctx.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = cutoff;
    source.connect(filter).connect(shape(ctx, start, length, peak));
    source.start(start);
}

const chord = (notes: number[], step: number, length: number, peak = 0.18) =>
    notes.forEach((note, i) => tone(note, note, length, { delay: i * step, peak }));

const CUES: Record<Cue, () => void> = {
    step: () => { noise(420, 0.09, { peak: 0.35 }); noise(360, 0.09, { delay: 0.17, peak: 0.28 }); },
    door: () => { tone(95, 60, 0.35, { peak: 0.2 }); noise(700, 0.3, { peak: 0.08 }); },
    coin: () => chord([1320, 1760], 0.06, 0.18, 0.12),
    equip: () => { noise(3200, 0.07, { peak: 0.18 }); tone(620, 480, 0.12, { delay: 0.03, peak: 0.12 }); },
    potion: () => { tone(260, 420, 0.12, { peak: 0.16 }); tone(320, 540, 0.14, { delay: 0.12, peak: 0.16 }); },
    trap: () => { noise(2400, 0.16, { peak: 0.4 }); tone(180, 70, 0.3, { type: 'sawtooth', peak: 0.16 }); },
    level: () => chord([392, 494, 587, 784], 0.08, 0.4),
    relic: () => chord([440, 554, 659, 880], 0.1, 0.6, 0.14),
    victory: () => chord([294, 370, 440], 0.09, 0.4),
    death: () => chord([220, 208, 165, 110], 0.28, 0.9, 0.22),
    win: () => chord([294, 370, 440, 587, 740, 880], 0.14, 1.1),
    wrong: () => tone(160, 120, 0.18, { type: 'square', peak: 0.07 }),
};

/** The gate: a bar dropped on stone, hinges groaning, then footsteps going in. */
export function playGate(): void {
    noise(2600, 0.12, { delay: 0.1, peak: 0.12 });
    noise(900, 0.35, { delay: 0.85, peak: 0.45 });
    tone(140, 55, 0.5, { delay: 0.85, peak: 0.3 });
    tone(58, 92, 1.6, { delay: 0.95, type: 'sawtooth', peak: 0.09 });
    tone(310, 190, 1.3, { delay: 1.1, type: 'sawtooth', peak: 0.025 });
    noise(260, 1.8, { delay: 0.95, peak: 0.25 });
    for (let i = 0; i < 5; i++) noise(400, 0.1, { delay: 2.1 + i * 0.42, peak: 0.3 - i * 0.03 });
}

export const playCue = (cue: Cue) => CUES[cue]();

export function playHit(event: CombatEvent, onPlayer: boolean): void {
    switch (event.kind) {
        case 'damage': noise(onPlayer ? 700 : 1500, 0.12, { peak: 0.35 }); tone(onPlayer ? 120 : 210, 60, 0.14, { peak: 0.25 }); break;
        case 'crit': noise(2600, 0.2, { peak: 0.45 }); tone(300, 50, 0.28, { type: 'sawtooth', peak: 0.2 }); break;
        case 'heal': chord([523, 659], 0.07, 0.25, 0.1); break;
        case 'miss':
        case 'dodge': noise(5000, 0.1, { peak: 0.07 }); break;
        case 'status': tone(340, 250, 0.2, { peak: 0.1 }); break;
        case 'enrage': tone(70, 140, 0.7, { type: 'sawtooth', peak: 0.3 }); break;
        case 'mana': tone(700, 900, 0.15, { peak: 0.08 }); break;
    }
}
