import { useEffect, useRef, useState } from 'react';
import { RoomState } from '../dungeon/room';
import { InteractableType } from '../dungeon/Interactable';
import type { GameStore } from '../game/gameStore';
import { useGame } from './game';
import { REGIONS } from './labels';
import type { RoomRenderer, RoomView } from './room3d';

/** True from the moment a hostile room is entered, before its monsters have loaded. */
export const isFighting = (game: GameStore) => game.run!.phase === 'combat' || (game.busy && game.room.isHostileRoom());

export function viewOf(game: GameStore): RoomView {
    const run = game.run!;
    const { room } = game;
    const kinds = (type: InteractableType) => room.interactables.filter(i => i.type === type);
    const trap = kinds(InteractableType.TRAP)[0];
    const wentWell = room.type === 'event' ? run.eventOutcome?.isPositive : room.type === 'puzzle' ? room.puzzle?.solved : true;
    return {
        id: room.id,
        type: room.type,
        region: REGIONS.findLastIndex(r => run.floor >= r.from),
        doors: (run.layers[room.level] ?? []).filter(id => room.connections.includes(id)),
        open: game.canMove,
        state: room.state === RoomState.ACTIVE ? 'active' : wentWell ? 'done' : 'bad',
        chests: kinds(InteractableType.CHEST).map(c => c.used),
        altar: kinds(InteractableType.ALTAR).some(a => !a.used),
        trap: !trap ? 'none' : trap.disarmed ? 'disarmed' : trap.used ? 'sprung' : trap.detected ? 'armed' : 'hidden',
        fighting: isFighting(game),
    };
}

/** Loads a 3D scene onto a canvas and cleans up after it. `make` has to be the same function on every render. */
function useScene<T extends { dispose(): void }>(make: (canvas: HTMLCanvasElement) => Promise<() => T>, onReady: (ready: boolean) => void) {
    const canvas = useRef<HTMLCanvasElement>(null);
    const [renderer, setRenderer] = useState<T>();

    useEffect(() => {
        let made: T | undefined;
        let gone = false;
        make(canvas.current!)
            .then(build => {
                if (gone) return;
                made = build();
                setRenderer(made);
                onReady(true);
            })
            // No WebGL, or offline before the first visit finished: the plain background stays.
            .catch(error => console.warn('Playing without 3D rooms:', error));
        return () => {
            gone = true;
            made?.dispose();
            setRenderer(undefined);
            onReady(false);
        };
    }, [make, onReady]);
    return [canvas, renderer] as const;
}

const makeRoom = async (canvas: HTMLCanvasElement) => {
    const { RoomRenderer } = await import('./room3d');
    return () => new RoomRenderer(canvas, () => document.querySelector('.stage'));
};

const makeGate = async (canvas: HTMLCanvasElement) => {
    const { GateRenderer } = await import('./gate3d');
    return () => new GateRenderer(canvas, () => document.querySelector('.title-gate'));
};

/** The dungeon's entrance, behind the title. Setting `opening` opens the gates and walks in. */
export function Gateway({ opening, onReady }: { opening: boolean; onReady: (ready: boolean) => void }) {
    const [canvas, renderer] = useScene(makeGate, onReady);
    useEffect(() => { if (opening) renderer?.open(); }, [opening, renderer]);
    return <canvas className="scenery" ref={canvas} aria-hidden />;
}

/** The 3D room behind the stage. Decoration only: everything it shows is also in the page. */
export function Scenery({ onReady }: { onReady: (ready: boolean) => void }) {
    const game = useGame();
    const [canvas, renderer] = useScene<RoomRenderer>(makeRoom, onReady);

    useEffect(() => { renderer?.show(viewOf(game)); });

    const { combat, run } = game;
    const seen = useRef<{ combat: typeof combat; seq: number }>({ combat: null, seq: 0 });
    useEffect(() => {
        if (seen.current.combat !== combat) seen.current = { combat, seq: 0 };
        for (const e of combat?.events ?? []) {
            if (e.seq > seen.current.seq && (e.kind === 'damage' || e.kind === 'crit')) renderer?.hit(e.targetId === run?.player.id, e.kind === 'crit');
        }
        seen.current.seq = combat?.events.at(-1)?.seq ?? 0;
    });

    return <canvas className="scenery" ref={canvas} aria-hidden />;
}
