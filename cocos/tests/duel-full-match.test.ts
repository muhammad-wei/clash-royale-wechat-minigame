import assert from 'node:assert/strict';
import test from 'node:test';
import { createDuelBattle } from '../assets/scripts/duel/DuelBattle';
import {
  createDuelAIScheduler,
  updateDuelAIScheduler,
} from '../assets/scripts/duel/DuelAIScheduler';
import { DuelMatchRuntime } from '../assets/scripts/duel/DuelMatchRuntime';
import { DUEL_FIXED_STEP_SECONDS } from '../assets/scripts/duel/DuelTypes';

interface MatchRun {
  tick: number;
  winner: 'north' | 'south' | 'draw' | null;
  phase: string;
  northDeployments: number;
  southDeployments: number;
  towerHealth: number[];
  finalState: string;
}

/**
 * Runs a complete deterministic AI-vs-AI fixture. The local Runtime owns the
 * south AI; the north seat is driven through the exact same AI scheduler API
 * so the harness exercises a full match without inventing privileged commands.
 */
function runFullAIMatch(seed: string): MatchRun {
  const battle = createDuelBattle({
    seed,
    maxDurationSeconds: 60,
  });
  const runtime = new DuelMatchRuntime(battle, {
    playerSide: 'north',
    aiSide: 'south',
    aiSchedulerOptions: {
      initialDelaySeconds: 0.35,
      decisionIntervalSeconds: 0.55,
      reserveEnergy: 0.6,
    },
  });
  const northScheduler = createDuelAIScheduler('north', {
    initialDelaySeconds: 0.35,
    decisionIntervalSeconds: 0.55,
    reserveEnergy: 0.6,
  });

  let northDeployments = 0;
  const maxTicks = Math.ceil(battle.maxDurationSeconds / DUEL_FIXED_STEP_SECONDS);
  for (let index = 0; index < maxTicks && battle.phase === 'playing'; index++) {
    const northUpdate = updateDuelAIScheduler(battle, northScheduler);
    if (northUpdate.deployment?.ok) northDeployments++;
    runtime.advanceFrame(DUEL_FIXED_STEP_SECONDS);
  }

  return {
    tick: battle.tick,
    winner: battle.winner,
    phase: battle.phase,
    northDeployments,
    southDeployments: runtime.aiDeploymentCount,
    towerHealth: battle.towers.map((tower) => tower.hp),
    finalState: JSON.stringify(battle),
  };
}

test('two baseline AIs can play a complete match to a valid result', () => {
  const result = runFullAIMatch('full-ai-match');
  assert.equal(result.phase, 'ended');
  assert.ok(result.tick > 0);
  assert.ok(result.tick <= 60 * 60);
  assert.ok(['north', 'south', 'draw'].includes(String(result.winner)));
  assert.ok(result.northDeployments > 0, 'north AI must play cards during the match');
  assert.ok(result.southDeployments > 0, 'south AI must play cards during the match');
  assert.equal(result.towerHealth.length, 6);
  assert.ok(result.towerHealth.every((hp) => Number.isFinite(hp) && hp >= 0));
});

test('full AI-vs-AI match result and final simulation state are deterministic', () => {
  const first = runFullAIMatch('full-ai-repeat');
  const second = runFullAIMatch('full-ai-repeat');
  assert.equal(first.tick, second.tick);
  assert.equal(first.winner, second.winner);
  assert.equal(first.phase, second.phase);
  assert.deepEqual(first.towerHealth, second.towerHealth);
  assert.equal(first.finalState, second.finalState);
});
