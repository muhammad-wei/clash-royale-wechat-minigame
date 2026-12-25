import assert from 'node:assert/strict';
import test from 'node:test';
import { CARD_BY_ID, STARTER_DECK_IDS } from '../assets/scripts/game/DeckAndCardData';
import {
  createDuelBattle,
  getDuelTower,
  stepDuelBattle,
  stepDuelBattleSeconds,
  tryDeployCard,
} from '../assets/scripts/duel/DuelBattle';
import { chooseDuelAICommand } from '../assets/scripts/duel/DuelAI';
import { createDuelAIScheduler, stepDuelBattleWithAI, updateDuelAIScheduler } from '../assets/scripts/duel/DuelAIScheduler';

function cardForCost(hand: readonly string[], minimumCost: number, energy: number): string {
  const id = hand.find((cardId) => {
    const card = CARD_BY_ID.get(cardId);
    return !!card && card.cost <= energy && card.cost >= minimumCost && card.kind !== 'spell';
  });
  assert.ok(id, 'expected a deployable unit card');
  return id;
}

test('duel initialization gives both sides symmetric resources and tower structures', () => {
  const state = createDuelBattle({ seed: 'symmetric-seed' });
  assert.equal(state.participants.north.energy, state.participants.south.energy);
  assert.equal(state.participants.north.hand.length, 4);
  assert.equal(state.participants.south.hand.length, 4);
  assert.equal(state.towers.length, 6);
  assert.equal(state.towers.filter((tower) => tower.kind === 'keep').length, 2);
  assert.deepEqual(
    state.towers.map((tower) => [tower.side, tower.kind, tower.lane, tower.maxHp])
      .sort((a, b) => String(a).localeCompare(String(b))),
    state.towers.map((tower) => [
      tower.side === 'north' ? 'south' : 'north',
      tower.kind,
      tower.lane,
      tower.maxHp,
    ]).sort((a, b) => String(a).localeCompare(String(b))),
  );
});

test('both sides deploy through the same command and receive equivalent units', () => {
  const mirrorDeck = Array(8).fill('squire');
  const state = createDuelBattle({ seed: 'mirror-deploy', northDeck: mirrorDeck, southDeck: mirrorDeck });
  const northCard = cardForCost(state.participants.north.hand, 1, state.participants.north.energy);
  const southCard = cardForCost(state.participants.south.hand, 1, state.participants.south.energy);
  const northResult = tryDeployCard(state, {
    type: 'deploy-card', side: 'north', cardId: northCard, lane: 'left',
  });
  const southResult = tryDeployCard(state, {
    type: 'deploy-card', side: 'south', cardId: southCard, lane: 'right',
  });
  assert.equal(northResult.ok, true);
  assert.equal(southResult.ok, true);

  const northUnit = state.units.find((unit) => unit.side === 'north')!;
  const southUnit = state.units.find((unit) => unit.side === 'south')!;
  assert.equal(northUnit.cardId, southUnit.cardId);
  assert.equal(northUnit.maxHp, southUnit.maxHp);
  assert.equal(northUnit.damage, southUnit.damage);
  assert.equal(northUnit.moveSpeed, southUnit.moveSpeed);
  assert.equal(state.participants.north.energy, state.participants.south.energy);
  assert.equal(state.participants.north.hand.length, 4);
  assert.equal(state.participants.south.hand.length, 4);
});

test('rejected deployment is atomic and does not consume energy or cards', () => {
  const state = createDuelBattle({ seed: 'atomic-deploy', startingEnergy: 0 });
  const participant = state.participants.north;
  const cardId = participant.hand[0];
  const before = JSON.stringify(state);
  const result = tryDeployCard(state, {
    type: 'deploy-card', side: 'north', cardId, lane: 'left',
  });
  assert.deepEqual(result, { ok: false, reason: 'insufficient-energy' });
  assert.equal(JSON.stringify(state), before);
});

test('energy regenerates on deterministic fixed ticks and is capped', () => {
  const state = createDuelBattle({
    seed: 'energy-ticks',
    startingEnergy: 9.9,
    energyRegenPerSecond: 1,
  });
  stepDuelBattleSeconds(state, 1);
  assert.equal(state.tick, 60);
  assert.equal(state.participants.north.energy, 10);
  assert.equal(state.participants.south.energy, 10);
});

test('deployed units advance toward the opposing lane tower', () => {
  const state = createDuelBattle({ seed: 'advance' });
  const cardId = cardForCost(
    state.participants.north.hand,
    1,
    state.participants.north.energy,
  );
  assert.equal(tryDeployCard(state, {
    type: 'deploy-card', side: 'north', cardId, lane: 'right',
  }).ok, true);
  const unit = state.units[0];
  const start = unit.position;
  stepDuelBattleSeconds(state, 2);
  assert.ok(unit.position > start, 'north units should move toward increasing battle position');
});

test('destroying a keep ends the match and assigns the opposing winner', () => {
  // This is specifically an immediate melee-damage test. Use a fixed melee deck
  // so a random ranged/support draw cannot turn the hit into a traveling projectile.
  const state = createDuelBattle({
    seed: 'keep-destroyed',
    northDeck: Array(8).fill('squire'),
  });
  const southKeep = getDuelTower(state, 'south', 'keep')!;
  const southLaneTower = getDuelTower(state, 'south', 'lane', 'left')!;
  southLaneTower.hp = 0;
  southLaneTower.alive = false;
  southKeep.hp = 1;
  const cardId = 'squire';
  const deployment = tryDeployCard(state, {
    type: 'deploy-card', side: 'north', cardId, lane: 'left',
  });
  assert.deepEqual(deployment, { ok: true, cardId: 'squire', unitsCreated: 1 });
  const unit = state.units[0];
  assert.equal(unit.role, 'melee');
  unit.position = southKeep.position - unit.attackRange;
  unit.attackCooldown = 0;
  unit.damage = 100;
  stepDuelBattle(state);
  assert.equal(state.phase, 'ended');
  assert.equal(state.winner, 'north');
});

test('tactical AI emits only legal same-side hand commands', () => {
  const state = createDuelBattle({ seed: 'ai-command' });
  const decision = chooseDuelAICommand(state, 'south');
  assert.ok(decision.command);
  assert.equal(decision.command?.side, 'south');
  assert.ok(state.participants.south.hand.includes(decision.command!.cardId));
  const card = CARD_BY_ID.get(decision.command!.cardId)!;
  assert.ok(card.cost <= state.participants.south.energy);
  const result = tryDeployCard(state, decision.command!);
  assert.equal(result.ok, true);
});

test('the AI waits after a match has ended', () => {
  const state = createDuelBattle({ seed: 'ai-after-end', maxDurationSeconds: 60 });
  stepDuelBattleSeconds(state, 60);
  assert.equal(state.phase, 'ended');
  assert.deepEqual(chooseDuelAICommand(state, 'south'), {
    command: null, reason: 'wait', score: 0,
  });
});

test('all starter deck cards are resolvable in the shared catalogue', () => {
  assert.equal(STARTER_DECK_IDS.length, 8);
  for (const cardId of STARTER_DECK_IDS) assert.ok(CARD_BY_ID.has(cardId));
});

test('melee attacks resolve simultaneously regardless of unit ID order', () => {
  const state = createDuelBattle({ seed: 'simultaneous-melee' });
  state.units.push(
    {
      id: 100,
      cardId: 'squire',
      side: 'north',
      lane: 'left',
      role: 'melee',
      position: 0.49,
      hp: 100,
      maxHp: 100,
      damage: 120,
      attackInterval: 1,
      attackCooldown: 0,
      attackRange: 0.075,
      moveSpeed: 0.2,
      towerDamageMultiplier: 1,
      isBuilding: false,
    },
    {
      id: 101,
      cardId: 'squire',
      side: 'south',
      lane: 'left',
      role: 'melee',
      position: 0.51,
      hp: 100,
      maxHp: 100,
      damage: 120,
      attackInterval: 1,
      attackCooldown: 0,
      attackRange: 0.075,
      moveSpeed: 0.2,
      towerDamageMultiplier: 1,
      isBuilding: false,
    },
  );

  stepDuelBattle(state);
  assert.equal(state.units.length, 0, 'both units should complete the strike they qualified for at tick start');
});

test('ranged attacks travel as projectiles before applying damage', () => {
  const state = createDuelBattle({
    seed: 'ranged-projectile',
    northDeck: Array(8).fill('ranger'),
    southDeck: Array(8).fill('squire'),
    startingEnergy: 5,
  });
  assert.equal(tryDeployCard(state, {
    type: 'deploy-card', side: 'north', cardId: 'ranger', lane: 'left',
  }).ok, true);
  assert.equal(tryDeployCard(state, {
    type: 'deploy-card', side: 'south', cardId: 'squire', lane: 'left',
  }).ok, true);
  const ranger = state.units.find((unit) => unit.side === 'north')!;
  const squire = state.units.find((unit) => unit.side === 'south')!;
  ranger.position = 0.35;
  squire.position = 0.47;
  squire.hp = 1000;
  squire.maxHp = 1000;

  stepDuelBattle(state);
  assert.equal(state.projectiles.length, 1);
  assert.equal(state.projectiles[0].sourceKind, 'unit');
  assert.equal(state.projectiles[0].targetKind, 'unit');
  assert.equal(state.projectiles[0].targetId, squire.id);
  assert.equal(squire.hp, 1000, 'launching a shot must not apply instant damage');

  stepDuelBattleSeconds(state, 0.1);
  assert.equal(squire.hp, 1000, 'target must remain unharmed before the projectile arrives');
  stepDuelBattle(state);
  stepDuelBattle(state);
  assert.equal(squire.hp, 942, 'the projectile should apply the ranged card damage on impact');
});

test('towers use the same projectile travel path as ranged units', () => {
  const state = createDuelBattle({ seed: 'tower-projectile' });
  const target = {
    id: 500,
    cardId: 'squire',
    side: 'north' as const,
    lane: 'right' as const,
    role: 'melee' as const,
    position: 0.7,
    hp: 1000,
    maxHp: 1000,
    damage: 10,
    attackInterval: 1,
    attackCooldown: 1,
    attackRange: 0.075,
    moveSpeed: 0.2,
    towerDamageMultiplier: 1,
    isBuilding: false,
  };
  state.units.push(target);

  stepDuelBattle(state);
  const towerShot = state.projectiles.find((projectile) =>
    projectile.sourceKind === 'tower' && projectile.side === 'south',
  );
  assert.ok(towerShot);
  assert.equal(target.hp, 1000, 'tower damage should not be instantaneous');
  stepDuelBattleSeconds(state, 0.2);
  assert.equal(target.hp, 942, 'tower shot should damage its target on arrival');
});

test('identical seed and command sequence produce identical battle states', () => {
  const first = createDuelBattle({ seed: 'deterministic-replay' });
  const second = createDuelBattle({ seed: 'deterministic-replay' });
  for (const state of [first, second]) {
    const northCard = cardForCost(state.participants.north.hand, 1, state.participants.north.energy);
    tryDeployCard(state, {
      type: 'deploy-card', side: 'north', cardId: northCard, lane: 'left',
    });
    const southCard = cardForCost(state.participants.south.hand, 1, state.participants.south.energy);
    tryDeployCard(state, {
      type: 'deploy-card', side: 'south', cardId: southCard, lane: 'right',
    });
    stepDuelBattleSeconds(state, 12);
  }
  assert.deepEqual(first, second);
});

test('each participant keeps an eight-card deck cycle and four-card hand', () => {
  const state = createDuelBattle({
    seed: 'deck-cycle',
    northDeck: Array(8).fill('squire'),
    southDeck: Array(8).fill('squire'),
    startingEnergy: 10,
  });
  const participant = state.participants.north;
  for (let index = 0; index < 10; index++) {
    participant.energy = 10;
    const cardId = participant.hand[0];
    assert.equal(tryDeployCard(state, {
      type: 'deploy-card', side: 'north', cardId, lane: 'left',
    }).ok, true);
    assert.equal(participant.hand.length, 4);
    assert.equal(
      participant.hand.length + participant.drawPile.length + participant.discardPile.length,
      8,
    );
  }
});

test('invalid deck sizes are rejected during match creation', () => {
  assert.throws(
    () => createDuelBattle({
      seed: 'bad-deck',
      northDeck: Array(4).fill('squire'),
    }),
    /exactly 8 cards/,
  );
});

test('spell splash radius preserves the authored card data', () => {
  const state = createDuelBattle({
    seed: 'spell-radius',
    northDeck: Array(8).fill('meteor-fall'),
    startingEnergy: 10,
  });
  state.units.push(
    {
      id: 701, cardId: 'squire', side: 'south', lane: 'left', role: 'melee',
      position: 0.58, hp: 1000, maxHp: 1000, damage: 10,
      attackInterval: 1, attackCooldown: 1, attackRange: 0.075,
      moveSpeed: 0.2, towerDamageMultiplier: 1, isBuilding: false,
    },
    {
      id: 702, cardId: 'squire', side: 'south', lane: 'left', role: 'melee',
      position: 0.82, hp: 1000, maxHp: 1000, damage: 10,
      attackInterval: 1, attackCooldown: 1, attackRange: 0.075,
      moveSpeed: 0.2, towerDamageMultiplier: 1, isBuilding: false,
    },
    {
      id: 703, cardId: 'squire', side: 'south', lane: 'left', role: 'melee',
      position: 0.99, hp: 1000, maxHp: 1000, damage: 10,
      attackInterval: 1, attackCooldown: 1, attackRange: 0.075,
      moveSpeed: 0.2, towerDamageMultiplier: 1, isBuilding: false,
    },
  );
  const result = tryDeployCard(state, {
    type: 'deploy-card', side: 'north', cardId: 'meteor-fall', lane: 'left',
  });
  assert.equal(result.ok, true);
  assert.equal(state.units.find((unit) => unit.id === 701)?.hp, 460);
  assert.equal(state.units.find((unit) => unit.id === 702)?.hp, 460);
  assert.equal(state.units.find((unit) => unit.id === 703)?.hp, 1000);
});

test('a projectile is discarded if its target is destroyed before impact', () => {
  const state = createDuelBattle({
    seed: 'projectile-target-destroyed',
    northDeck: Array(8).fill('ranger'),
    southDeck: Array(8).fill('squire'),
    startingEnergy: 5,
  });
  tryDeployCard(state, { type: 'deploy-card', side: 'north', cardId: 'ranger', lane: 'left' });
  tryDeployCard(state, { type: 'deploy-card', side: 'south', cardId: 'squire', lane: 'left' });
  const ranger = state.units.find((unit) => unit.side === 'north')!;
  const target = state.units.find((unit) => unit.side === 'south')!;
  ranger.position = 0.35;
  target.position = 0.47;
  target.hp = 1000;
  target.maxHp = 1000;

  stepDuelBattle(state);
  assert.equal(state.projectiles.length, 1);
  target.hp = 0;
  stepDuelBattleSeconds(state, 0.2);
  assert.equal(state.projectiles.length, 0);
});

test('mirrored units have mirrored movement and identical combat outcomes', () => {
  const deck = Array(8).fill('squire');
  const state = createDuelBattle({
    seed: 'mirrored-runtime',
    northDeck: deck,
    southDeck: deck,
    startingEnergy: 5,
  });
  tryDeployCard(state, {
    type: 'deploy-card', side: 'north', cardId: 'squire', lane: 'left',
  });
  tryDeployCard(state, {
    type: 'deploy-card', side: 'south', cardId: 'squire', lane: 'left',
  });

  stepDuelBattleSeconds(state, 1.4);
  const northUnit = state.units.find((unit) => unit.side === 'north')!;
  const southUnit = state.units.find((unit) => unit.side === 'south')!;
  assert.ok(Math.abs(northUnit.position + southUnit.position - 1) < 1e-9);
  assert.equal(northUnit.hp, southUnit.hp);
  assert.equal(northUnit.attackCooldown, southUnit.attackCooldown);
});

test('AI evaluates spell value by the number of enemies inside the authored radius', () => {
  const state = createDuelBattle({
    seed: 'ai-spell-value',
    northDeck: Array(8).fill('meteor-fall'),
    startingEnergy: 10,
  });
  state.units.push(
    {
      id: 801, cardId: 'squire', side: 'south', lane: 'right', role: 'melee',
      position: 0.62, hp: 1000, maxHp: 1000, damage: 10,
      attackInterval: 1, attackCooldown: 1, attackRange: 0.075,
      moveSpeed: 0.2, towerDamageMultiplier: 1, isBuilding: false,
    },
    {
      id: 802, cardId: 'squire', side: 'south', lane: 'right', role: 'melee',
      position: 0.85, hp: 1000, maxHp: 1000, damage: 10,
      attackInterval: 1, attackCooldown: 1, attackRange: 0.075,
      moveSpeed: 0.2, towerDamageMultiplier: 1, isBuilding: false,
    },
  );

  const decision = chooseDuelAICommand(state, 'north');
  assert.equal(decision.command?.cardId, 'meteor-fall');
  assert.equal(decision.command?.lane, 'right');
  assert.equal(decision.reason, 'defend');
  assert.equal(tryDeployCard(state, decision.command!).ok, true);
});


test('AI scheduler follows deterministic fixed-tick delay and decision cadence', () => {
  const state = createDuelBattle({
    seed: 'ai-scheduler-cadence',
    southDeck: Array(8).fill('squire'),
    startingEnergy: 5,
  });
  const scheduler = createDuelAIScheduler('south', {
    initialDelaySeconds: 0.1,
    decisionIntervalSeconds: 0.25,
    reserveEnergy: 0,
  });

  for (let index = 0; index < 5; index++) {
    assert.deepEqual(updateDuelAIScheduler(state, scheduler), {
      due: false,
      decision: null,
      deployment: null,
    });
    stepDuelBattle(state);
  }

  const first = updateDuelAIScheduler(state, scheduler);
  assert.equal(first.due, true);
  assert.equal(first.decision?.command?.side, 'south');
  assert.deepEqual(first.deployment, {
    ok: true,
    cardId: 'squire',
    unitsCreated: 1,
  });
  assert.equal(state.tick, 5, 'the scheduler applies a command before the scheduled fixed tick');
  assert.equal(scheduler.nextDecisionTick, 21);

  stepDuelBattle(state);
  for (let index = 0; index < 14; index++) stepDuelBattle(state);
  const second = updateDuelAIScheduler(state, scheduler);
  assert.equal(state.tick, 20);
  assert.equal(second.due, true, 'the next decision becomes due on tick 21');
  assert.equal(second.decision?.reason, 'wait', 'the AI may choose to wait when it cannot afford a card');
  assert.equal(scheduler.nextDecisionTick, 36);
});

test('scheduled AI and fixed-step battle replay identically from the same seed', () => {
  const run = () => {
    const state = createDuelBattle({
      seed: 'ai-scheduler-replay',
      northDeck: Array(8).fill('squire'),
      startingEnergy: 5,
    });
    const scheduler = createDuelAIScheduler('north', {
      initialDelaySeconds: 0,
      decisionIntervalSeconds: 0.4,
      reserveEnergy: 0,
    });
    for (let index = 0; index < 480 && state.phase === 'playing'; index++) {
      stepDuelBattleWithAI(state, scheduler);
    }
    return state;
  };

  assert.deepEqual(run(), run());
});

test('AI scheduler does not decide or deploy after the match has ended', () => {
  const state = createDuelBattle({ seed: 'ai-scheduler-ended' });
  const scheduler = createDuelAIScheduler('south', {
    initialDelaySeconds: 0,
    decisionIntervalSeconds: 0.25,
  });
  state.phase = 'ended';
  const before = JSON.stringify(state);
  const update = updateDuelAIScheduler(state, scheduler);
  assert.deepEqual(update, { due: false, decision: null, deployment: null });
  assert.equal(JSON.stringify(state), before);
});
