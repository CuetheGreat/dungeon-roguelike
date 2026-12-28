/**
 * @fileoverview Procedural Dungeon Generation System
 * 
 * This module handles the procedural generation of dungeon layouts using
 * a layered approach. Dungeons are generated with:
 * - Multiple levels (layers) of increasing difficulty
 * - Branching paths that converge toward the boss
 * - Varied room types (combat, treasure, shop, rest, etc.)
 * - Guaranteed special rooms at key intervals
 * 
 * The generator uses seeded RNG for reproducible dungeon layouts.
 * 
 * @module integration/dungeonGenerator
 */

import { Room, RoomState, RoomType } from "../dungeon/room";
import { Seed, initializeRNG } from "../game/seed";
import type { DungeonLayer } from "../types/dungeon";
import { TOTAL_FLOORS } from "../game/constants";

/** How often two branches move on in step instead of splitting or merging. */
const CONVERGENCE_RATE = 0.35;

/**
 * Procedural dungeon generator that creates interconnected room layouts.
 * 
 * The generator creates dungeons with the following structure:
 * - Level 1: Entrance room
 * - Levels 2-19: Combat, treasure, shop, rest, and event rooms
 * - Level 20: Boss room
 * 
 * Room distribution varies by dungeon stage:
 * - Early game (1-5): 70% combat, rest of treasure/rest/event
 * - Mid game (6-13): 60% combat, introduces elite and shop rooms
 * - Late game (14-19): 50% combat, more elite and puzzle rooms
 * 
 * @example
 * ```typescript
 * const generator = new DungeonGenerator('my-seed');
 * const rooms = await generator.generate();
 * const layers = generator.getLayers();
 * ```
 */
export class DungeonGenerator {
    /** Seeded RNG instance for reproducible generation */
    private rng: Seed;
    
    /** All generated rooms (flat array) */
    private rooms: Room[] = [];
    
    /** Rooms organized by dungeon level */
    private layers: DungeonLayer[] = [];

    /**
     * Creates a new DungeonGenerator with the specified seed.
     * Also initializes the global RNG for use throughout the game.
     * 
     * @param seed - String seed for reproducible generation
     */
    constructor(seed: string) {
        // Initialize global RNG and use it for dungeon generation
        this.rng = initializeRNG(seed);
    }

    /**
     * Generates a complete dungeon with the specified parameters.
     * Creates rooms from entrance through boss, with branching paths.
     * 
     * Note: This method is now synchronous. Enemy data is loaded lazily
     * when entering rooms, not during generation.
     * 
     * @param totalLevels - Total number of dungeon levels (default: 20)
     * @param branchingFactor - Maximum rooms per level (default: 3)
     * @returns Array of all generated rooms
     * 
     * @example
     * ```typescript
     * // Generate a 20-level dungeon with up to 3 rooms per level
     * const rooms = generator.generate();
     * ```
     */
    generate(totalLevels: number = TOTAL_FLOORS, branchingFactor: number = 4): Room[] {
        this.rooms = [];
        this.layers = [];

        // Generate entrance room
        this.createEntrance();

        for (let level = 2; level < totalLevels; level++) {
            this.generateLevel(level, branchingFactor);
        }
        this.createBoss(totalLevels);
        this.placeSpecialRooms();

        return this.rooms;
    }

    /**
     * Creates the entrance room at level 1.
     * The entrance is always available and serves as the starting point.
     * 
     * @private
     */
    private createEntrance(): void {
        const entrance = Room.create(RoomType.ENTRANCE, 1);
        entrance.state = RoomState.AVAILABLE;

        this.rooms.push(entrance);
        this.layers.push({ level: 1, rooms: [entrance] });
    }

    /**
     * Generates a single dungeon level with multiple rooms.
     * 
     * @param level - The level number to generate
     * @param branchingFactor - Maximum rooms allowed at this level
     * @private
     */
    private generateLevel(level: number, branchingFactor: number): void {
        const previousLayer = this.layers[this.layers.length - 1];
        const currentLayerRooms: Room[] = [];

        const roomCount = this.calculateRoomCount(
            level,
            branchingFactor,
            previousLayer.rooms.length
        );

        for (let i = 0; i < roomCount; i++) {
            const roomType = this.selectRoomType(level);
            const room = Room.create(roomType, level);
            currentLayerRooms.push(room);
            this.rooms.push(room);
        }

        this.connectLayers(previousLayer.rooms, currentLayerRooms);
        this.layers.push({ level, rooms: currentLayerRooms });
    }

    private calculateRoomCount(level: number, branchingFactor: number, previous: number): number {
        // Fan out from the entrance, stay wide, then funnel toward the boss.
        const max = level === 2 || level === TOTAL_FLOORS - 1 ? 2 : branchingFactor;
        return Math.max(2, Math.min(max, previous + this.rng.nextInt(-1, 1)));
    }

    private selectRoomType(level: number): RoomType {
        const weights: [RoomType, number][] =
            level <= 5 ? [[RoomType.COMBAT, 62], [RoomType.EVENT, 14], [RoomType.TREASURE, 10], [RoomType.PUZZLE, 8], [RoomType.REST, 6]]
            : level <= 13 ? [[RoomType.COMBAT, 48], [RoomType.ELITE, 14], [RoomType.EVENT, 12], [RoomType.TREASURE, 9], [RoomType.PUZZLE, 8], [RoomType.SHOP, 5], [RoomType.REST, 4]]
            : [[RoomType.COMBAT, 44], [RoomType.ELITE, 22], [RoomType.EVENT, 11], [RoomType.TREASURE, 10], [RoomType.PUZZLE, 7], [RoomType.REST, 6]];
        let roll = this.rng.nextFloat() * weights.reduce((sum, [, w]) => sum + w, 0);
        for (const [type, weight] of weights) {
            roll -= weight;
            if (roll < 0) return type;
        }
        return RoomType.COMBAT;
    }

    /**
     * Walks both layers left to right, linking as it goes. Every room gets a way in and a
     * way out, and no two passages cross, which keeps the map readable.
     */
    private connectLayers(fromRooms: Room[], toRooms: Room[]): void {
        let from = 0;
        let to = 0;
        fromRooms[0].connectTo(toRooms[0]);
        while (from < fromRooms.length - 1 || to < toRooms.length - 1) {
            const canFrom = from < fromRooms.length - 1;
            const canTo = to < toRooms.length - 1;
            const roll = this.rng.nextFloat();
            if (canFrom && canTo && roll < CONVERGENCE_RATE) { from++; to++; }
            else if (canTo && (!canFrom || roll < (1 + CONVERGENCE_RATE) / 2)) to++;
            else from++;
            fromRooms[from].connectTo(toRooms[to]);
        }
    }

    /**
     * Creates the boss room at the final level.
     * All rooms from the previous layer connect to the boss room.
     * 
     * @param level - The level number for the boss room
     * @private
     */
    private createBoss(level: number): void {
        const boss = Room.create(RoomType.BOSS, level);
        const previousLayer = this.layers[this.layers.length - 1];
        for (const room of previousLayer.rooms) {
            room.connectTo(boss);
        }

        this.rooms.push(boss);
        this.layers.push({ level, rooms: [boss] });
    }

    /** Guarantees a fair spread of shops, treasure, elites and campfires on every seed. */
    private placeSpecialRooms(): void {
        const place = (level: number, type: RoomType) => {
            const candidates = this.layers[level - 1].rooms.filter(r => r.type === RoomType.COMBAT);
            if (candidates.length === 0) return;
            const old = this.rng.choice(candidates);
            // A new room, not a relabelled one: type decides contents and rewards.
            const room = Room.create(type, level);
            const swap = (id: string) => (id === old.id ? room.id : id);
            for (const other of this.rooms) other.connections = other.connections.map(swap);
            room.connections = old.connections;
            this.rooms[this.rooms.indexOf(old)] = room;
            const layer = this.layers[level - 1].rooms;
            layer[layer.indexOf(old)] = room;
        };
        place(this.rng.nextInt(3, 4), RoomType.TREASURE);
        place(5, RoomType.REST);
        place(this.rng.nextInt(6, 7), RoomType.SHOP);
        place(this.rng.nextInt(8, 9), RoomType.ELITE);
        place(10, RoomType.REST);
        place(this.rng.nextInt(12, 13), RoomType.SHOP);
        place(15, RoomType.REST);
        place(18, RoomType.SHOP);
        place(19, RoomType.REST);
    }

    /**
     * Returns all dungeon layers after generation.
     * 
     * @returns Array of DungeonLayer objects, ordered by level
     */
    getLayers(): DungeonLayer[] {
        return this.layers;
    }

    /**
     * Validates dungeon connectivity and returns any issues found.
     * Checks that:
     * 1. Every room (except entrance) has at least one incoming connection from previous level
     * 2. Every room (except boss) has at least one outgoing connection to next level
     * 3. There's a valid path from entrance to boss
     * 
     * @returns Array of validation error messages, empty if valid
     */
    validateConnectivity(): string[] {
        const errors: string[] = [];
        
        // Build a map of room ID to room for quick lookup
        const roomMap = new Map<string, Room>();
        for (const room of this.rooms) {
            roomMap.set(room.id, room);
        }
        
        // Check each layer (except entrance and boss)
        for (let layerIndex = 1; layerIndex < this.layers.length - 1; layerIndex++) {
            const currentLayer = this.layers[layerIndex];
            const previousLayer = this.layers[layerIndex - 1];
            const nextLayer = this.layers[layerIndex + 1];
            
            for (const room of currentLayer.rooms) {
                // Check for incoming connections from previous layer
                const hasIncoming = previousLayer.rooms.some(prevRoom => 
                    prevRoom.connections.includes(room.id)
                );
                if (!hasIncoming) {
                    errors.push(`Level ${currentLayer.level} room ${room.id} has no incoming connection from level ${previousLayer.level}`);
                }
                
                // Check for outgoing connections to next layer
                const hasOutgoing = room.connections.some(connId => 
                    nextLayer.rooms.some(nextRoom => nextRoom.id === connId)
                );
                if (!hasOutgoing) {
                    errors.push(`Level ${currentLayer.level} room ${room.id} has no outgoing connection to level ${nextLayer.level}`);
                }
            }
        }
        
        // Check that entrance connects to level 2
        const entrance = this.layers[0].rooms[0];
        const level2 = this.layers[1];
        const entranceConnectsToLevel2 = entrance.connections.some(connId =>
            level2.rooms.some(room => room.id === connId)
        );
        if (!entranceConnectsToLevel2) {
            errors.push('Entrance has no connection to level 2');
        }
        
        // Check that all level 19 rooms connect to boss
        const preBossLayer = this.layers[this.layers.length - 2];
        const bossRoom = this.layers[this.layers.length - 1].rooms[0];
        for (const room of preBossLayer.rooms) {
            if (!room.connections.includes(bossRoom.id)) {
                errors.push(`Level ${preBossLayer.level} room ${room.id} does not connect to boss`);
            }
        }
        
        return errors;
    }
}
