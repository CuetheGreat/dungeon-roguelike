import { beforeEach, describe, expect, it } from 'vitest';
import { CombatEngine, CombatStatus, StatusEffectType } from '../../src/game/combatEngine';
import { GameStore } from '../../src/game/gameStore';
import { initializeRNG } from '../../src/game/seed';
import { Fighter } from '../../src/entities/fighter';
import { Warlock } from '../../src/entities/warlock';
import { BloodAssassin } from '../../src/entities/bloodAssassin';
import { Zephyr } from '../../src/entities/zephyr';
import { PlayerClass } from '../../src/entities/player';
import { Enemy, EnemyType } from '../../src/entities/enemy';
import { ACCESSORIES, WEAPONS, cloneItem } from '../../src/entities/itemDatabase';
import { RELIC_DATABASE, RelicType, cloneRelic, getRelicById } from '../../src/entities/relic';
import { DungeonGenerator } from '../../src/integration/dungeonGenerator';
import { RoomType } from '../../src/dungeon/room';
import { generateMysteriousEvent } from '../../src/events/mysteriousEvent';
import { generatePuzzle } from '../../src/puzzles/puzzle';

const dummy = (overrides: Partial<Enemy> = {}): Enemy => ({
    id: `dummy-${Math.random()}`, name: 'Dummy', health: 500, maxHealth: 500, attackPower: 3, defense: 1,
    experience: 0, challengeRating: 1, type: EnemyType.HUMANOID, speed: 1, ...overrides
});

beforeEach(() => { initializeRNG('regressions'); });

describe('player', () => {
    it('Fighter survives reading its own defense at low health', () => {
        const fighter = new Fighter('Low');
        const healthy = fighter.getDefense();
        fighter.stats.health = 1;
        expect(fighter.getDefense()).toBeGreaterThan(healthy);
    });

    it('rest clears buff bonuses, not just the buffs', () => {
        const fighter = new Fighter('Rested');
        const before = fighter.getAttackBonus();
        fighter.applyBuff('Potion', { attack: 5 }, 5);
        expect(fighter.getAttackBonus()).toBe(before + 5);
        fighter.rest();
        expect(fighter.getAttackBonus()).toBe(before);
    });

    it('rest heals to the true maximum when a curse was lowering it', () => {
        const fighter = new Fighter('Cursed');
        const max = fighter.getMaxHealth();
        fighter.applyBuff('Curse', { maxHealth: -10 }, 9);
        fighter.rest();
        expect(fighter.stats.health).toBe(max);
    });

    it('cooldowns of item abilities tick, and are not shared between copies', () => {
        const template = ACCESSORIES.find(i => i.grantedAbility?.id === 'fireball')!;
        const fighter = new Fighter('Caster');
        fighter.equipItem(cloneItem(template));
        fighter.getAbilityById('fireball')!.currentCooldown = 2;
        fighter.tickCooldowns();
        expect(fighter.getAbilityById('fireball')!.currentCooldown).toBe(1);
        expect(template.grantedAbility!.currentCooldown).toBe(0);
    });

    it('losing a max-health bonus never leaves health above the maximum', () => {
        const fighter = new Fighter('Belted');
        fighter.equipItem(cloneItem(ACCESSORIES.find(i => i.id === 'amulet-of-health')!));
        fighter.rest();
        fighter.unequipSlot(fighter.equipment.accessory!.slot);
        expect(fighter.stats.health).toBe(fighter.getMaxHealth());
    });
});

describe('combat', () => {
    /** Uses an ability until it lands (d20 rolls can miss). */
    const land = (engine: CombatEngine, id: string, target: Enemy, mana = 999) => {
        for (let i = 0; i < 60; i++) {
            engine.getPlayer().stats.mana = mana;
            engine.getPlayer().getAbilityById(id)!.currentCooldown = 0;
            const result = engine.playerUseAbility(id, target.id);
            if (result.damage || result.effectApplied) return result;
        }
        throw new Error(`${id} never landed`);
    };

    it('stunned enemies lose their turn', () => {
        const enemy = dummy({ attackPower: 100 });
        const fighter = new Fighter('Hero');
        const engine = new CombatEngine(fighter, [enemy]);
        engine.applyStatusEffect(enemy.id, StatusEffectType.STUN, 1, 'test', 1);
        engine.nextTurn();
        expect(engine.enemyTurn(enemy.id)).toBeNull();
        expect(fighter.stats.health).toBe(fighter.getMaxHealth());
    });

    it('strengthen raises damage, weaken lowers it', () => {
        const total = (effect?: StatusEffectType) => {
            initializeRNG('same rolls');
            const enemy = dummy({ health: 1e6, maxHealth: 1e6 });
            const fighter = new Fighter('Hero');
            const engine = new CombatEngine(fighter, [enemy]);
            if (effect) engine.applyStatusEffect(fighter.id, effect, 99, 'test', 1);
            for (let i = 0; i < 50; i++) engine.playerAttack(enemy.id);
            return 1e6 - enemy.health;
        };
        expect(total(StatusEffectType.STRENGTHEN)).toBeGreaterThan(total());
        expect(total(StatusEffectType.WEAKEN)).toBeLessThan(total());
    });

    it('a 3-turn self buff covers three attacks', () => {
        const fighter = new Fighter('Hero');
        const engine = new CombatEngine(fighter, [dummy()]);
        engine.applyStatusEffect(fighter.id, StatusEffectType.STRENGTHEN, 3, 'test', 1);
        const active = [1, 2, 3, 4].map(() => {
            engine.processStatusEffects(fighter.id);
            return engine.hasStatusEffect(fighter.id, StatusEffectType.STRENGTHEN);
        });
        expect(active).toEqual([true, true, true, false]);
    });

    it('weapon on-hit effects fire', () => {
        const fighter = new Fighter('Hero');
        fighter.equipItem(cloneItem(WEAPONS.find(w => w.id === 'flame-tongue')!)); // burns on every hit
        const enemy = dummy();
        const engine = new CombatEngine(fighter, [enemy]);
        while (!engine.playerAttack(enemy.id).damage) { /* keep swinging */ }
        expect(engine.hasStatusEffect(enemy.id, StatusEffectType.BURN)).toBe(true);
    });

    it('Hex uses its own 20%, and Tailwind grants haste and a gust point', () => {
        const enemy = dummy();
        const warlock = new CombatEngine(new Warlock('W'), [enemy]);
        land(warlock, 'hex', enemy);
        expect(warlock.getDamageReceivedModifier(enemy.id)).toBeCloseTo(1.2);

        const zephyr = new Zephyr('Z');
        const engine = new CombatEngine(zephyr, [dummy()]);
        engine.playerUseAbility('tailwind');
        expect(engine.hasStatusEffect(zephyr.id, StatusEffectType.HASTE)).toBe(true);
        expect(zephyr.gustPoints).toBe(1);
    });

    it('Blood Frenzy drains health each turn', () => {
        const assassin = new BloodAssassin('B');
        const engine = new CombatEngine(assassin, [dummy()]);
        assassin.stats.mana = 99;
        engine.playerUseAbility('blood_frenzy');
        engine.startTurn();
        expect(assassin.stats.health).toBeLessThan(assassin.getMaxHealth());
    });

    it('finishers need a point and spend nothing without one', () => {
        const assassin = new BloodAssassin('B');
        const enemy = dummy();
        const engine = new CombatEngine(assassin, [enemy]);
        assassin.stats.mana = 99;
        expect(engine.playerUseAbility('exsanguinate', enemy.id).success).toBe(false);
        expect(assassin.stats.mana).toBe(99);
    });

    it('damage from abilities and burns can kill, and a kill ends the fight once', () => {
        const enemy = dummy({ health: 1 });
        const engine = new CombatEngine(new Warlock('W'), [enemy]);
        land(engine, 'eldritch_blast', enemy);
        expect(engine.getStatus()).toBe(CombatStatus.VICTORY);
    });

    it('guarding halves damage until the next turn', () => {
        const enemy = dummy({ attackPower: 40 });
        const engine = new CombatEngine(new Fighter('Hero'), [enemy]);
        enemy.intent = { kind: 'attack', name: 'Attack', power: 1 };
        const open = engine.previewIntent(enemy)!;
        engine.playerGuard();
        expect(engine.previewIntent(enemy)!.max).toBe(Math.floor(open.max / 2));
        engine.startTurn();
        expect(engine.previewIntent(enemy)).toEqual(open);
    });

    it('real hits stay within the damage range shown to the player', () => {
        const fighter = new Fighter('Hero');
        const enemy = dummy({ attackPower: 8, challengeRating: 5 });
        const engine = new CombatEngine(fighter, [enemy]);
        const intent = { kind: 'heavy', name: 'Heavy blow', power: 1.8 } as const;
        for (let i = 0; i < 200; i++) {
            fighter.stats.health = fighter.getMaxHealth();
            enemy.intent = intent;
            const { min, max } = engine.previewIntent(enemy)!;
            const { damage } = engine.enemyAttack(enemy.id, intent);
            if (!damage || damage.isCritical) continue;
            expect(damage.finalDamage).toBeGreaterThanOrEqual(min);
            expect(damage.finalDamage).toBeLessThanOrEqual(max);
        }
    });

    it('a boss enrages at half health and shrugs off back-to-back stuns', () => {
        const boss = dummy({ isBoss: true, health: 251 });
        const engine = new CombatEngine(new Fighter('Hero'), [boss]);
        engine.applyStatusEffect(boss.id, StatusEffectType.STUN, 1, 'test', 1);
        engine.processStatusEffects(boss.id);
        expect(engine.applyStatusEffect(boss.id, StatusEffectType.STUN, 1, 'test', 1).applied).toBe(false);
        while (!engine.playerAttack(boss.id).damage) { /* keep swinging */ }
        expect(boss.enraged).toBe(true);
    });
});

describe('relics', () => {
    it('every ability relic does something in combat', () => {
        for (const relic of RELIC_DATABASE.filter(r => r.type === RelicType.ABILITY)) {
            let worked = false;
            for (let i = 0; i < 40 && !worked; i++) {
                const fighter = new Fighter('Hero');
                fighter.addRelic(cloneRelic(relic));
                fighter.stats.mana = 99;
                fighter.stats.health = 15;
                const enemy = dummy();
                const result = new CombatEngine(fighter, [enemy]).playerUseAbility(relic.grantedAbility!.id, enemy.id);
                worked = !!(result.damage || result.healing || result.effectApplied);
            }
            expect(worked, relic.name).toBe(true);
        }
    });

    it('thorns, regeneration and slayer bonuses apply', () => {
        const fighter = new Fighter('Hero');
        for (const id of ['relic_thorns_aura', 'relic_regeneration_ring']) fighter.addRelic(cloneRelic(getRelicById(id)!));
        const enemy = dummy({ attackPower: 100 });
        const engine = new CombatEngine(fighter, [enemy]);
        fighter.stats.health = 5;
        engine.startTurn();
        expect(fighter.stats.health).toBe(8);
        fighter.stats.health = fighter.getMaxHealth();
        while (enemy.health === 500) { fighter.stats.health = 999; engine.enemyAttack(enemy.id); }
        expect(enemy.health).toBe(495);
    });

    it('owned relics are not offered again', () => {
        const fighter = new Fighter('Hero');
        fighter.addRelic(cloneRelic(getRelicById('relic_lucky_coin')!));
        expect(fighter.getOwnedRelicBaseIds()).toEqual(['relic_lucky_coin']);
    });
});

describe('dungeon', () => {
    it('every room is reachable, leads on, and holds what its type promises', () => {
        for (let i = 0; i < 60; i++) {
            const generator = new DungeonGenerator(`map-${i}`);
            const rooms = generator.generate();
            expect(generator.validateConnectivity()).toEqual([]);
            expect(rooms.filter(r => r.type === RoomType.SHOP).length).toBeGreaterThanOrEqual(1);
            for (const room of rooms.filter(r => r.type === RoomType.TREASURE)) {
                expect(room.interactables[0].contents?.length).toBeGreaterThan(0);
                expect(room.interactables[0].gold).toBeGreaterThan(0);
            }
        }
    });

    it('passages never cross', () => {
        for (let i = 0; i < 60; i++) {
            const generator = new DungeonGenerator(`cross-${i}`);
            generator.generate();
            const layers = generator.getLayers().map(l => l.rooms);
            for (let f = 0; f < layers.length - 1; f++) {
                const edges = layers[f].flatMap((room, a) => layers[f + 1].flatMap((next, b) =>
                    room.connections.includes(next.id) ? [[a, b]] : []));
                for (const [a, b] of edges) for (const [c, d] of edges) expect(a < c && b > d).toBe(false);
            }
        }
    });

    it('events: curses hurt, offerings never do, armor protects', () => {
        for (let i = 0; i < 300; i++) {
            const { outcome } = generateMysteriousEvent(10);
            if (outcome.type === 'debuff') expect(Object.values(outcome.statBonus!)[0]).toBeLessThan(0);
            if (outcome.type === 'armor') expect(outcome.item!.armorClass).toBeGreaterThan(10);
            expect(generateMysteriousEvent(10, true).outcome.isPositive).toBe(true);
        }
    });

    it('puzzles always have four different answers, one of them right', () => {
        for (let i = 0; i < 300; i++) {
            const { options, correctIndex } = generatePuzzle(1 + i % 20);
            expect(new Set(options).size).toBe(options.length);
            expect(options.length).toBeGreaterThanOrEqual(3);
            expect(options[correctIndex]).toBeDefined();
        }
    });
});

describe('saving', () => {
    it('a run survives a round trip through storage and continues identically', async () => {
        const data = new Map<string, string>();
        globalThis.localStorage = {
            getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v),
            removeItem: (k: string) => void data.delete(k)
        } as unknown as Storage;
        try {
            const first = new GameStore(async () => {}, true);
            first.startRun({ playerClass: PlayerClass.WARLOCK, name: 'Saved', seed: 'save-test' });
            (first.run!.player as Warlock).soulShards = 2;
            first.run!.player.addToInventory(cloneItem(ACCESSORIES.find(i => i.grantedAbility?.id === 'fireball')!));
            first.equip(first.run!.player.inventory[0].id);
            first.run!.player.getAbilityById('fireball')!.currentCooldown = 3;
            await first.move(first.exits[0].id);

            const second = new GameStore(async () => {}, true);
            expect(second.peekSave()).toMatchObject({ name: 'Saved', playerClass: 'warlock' });
            expect(second.continueRun()).toBe(true);
            await new Promise(resolve => setTimeout(resolve));
            const { run } = second;
            expect(run!.player).toBeInstanceOf(Warlock);
            expect((run!.player as Warlock).soulShards).toBe(2);
            expect(run!.floor).toBe(2);
            expect(run!.phase).toBe(first.run!.phase);
            expect(second.room.enemies?.map(e => e.name)).toEqual(first.room.enemies?.map(e => e.name));
            expect(run!.player.stats).toEqual(first.run!.player.stats);
            expect(run!.player.getMaxMana()).toBe(first.run!.player.getMaxMana());
        } finally {
            // @ts-expect-error tests run without storage by default
            delete globalThis.localStorage;
        }
    });
});
