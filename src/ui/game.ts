import { useSyncExternalStore } from 'react';
import { GameStore } from '../game/gameStore';

export const game = new GameStore();

/** Re-renders whenever anything in the store changes. */
export function useGame(): GameStore {
    useSyncExternalStore(game.subscribe, game.getVersion);
    return game;
}
