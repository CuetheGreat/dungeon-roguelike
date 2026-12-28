import type { Run } from './gameStore';
import { PlayerClass } from '../entities/player';

export interface Achievement {
    id: string;
    name: string;
    description: string;
    /** Checked after every room and at the end of a run */
    earned: (run: Run) => boolean;
}

const won = (run: Run) => run.phase === 'won';

export const ACHIEVEMENTS: Achievement[] = [
    { id: 'first_blood', name: 'First blood', description: 'Win a fight.', earned: r => r.stats.fightsWon >= 1 },
    { id: 'floor_5', name: 'Below the cellars', description: 'Reach floor 5.', earned: r => r.floor >= 5 },
    { id: 'floor_10', name: 'Halfway to hell', description: 'Reach floor 10.', earned: r => r.floor >= 10 },
    { id: 'floor_15', name: 'No light from above', description: 'Reach floor 15.', earned: r => r.floor >= 15 },
    { id: 'untouched', name: 'Untouched', description: 'Win a fight on floor 5 or deeper without losing health.', earned: r => r.stats.flawlessFights >= 1 },
    { id: 'elites_3', name: 'Champion slayer', description: 'Beat 3 elites in one run.', earned: r => r.stats.elitesDefeated >= 3 },
    { id: 'relics_6', name: 'Reliquary', description: 'Hold 6 relics at once.', earned: r => r.player.relics.length >= 6 },
    { id: 'traps_3', name: 'Steady hands', description: 'Disarm 3 traps in one run.', earned: r => r.stats.trapsDisarmed >= 3 },
    { id: 'gold_2000', name: 'Deep pockets', description: 'Carry 2,000 gold.', earned: r => r.player.gold >= 2000 },
    { id: 'win_fighter', name: 'Iron and stone', description: 'Win as a Fighter.', earned: r => won(r) && r.player.playerClass === PlayerClass.FIGHTER },
    { id: 'win_warlock', name: 'The pact fulfilled', description: 'Win as a Warlock.', earned: r => won(r) && r.player.playerClass === PlayerClass.WARLOCK },
    { id: 'win_blood', name: 'Paid in full', description: 'Win as a Blood Assassin.', earned: r => won(r) && r.player.playerClass === PlayerClass.BLOOD_ASSASSIN },
    { id: 'win_zephyr', name: 'Eye of the storm', description: 'Win as a Zephyr.', earned: r => won(r) && r.player.playerClass === PlayerClass.ZEPHYR },
    { id: 'win_nightmare', name: 'Wide awake', description: 'Win on Nightmare.', earned: r => won(r) && r.difficulty === 'nightmare' },
];
