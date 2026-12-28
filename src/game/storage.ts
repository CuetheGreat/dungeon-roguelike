import type { PlayerClass } from '../entities/player';
import type { Difficulty } from './constants';

const RUN_KEY = 'dungeon_roguelike_save';
const PROFILE_KEY = 'dungeon_roguelike_profile';
const HISTORY_LIMIT = 30;

export interface RunRecord {
    endedAt: number;
    name: string;
    playerClass: PlayerClass;
    level: number;
    floor: number;
    won: boolean;
    score: number;
    difficulty: Difficulty;
    seed: string;
    /** Date (YYYY-MM-DD) if this was a daily run */
    daily?: string;
    /** What killed you */
    cause?: string;
}

export interface Settings {
    sound: number;
    /** Multiplies the pause between enemy turns: 1 is normal, 0.4 fast */
    pace: number;
    /** Draw the 3D rooms */
    scenery: boolean;
    packSort: 'best' | 'newest' | 'name';
}

export interface Profile {
    history: RunRecord[];
    achievements: string[];
    settings: Settings;
    /** The how-to-play guide has been shown */
    seenGuide: boolean;
}

const EMPTY_PROFILE: Profile = { history: [], achievements: [], settings: { sound: 0.5, pace: 1, scenery: true, packSort: 'best' }, seenGuide: false };

// Storage can be missing (tests) or refuse writes (private browsing, full quota).
function read(key: string): unknown {
    try {
        const raw = globalThis.localStorage?.getItem(key);
        return raw ? JSON.parse(raw) : null;
    } catch {
        return null;
    }
}

function write(key: string, value: unknown): boolean {
    try {
        globalThis.localStorage?.setItem(key, JSON.stringify(value));
        return true;
    } catch (error) {
        console.warn('Could not save:', error);
        return false;
    }
}

export const loadRun = (): unknown => read(RUN_KEY);
export const saveRun = (run: object): boolean => write(RUN_KEY, run);
export function clearRun(): void {
    try { globalThis.localStorage?.removeItem(RUN_KEY); } catch { /* nothing stored */ }
}

export function loadProfile(): Profile {
    const saved = read(PROFILE_KEY) as Partial<Profile> | null;
    return {
        history: Array.isArray(saved?.history) ? saved.history : [],
        achievements: Array.isArray(saved?.achievements) ? saved.achievements : [],
        settings: { ...EMPTY_PROFILE.settings, ...saved?.settings },
        seenGuide: saved?.seenGuide ?? false,
    };
}

export function saveProfile(profile: Profile): void {
    write(PROFILE_KEY, { ...profile, history: profile.history.slice(0, HISTORY_LIMIT) });
}
