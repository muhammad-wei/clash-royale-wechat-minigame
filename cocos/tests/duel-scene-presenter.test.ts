import assert from 'node:assert/strict';
import test from 'node:test';
import { createDuelBattle, tryDeployCard } from '../assets/scripts/duel/DuelBattle';
import {
  createDuelSceneLayout,
  createDuelSceneSnapshot,
  resolveDuelDeploymentTarget,
} from '../assets/scripts/duel/DuelScenePresenter';
import type { DuelUnit } from '../assets/scripts/duel/DuelTypes';

function makeUnit(overrides: Partial<DuelUnit> = {}): DuelUnit {
  return {
    id: 100,
    cardId: 'squire',
    side: 'north',
    lane: 'left',
    role: 'melee',
    position: 0.32,
    hp: 500,
    maxHp: 1000,
    damage: 100,
    attackInterval: 1,
    attackCooldown: 0.4,
    attackRange: 0.08,
    moveSpeed: 0.2,
    towerDamageMultiplier: 1,
    isBuilding: false,
    ...overrides,
  };
}

test('scene layout is portrait-first and keeps two distinct lane centres', () => {
  const layout = createDuelSceneLayout({ width: 750, height: 1334 });
  assert.ok(layout.board.width <= 620);
  assert.ok(layout.board.height <= 900);
  assert.ok(layout.laneCenters.left < 0);
  assert.ok(layout.laneCenters.right > 0);
  assert.equal(layout.bridgeProgress, 0.5);
  assert.equal(layout.laneHitSplitX, 0);
});

test('deployment zones meet at the centre line without overlapping', () => {
  const layout = createDuelSceneLayout({ width: 750, height: 1334 });
  const battle = createDuelBattle({ seed: 'scene-zones' });
  const snapshot = createDuelSceneSnapshot(battle, layout, 'north');
  const left = snapshot.deploymentZones.find((zone) => zone.lane === 'left')!;
  const right = snapshot.deploymentZones.find((zone) => zone.lane === 'right')!;
  assert.equal(left.right, layout.laneHitSplitX);
  assert.equal(right.left, layout.laneHitSplitX);
  assert.equal(left.right, right.left);
});

test('scene layout rejects invalid viewport dimensions', () => {
  assert.throws(() => createDuelSceneLayout({ width: 0, height: 1334 }), /positive number/);
  assert.throws(() => createDuelSceneLayout({ width: 750, height: Number.NaN }), /positive number/);
});

test('snapshot exposes two bridges and six symmetric structures', () => {
  const battle = createDuelBattle({ seed: 'scene-structure' });
  const layout = createDuelSceneLayout({ width: 750, height: 1334 });
  const snapshot = createDuelSceneSnapshot(battle, layout, 'north');

  assert.equal(snapshot.bridges.length, 2);
  assert.equal(snapshot.structures.length, 6);
  assert.equal(snapshot.structures.filter((item) => item.kind === 'keep').length, 2);
  assert.equal(snapshot.structures.filter((item) => item.kind === 'lane').length, 4);
  assert.equal(snapshot.structures.find((item) => item.id === 'north:keep:center')?.team, 'player');
  assert.equal(snapshot.structures.find((item) => item.id === 'south:keep:center')?.team, 'opponent');
  assert.equal(snapshot.structures.find((item) => item.id === 'north:keep:center')?.x, 0);
});

test('scene snapshot projection never mutates authoritative battle state', () => {
  const battle = createDuelBattle({ seed: 'scene-pure-projection' });
  const before = JSON.stringify(battle);
  const layout = createDuelSceneLayout({ width: 750, height: 1334 });
  createDuelSceneSnapshot(battle, layout, 'north', battle.participants.north.hand[0]);
  assert.equal(JSON.stringify(battle), before);
});

test('scene orientation keeps the local player at the bottom for either simulation seat', () => {
  const battle = createDuelBattle({ seed: 'scene-orientation' });
  battle.units.push(
    makeUnit({ id: 101, side: 'north', lane: 'left', position: 0.3 }),
    makeUnit({ id: 102, side: 'south', lane: 'right', position: 0.7 }),
  );
  const layout = createDuelSceneLayout({ width: 750, height: 1334 });

  const northView = createDuelSceneSnapshot(battle, layout, 'north');
  const southView = createDuelSceneSnapshot(battle, layout, 'south');
  const northPlayerUnit = northView.units.find((unit) => unit.id === 101)!;
  const southPlayerUnit = southView.units.find((unit) => unit.id === 102)!;
  assert.ok(northPlayerUnit.y < layout.board.centerY);
  assert.ok(southPlayerUnit.y < layout.board.centerY);
});

test('scene projects unit health, stable formation offsets and projectile travel progress', () => {
  const battle = createDuelBattle({ seed: 'scene-entities' });
  battle.units.push(
    makeUnit({ id: 201, position: 0.31, hp: 250, maxHp: 500 }),
    makeUnit({ id: 202, position: 0.31, hp: 250, maxHp: 500 }),
  );
  battle.projectiles.push({
    id: 1,
    side: 'north',
    lane: 'left',
    sourceKind: 'unit',
    sourceId: 201,
    targetKind: 'unit',
    targetId: 202,
    fromPosition: 0.2,
    toPosition: 0.6,
    damage: 50,
    remainingSeconds: 0.25,
    travelSeconds: 0.5,
  });
  const layout = createDuelSceneLayout({ width: 750, height: 1334 });
  const snapshot = createDuelSceneSnapshot(battle, layout, 'north');
  assert.equal(snapshot.units.length, 2);
  assert.equal(snapshot.units[0].hpRatio, 0.5);
  assert.notEqual(snapshot.units[0].x, snapshot.units[1].x);
  assert.equal(snapshot.projectiles[0].progress, 0.5);
  assert.equal(snapshot.projectiles[0].y, layout.board.bottom + 0.4 * layout.board.height);
});

test('snapshot shows only the local player's hand and selection affordability', () => {
  const battle = createDuelBattle({
    seed: 'scene-hand',
    northDeck: Array(8).fill('squire'),
    southDeck: Array(8).fill('shieldbearer'),
  });
  const playerCardId = battle.participants.north.hand[0];
  const snapshot = createDuelSceneSnapshot(
    battle,
    createDuelSceneLayout({ width: 750, height: 1334 }),
    'north',
    playerCardId,
  );

  assert.equal(snapshot.hand.length, 4);
  assert.ok(snapshot.hand.every((card) => card.cardId === 'squire'));
  assert.ok(snapshot.hand.every((card) => card.cardId !== 'shieldbearer'));
  assert.equal(snapshot.hand.find((card) => card.cardId === playerCardId)?.selected, true);
  assert.ok(snapshot.hand.every((card) => typeof card.canAfford === 'boolean'));
});

test('deployment touch maps to lane and legal player-relative depth', () => {
  const layout = createDuelSceneLayout({ width: 750, height: 1334 });
  const northPoint = {
    x: layout.laneCenters.left,
    y: layout.board.bottom + 0.32 * layout.board.height,
  };
  assert.deepEqual(
    resolveDuelDeploymentTarget(layout, 'north', northPoint.x, northPoint.y),
    { lane: 'left', deploymentDepth: 0.32 },
  );

  const southPoint = {
    x: layout.laneCenters.right,
    y: layout.board.bottom + 0.32 * layout.board.height,
  };
  assert.deepEqual(
    resolveDuelDeploymentTarget(layout, 'south', southPoint.x, southPoint.y),
    { lane: 'right', deploymentDepth: 0.32 },
  );
});

test('deployment touch rejects enemy territory, neutral centre and points outside board', () => {
  const layout = createDuelSceneLayout({ width: 750, height: 1334 });
  assert.equal(
    resolveDuelDeploymentTarget(
      layout, 'north', layout.laneCenters.left, layout.board.bottom + 0.8 * layout.board.height,
    ),
    null,
  );
  assert.equal(
    resolveDuelDeploymentTarget(
      layout, 'south', layout.laneCenters.left, layout.board.bottom + 0.8 * layout.board.height,
    ),
    null,
  );
  assert.equal(
    resolveDuelDeploymentTarget(layout, 'north', 0, layout.board.bottom + 0.32 * layout.board.height),
    null,
  );
  assert.equal(
    resolveDuelDeploymentTarget(layout, 'north', layout.board.right + 1, layout.board.centerY),
    null,
  );
});

test('resolved deployment depth is accepted by the shared battle command validator', () => {
  const battle = createDuelBattle({
    seed: 'scene-deploy',
    northDeck: Array(8).fill('squire'),
    startingEnergy: 10,
  });
  const layout = createDuelSceneLayout({ width: 750, height: 1334 });
  const point = {
    x: layout.laneCenters.right,
    y: layout.board.bottom + 0.3 * layout.board.height,
  };
  const target = resolveDuelDeploymentTarget(layout, 'north', point.x, point.y);
  assert.ok(target);
  const result = tryDeployCard(battle, {
    type: 'deploy-card',
    side: 'north',
    cardId: 'squire',
    lane: target!.lane,
    deploymentDepth: target!.deploymentDepth,
  });
  assert.deepEqual(result, { ok: true, cardId: 'squire', unitsCreated: 1 });
});
