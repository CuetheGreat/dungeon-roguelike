import { useEffect, useMemo, useRef } from 'react';
import type { Room } from '../dungeon/room';
import { RoomState, RoomType } from '../dungeon/room';
import { ROOMS } from './labels';

const WIDTH = 316;
const CENTER = 168; // right of the floor numbers
const ROW = 78;
const TOP = 46;

interface Spot { room: Room; x: number; y: number }

function layOut(layers: Room[][]): Map<string, Spot> {
    const spots = new Map<string, Spot>();
    layers.forEach((rooms, floor) => {
        const gap = rooms.length > 1 ? Math.min(92, 222 / (rooms.length - 1)) : 0;
        const drift = Math.sin(floor * 2.4) * (rooms.length < 4 ? 20 : 6); // so the shaft isn't a ruled grid
        rooms.forEach((room, i) => spots.set(room.id, {
            room,
            x: CENTER + drift * Number(rooms.length > 1) + (i - (rooms.length - 1) / 2) * gap,
            y: TOP + floor * ROW + (rooms.length > 1 ? (i % 2) * 10 - 5 : 0),
        }));
    });
    return spots;
}

function outline({ room, x, y }: Spot): string {
    const { sides } = ROOMS[room.type];
    const radius = room.type === RoomType.BOSS ? 32 : room.type === RoomType.TREASURE ? 21 : sides === 4 ? 23 : 20;
    const turn = sides === 4 && room.type !== RoomType.TREASURE ? Math.PI / 4 : -Math.PI / 2;
    return Array.from({ length: sides }, (_, i) => {
        const angle = turn + (i * 2 * Math.PI) / sides;
        return `${(x + Math.cos(angle) * radius).toFixed(1)},${(y + Math.sin(angle) * radius).toFixed(1)}`;
    }).join(' ');
}

const passage = (a: Spot, b: Spot) => `M${a.x} ${a.y}C${a.x} ${a.y + ROW / 2} ${b.x} ${b.y - ROW / 2} ${b.x} ${b.y}`;

/**
 * The whole dungeon as a hand-inked cutaway: hatched rock, corridors carved through it.
 * Without `currentId` it is a preview and nothing can be picked.
 */
export function DungeonMap({ layers, currentId, exits = [], onPick }: {
    layers: Room[][]; currentId?: string; exits?: Room[]; onPick?: (id: string) => void;
}) {
    const scroller = useRef<HTMLDivElement>(null);
    const spots = useMemo(() => layOut(layers), [layers]);
    const height = TOP * 2 + (layers.length - 1) * ROW;
    const current = currentId ? spots.get(currentId) : undefined;

    // Everything still ahead of the player; the rest has been passed by.
    const ahead = useMemo(() => {
        const seen = new Set<string>();
        const queue = currentId ? [currentId] : layers[0].map(r => r.id);
        for (let id = queue.pop(); id; id = queue.pop()) {
            if (seen.has(id)) continue;
            seen.add(id);
            const spot = spots.get(id)!;
            queue.push(...spot.room.connections.filter(next => spots.get(next)!.room.level > spot.room.level));
        }
        return seen;
    }, [currentId, layers, spots]);

    const walked = (room: Room) => !!currentId && (room.id === currentId || room.state === RoomState.CLEARED);
    const exitIds = new Set(exits.map(r => r.id));
    const stateOf = (room: Room) =>
        room.id === currentId ? 'here' : walked(room) ? 'walked' : exitIds.has(room.id) ? 'open' : ahead.has(room.id) ? 'ahead' : 'missed';

    const paths = [...spots.values()].flatMap(from => from.room.connections
        .map(id => spots.get(id)!)
        .filter(to => to.room.level > from.room.level)
        .map(to => ({
            id: `${from.room.id}${to.room.id}`, d: passage(from, to),
            state: walked(from.room) && walked(to.room) ? 'walked'
                : from.room.id === currentId && exitIds.has(to.room.id) ? 'open'
                : ahead.has(from.room.id) ? 'ahead' : 'missed',
        })));

    useEffect(() => {
        const box = scroller.current;
        if (!box || !current) return;
        const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
        box.scrollTo({ top: current.y * (box.scrollWidth / WIDTH) - box.clientHeight * 0.38, behavior: calm ? 'instant' : 'smooth' });
    }, [current]);

    return (
        <div className="map" ref={scroller} tabIndex={0} role="group" aria-label="Dungeon map">
            <div className="map-sheet" style={{ aspectRatio: `${WIDTH} / ${height}` }}>
                <svg viewBox={`0 0 ${WIDTH} ${height}`} aria-hidden>
                    <defs>
                        <pattern id="hatch" width="22" height="22" patternUnits="userSpaceOnUse">
                            <path d="M1 7 7 1M4 10 10 4M7 13 13 7M12 1l8 5M11 5l8 5M14 13l1 8M18 13l1 8M22 12v9M1 15l8 4M0 19l7 3" />
                        </pattern>
                    </defs>
                    <g className="rock">
                        {paths.map(p => <path key={p.id} d={p.d} />)}
                        {[...spots.values()].map(s => <circle key={s.room.id} cx={s.x} cy={s.y} r={s.room.type === RoomType.BOSS ? 46 : 34} />)}
                    </g>
                    {/* Edges first and floors second, so joined passages read as one carved space. */}
                    <g className="edge">
                        {paths.map(p => <path key={p.id} d={p.d} />)}
                        {[...spots.values()].map(s => <polygon key={s.room.id} points={outline(s)} />)}
                    </g>
                    {(['missed', 'ahead', 'walked', 'open'] as const).map(state => (
                        <g key={state} className="floor" data-state={state}>
                            {paths.filter(p => p.state === state).map(p => <path key={p.id} d={p.d} />)}
                        </g>
                    ))}
                    {[...spots.values()].map(s => {
                        const Icon = ROOMS[s.room.type].icon;
                        const size = s.room.type === RoomType.BOSS ? 30 : 18;
                        return (
                            <g key={s.room.id} className="chamber" data-state={stateOf(s.room)}>
                                <polygon points={outline(s)} />
                                <Icon x={s.x - size / 2} y={s.y - size / 2} width={size} height={size} />
                            </g>
                        );
                    })}
                    {layers.map((_, i) => <text key={i} x={4} y={TOP + i * ROW + 5}>{i + 1}</text>)}
                </svg>
                {onPick && exits.map(room => {
                    const { x, y } = spots.get(room.id)!;
                    return (
                        <button key={room.id} type="button" className="map-exit" onClick={() => onPick(room.id)}
                            style={{ left: `${x / WIDTH * 100}%`, top: `${y / height * 100}%` }}
                            aria-label={`Go down to floor ${room.level}: ${ROOMS[room.type].name}`} />
                    );
                })}
            </div>
        </div>
    );
}
