import { GameStore } from '../../src/game/gameStore';
import { Ability, PlayerClass } from '../../src/entities/player';
import { Item, ItemSlot, ItemType, calculateAverageDamage } from '../../src/entities/item';
import { RoomType } from '../../src/dungeon/room';
import { InteractableType } from '../../src/dungeon/Interactable';
import type { Difficulty } from '../../src/game/constants';

/** Rough worth of a piece of gear, enough to choose upgrades. */
function gearScore(item: Item | null, caster: boolean): number {
    if (!item) return 0;
    const b = item.bonuses ?? {};
    return (b.attack ?? 0) * 3 + (b.defense ?? 0) * 3 + (b.maxHealth ?? 0) / 4 + (b.maxMana ?? 0) / (caster ? 5 : 12)
        + (b.critChance ?? 0) / 3 + (b.speed ?? 0) / 4 + (item.armorClass ?? 0) * 3
        + calculateAverageDamage(item.damage?.dice ?? '') * (caster ? 0.5 : 2) + (item.grantedAbility ? 4 : 0) + (item.onHit ? 3 : 0);
}

const isPotion = (kind: 'healing' | 'manaRestore') => (item: Item) => !!item.consumeEffect?.[kind];

/** Plays sensibly, not brilliantly: upgrades gear, guards heavy blows, drinks when hurt. */
export async function playRun(playerClass: PlayerClass, seed: string, difficulty: Difficulty = 'normal') {
    const store = new GameStore(async () => {}, true);
    store.startRun({ playerClass, name: 'Bot', seed, difficulty });
    const caster = playerClass === PlayerClass.WARLOCK || playerClass === PlayerClass.ZEPHYR;
    const run = store.run!;
    const { player } = run;
    const health = () => player.stats.health / player.getMaxHealth();

    const upgradeGear = () => {
        for (const slot of [ItemSlot.WEAPON, ItemSlot.ARMOR, ItemSlot.ACCESSORY] as const) {
            const best = player.inventory.filter(i => i.slot === slot).sort((a, b) => gearScore(b, caster) - gearScore(a, caster))[0];
            const worn = player.equipment[slot as 'weapon' | 'armor' | 'accessory'];
            if (best && gearScore(best, caster) > gearScore(worn, caster)) store.equip(best.id);
        }
    };

    const abilityValue = (a: Ability): number => {
        const engine = store.combat!;
        const crowd = engine.getEnemies().length;
        if (engine.abilityBlockedReason(a)) return -1;
        const points = player.getClassResource()?.current ?? 0;
        if (a.effect === 'soul_harvest') return points >= 2 ? 12 : -1;
        if (a.consumesBloodPoints || a.consumesGustPoints) return points >= 3 ? 14 : -1;
        if (a.fullRestore || (a.healing && a.targetType === 'self')) return health() < 0.45 ? 15 : -1;
        if (a.lifestealPercent) return health() < 0.8 ? 9 : 5;
        if (a.resourceGain?.type === 'mana') return player.stats.mana < player.getMaxMana() * 0.3 && health() > 0.5 ? 8 : -1;
        if (a.invulnerable) return health() < 0.4 ? 10 : -1;
        const fightIsLong = engine.getEnemies().reduce((sum, e) => sum + e.health, 0) > player.getAttackPower() * 4;
        if (a.selfBuff) return fightIsLong && health() > 0.4 && engine.getStatusEffects(player.id).length === 0 ? 7 : -1;
        if (a.targetType === 'all_enemies') return crowd > 1 ? 10 : 6;
        if (a.abilityType === 'status_debuff') return fightIsLong ? 6.5 : -1;
        return 6 + (a.damage ?? 1);
    };

    const fightTurn = async () => {
        const engine = store.combat!;
        const enemies = engine.getEnemies();
        const threat = enemies.reduce((sum, e) => sum + (engine.previewIntent(e)?.max ?? 0), 0);
        if (health() < 0.45 && !store.itemUsed) {
            const potion = player.inventory.find(isPotion('healing'));
            if (potion) store.useItem(potion.id);
        }
        if (player.stats.mana < player.getMaxMana() * 0.25 && !store.itemUsed) {
            const potion = player.inventory.find(isPotion('manaRestore'));
            if (potion) store.useItem(potion.id);
        }
        const target = [...enemies].sort((a, b) => a.health - b.health)[0];
        if (enemies.some(e => e.intent?.kind === 'heavy') && threat > player.stats.health * 0.35) return store.guard();
        const best = player.getAllAbilities().map(a => ({ a, value: abilityValue(a) })).sort((x, y) => y.value - x.value)[0];
        if (best && best.value > 0) return store.useAbility(best.a.id, target.id);
        return store.attack(target.id);
    };

    const roomAppeal = (type: RoomType): number => {
        switch (type) {
            case RoomType.REST: return health() < 0.65 ? 10 : 5;
            case RoomType.TREASURE: return 8;
            case RoomType.SHOP: return player.gold > 200 ? 7 : 3;
            case RoomType.EVENT: return health() > 0.4 ? 6 : 3;
            case RoomType.PUZZLE: return 6;
            case RoomType.ELITE: return health() > 0.8 ? 5.5 : 1;
            default: return health() > 0.5 ? 5 : 3;
        }
    };

    for (let step = 0; step < 5000 && run.phase !== 'dead' && run.phase !== 'won'; step++) {
        if (run.phase === 'combat') {
            if (!store.canAct) throw new Error(`Combat stalled on floor ${run.floor}`);
            await fightTurn();
            continue;
        }
        if (run.phase === 'relic') { store.chooseRelic(run.relicOffers[0][0].id); continue; }
        if (run.phase === 'rest') store.rest(health() < 0.75 ? 'sleep' : 'train');
        if (run.phase === 'event') store.faceEvent(player.gold > store.offeringCost * 6);
        if (run.phase === 'puzzle') store.answerPuzzle(store.room.puzzle!.correctIndex);
        if (run.phase === 'shop') {
            for (const item of [...player.inventory]) if (item.type !== ItemType.CONSUMABLE) store.sell(item.id);
            for (const { item, buyPrice } of [...store.room.shopInventory!]) {
                const worn = player.equipment[item.slot as 'weapon' | 'armor' | 'accessory'];
                const useful = isPotion('healing')(item) || (worn !== undefined && gearScore(item, caster) > gearScore(worn, caster) + 2);
                if (useful && player.gold >= buyPrice) store.buy(item.id);
            }
        }
        for (const thing of [...store.room.interactables]) {
            if (!store.canSearch) break;
            if (thing.type === InteractableType.TRAP && thing.detected && !thing.used && !thing.disarmed) store.disarm(thing.id);
        }
        const roomBefore = run.currentRoomId;
        for (const thing of [...store.room.interactables]) {
            if (!store.canSearch || run.currentRoomId !== roomBefore) break;
            if (health() > 0.3) store.open(thing.id);
        }
        await new Promise(resolve => setImmediate(resolve)); // a teleport trap may be moving us
        if (!store.canMove || run.currentRoomId !== roomBefore) continue;
        upgradeGear();
        while (health() < 0.5) {
            const potion = player.inventory.find(isPotion('healing'));
            if (!potion) break;
            store.useItem(potion.id);
        }
        const next = [...store.exits].sort((a, b) => roomAppeal(b.type) - roomAppeal(a.type))[0];
        if (!next) throw new Error(`No way on from floor ${run.floor}`);
        await store.move(next.id);
    }
    return { store, run };
}
