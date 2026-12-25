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
  const mirrorDeck = ['squire', 'squire', 'squire', 'squire'];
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
  const state = createDuelBattle({ seed: 'keep-destroyed' });
  const southKeep = getDuelTower(state, 'south', 'keep')!;
  const southLaneTower = getDuelTower(state, 'south', 'lane', 'left')!;
  southLaneTower.hp = 0;
  southLaneTower.alive = false;
  southKeep.hp = 1;
  const cardId = cardForCost(state.participants.north.hand, 1, state.participants.north.energy);
  tryDeployCard(state, { type: 'deploy-card', side: 'north', cardId, lane: 'left' });
  const unit = state.units[0];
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
