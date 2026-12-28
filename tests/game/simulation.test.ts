import { describe, expect, it } from 'vitest';
import { PlayerClass } from '../../src/entities/player';
import type { Difficulty } from '../../src/game/constants';
import { playRun } from './bot';

// SIM=200 npx vitest run simulation   prints win rates for balance work
const RUNS = Number(process.env.SIM ?? 8);
const difficulty = (process.env.DIFFICULTY ?? 'normal') as Difficulty;

describe.each(Object.values(PlayerClass))('full runs as %s', playerClass => {
    it('always end, with sane numbers', { timeout: 120_000 }, async () => {
        const deaths: Record<number, number> = {};
        let wins = 0;
        let levels = 0;
        for (let i = 0; i < RUNS; i++) {
            const { run } = await playRun(playerClass, `sim-${i}`, difficulty);
            expect(['dead', 'won']).toContain(run.phase);
            expect(Number.isInteger(run.player.stats.health)).toBe(true);
            expect(Number.isInteger(run.player.gold) && run.player.gold >= 0).toBe(true);
            expect(run.score).toBeGreaterThan(0);
            levels += run.player.level;
            if (run.phase === 'won') wins++;
            else deaths[run.floor] = (deaths[run.floor] ?? 0) + 1;
        }
        if (process.env.SIM) {
            console.log(`${playerClass}: ${(100 * wins / RUNS).toFixed(0)}% wins, mean level ${(levels / RUNS).toFixed(1)}, deaths by floor ${JSON.stringify(deaths)}`);
        }
    });
});
