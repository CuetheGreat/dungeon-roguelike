import { existsSync } from 'node:fs';
import { expect, it } from 'vitest';
import { createInteractable, InteractableType } from '../../src/dungeon/Interactable';
import { PlayerClass } from '../../src/entities/player';
import { GameStore } from '../../src/game/gameStore';
import { viewOf } from '../../src/ui/Scenery';

it('the 3D room follows the game without giving away a hidden trap', () => {
    const store = new GameStore(async () => {}, true);
    store.startRun({ playerClass: PlayerClass.FIGHTER, name: 'Eyes', seed: 'scenery' });
    expect(viewOf(store).doors).toHaveLength(store.exits.length);

    const trap = { ...createInteractable(InteractableType.TRAP, 1), detected: false, used: false, disarmed: false };
    store.room.interactables = [trap];
    expect(viewOf(store).trap).toBe('hidden');
    trap.detected = true;
    expect(viewOf(store).trap).toBe('armed');
    trap.used = true;
    expect(viewOf(store).trap).toBe('sprung');
    trap.disarmed = true;
    expect(viewOf(store).trap).toBe('disarmed');
});

it('every region has its textures', () => {
    for (const region of ['cellars', 'catacombs', 'crystal', 'furnace']) {
        for (const part of ['wall', 'wall-n', 'floor', 'floor-n']) expect(existsSync(`src/assets/rooms/${region}-${part}.jpg`), `${region}-${part}`).toBe(true);
    }
});
