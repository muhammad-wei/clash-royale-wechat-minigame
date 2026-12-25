import assert from 'node:assert/strict';
import test from 'node:test';
import { createDuelBattle } from '../assets/scripts/duel/DuelBattle';
import {
  DuelMatchRuntime,
} from '../assets/scripts/duel/DuelMatchRuntime';
import { DUEL_FIXED_STEP_SECONDS } from '../assets/scripts/duel/DuelTypes';

function createRuntime(options: ConstructorParameters<typeof DuelMatchRuntime>[1] = {}) {
  const battle = createDuelBattle({ seed: 'runtime-test-seed' });
  return { battle, runtime: new DuelMatchRuntime(battle, options) };
}

test('runtime accumulates partial frames and advances exact fixed ticks', () => {
  const { battle, runtime } = createRuntime({ aiSide: null });
  const halfStep = DUEL_FIXED_STEP_SECONDS / 2;

  const first = runtime.advanceFrame(halfStep);
  assert.equal(first.ticksAdvanced, 0);
  assert.equal(battle.tick, 0);
  assert.ok(Math.abs(first.interpolationAlpha - 0.5) < 1e-9);

  const second = runtime.advanceFrame(halfStep);
  assert.equal(second.ticksAdvanced, 1);
  assert.equal(battle.tick, 1);
  assert.equal(second.interpolationAlpha, 0);
});

test('equivalent frame chunking produces the same fixed-step battle state', () => {
  const a = createRuntime({ aiSide: null });
  const b = createRuntime({ aiSide: null });

  for (let index = 0; index < 30; index++) a.runtime.advanceFrame(1 / 30);
  for (let index = 0; index < 60; index++) b.runtime.advanceFrame(1 / 60);

  assert.equal(a.battle.tick, 60);
  assert.deepEqual(a.battle, b.battle);
});

test('runtime bounds catch-up work and caps a single long frame delta', () => {
  const { battle, runtime } = createRuntime({
    aiSide: null,
    maxCatchUpTicks: 2,
    maxFrameDeltaSeconds: 0.25,
  });

  const first = runtime.advanceFrame(2);
  assert.equal(first.ticksAdvanced, 2);
  assert.equal(battle.tick, 2);
  assert.equal(first.droppedSeconds, 1.75);
  assert.ok(runtime.pendingSimulationSeconds > DUEL_FIXED_STEP_SECONDS);

  const second = runtime.advanceFrame(0);
  assert.equal(second.ticksAdvanced, 2);
  assert.equal(battle.tick, 4);
});

test('runtime caps retained backlog and reports discarded simulation time', () => {
  const { battle, runtime } = createRuntime({
    aiSide: null,
    maxCatchUpTicks: 1,
    maxFrameDeltaSeconds: 0.25,
    maxAccumulatorSeconds: 0.05,
  });

  const frame = runtime.advanceFrame(0.25);
  assert.equal(frame.ticksAdvanced, 1);
  assert.equal(battle.tick, 1);
  assert.ok(Math.abs(frame.droppedSeconds - 0.2) < 1e-9);
  assert.ok(runtime.pendingSimulationSeconds <= 0.05);
});

test('pause freezes both simulation and AI, and resume starts without paused-time catch-up', () => {
  const battle = createDuelBattle({
    seed: 'runtime-pause',
    southDeck: Array(8).fill('squire'),
    startingEnergy: 10,
  });
  const runtime = new DuelMatchRuntime(battle, {
    aiSchedulerOptions: {
      initialDelaySeconds: 0,
      decisionIntervalSeconds: 0.1,
      reserveEnergy: 0,
    },
  });

  runtime.setPaused(true);
  const before = JSON.stringify(battle);
  const pausedFrame = runtime.advanceFrame(5);
  assert.equal(pausedFrame.ticksAdvanced, 0);
  assert.equal(pausedFrame.droppedSeconds, 5);
  assert.equal(JSON.stringify(battle), before);

  runtime.setPaused(false);
  const resumed = runtime.advanceFrame(DUEL_FIXED_STEP_SECONDS);
  assert.equal(resumed.ticksAdvanced, 1);
  assert.equal(battle.tick, 1);
  assert.ok(
    battle.units.some((unit) => unit.side === 'south'),
    'AI deploys through the scheduler before the first resumed simulation tick',
  );
});

test('player deployment is rejected while paused without changing battle state', () => {
  const battle = createDuelBattle({
    seed: 'runtime-paused-deploy',
    northDeck: Array(8).fill('squire'),
    startingEnergy: 10,
  });
  const runtime = new DuelMatchRuntime(battle, { aiSide: null });
  runtime.setPaused(true);
  const before = JSON.stringify(battle);

  assert.deepEqual(runtime.deployPlayerCard('squire', 'left'), {
    ok: false,
    reason: 'runtime-paused',
  });
  assert.equal(JSON.stringify(battle), before);
});

test('reset clears pause and accumulated frame time and reinitializes AI cadence', () => {
  const { battle, runtime } = createRuntime({
    aiSchedulerOptions: { initialDelaySeconds: 0, decisionIntervalSeconds: 0.2 },
  });

  runtime.advanceFrame(DUEL_FIXED_STEP_SECONDS / 2);
  runtime.setPaused(true);
  runtime.reset(battle);

  assert.equal(runtime.isPaused, false);
  assert.equal(runtime.pendingSimulationSeconds, 0);
  const frame = runtime.advanceFrame(DUEL_FIXED_STEP_SECONDS);
  assert.equal(frame.ticksAdvanced, 1);
  assert.equal(battle.tick, 1);
});

test('reset replaces the previous battle with a fresh match and restarts AI timing', () => {
  const first = createDuelBattle({ seed: 'runtime-first-match' });
  const second = createDuelBattle({
    seed: 'runtime-second-match',
    southDeck: Array(8).fill('squire'),
    startingEnergy: 10,
  });
  const runtime = new DuelMatchRuntime(first, {
    aiSchedulerOptions: { initialDelaySeconds: 0, decisionIntervalSeconds: 0.2, reserveEnergy: 0 },
  });

  runtime.advanceFrame(DUEL_FIXED_STEP_SECONDS);
  assert.equal(first.tick, 1);
  runtime.reset(second);
  assert.equal(runtime.battle, second);
  assert.equal(runtime.pendingSimulationSeconds, 0);
  assert.equal(runtime.playerDeploymentCount, 0);
  assert.equal(runtime.aiDeploymentCount, 0);
  const next = runtime.advanceFrame(DUEL_FIXED_STEP_SECONDS);
  assert.equal(next.ticksAdvanced, 1);
  assert.equal(second.tick, 1);
  assert.ok(second.units.some((unit) => unit.side === 'south'));
  assert.equal(runtime.aiDeploymentCount, 1, 'new match AI telemetry starts from zero');
  assert.equal(first.tick, 1, 'the previous match is no longer advanced');
});

test('runtime rejects invalid frame deltas and invalid scheduling limits', () => {
  const { runtime } = createRuntime({ aiSide: null });
  assert.throws(() => runtime.advanceFrame(-0.01), /finite non-negative/);
  assert.throws(() => runtime.advanceFrame(Number.NaN), /finite non-negative/);
  assert.throws(
    () => createRuntime({ maxCatchUpTicks: 0 }),
    /positive integer/,
  );
  assert.throws(
    () => createRuntime({ maxFrameDeltaSeconds: Number.POSITIVE_INFINITY }),
    /at least one fixed step/,
  );
  assert.throws(
    () => createRuntime({ maxFrameDeltaSeconds: 0.001 }),
    /at least one fixed step/,
  );
  assert.throws(
    () => createRuntime({ playerSide: 'north', aiSide: 'north' }),
    /different from the player side/,
  );
});
