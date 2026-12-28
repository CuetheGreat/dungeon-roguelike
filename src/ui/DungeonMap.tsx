import { useEffect, useMemo, useRef } from 'react';
import type { Room } from '../dungeon/room';
import { RoomState, RoomType } from '../dungeon/room';
import type { PlayerClass } from '../entities/player';
import { DOODLES } from './doodles';
import { CLASSES, REGIONS, ROOMS } from './labels';

const WIDTH = 344;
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

function outline({ room, x, y }: Spot, scale = 1): string {
    const { sides } = ROOMS[room.type];
    const radius = room.type === RoomType.BOSS ? 32 : room.type === RoomType.TREASURE ? 21 : sides === 4 ? 23 : 20;
    const reach = radius * scale;
    const turn = sides === 4 && room.type !== RoomType.TREASURE ? Math.PI / 4 : -Math.PI / 2;
    return Array.from({ length: sides }, (_, i) => {
        const angle = turn + (i * 2 * Math.PI) / sides;
        return `${(x + Math.cos(angle) * reach).toFixed(1)},${(y + Math.sin(angle) * reach).toFixed(1)}`;
    }).join(' ');
}

/** One drawing per floor, in the widest patch of bare rock. Crowded floors go without. */
function placeDoodles(layers: Room[][], spots: Map<string, Spot>) {
    const taken: [number, number][] = [...spots.values()].flatMap(a => [
        [a.x, a.y] as [number, number],
        ...a.room.connections.map(id => spots.get(id)!).filter(b => b.room.level > a.room.level).flatMap(b =>
            [0.15, 0.3, 0.45, 0.6, 0.75, 0.9].map((t): [number, number] => {
                const u = 1 - t; // the same curve that passage() draws
                return [
                    a.x * (u ** 3 + 3 * u * u * t) + b.x * (3 * u * t * t + t ** 3),
                    a.y * u ** 3 + 3 * (a.y + ROW / 2) * u * u * t + 3 * (b.y - ROW / 2) * u * t * t + b.y * t ** 3,
                ];
            })),
    ]);
    return layers.slice(0, -1).flatMap((_, floor) => {
        const best = { x: 0, y: 0, room: 0 };
        for (let x = 40; x <= 296; x += 8) {
            for (const y of [TOP + (floor + 0.3) * ROW, TOP + (floor + 0.6) * ROW]) {
                const room = Math.min(...taken.map(([tx, ty]) => Math.hypot(tx - x, ty - y)));
                if (room > best.room) Object.assign(best, { x, y, room });
            }
        }
        if (best.room < 34) return [];
        const set = DOODLES[REGIONS.findLastIndex(r => floor + 1 >= r.from)];
        return [{ x: best.x, y: best.y, d: set[floor % set.length], lean: (floor * 47) % 24 - 12, scale: Math.min(1.5, best.room / 32) }];
    });
}

const passage = (a: Spot, b: Spot) => `M${a.x} ${a.y}C${a.x} ${a.y + ROW / 2} ${b.x} ${b.y - ROW / 2} ${b.x} ${b.y}`;

/**
 * The whole dungeon as a hand-inked cutaway: hatched rock, corridors carved through it.
 * Without `currentId` it is a preview and nothing can be picked.
 */
export function DungeonMap({ layers, currentId, playerClass, exits = [], onPick }: {
    layers: Room[][]; currentId?: string; playerClass?: PlayerClass; exits?: Room[]; onPick?: (id: string) => void;
}) {
    const scroller = useRef<HTMLDivElement>(null);
    const spots = useMemo(() => layOut(layers), [layers]);
    const doodles = useMemo(() => placeDoodles(layers, spots), [layers, spots]);
    const Token = playerClass && CLASSES[playerClass].icon;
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
                        <pattern id="flags" width="15" height="13" patternUnits="userSpaceOnUse">
                            <path d="M0 .5H15M0 7H15M4 .5V7M11 7V13" />
                        </pattern>
                        <radialGradient id="torch">
                            <stop offset="0" stopColor="#ffd98a" stopOpacity="0.75" />
                            <stop offset="0.45" stopColor="#f0a24a" stopOpacity="0.28" />
                            <stop offset="1" stopColor="#f0a24a" stopOpacity="0" />
                        </radialGradient>
                        {/* Nudges straight edges so they look drawn by hand. */}
                        <filter id="ink" x="-5%" y="-1%" width="110%" height="102%">
                            <feTurbulence type="fractalNoise" baseFrequency="0.045" numOctaves="2" seed="4" />
                            <feDisplacementMap in="SourceGraphic" scale="4.5" />
                        </filter>
                    </defs>
                    {REGIONS.map((region, i) => {
                        const last = (REGIONS[i + 1]?.from ?? layers.length + 1) - 1;
                        const from = TOP + (region.from - 1) * ROW - 26;
                        const to = TOP + (last - 1) * ROW + 26;
                        const middle = (from + to) / 2;
                        const gap = region.name.length * 4.3 + 6; // roughly half the lettering
                        return (
                            <g key={region.name} className="region">
                                <path d={`M328 ${from}h6V${middle - gap}M334 ${middle + gap}V${to}h-6`} />
                                <text transform={`translate(329 ${middle}) rotate(90)`} textAnchor="middle">{region.name}</text>
                            </g>
                        );
                    })}
                    <g className="doodles">
                        {doodles.map(d => <path key={d.y} d={d.d} transform={`translate(${d.x} ${d.y}) rotate(${d.lean}) scale(${d.scale})`} />)}
                    </g>
                    <g className="rock">
                        {paths.map(p => <path key={p.id} d={p.d} />)}
                        {[...spots.values()].map(s => <circle key={s.room.id} cx={s.x} cy={s.y} r={s.room.type === RoomType.BOSS ? 46 : 34} />)}
                    </g>
                    {current && <circle key={current.room.id} className="torchlight" cx={current.x} cy={current.y} r={96} fill="url(#torch)" />}
                    <g filter="url(#ink)">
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
                    </g>
                    {paths.filter(p => p.state === 'walked').map(p => <path key={p.id} className="footprints" d={p.d} />)}
                    {paths.filter(p => p.state === 'open').map(p => <path key={p.id} className="beckon" d={p.d} />)}
                    <g filter="url(#ink)">
                    {[...spots.values()].map(s => (
                        <g key={s.room.id} className="chamber" data-state={stateOf(s.room)} data-type={s.room.type}>
                            {s.room.type === RoomType.BOSS && Array.from({ length: 12 }, (_, i) => (
                                <path key={i} className="spike" d="M-6-33 0-47 6-33Z" transform={`translate(${s.x} ${s.y}) rotate(${i * 30 + 15})`} />
                            ))}
                            <polygon points={outline(s)} />
                            <polygon className="flagstones" points={outline(s)} />
                            <polygon className="bevel" points={outline(s, 0.8)} />
                        </g>
                    ))}
                    </g>
                    {[...spots.values()].map(s => {
                        const Icon = ROOMS[s.room.type].icon;
                        const size = s.room.type === RoomType.BOSS ? 30 : 18;
                        return (
                            <g key={s.room.id} className="mark" data-state={stateOf(s.room)}>
                                <Icon x={s.x - size / 2} y={s.y - size / 2} width={size} height={size} />
                            </g>
                        );
                    })}
                    {layers.map((_, i) => <text key={i} x={4} y={TOP + i * ROW + 5}>{i + 1}</text>)}
                </svg>
                {current && Token && (
                    <span className="token" aria-hidden style={{ left: `${current.x / WIDTH * 100}%`, top: `${current.y / height * 100}%` }}><Token /></span>
                )}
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
