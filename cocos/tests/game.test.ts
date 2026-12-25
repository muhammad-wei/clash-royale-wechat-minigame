import { strict as assert } from 'node:assert';
import { getAttackRecoveryProgress, getAttackWindupProgress, getEnemyVisualMark, createBattleChallengeId, getLastStandTouchAction, getLaneThreatSummary, getProvincePickerSelection, getResultTouchAction, getTowerHealthStatus, isPauseControlHit, parseBattleChallengeId, resolveBattleChallengeSeed } from '../assets/scripts/game/BattleTypes';
import { test } from 'node:test';
import { AppLifecyclePause } from '../assets/scripts/game/AppLifecyclePause';
import { RewardedBattleHooks } from '../assets/scripts/game/RewardedBattleHooks';
import { BattleManager } from '../assets/scripts/game/BattleManager';
import { getBattleUnitSpriteDefinition } from '../assets/scripts/game/BattleSpriteCatalog';
import { WaveSpawner } from '../assets/scripts/game/WaveSpawner';
import { AdManager } from '../assets/scripts/game/AdManager';
import { ProvinceLeaderboard } from '../assets/scripts/game/ProvinceLeaderboard';
import { CARD_BY_ID, STARTER_DECK_IDS } from '../assets/scripts/game/DeckAndCardData';

function createMemoryStorage() {
  const values = new Map<string, string>();
  return {
    getItem(key: string): string | null {
      return values.get(key) ?? null;
    },
    setItem(key: string, value: string): void {
      values.set(key, value);
    },
  };
}

function completeTutorial(battle: BattleManager): void {
  battle.startTutorial();
  for (let step = 0; step < 500; step++) battle.update(0.1);
}

test('Squire uses one canonical sprite key with palette-only player/enemy resource variants', () => {
  const player = getBattleUnitSpriteDefinition({
    cardId: 'squire', side: 'player', isBuilding: false,
  });
  const enemy = getBattleUnitSpriteDefinition({
    cardId: 'squire', side: 'enemy', isBuilding: false,
  });

  assert.deepEqual(player, {
    key: 'unit-squire',
    resourcePath: 'art/characters/squire/squire',
    width: 50,
    height: 58,
    side: 'player',
  });
  assert.deepEqual(enemy, {
    key: 'unit-squire',
    resourcePath: 'art/characters/squire/skins/squire-enemy',
    width: 50,
    height: 58,
    side: 'enemy',
  });
  assert.equal(player?.key, enemy?.key);
  assert.equal(player?.width, enemy?.width);
  assert.equal(player?.height, enemy?.height);
  assert.notEqual(player?.resourcePath, enemy?.resourcePath);

  assert.equal(getBattleUnitSpriteDefinition({
    cardId: 'ranger', side: 'player', isBuilding: false,
  }), null);
  assert.equal(getBattleUnitSpriteDefinition({
    cardId: 'ballista', side: 'player', isBuilding: true,
  }), null);
});

test('challenge IDs round-trip valid province/day seeds and reject malformed input', () => {
  const id = createBattleChallengeId('east-china', '2026-12-24');
  assert.equal(id, 'east-china|2026-12-24');
  assert.deepEqual(parseBattleChallengeId(id), { provinceId: 'east-china', daySeed: '2026-12-24' });
  assert.deepEqual(parseBattleChallengeId('east-china%7C2026-12-24'), {
    provinceId: 'east-china', daySeed: '2026-12-24',
  });
  assert.equal(createBattleChallengeId('unknown-region', '2026-12-24'), null);
  assert.equal(createBattleChallengeId('east-china', '2026-13-40'), null);
  assert.equal(parseBattleChallengeId('east-china|2026-99-99'), null);
  assert.equal(parseBattleChallengeId('unknown-region|2026-12-24'), null);
  assert.equal(parseBattleChallengeId('east-china|2026-12-24|extra'), null);
  assert.equal(parseBattleChallengeId({ challengeId: id }), null);
  assert.equal(parseBattleChallengeId('x'.repeat(100)), null);
});

test('challenge intake prefers a valid enter query and falls back to launch options', () => {
  const oldChallenge = { challengeId: 'south-china|2026-12-23' };
  const currentChallenge = { challengeId: 'east-china%7C2026-12-24' };
  assert.deepEqual(resolveBattleChallengeSeed(currentChallenge, oldChallenge), {
    provinceId: 'east-china', daySeed: '2026-12-24',
  });
  assert.deepEqual(resolveBattleChallengeSeed({ challengeId: 'invalid|date' }, oldChallenge), {
    provinceId: 'south-china', daySeed: '2026-12-23',
  });
  assert.deepEqual(resolveBattleChallengeSeed(null, oldChallenge), {
    provinceId: 'south-china', daySeed: '2026-12-23',
  });
  assert.equal(resolveBattleChallengeSeed({}, {}), null);
  assert.deepEqual(resolveBattleChallengeSeed([], oldChallenge), {
    provinceId: 'south-china', daySeed: '2026-12-23',
  });
});

test('the parsed friend challenge reproduces the same deterministic wave roster', () => {
  const fromEnter = resolveBattleChallengeSeed(
    { challengeId: 'north-china|2026-12-24' }, null,
  )!;
  const fromLaunch = resolveBattleChallengeSeed(
    null, { challengeId: 'north-china%7C2026-12-24' },
  )!;
  const makeRoster = (challenge: { provinceId: string; daySeed: string }) => {
    const spawner = new WaveSpawner();
    const roster: unknown[] = [];
    spawner.start('siege', challenge.provinceId, challenge.daySeed, 150);
    spawner.update(150, (spawn) => roster.push({ ...spawn }));
    return { faction: spawner.ghostFactionId, roster };
  };
  assert.deepEqual(makeRoster(fromEnter), makeRoster(fromLaunch));
});

test('Last Stand only activates its visible revive and continue buttons', () => {
  assert.equal(getLastStandTouchAction(-270, -45), 'revive');
  assert.equal(getLastStandTouchAction(270, -45), 'continue');
  assert.equal(getLastStandTouchAction(-278, 25), 'revive');
  assert.equal(getLastStandTouchAction(278, -53), 'continue');
  assert.equal(getLastStandTouchAction(0, -20), null);
  assert.equal(getLastStandTouchAction(-300, -20), null);
  assert.equal(getLastStandTouchAction(300, -20), null);
  assert.equal(getLastStandTouchAction(-100, -54), null);
  assert.equal(getLastStandTouchAction(Number.NaN, 0), null);
});

test('province picker maps only taps inside the three visible province buttons', () => {
  assert.equal(getProvincePickerSelection(-190, 50), 0);
  assert.equal(getProvincePickerSelection(0, 50), 1);
  assert.equal(getProvincePickerSelection(190, 50), 2);
  assert.equal(getProvincePickerSelection(-280, -3), 0);
  assert.equal(getProvincePickerSelection(280, 105), 2);
  assert.equal(getProvincePickerSelection(-300, 50), null);
  assert.equal(getProvincePickerSelection(300, 50), null);
  assert.equal(getProvincePickerSelection(95, 50), null);
  assert.equal(getProvincePickerSelection(0, 120), null);
  assert.equal(getProvincePickerSelection(Number.NaN, 50), null);
});

test('result screen only activates the visible chest and restart controls', () => {
  assert.equal(getResultTouchAction(-275, -65), 'claim-base');
  assert.equal(getResultTouchAction(275, -65), 'claim-triple');
  assert.equal(getResultTouchAction(-7, -30), 'claim-base');
  assert.equal(getResultTouchAction(7, -30), 'claim-triple');
  assert.equal(getResultTouchAction(0, -30), null, 'the gap between chest buttons must be inert');
  assert.equal(getResultTouchAction(-300, -30), null);
  assert.equal(getResultTouchAction(300, -30), null);
  assert.equal(getResultTouchAction(0, -155), 'restart');
  assert.equal(getResultTouchAction(153, -93), 'restart');
  assert.equal(getResultTouchAction(154, -120), null);
  assert.equal(getResultTouchAction(0, -92.99), null);
  assert.equal(getResultTouchAction(Number.NaN, -30), null);
});

test('pause control has a touch-safe hitbox and rejects coordinates outside it', () => {
  assert.equal(isPauseControlHit(250, 395), true);
  assert.equal(isPauseControlHit(340, 447), true);
  assert.equal(isPauseControlHit(242, 387), true);
  assert.equal(isPauseControlHit(241.99, 420), false);
  assert.equal(isPauseControlHit(349, 420), false);
  assert.equal(isPauseControlHit(295, 386.99), false);
  assert.equal(isPauseControlHit(295, 455.01), false);
  assert.equal(isPauseControlHit(Number.NaN, 420), false);
  assert.equal(isPauseControlHit(295, Number.POSITIVE_INFINITY), false);
});

test('tower health status uses stable warning critical and destroyed thresholds', () => {
  assert.equal(getTowerHealthStatus(1000, 1000, true), 'stable');
  assert.equal(getTowerHealthStatus(551, 1000, true), 'stable');
  assert.equal(getTowerHealthStatus(550, 1000, true), 'warning');
  assert.equal(getTowerHealthStatus(301, 1000, true), 'warning');
  assert.equal(getTowerHealthStatus(300, 1000, true), 'critical');
  assert.equal(getTowerHealthStatus(1, 1000, true), 'critical');
  assert.equal(getTowerHealthStatus(0, 1000, true), 'destroyed');
  assert.equal(getTowerHealthStatus(1000, 1000, false), 'destroyed');
  assert.equal(getTowerHealthStatus(500, 0, true), 'destroyed');
  assert.equal(getTowerHealthStatus(Number.NaN, 1000, true), 'destroyed');
});


test('attack follow-through is limited to the first 18% after a strike', () => {
  assert.equal(getAttackRecoveryProgress(1, 1), 1);
  assert.ok(Math.abs(getAttackRecoveryProgress(0.91, 1) - 0.5) < 1e-9);
  assert.equal(getAttackRecoveryProgress(0.82, 1), 0);
  assert.equal(getAttackRecoveryProgress(0.5, 1), 0);
  assert.equal(getAttackRecoveryProgress(0, 1), 0);
  assert.equal(getAttackRecoveryProgress(-0.1, 1), 0);
  assert.equal(getAttackRecoveryProgress(0.1, 0), 0);
  assert.equal(getAttackRecoveryProgress(Number.NaN, 1), 0);
  assert.equal(getAttackRecoveryProgress(0.1, Number.POSITIVE_INFINITY), 0);
});

test('attack anticipation only activates during the final valid cooldown window', () => {
  assert.equal(getAttackWindupProgress(1, 1), 0);
  assert.equal(getAttackWindupProgress(0.22, 1), 0);
  assert.ok(Math.abs(getAttackWindupProgress(0.11, 1) - 0.5) < 1e-9);
  assert.equal(getAttackWindupProgress(0.001, 1), 1 - 0.001 / 0.22);
  assert.equal(getAttackWindupProgress(0, 1), 0, 'first/immediate attacks do not show a false windup');
  assert.equal(getAttackWindupProgress(-0.1, 1), 0);
  assert.equal(getAttackWindupProgress(0.1, 0), 0);
  assert.equal(getAttackWindupProgress(Number.NaN, 1), 0);
  assert.equal(getAttackWindupProgress(0.1, Number.POSITIVE_INFINITY), 0);
});

test('enemy visual marks preserve a distinct identity for every enemy class', () => {
  assert.equal(getEnemyVisualMark('scout'), 'scout');
  assert.equal(getEnemyVisualMark('raider'), 'raider');
  assert.equal(getEnemyVisualMark('brute'), 'brute');
  assert.equal(getEnemyVisualMark('elite'), 'elite');
  assert.equal(getEnemyVisualMark('siege'), 'siege');
  assert.equal(getEnemyVisualMark(undefined), null);
});

test('lane threat readout uses proximity and swarm pressure thresholds', () => {
  const enemy = (lane: 'left' | 'right', progress: number, isDead = false) => ({
    lane, progress, isDead,
  });

  assert.equal(getLaneThreatSummary([], 'left').status, 'safe');
  assert.deepEqual(getLaneThreatSummary([enemy('left', 0.54)], 'left'), {
    status: 'safe', enemyCount: 1, furthestProgress: 0.54,
  });
  assert.equal(getLaneThreatSummary([enemy('left', 0.55)], 'left').status, 'warning');
  assert.equal(getLaneThreatSummary([enemy('left', 0.81)], 'left').status, 'warning');
  assert.equal(getLaneThreatSummary([enemy('left', 0.82)], 'left').status, 'critical');
  assert.equal(getLaneThreatSummary([
    enemy('left', 0.45), enemy('left', 0.46),
  ], 'left').status, 'warning');
  assert.equal(getLaneThreatSummary([
    enemy('left', 0.45), enemy('left', 0.46),
    enemy('left', 0.47), enemy('left', 0.48),
  ], 'left').status, 'critical');
});

test('lane threat readout ignores defeated, invalid and opposing-lane enemies', () => {
  const summary = getLaneThreatSummary([
    { lane: 'left' as const, progress: 0.99, isDead: true },
    { lane: 'right' as const, progress: 0.97, isDead: false },
    { lane: 'left' as const, progress: 0.2, isDead: false },
    { lane: 'left' as const, progress: Number.NaN, isDead: false },
  ], 'left');

  assert.deepEqual(summary, {
    status: 'safe', enemyCount: 1, furthestProgress: 0.2,
  });
  assert.equal(getLaneThreatSummary([
    { lane: 'left' as const, progress: 1.4, isDead: false },
    { lane: 'left' as const, progress: -0.5, isDead: false },
  ], 'left').status, 'critical');
});

test('tutorial completes at 45 seconds and grants the starter chest only once', () => {
  const storage = createMemoryStorage();
  const battle = new BattleManager({ storage });
  let chestEvents = 0;

  battle.onEvent((event) => {
    if (event.type === 'tutorial-completed') {
      chestEvents += 1;
      if (chestEvents === 1) assert.equal(event.starterChest.gold, 100);
      else assert.equal(event.starterChest.gold, 0);
    }
  });

  completeTutorial(battle);
  assert.equal(battle.phase, 'intermission');
  assert.equal(battle.tutorialCompleted, true);
  assert.equal(battle.walletGold, 100);
  assert.equal(battle.walletCardShards, 10);

  completeTutorial(battle);
  assert.equal(chestEvents, 2);
  assert.equal(battle.walletGold, 100);
  assert.equal(battle.walletCardShards, 10);
});


test('tutorial supports card deployment and regenerates energy', () => {
  const battle = new BattleManager();
  battle.startTutorial();
  const startingEnergy = battle.energy;

  assert.equal(battle.deployCard('squire', 'left'), true);
  assert.equal(battle.energy, startingEnergy - 3);
  assert.equal(battle.playerUnits.length, 1);

  battle.update(1);
  assert.ok(battle.energy > startingEnergy - 3);
});

test('card deployment preflight distinguishes phase, card availability and energy failures', () => {
  const battle = new BattleManager();
  assert.equal(battle.getCardDeploymentFailure('squire', 'left'), 'inactive-battle');

  battle.startTutorial();
  assert.equal(battle.getCardDeploymentFailure('not-a-card', 'left'), 'unknown-card');
  assert.equal(battle.getCardDeploymentFailure('tempest-titan', 'left'), 'card-not-available');

  battle.hand[0] = 'squire';
  battle.energy = 2;
  const handBefore = [...battle.hand];
  assert.equal(battle.getCardDeploymentFailure('squire', 'left'), 'insufficient-energy');
  assert.equal(battle.deployCard('squire', 'left'), false);
  assert.equal(battle.energy, 2, 'a rejected deployment must not spend energy');
  assert.deepEqual(battle.hand, handBefore, 'a rejected deployment must not rotate the hand');

  battle.energy = 3;
  assert.equal(battle.getCardDeploymentFailure('squire', 'left'), null);
  assert.equal(battle.deployCard('squire', 'left'), true);
  assert.equal(battle.getCardDeploymentFailure('squire', 'left'), 'card-not-available');
});


test('lane spell preflight identifies an empty lane and accepts a lane with a live target', () => {
  const battle = new BattleManager();
  battle.startTutorial();
  battle.energy = 10;
  battle.hand[0] = 'meteor-fall';

  assert.equal(battle.getCardDeploymentFailure('meteor-fall', 'left'), 'no-spell-target');
  battle.enemyUnits.push({
    id: 9901, side: 'enemy', lane: 'left', role: 'melee', enemyKind: 'scout',
    hp: 1200, maxHp: 1200, damage: 30, attackInterval: 1,
    attackCooldown: 0, attackRange: 0.05, moveSpeed: 0.1,
    progress: 0.7, isBuilding: false, isDead: false,
  });
  assert.equal(battle.getCardDeploymentFailure('meteor-fall', 'left'), null);
  assert.equal(battle.getCardDeploymentFailure('meteor-fall', 'right'), 'no-spell-target');
  assert.equal(battle.deployCard('meteor-fall', 'left'), true);
  assert.equal(battle.playerUnits.length, 0, 'a spell must not create a unit');
});


test('spell deployment guidance ignores defeated enemies and evaluates each lane independently', () => {
  const battle = new BattleManager();
  battle.startTutorial();
  battle.energy = 10;
  battle.hand[0] = 'meteor-fall';
  battle.enemyUnits.push({
    id: 9902, side: 'enemy', lane: 'left', role: 'melee', enemyKind: 'scout',
    hp: 0, maxHp: 1000, damage: 20, attackInterval: 1, attackCooldown: 0,
    attackRange: 0.05, moveSpeed: 0.1, progress: 0.72, isBuilding: false, isDead: true,
  });
  assert.equal(battle.getCardDeploymentFailure('meteor-fall', 'left'), 'no-spell-target');

  battle.enemyUnits.push({
    id: 9903, side: 'enemy', lane: 'right', role: 'melee', enemyKind: 'raider',
    hp: 500, maxHp: 500, damage: 20, attackInterval: 1, attackCooldown: 0,
    attackRange: 0.05, moveSpeed: 0.1, progress: 0.68, isBuilding: false, isDead: false,
  });
  assert.equal(battle.getCardDeploymentFailure('meteor-fall', 'left'), 'no-spell-target');
  assert.equal(battle.getCardDeploymentFailure('meteor-fall', 'right'), null);
  assert.equal(battle.deployCard('meteor-fall', 'right'), true);
});


test('combat emits visual hit events for unit, tower and enemy attacks', () => {
  const battle = new BattleManager();
  completeTutorial(battle);
  battle.startDefenseRun('zhejiang', '2026-12-24');
  assert.equal(battle.deployCard('squire', 'left'), true);

  // Put a deterministic enemy in melee range of the deployed defender and tower range.
  battle.enemyUnits.push({
    id: 9001,
    side: 'enemy',
    lane: 'left',
    role: 'melee',
    hp: 1200,
    maxHp: 1200,
    damage: 50,
    attackInterval: 1,
    attackCooldown: 0,
    attackRange: 0.075,
    moveSpeed: 0.12,
    progress: 0.88,
    isBuilding: false,
    isDead: false,
  });

  const hits: Extract<import('../assets/scripts/game/BattleTypes').BattleEvent, { type: 'combat-hit' }>[] = [];
  const launches: Extract<import('../assets/scripts/game/BattleTypes').BattleEvent, { type: 'projectile-launched' }>[] = [];
  battle.onEvent((event) => {
    if (event.type === 'combat-hit') hits.push(event);
    if (event.type === 'projectile-launched') launches.push(event);
  });
  battle.update(1 / 60);

  assert.ok(hits.some((hit) =>
    hit.attackerSide === 'player' && hit.attackStyle === 'melee' && hit.targetKind === 'unit'));
  assert.ok(hits.some((hit) =>
    hit.attackerSide === 'enemy' && hit.attackStyle === 'melee' && hit.targetKind === 'unit'));
  assert.ok(launches.some((shot) =>
    shot.attackerSide === 'player' && shot.targetKind === 'unit'
      && shot.attackerTowerId === 'princess-left'));
});

test('ranged attacks launch first and apply damage only when the projectile arrives', () => {
  const battle = new BattleManager();
  completeTutorial(battle);
  battle.startDefenseRun('zhejiang', '2026-12-24');
  assert.equal(battle.deployCard('ranger', 'left'), true);

  const target = {
    id: 9003,
    side: 'enemy' as const,
    lane: 'left' as const,
    role: 'melee' as const,
    hp: 1200,
    maxHp: 1200,
    damage: 50,
    attackInterval: 1,
    attackCooldown: 0,
    attackRange: 0.075,
    // Keep the target inside Ranger range but outside Princess/King tower range,
    // so this test isolates the unit-fired projectile and its impact timing.
    moveSpeed: 0,
    progress: 0.7,
    isBuilding: false,
    isDead: false,
  };
  battle.enemyUnits.push(target);

  const rangerUnitId = battle.playerUnits[0]?.id;
  assert.ok(rangerUnitId !== undefined, 'deployed ranger must have a stable unit ID');
  const rangerProjectileSources: number[] = [];
  battle.onEvent((event) => {
    if (event.type === 'projectile-launched' && event.attackerSide === 'player'
      && event.targetUnitId === target.id && event.attackerCardId === 'ranger') {
      if (event.attackerUnitId !== undefined) rangerProjectileSources.push(event.attackerUnitId);
    }
  });

  battle.update(1 / 60);
  assert.deepEqual(rangerProjectileSources, [rangerUnitId],
    'the ranger should launch exactly one projectile; tower shots are separate attackers');
  assert.equal(target.hp, 1200, 'target must not take ranged damage before travel time elapses');

  battle.pause();
  for (let frame = 0; frame < 20; frame++) battle.update(1 / 60);
  assert.equal(target.hp, 1200, 'pending projectile damage must remain frozen while the battle is paused');

  battle.resume();
  for (let frame = 0; frame < 20; frame++) battle.update(1 / 60);
  assert.equal(target.hp, 1142,
    'the single Ranger projectile should deal its 58 damage exactly once after travel time');
});

test('projectile fizzles without damage when its target dies before impact', () => {
  const battle = new BattleManager();
  completeTutorial(battle);
  battle.startDefenseRun('zhejiang', '2026-12-24');
  assert.equal(battle.deployCard('ranger', 'left'), true);

  const target = {
    id: 9005,
    side: 'enemy' as const,
    lane: 'left' as const,
    role: 'melee' as const,
    hp: 1200,
    maxHp: 1200,
    damage: 50,
    attackInterval: 1,
    attackCooldown: 0,
    attackRange: 0.075,
    moveSpeed: 0.12,
    progress: 0.7,
    isBuilding: false,
    isDead: false,
  };
  battle.enemyUnits.push(target);

  let launched = false;
  let impacts = 0;
  battle.onEvent((event) => {
    if (event.type === 'projectile-launched' && event.targetUnitId === target.id
      && event.attackerSide === 'player') launched = true;
    if (event.type === 'combat-hit' && event.attackStyle === 'impact'
      && event.targetUnitId === target.id) impacts += 1;
  });

  battle.update(1 / 60);
  assert.equal(launched, true);
  assert.equal(target.hp, 1200);

  target.isDead = true;
  battle.update(1 / 60);
  for (let frame = 0; frame < 20; frame++) battle.update(1 / 60);

  assert.equal(impacts, 0);
  assert.equal(target.hp, 1200);
  assert.equal(battle.enemyUnits.some((unit) => unit.id === target.id), false);
});

test('unit death emits one final visual event before the unit is removed', () => {
  const battle = new BattleManager();
  completeTutorial(battle);
  battle.startDefenseRun('zhejiang', '2026-12-24');
  assert.equal(battle.deployCard('squire', 'left'), true);

  battle.enemyUnits.push({
    id: 9002,
    side: 'enemy',
    lane: 'left',
    role: 'melee',
    hp: 10,
    maxHp: 10,
    damage: 50,
    attackInterval: 1,
    attackCooldown: 0,
    attackRange: 0.075,
    moveSpeed: 0.12,
    progress: 0.88,
    isBuilding: false,
    isDead: false,
  });

  const deaths: number[] = [];
  battle.onEvent((event) => {
    if (event.type === 'unit-died') deaths.push(event.unitId);
  });
  battle.update(1 / 60);

  assert.deepEqual(deaths, [9002]);
  assert.equal(battle.enemyUnits.some((unit) => unit.id === 9002), false);
});

test('tutorial progression and wallet survive a manager restart', () => {
  const storage = createMemoryStorage();
  const first = new BattleManager({ storage });
  completeTutorial(first);

  const second = new BattleManager({ storage });
  assert.equal(second.tutorialCompleted, true);
  assert.equal(second.walletGold, 100);
  assert.equal(second.walletCardShards, 10);
});

test('standard run is bounded to 91–179 seconds and exposes two bridges', () => {
  const short = new BattleManager({ runDurationSeconds: 30 });
  assert.equal(short.getSnapshot().durationSeconds, 91);

  const long = new BattleManager({ runDurationSeconds: 300 });
  completeTutorial(long);
  long.startDefenseRun('zhejiang', '2026-12-23');
  assert.equal(long.getSnapshot().durationSeconds, 179);
  assert.deepEqual(long.getSnapshot().bridges.map((bridge) => bridge.lane), ['left', 'right']);
  assert.equal(long.towers.length, 3);
});

test('province is required and local ghost faction starts deterministic defense', () => {
  const battle = new BattleManager();
  completeTutorial(battle);
  assert.throws(() => battle.startDefenseRun(), /Select a province/);

  battle.startDefenseRun('zhejiang', '2026-12-23');
  const firstFaction = battle.currentGhostFaction;
  assert.ok(firstFaction.length > 0);

  const second = new BattleManager();
  completeTutorial(second);
  second.startDefenseRun('zhejiang', '2026-12-23');
  assert.equal(second.currentGhostFaction, firstFaction);
});


test('starting a run cannot erase an active or paused battle and replay fully resets run state', () => {
  const battle = new BattleManager();
  completeTutorial(battle);
  battle.startDefenseRun('zhejiang', '2026-12-24');
  assert.equal(battle.deployCard('squire', 'left'), true);
  battle.activateOverdrive();
  battle.update(1.5);

  const before = {
    elapsed: battle.elapsedSeconds,
    energy: battle.energy,
    units: battle.playerUnits.length,
    province: battle.provinceId,
    kingHp: battle.towers.find((tower) => tower.id === 'king')!.hp,
    hand: [...battle.hand],
  };
  assert.throws(
    () => battle.startDefenseRun('another-province', '2026-12-25'),
    /Cannot start a new defense run/,
  );
  assert.equal(battle.phase, 'battle');
  assert.equal(battle.elapsedSeconds, before.elapsed);
  assert.equal(battle.energy, before.energy);
  assert.equal(battle.playerUnits.length, before.units);
  assert.equal(battle.provinceId, before.province);
  assert.equal(battle.towers.find((tower) => tower.id === 'king')!.hp, before.kingHp);
  assert.deepEqual(battle.hand, before.hand);
  assert.equal(battle.canRequestOverdrive, false);

  assert.equal(battle.pause(), true);
  assert.throws(() => battle.startDefenseRun(), /Cannot start a new defense run/);
  assert.equal(battle.phase, 'paused');
  assert.equal(battle.elapsedSeconds, before.elapsed);

  assert.equal(battle.resume(), true);
  const finishRun = (battle as unknown as { finishRun(kind: 'victory'): void }).finishRun.bind(battle);
  finishRun('victory');
  assert.equal(battle.phase, 'result');
  battle.startDefenseRun('zhejiang', '2026-12-25');

  assert.equal(battle.phase, 'battle');
  assert.equal(battle.elapsedSeconds, 0);
  assert.equal(battle.energy, 4);
  assert.equal(battle.playerUnits.length, 0);
  assert.equal(battle.enemyUnits.length, 0);
  assert.equal(battle.hand.length, 4);
  assert.equal(battle.tacticalSlotUnlocked, false);
  assert.equal(battle.tacticalSlotCardId, null);
  assert.equal(battle.canRequestOverdrive, true);
  assert.equal(battle.canRequestEmergencyMythicDrop, true);
  assert.ok(battle.towers.every((tower) => tower.alive && tower.hp === tower.maxHp));
});

test('choke-point phase activates at 60 simulation seconds', () => {
  const battle = new BattleManager();
  completeTutorial(battle);
  const stageEvents: string[] = [];
  battle.onEvent((event) => {
    if (event.type === 'stage-changed') stageEvents.push(event.stage);
  });
  battle.startDefenseRun('zhejiang', '2026-12-23');

  for (let step = 0; step < 600; step++) battle.update(0.1);
  assert.equal(battle.currentStage, 'choke-point');
  assert.ok(stageEvents.includes('choke-point'));
  assert.ok(battle.elapsedSeconds >= 60);
});


test('same seed gives the same battle state at 30 FPS and 60 FPS', () => {
  const simulate = (frameDelta: number, frameCount: number) => {
    const battle = new BattleManager();
    completeTutorial(battle);
    battle.startDefenseRun('zhejiang', '2026-12-23');
    for (const tower of battle.towers) {
      tower.hp = 1_000_000;
      tower.maxHp = 1_000_000;
    }
    for (let frame = 0; frame < frameCount; frame++) battle.update(frameDelta);
    return {
      elapsed: battle.elapsedSeconds,
      energy: battle.energy,
      stage: battle.currentStage,
      enemies: battle.enemyUnits.map((unit) => ({
        id: unit.id,
        lane: unit.lane,
        hp: unit.hp,
        progress: unit.progress,
      })),
    };
  };

  const at30 = simulate(1 / 30, 1800);
  const at60 = simulate(1 / 60, 3600);
  assert.ok(Math.abs(at30.elapsed - at60.elapsed) < 0.000001);
  assert.equal(at30.energy, at60.energy);
  assert.equal(at30.stage, at60.stage);
  assert.deepEqual(at30.enemies, at60.enemies);
});

test('pause freezes time, wave spawning, and energy regeneration', () => {
  const battle = new BattleManager();
  completeTutorial(battle);
  battle.startDefenseRun('zhejiang', '2026-12-23');
  for (let step = 0; step < 50; step++) battle.update(0.1);
  assert.equal(battle.pause(), true);

  const elapsed = battle.elapsedSeconds;
  const energy = battle.energy;
  const enemies = battle.enemyUnits.length;
  for (let step = 0; step < 100; step++) battle.update(0.1);

  assert.equal(battle.elapsedSeconds, elapsed);
  assert.equal(battle.energy, energy);
  assert.equal(battle.enemyUnits.length, enemies);
});


test('app background pauses active play and foreground requires explicit resume', () => {
  const lifecycle = new AppLifecyclePause();
  let phase: 'tutorial' | 'paused' = 'tutorial';
  let pauseCalls = 0;
  let resumeCalls = 0;
  const battle = {
    get phase() { return phase; },
    pause() {
      pauseCalls++;
      if (phase !== 'tutorial') return false;
      phase = 'paused';
      return true;
    },
    resume() {
      resumeCalls++;
      if (phase !== 'paused') return false;
      phase = 'tutorial';
      return true;
    },
  };

  assert.equal(lifecycle.onHide(battle), true);
  assert.equal(phase, 'paused');
  assert.equal(lifecycle.onHide(battle), false, 'duplicate hide events must not take another pause');
  assert.equal(pauseCalls, 1);
  assert.equal(lifecycle.onShow(battle), true);
  assert.equal(phase, 'paused', 'foreground restoration must not auto-resume the tutorial');
  assert.equal(resumeCalls, 0);
  assert.equal(lifecycle.awaitingUserResume, true);

  assert.equal(lifecycle.resume(battle), true);
  assert.equal(phase, 'tutorial');
  assert.equal(lifecycle.awaitingUserResume, false);
  assert.equal(lifecycle.resume(battle), false);
});

test('app lifecycle does not take over manual/ad pauses and clears stale ownership', () => {
  const lifecycle = new AppLifecyclePause();
  let phase: 'battle' | 'paused' = 'paused';
  const battle = {
    get phase() { return phase; },
    pause() { return false; },
    resume() {
      if (phase !== 'paused') return false;
      phase = 'battle';
      return true;
    },
  };

  assert.equal(lifecycle.onHide(battle), false,
    'a rewarded-ad or manual pause must remain owned by its existing flow');
  assert.equal(lifecycle.onShow(battle), false);
  assert.equal(lifecycle.resume(battle), false);
  assert.equal(phase, 'paused');

  assert.equal(lifecycle.onHide(battle), false);
  assert.equal(lifecycle.awaitingUserResume, false);

  const backgroundLifecycle = new AppLifecyclePause();
  let activePhase: 'battle' | 'paused' = 'battle';
  const activeBattle = {
    get phase() { return activePhase; },
    pause() {
      if (activePhase !== 'battle') return false;
      activePhase = 'paused';
      return true;
    },
    resume() {
      if (activePhase !== 'paused') return false;
      activePhase = 'battle';
      return true;
    },
  };
  assert.equal(backgroundLifecycle.onHide(activeBattle), true);
  assert.equal(backgroundLifecycle.awaitingUserResume, true);
  activePhase = 'battle'; // Another owner resumed while the app was hidden.
  assert.equal(backgroundLifecycle.onShow(activeBattle), false);
  assert.equal(backgroundLifecycle.awaitingUserResume, false);
});

test('pause freezes unit movement and attack cooldowns until the player resumes', () => {
  const battle = new BattleManager();
  completeTutorial(battle);
  battle.startDefenseRun('zhejiang', '2026-12-24');
  battle.energy = 6.5;

  const friendly = {
    id: 9801, cardId: 'squire', side: 'player' as const, lane: 'left' as const,
    role: 'melee' as const, hp: 920, maxHp: 920, damage: 105,
    attackInterval: 1.15, attackCooldown: 0.45, attackRange: 0.075,
    moveSpeed: 0.2, progress: 0.5, isBuilding: false, isDead: false,
  };
  const enemy = {
    id: 9802, side: 'enemy' as const, lane: 'right' as const,
    role: 'melee' as const, enemyKind: 'scout' as const,
    hp: 420, maxHp: 420, damage: 38, attackInterval: 1.1,
    attackCooldown: 0.6, attackRange: 0.055,
    moveSpeed: 0.2, progress: 0.3, isBuilding: false, isDead: false,
  };
  battle.playerUnits.push(friendly);
  battle.enemyUnits.push(enemy);

  let waveCount = 0;
  battle.onEvent((event) => {
    if (event.type === 'wave-spawned') waveCount++;
  });
  const before = {
    elapsed: battle.elapsedSeconds,
    energy: battle.energy,
    friendlyProgress: friendly.progress,
    friendlyCooldown: friendly.attackCooldown,
    enemyProgress: enemy.progress,
    enemyCooldown: enemy.attackCooldown,
    waveCount,
  };

  assert.equal(battle.pause(), true);
  for (let frame = 0; frame < 300; frame++) battle.update(0.1);

  assert.equal(battle.elapsedSeconds, before.elapsed);
  assert.equal(battle.energy, before.energy);
  assert.equal(friendly.progress, before.friendlyProgress);
  assert.equal(friendly.attackCooldown, before.friendlyCooldown);
  assert.equal(enemy.progress, before.enemyProgress);
  assert.equal(enemy.attackCooldown, before.enemyCooldown);
  assert.equal(waveCount, before.waveCount);

  assert.equal(battle.resume(), true);
  battle.update(1 / 60);
  assert.ok(friendly.progress < before.friendlyProgress);
  assert.ok(friendly.attackCooldown < before.friendlyCooldown);
  assert.ok(enemy.progress > before.enemyProgress);
  assert.ok(enemy.attackCooldown < before.enemyCooldown);
});


test('confirmed Emergency Mythic reward replaces the hand and consumes the boost once', async () => {
  const storage = createMemoryStorage();
  let closeHandler: ((result?: { isEnded?: boolean; [key: string]: unknown }) => void) | null = null;
  const fakeAd = {
    async load() {},
    async show() { closeHandler?.({ isEnded: true }); },
    onClose(callback: (result?: { isEnded?: boolean; [key: string]: unknown }) => void) {
      closeHandler = callback;
    },
    onError() {},
  };
  const ads = AdManager.instance;
  ads.configure({ wxApi: { createRewardedVideoAd: () => fakeAd }, storage, adUnitId: 'test-mythic-complete' });
  const battle = new BattleManager();
  completeTutorial(battle);
  battle.startDefenseRun('zhejiang', '2026-12-24');
  const hooks = new RewardedBattleHooks(ads);

  const result = await hooks.offerEmergencyMythic(battle);
  assert.deepEqual(result, { status: 'completed', source: 'ad' });
  assert.equal(battle.phase, 'battle');
  assert.deepEqual(battle.hand, [
    'tempest-titan', 'meteor-fall', 'tempest-titan', 'meteor-fall',
  ]);
  assert.equal(battle.canRequestEmergencyMythicDrop, false);
  assert.deepEqual(await hooks.offerEmergencyMythic(battle), { status: 'unavailable', offerShareFallback: true });
});

test('skipping the post-match video still claims only the base chest', async () => {
  const storage = createMemoryStorage();
  let closeHandler: ((result?: { isEnded?: boolean; [key: string]: unknown }) => void) | null = null;
  const fakeAd = {
    async load() {},
    async show() { closeHandler?.({ isEnded: false }); },
    onClose(callback: (result?: { isEnded?: boolean; [key: string]: unknown }) => void) {
      closeHandler = callback;
    },
    onError() {},
  };
  const ads = AdManager.instance;
  ads.configure({ wxApi: { createRewardedVideoAd: () => fakeAd }, storage, adUnitId: 'test-chest-skip' });
  const battle = new BattleManager();
  completeTutorial(battle);
  battle.startDefenseRun('zhejiang', '2026-12-24');
  const finishRun = (battle as unknown as { finishRun(kind: 'victory'): void }).finishRun.bind(battle);
  finishRun('victory');

  const result = await new RewardedBattleHooks(ads).claimPostMatchChest(battle);
  assert.deepEqual(result.outcome, { status: 'skipped' });
  assert.deepEqual(result.chest, { gold: 60, cardShards: 6, multiplier: 1 });
  assert.equal(battle.canClaimResultChest, false);
  assert.equal(battle.walletGold, 160);
});


test('rewarded last stand keeps its no-ad path and revives only after confirmed completion', async () => {
  const storage = createMemoryStorage();
  const ads = AdManager.instance;
  let closeHandler: ((result?: { isEnded?: boolean; [key: string]: unknown }) => void) | null = null;
  const skippedAd = {
    async load() {},
    async show() { closeHandler?.({ isEnded: false }); },
    onClose(callback: (result?: { isEnded?: boolean; [key: string]: unknown }) => void) {
      closeHandler = callback;
    },
    onError() {},
  };
  ads.configure({ wxApi: { createRewardedVideoAd: () => skippedAd }, storage, adUnitId: 'test-last-stand-skip' });
  const battle = new BattleManager();
  completeTutorial(battle);
  battle.startDefenseRun('zhejiang', '2026-12-24');
  const king = battle.towers.find((tower) => tower.id === 'king')!;
  const damageTower = (battle as unknown as { damageTower(tower: typeof king, damage: number): void })
    .damageTower.bind(battle);
  damageTower(king, king.maxHp * 0.9);
  assert.equal(battle.phase, 'paused');

  const skipped = await new RewardedBattleHooks(ads).offerLastStand(battle);
  assert.deepEqual(skipped, { status: 'skipped' });
  assert.equal(battle.phase, 'battle');
  assert.equal(king.hp, 300, 'skipping must not restore King HP');

  const completedBattle = new BattleManager();
  completeTutorial(completedBattle);
  completedBattle.startDefenseRun('zhejiang', '2026-12-24');
  const nextKing = completedBattle.towers.find((tower) => tower.id === 'king')!;
  closeHandler = null;
  const completedAd = {
    async load() {},
    async show() { closeHandler?.({ isEnded: true }); },
    onClose(callback: (result?: { isEnded?: boolean; [key: string]: unknown }) => void) {
      closeHandler = callback;
    },
    onError() {},
  };
  ads.configure({ wxApi: { createRewardedVideoAd: () => completedAd }, storage, adUnitId: 'test-last-stand-complete' });
  const damageNextTower = (completedBattle as unknown as {
    damageTower(tower: typeof nextKing, damage: number): void;
  }).damageTower.bind(completedBattle);
  damageNextTower(nextKing, nextKing.maxHp * 0.9);
  const completed = await new RewardedBattleHooks(ads).offerLastStand(completedBattle);
  assert.deepEqual(completed, { status: 'completed', source: 'ad' });
  assert.equal(completedBattle.phase, 'battle');
  assert.ok(nextKing.hp >= nextKing.maxHp * 0.5);
});

test('rewarded overdrive and mythic hooks resume safely when a video is skipped', async () => {
  const storage = createMemoryStorage();
  let closeHandler: ((result?: { isEnded?: boolean; [key: string]: unknown }) => void) | null = null;
  const fakeAd = {
    async load() {},
    async show() { closeHandler?.({ isEnded: false }); },
    onClose(callback: (result?: { isEnded?: boolean; [key: string]: unknown }) => void) {
      closeHandler = callback;
    },
    onError() {},
  };
  const ads = AdManager.instance;
  ads.configure({ wxApi: { createRewardedVideoAd: () => fakeAd }, storage, adUnitId: 'test-boosts-skip' });
  const hooks = new RewardedBattleHooks(ads);
  const battle = new BattleManager();
  completeTutorial(battle);
  battle.startDefenseRun('zhejiang', '2026-12-24');

  assert.equal(battle.canRequestOverdrive, true);
  assert.deepEqual(await hooks.offerOverdrive(battle), { status: 'skipped' });
  assert.equal(battle.phase, 'battle');
  assert.equal(battle.canRequestOverdrive, true, 'a skipped offer must not consume the boost');
  assert.equal(battle.activateOverdrive(), true);
  assert.equal(battle.canRequestOverdrive, false);

  assert.equal(battle.canRequestEmergencyMythicDrop, true);
  assert.deepEqual(await hooks.offerEmergencyMythic(battle), { status: 'skipped' });
  assert.equal(battle.phase, 'battle');
  assert.equal(battle.hand.includes('tempest-titan'), false,
    'skipping Mythic Drop must not replace the hand');
});

test('Frost Turret applies its slow only after the projectile reaches the enemy', () => {
  const battle = new BattleManager();
  completeTutorial(battle);
  battle.startDefenseRun('zhejiang', '2026-12-24');
  battle.energy = 10;
  battle.hand[0] = 'frost-turret';

  const target = {
    id: 9004,
    side: 'enemy' as const,
    lane: 'left' as const,
    role: 'melee' as const,
    hp: 2000,
    maxHp: 2000,
    damage: 50,
    attackInterval: 1,
    attackCooldown: 0,
    attackRange: 0.075,
    moveSpeed: 0.12,
    progress: 0.68,
    isBuilding: false,
    isDead: false,
  };
  battle.enemyUnits.push(target);

  let slowed = 0;
  battle.onEvent((event) => {
    if (event.type === 'unit-slowed' && event.unitId === target.id) slowed += 1;
  });

  assert.equal(battle.deployCard('frost-turret', 'left'), true);
  battle.update(1 / 60);
  assert.equal(slowed, 0);
  assert.equal(target.slowRemainingSeconds ?? 0, 0);

  for (let frame = 0; frame < 12; frame++) battle.update(1 / 60);
  assert.equal(slowed, 1);
  assert.equal(target.slowFactor, 0.55);
  assert.ok((target.slowRemainingSeconds ?? 0) > 0);

  const frostTurret = battle.playerUnits.find((unit) => unit.cardId === 'frost-turret');
  assert.ok(frostTurret);
  frostTurret.attackCooldown = 99; // Isolate the status duration from repeated turret shots.
  const beforeSlowStep = target.progress;
  battle.update(1 / 60);
  assert.ok(Math.abs((target.progress - beforeSlowStep) - 0.12 * 0.55 / 60) < 1e-6);

  for (let frame = 0; frame < 112; frame++) battle.update(1 / 60);
  assert.equal(target.slowRemainingSeconds, 0);
  assert.equal(target.slowFactor, 1);
});

test('Spear Trio deploys three independent bodies with preserved aggregate stats', () => {
  const battle = new BattleManager();
  battle.startTutorial();
  battle.hand[0] = 'spear-trio';

  assert.equal(battle.deployCard('spear-trio', 'right'), true);
  assert.equal(battle.playerUnits.length, 3);
  assert.equal(battle.playerUnits.every((unit) => unit.cardId === 'spear-trio'), true);
  assert.equal(battle.playerUnits.reduce((sum, unit) => sum + unit.hp, 0), 660);
  assert.equal(battle.playerUnits.reduce((sum, unit) => sum + unit.damage, 0), 88);
  assert.equal(new Set(battle.playerUnits.map((unit) => unit.id)).size, 3);
});

test('only a card currently in hand can be deployed', () => {
  const battle = new BattleManager();
  completeTutorial(battle);
  battle.startDefenseRun('zhejiang', '2026-12-23');

  const energy = battle.energy;
  assert.equal(battle.deployCard('tempest-titan', 'left'), false);
  assert.equal(battle.energy, energy);
  assert.equal(battle.playerUnits.length, 0);

  const card = battle.hand[0];
  assert.equal(battle.deployCard(card, 'left'), true);
  assert.equal(battle.playerUnits.length, 1);
  assert.equal(battle.playerUnits[0].lane, 'left');
  assert.equal(battle.hand.length, 4);
});

test('Last Stand triggers below 15%, pauses, and revives only once', () => {
  const battle = new BattleManager();
  completeTutorial(battle);
  battle.startDefenseRun('zhejiang', '2026-12-23');
  const king = battle.towers.find((tower) => tower.id === 'king')!;

  const damageTower = (battle as unknown as {
    damageTower(target: typeof king, damage: number): void;
  }).damageTower.bind(battle);

  damageTower(king, king.maxHp * 0.86);
  assert.equal(battle.phase, 'paused');
  assert.ok(king.hp / king.maxHp < 0.15);

  assert.equal(battle.applyLastStandRevive(), true);
  assert.ok(king.hp >= king.maxHp * 0.5);
  assert.equal(battle.phase, 'battle');
  assert.equal(battle.applyLastStandRevive(), false);
});

test('Overdrive doubles energy regeneration and is limited to once per run', () => {
  const battle = new BattleManager();
  completeTutorial(battle);
  battle.startDefenseRun('zhejiang', '2026-12-23');
  const initialEnergy = battle.energy;

  assert.equal(battle.activateOverdrive(), true);
  battle.update(0.1);
  assert.ok(Math.abs(battle.energy - initialEnergy - 0.144) < 0.000001);
  assert.equal(battle.activateOverdrive(), false);
});

test('Emergency Mythic Drop replaces the hand once per run', () => {
  const battle = new BattleManager();
  completeTutorial(battle);
  battle.startDefenseRun('zhejiang', '2026-12-23');

  assert.equal(battle.activateEmergencyMythicDrop(), true);
  assert.deepEqual(battle.hand, ['tempest-titan', 'meteor-fall', 'tempest-titan', 'meteor-fall']);
  assert.equal(battle.activateEmergencyMythicDrop(), false);
});

test('bonus tactical slot automatically unlocks and refills after 90 seconds', () => {
  const battle = new BattleManager();
  completeTutorial(battle);
  battle.startDefenseRun('zhejiang', '2026-12-23');
  for (const tower of battle.towers) {
    tower.hp = 1_000_000;
    tower.maxHp = 1_000_000;
  }

  for (let step = 0; step < 900; step++) battle.update(0.1);
  assert.equal(battle.phase, 'battle');
  assert.equal(battle.currentStage, 'choke-point');
  assert.equal(battle.tacticalSlotUnlocked, true);
  assert.ok(battle.tacticalSlotCardId);
  assert.equal(battle.getSnapshot().tacticalSlotCardId, battle.tacticalSlotCardId);

  const reserveCard = battle.tacticalSlotCardId!;
  assert.equal(battle.deployCard(reserveCard, 'left', 'reserve'), true);
  assert.notEqual(battle.tacticalSlotCardId, reserveCard);
  assert.equal(battle.unlockTacticalSlotFromObjective(), false);
});

test('post-match chest triple must be explicitly authorized and claimed once', () => {
  const battle = new BattleManager();
  completeTutorial(battle);
  battle.startDefenseRun('zhejiang', '2026-12-23');
  const finish = (battle as unknown as { finishRun(kind: 'victory'): void }).finishRun.bind(battle);

  finish('victory');
  assert.equal(battle.canClaimResultChest, true);
  assert.deepEqual(battle.claimResultChest(), { gold: 60, cardShards: 6, multiplier: 1 });
  assert.equal(battle.claimResultChest(), null);
});

test('completed rewarded placement authorizes a single 3x chest', () => {
  const battle = new BattleManager();
  completeTutorial(battle);
  battle.startDefenseRun('zhejiang', '2026-12-23');
  const finish = (battle as unknown as { finishRun(kind: 'victory'): void }).finishRun.bind(battle);

  finish('victory');
  assert.equal(battle.authorizeTripledResultChest(), true);
  assert.equal(battle.authorizeTripledResultChest(), false);
  assert.deepEqual(battle.claimResultChest(), { gold: 180, cardShards: 18, multiplier: 3 });
});

test('ghost wave composition is deterministic for the same province and day seed', () => {
  const runSchedule = () => {
    const spawner = new WaveSpawner();
    const result: unknown[] = [];
    spawner.start('siege', 'zhejiang', '2026-12-23', 150);
    for (let time = 0; time <= 150; time += 0.5) {
      spawner.update(time, (spawn) => result.push({ ...spawn }));
    }
    return result;
  };

  assert.deepEqual(runSchedule(), runSchedule());
});

test('siege wave enemies retain their kind and use ranged combat', () => {
  const battle = new BattleManager();
  completeTutorial(battle);
  battle.startDefenseRun('zhejiang', '2026-12-24');
  for (const tower of battle.towers) {
    tower.hp = 1_000_000;
    tower.maxHp = 1_000_000;
  }

  for (let step = 0; step < 820; step++) battle.update(0.1);

  assert.ok(battle.enemyUnits.some((unit) => unit.enemyKind === 'siege' && unit.role === 'ranged'));
});

test('ranged defenders prioritize siege threats over closer scouts', () => {
  const battle = new BattleManager();
  completeTutorial(battle);
  battle.startDefenseRun('zhejiang', '2026-12-24');
  assert.equal(battle.deployCard('ranger', 'left'), true);
  const ranger = battle.playerUnits[0];
  assert.ok(ranger);

  const scout = {
    id: 9101,
    side: 'enemy' as const,
    lane: 'left' as const,
    role: 'melee' as const,
    enemyKind: 'scout' as const,
    hp: 2000, maxHp: 2000, damage: 20, attackInterval: 1,
    attackCooldown: 99, attackRange: 0.05, moveSpeed: 0,
    progress: 0.8, isBuilding: false, isDead: false,
  };
  const siege = {
    id: 9102,
    side: 'enemy' as const,
    lane: 'left' as const,
    role: 'ranged' as const,
    enemyKind: 'siege' as const,
    hp: 2000, maxHp: 2000, damage: 20, attackInterval: 1,
    attackCooldown: 99, attackRange: 0.05, moveSpeed: 0,
    progress: 0.71, isBuilding: false, isDead: false,
  };
  battle.enemyUnits.push(scout, siege);

  let rangerTargetId: number | undefined;
  battle.onEvent((event) => {
    if (event.type === 'projectile-launched' && event.attackerUnitId === ranger.id) {
      rangerTargetId = event.targetUnitId;
    }
  });
  battle.update(1 / 60);

  assert.equal(rangerTargetId, siege.id,
    'ranged units should focus the highest-threat enemy that is inside their attack range');
});

test('melee defenders keep nearest-target behaviour while ranged units focus threats', () => {
  const battle = new BattleManager();
  completeTutorial(battle);
  battle.startDefenseRun('zhejiang', '2026-12-24');
  assert.equal(battle.deployCard('squire', 'left'), true);
  const squire = battle.playerUnits[0];
  assert.ok(squire);

  const nearbyScout = {
    id: 9151, side: 'enemy' as const, lane: 'left' as const,
    role: 'melee' as const, enemyKind: 'scout' as const,
    hp: 2000, maxHp: 2000, damage: 20, attackInterval: 1,
    attackCooldown: 99, attackRange: 0.05, moveSpeed: 0,
    progress: 0.85, isBuilding: false, isDead: false,
  };
  const fartherSiege = {
    id: 9152, side: 'enemy' as const, lane: 'left' as const,
    role: 'ranged' as const, enemyKind: 'siege' as const,
    hp: 2000, maxHp: 2000, damage: 20, attackInterval: 1,
    attackCooldown: 99, attackRange: 0.05, moveSpeed: 0,
    progress: 0.82, isBuilding: false, isDead: false,
  };
  battle.enemyUnits.push(nearbyScout, fartherSiege);

  let squireTargetId: number | undefined;
  battle.onEvent((event) => {
    if (event.type === 'combat-hit' && event.attackerSide === 'player'
      && event.attackStyle === 'melee') squireTargetId = event.targetUnitId;
  });
  battle.update(1 / 60);

  assert.equal(squireTargetId, nearbyScout.id,
    'melee defenders should remain focused on the nearest threat instead of switching to distant siege units');
});

test('defense towers prioritize siege threats over enemies closer to the tower', () => {
  const battle = new BattleManager();
  completeTutorial(battle);
  battle.startDefenseRun('zhejiang', '2026-12-24');

  const scout = {
    id: 9201, side: 'enemy' as const, lane: 'left' as const,
    role: 'melee' as const, enemyKind: 'scout' as const,
    hp: 2000, maxHp: 2000, damage: 20, attackInterval: 1,
    attackCooldown: 99, attackRange: 0.05, moveSpeed: 0,
    progress: 0.96, isBuilding: false, isDead: false,
  };
  const siege = {
    id: 9202, side: 'enemy' as const, lane: 'left' as const,
    role: 'ranged' as const, enemyKind: 'siege' as const,
    hp: 2000, maxHp: 2000, damage: 20, attackInterval: 1,
    attackCooldown: 99, attackRange: 0.05, moveSpeed: 0,
    progress: 0.8, isBuilding: false, isDead: false,
  };
  battle.enemyUnits.push(scout, siege);

  let princessTargetId: number | undefined;
  battle.onEvent((event) => {
    if (event.type === 'projectile-launched' && event.attackerTowerId === 'princess-left') {
      princessTargetId = event.targetUnitId;
    }
  });
  battle.update(1 / 60);

  assert.equal(princessTargetId, siege.id,
    'tower defenses should intercept siege enemies before lower-threat units');
});

test('shieldbearers draw ordinary enemy attacks away from nearby lighter units', () => {
  const battle = new BattleManager();
  completeTutorial(battle);
  battle.startDefenseRun('zhejiang', '2026-12-24');
  battle.energy = 10;
  assert.equal(battle.deployCard('shieldbearer', 'left'), true);
  assert.equal(battle.deployCard('squire', 'left'), true);

  const shieldbearer = battle.playerUnits.find((unit) => unit.cardId === 'shieldbearer')!;
  const squire = battle.playerUnits.find((unit) => unit.cardId === 'squire')!;
  assert.ok(shieldbearer && squire);

  const raider = {
    id: 9301, side: 'enemy' as const, lane: 'left' as const,
    role: 'melee' as const, enemyKind: 'raider' as const,
    hp: 5000, maxHp: 5000, damage: 50, attackInterval: 1,
    attackCooldown: 0, attackRange: 0.1, moveSpeed: 0,
    progress: 0.9, isBuilding: false, isDead: false,
  };
  battle.enemyUnits.push(raider);

  let raiderTargetId: number | undefined;
  battle.onEvent((event) => {
    if (event.type === 'combat-hit' && event.attackerSide === 'enemy'
      && event.targetKind === 'unit') raiderTargetId = event.targetUnitId;
  });
  battle.update(1 / 60);

  assert.notEqual(shieldbearer.id, squire.id);
  assert.equal(raiderTargetId, shieldbearer.id,
    'shieldbearer should act as the frontline aggro target when in range');
});

test('siege enemies prioritize defensive buildings over nearby infantry', () => {
  const battle = new BattleManager();
  completeTutorial(battle);
  battle.startDefenseRun('zhejiang', '2026-12-24');
  battle.energy = 10;
  battle.hand[0] = 'ballista';
  battle.hand[1] = 'squire';
  assert.equal(battle.deployCard('ballista', 'left'), true);
  assert.equal(battle.deployCard('squire', 'left'), true);

  const ballista = battle.playerUnits.find((unit) => unit.cardId === 'ballista')!;
  const squire = battle.playerUnits.find((unit) => unit.cardId === 'squire')!;
  assert.ok(ballista && squire && ballista.isBuilding);

  const siege = {
    id: 9401, side: 'enemy' as const, lane: 'left' as const,
    role: 'ranged' as const, enemyKind: 'siege' as const,
    hp: 5000, maxHp: 5000, damage: 35, attackInterval: 1,
    attackCooldown: 0, attackRange: 0.2, moveSpeed: 0,
    progress: 0.88, isBuilding: false, isDead: false,
  };
  battle.enemyUnits.push(siege);

  let siegeTargetId: number | undefined;
  battle.onEvent((event) => {
    if (event.type === 'projectile-launched' && event.attackerUnitId === siege.id) {
      siegeTargetId = event.targetUnitId;
    }
  });
  battle.update(1 / 60);

  assert.notEqual(ballista.id, squire.id);
  assert.equal(siegeTargetId, ballista.id,
    'siege enemies should focus defensive structures when they can reach them');
});

test('melee units deal bonus damage to light scouts and raiders', () => {
  const battle = new BattleManager();
  completeTutorial(battle);
  battle.startDefenseRun('zhejiang', '2026-12-24');
  battle.hand[0] = 'squire';
  assert.equal(battle.deployCard('squire', 'left'), true);

  const target = {
    id: 9501, side: 'enemy' as const, lane: 'left' as const,
    role: 'melee' as const, enemyKind: 'scout' as const,
    hp: 2000, maxHp: 2000, damage: 10, attackInterval: 1,
    attackCooldown: 99, attackRange: 0.04, moveSpeed: 0,
    progress: 0.85, isBuilding: false, isDead: false,
  };
  battle.enemyUnits.push(target);
  battle.update(1 / 60);

  assert.equal(target.hp, 1879,
    'Squire should deal 105 base damage with a 15% light-unit matchup bonus (rounded to 121)');
});

test('ranged units deal bonus damage to heavy brutes and elites after projectile impact', () => {
  const battle = new BattleManager();
  completeTutorial(battle);
  battle.startDefenseRun('zhejiang', '2026-12-24');
  battle.hand[0] = 'ranger';
  assert.equal(battle.deployCard('ranger', 'left'), true);

  const ranger = battle.playerUnits[0]!;
  const target = {
    id: 9502, side: 'enemy' as const, lane: 'left' as const,
    role: 'melee' as const, enemyKind: 'brute' as const,
    hp: 2000, maxHp: 2000, damage: 10, attackInterval: 1,
    attackCooldown: 99, attackRange: 0.04, moveSpeed: 0,
    progress: 0.7, isBuilding: false, isDead: false,
  };
  battle.enemyUnits.push(target);

  let launchCount = 0;
  battle.onEvent((event) => {
    if (event.type === 'projectile-launched' && event.attackerUnitId === ranger.id
      && event.targetUnitId === target.id) launchCount++;
  });
  battle.update(1 / 60);
  assert.equal(launchCount, 1);
  assert.equal(target.hp, 2000, 'ranged damage must wait for projectile travel time');

  for (let frame = 0; frame < 12; frame++) battle.update(1 / 60);
  assert.equal(target.hp, 1930,
    'Ranger should deal 58 base damage with a 20% heavy-unit matchup bonus (rounded to 70)');
});

test('defensive buildings deal bonus damage to siege enemies', () => {
  const battle = new BattleManager();
  completeTutorial(battle);
  battle.startDefenseRun('zhejiang', '2026-12-24');
  battle.energy = 10;
  battle.hand[0] = 'ballista';
  assert.equal(battle.deployCard('ballista', 'left'), true);

  const ballista = battle.playerUnits.find((unit) => unit.cardId === 'ballista')!;
  const target = {
    id: 9503, side: 'enemy' as const, lane: 'left' as const,
    role: 'ranged' as const, enemyKind: 'siege' as const,
    hp: 2000, maxHp: 2000, damage: 10, attackInterval: 1,
    attackCooldown: 99, attackRange: 0.04, moveSpeed: 0,
    progress: 0.68, isBuilding: false, isDead: false,
  };
  battle.enemyUnits.push(target);

  let launchCount = 0;
  battle.onEvent((event) => {
    if (event.type === 'projectile-launched' && event.attackerUnitId === ballista.id
      && event.targetUnitId === target.id) launchCount++;
  });
  battle.update(1 / 60);
  assert.equal(launchCount, 1);
  assert.equal(target.hp, 2000);

  for (let frame = 0; frame < 12; frame++) battle.update(1 / 60);
  assert.equal(target.hp, 1819,
    'Ballista should deal 145 base damage with a 25% anti-siege bonus (rounded to 181)');
});

test('splash damage is derived from the adjusted counter hit', () => {
  const battle = new BattleManager();
  completeTutorial(battle);
  battle.startDefenseRun('zhejiang', '2026-12-24');
  battle.energy = 10;
  battle.hand[0] = 'bombardier';
  assert.equal(battle.deployCard('bombardier', 'left'), true);

  const primaryTarget = {
    id: 9551, side: 'enemy' as const, lane: 'left' as const,
    role: 'melee' as const, enemyKind: 'brute' as const,
    hp: 2000, maxHp: 2000, damage: 10, attackInterval: 1,
    attackCooldown: 99, attackRange: 0.04, moveSpeed: 0,
    progress: 0.7, isBuilding: false, isDead: false,
  };
  const splashTarget = {
    id: 9552, side: 'enemy' as const, lane: 'left' as const,
    role: 'melee' as const, enemyKind: 'brute' as const,
    hp: 2000, maxHp: 2000, damage: 10, attackInterval: 1,
    attackCooldown: 99, attackRange: 0.04, moveSpeed: 0,
    progress: 0.68, isBuilding: false, isDead: false,
  };
  battle.enemyUnits.push(primaryTarget, splashTarget);

  let impactDamage = 0;
  battle.onEvent((event) => {
    if (event.type === 'combat-hit' && event.attackStyle === 'impact'
      && event.targetUnitId === primaryTarget.id) impactDamage = event.damage;
  });

  battle.update(1 / 60);
  for (let frame = 0; frame < 12; frame++) battle.update(1 / 60);

  assert.equal(impactDamage, 98,
    'Bombardier should receive the 20% ranged-vs-brute bonus before its splash is calculated');
  assert.equal(primaryTarget.hp, 1902);
  assert.ok(Math.abs(splashTarget.hp - 1955.9) < 1e-6,
    'secondary splash should apply 45% of the adjusted 98 damage');
});

test('meteor spell damage does not receive a unit-role counter bonus', () => {
  const battle = new BattleManager();
  completeTutorial(battle);
  battle.startDefenseRun('zhejiang', '2026-12-24');
  battle.energy = 10;
  battle.hand[0] = 'meteor-fall';

  const target = {
    id: 9504, side: 'enemy' as const, lane: 'left' as const,
    role: 'melee' as const, enemyKind: 'brute' as const,
    hp: 2000, maxHp: 2000, damage: 10, attackInterval: 1,
    attackCooldown: 99, attackRange: 0.04, moveSpeed: 0,
    progress: 0.7, isBuilding: false, isDead: false,
  };
  battle.enemyUnits.push(target);

  assert.equal(battle.deployCard('meteor-fall', 'left'), true);
  assert.equal(target.hp, 1460,
    'Meteor Fall should retain its authored 540 damage rather than inherit ranged bonuses');
});

test('Field Medic heals a nearby injured ally and caps healing at missing HP', () => {
  const battle = new BattleManager();
  completeTutorial(battle);
  battle.startDefenseRun('zhejiang', '2026-12-24');
  battle.energy = 10;
  battle.hand[0] = 'field-medic';
  assert.equal(battle.deployCard('field-medic', 'left'), true);
  battle.hand[0] = 'squire';
  assert.equal(battle.deployCard('squire', 'left'), true);

  const medic = battle.playerUnits.find((unit) => unit.cardId === 'field-medic')!;
  const squire = battle.playerUnits.find((unit) => unit.cardId === 'squire')!;
  assert.ok(medic && squire);
  squire.hp = squire.maxHp - 40;

  const heals: Extract<import('../assets/scripts/game/BattleTypes').BattleEvent, { type: 'unit-healed' }>[] = [];
  battle.onEvent((event) => {
    if (event.type === 'unit-healed') heals.push(event);
  });
  battle.update(1 / 60);

  assert.equal(squire.hp, squire.maxHp);
  assert.deepEqual(heals.map((event) => ({
    healer: event.healerUnitId,
    target: event.targetUnitId,
    amount: event.amount,
    hp: event.hp,
    maxHp: event.maxHp,
  })), [{
    healer: medic.id,
    target: squire.id,
    amount: 40,
    hp: squire.maxHp,
    maxHp: squire.maxHp,
  }]);
});

test('Field Medic healing follows its attack cadence instead of healing every frame', () => {
  const battle = new BattleManager();
  completeTutorial(battle);
  battle.startDefenseRun('zhejiang', '2026-12-24');
  battle.energy = 10;
  battle.hand[0] = 'field-medic';
  assert.equal(battle.deployCard('field-medic', 'left'), true);
  battle.hand[0] = 'squire';
  assert.equal(battle.deployCard('squire', 'left'), true);

  const squire = battle.playerUnits.find((unit) => unit.cardId === 'squire')!;
  squire.hp = 500;
  squire.moveSpeed = 0; // Isolate the healer cadence from the ally's movement.
  let healCount = 0;
  battle.onEvent((event) => {
    if (event.type === 'unit-healed' && event.targetUnitId === squire.id) healCount++;
  });

  battle.update(1 / 60);
  assert.equal(healCount, 1);
  squire.hp -= 50;
  battle.update(1 / 60);
  assert.equal(healCount, 1, 'the medic must not heal again on the next simulation frame');

  for (let frame = 0; frame < 90; frame++) battle.update(1 / 60);
  assert.equal(healCount, 2, 'the next heal should occur after the configured support interval');
});

test('Field Medic heals the ally with the lowest health percentage first', () => {
  const battle = new BattleManager();
  completeTutorial(battle);
  battle.startDefenseRun('zhejiang', '2026-12-24');
  battle.energy = 10;
  battle.hand[0] = 'field-medic';
  assert.equal(battle.deployCard('field-medic', 'left'), true);
  battle.hand[0] = 'shieldbearer';
  assert.equal(battle.deployCard('shieldbearer', 'left'), true);

  const medic = battle.playerUnits.find((unit) => unit.cardId === 'field-medic')!;
  const shieldbearer = battle.playerUnits.find((unit) => unit.cardId === 'shieldbearer')!;
  const squire = {
    id: 9601, cardId: 'squire', side: 'player' as const, lane: 'left' as const,
    role: 'melee' as const, hp: 420, maxHp: 920, damage: 105,
    attackInterval: 1.15, attackCooldown: 99, attackRange: 0.075,
    moveSpeed: 0.22, progress: medic.progress, isBuilding: false, isDead: false,
  };
  shieldbearer.hp = 900; // 60.8% health; squire is at 45.7%.
  battle.playerUnits.push(squire);

  let healedTargetId: number | undefined;
  battle.onEvent((event) => {
    if (event.type === 'unit-healed') healedTargetId = event.targetUnitId;
  });
  battle.update(1 / 60);

  assert.equal(healedTargetId, squire.id);
  assert.equal(squire.hp, 545);
  assert.equal(shieldbearer.hp, 900);
});

test('Field Medic fires a support bolt when no nearby ally needs healing', () => {
  const battle = new BattleManager();
  completeTutorial(battle);
  battle.startDefenseRun('zhejiang', '2026-12-24');
  battle.hand[0] = 'field-medic';
  assert.equal(battle.deployCard('field-medic', 'left'), true);
  const medic = battle.playerUnits[0]!;

  const target = {
    id: 9602, side: 'enemy' as const, lane: 'left' as const,
    role: 'melee' as const, enemyKind: 'scout' as const,
    hp: 1200, maxHp: 1200, damage: 10, attackInterval: 1,
    attackCooldown: 99, attackRange: 0.04, moveSpeed: 0,
    progress: 0.7, isBuilding: false, isDead: false,
  };
  battle.enemyUnits.push(target);

  let attackerId: number | undefined;
  battle.onEvent((event) => {
    if (event.type === 'projectile-launched' && event.attackerCardId === 'field-medic') {
      attackerId = event.attackerUnitId;
    }
  });
  battle.update(1 / 60);

  assert.equal(attackerId, medic.id);
  assert.equal(target.hp, 1200, 'support attack damage must wait for the projectile to arrive');
});

test('choke-point waves deploy vanguard and siege support together in one lane', () => {
  const spawner = new WaveSpawner();
  const spawns: import('../assets/scripts/game/BattleTypes').EnemySpawn[] = [];
  spawner.start('siege', 'zhejiang', '2026-12-24', 150);
  spawner.update(72, (spawn) => spawns.push(spawn));

  const pairedWave = spawns.filter((spawn) => spawn.wave === 6);
  assert.equal(pairedWave.length, 2);
  assert.deepEqual(pairedWave.map((spawn) => spawn.kind), ['brute', 'siege']);
  assert.equal(pairedWave[0].lane, pairedWave[1].lane,
    'vanguard and siege support should travel as a same-lane packet');
  assert.deepEqual(pairedWave.map((spawn) => spawn.memberIndex), [0, 1]);
});

test('four-unit choke waves split into two paired packets across both lanes', () => {
  const spawner = new WaveSpawner();
  const spawns: import('../assets/scripts/game/BattleTypes').EnemySpawn[] = [];
  spawner.start('siege', 'zhejiang', '2026-12-24', 150);
  spawner.update(104, (spawn) => spawns.push(spawn));

  const pairedWave = spawns.filter((spawn) => spawn.wave === 9);
  assert.equal(pairedWave.length, 4);
  assert.equal(pairedWave[0].lane, pairedWave[1].lane);
  assert.equal(pairedWave[2].lane, pairedWave[3].lane);
  assert.notEqual(pairedWave[0].lane, pairedWave[2].lane,
    'the second combined-arms packet should pressure the opposite lane');
  assert.equal(pairedWave[1].kind, 'raider');
  assert.equal(pairedWave[3].kind, 'siege');
});

test('Field Medic is available in the starter deck and Bridge Runner remains progression content', () => {
  assert.equal(STARTER_DECK_IDS.length, 8);
  assert.ok(STARTER_DECK_IDS.includes('field-medic'));
  assert.equal(STARTER_DECK_IDS.includes('bridge-runner'), false);
  assert.equal(CARD_BY_ID.get('field-medic')?.unlockAt, 'starter');
  assert.equal(CARD_BY_ID.get('bridge-runner')?.unlockAt, 'progression');
  assert.equal(CARD_BY_ID.get('field-medic')?.stats?.healAmount, 125);
});

test('BattleManager places choke-wave support behind its vanguard in the same lane', () => {
  const battle = new BattleManager();
  completeTutorial(battle);
  battle.startDefenseRun('zhejiang', '2026-12-24');
  for (const tower of battle.towers) {
    tower.hp = 1_000_000;
    tower.maxHp = 1_000_000;
  }

  for (let step = 0; step < 710; step++) battle.update(0.1);

  const brute = battle.enemyUnits.find((unit) => unit.enemyKind === 'brute');
  const siege = battle.enemyUnits.find((unit) => unit.enemyKind === 'siege');
  assert.ok(brute && siege, 'the second choke wave should contain a brute/siege packet');
  assert.equal(brute.lane, siege.lane);
  assert.ok(brute.progress > siege.progress,
    'the melee vanguard should spawn and advance ahead of the ranged siege escort');
});

test('local provincial contribution board carries an explicit disclaimer', () => {
  const storage = createMemoryStorage();
  const board = new ProvinceLeaderboard(storage);
  board.addContribution('zhejiang', 25, new Date(2026, 11, 23));

  const snapshot = board.getSnapshot('zhejiang', new Date(2026, 11, 23));
  assert.equal(snapshot.mode, 'local-simulation');
  assert.match(snapshot.disclaimer, /not shared with other players/);
  assert.ok(snapshot.entries.some((entry) => entry.isLocalPlayer && entry.points === 25));
});

test('unavailable rewarded video offers only one daily local free pass', async () => {
  const storage = createMemoryStorage();
  const ads = AdManager.instance;
  ads.configure({ wxApi: null, storage, adUnitId: 'YOUR_REWARDED_VIDEO_AD_UNIT_ID' });

  const first = await ads.showRewarded('last-stand-revive');
  const second = await ads.showRewarded('overdrive-elixir');

  assert.deepEqual(first, { status: 'completed', source: 'daily-free-pass' });
  assert.deepEqual(second, { status: 'unavailable', offerShareFallback: true });
});

test('rewarded ad grants only when WeChat reports isEnded true', async () => {
  const storage = createMemoryStorage();
  let closeHandler: ((result?: { isEnded?: boolean; [key: string]: unknown }) => void) | null = null;

  const fakeAd = {
    async load() {},
    async show() {
      closeHandler?.({ isEnded: true });
    },
    onClose(callback: (result?: { isEnded?: boolean; [key: string]: unknown }) => void) {
      closeHandler = callback;
    },
    onError() {},
  };

  const ads = AdManager.instance;
  ads.configure({
    wxApi: {
      createRewardedVideoAd: () => fakeAd,
    },
    storage,
    adUnitId: 'test-ad-unit',
  });

  const result = await ads.showRewarded('post-match-chest');
  assert.deepEqual(result, { status: 'completed', source: 'ad' });
});


test('post-match chest double tap cannot claim during an active ad request', async () => {
  const storage = createMemoryStorage();
  let closeHandler: ((result?: { isEnded?: boolean; [key: string]: unknown }) => void) | null = null;
  const fakeAd = {
    async load() {},
    async show() {},
    onClose(callback: (result?: { isEnded?: boolean; [key: string]: unknown }) => void) {
      closeHandler = callback;
    },
    onError() {},
  };
  const ads = AdManager.instance;
  ads.configure({
    wxApi: { createRewardedVideoAd: () => fakeAd },
    storage,
    adUnitId: 'test-ad-unit-chest',
  });

  const battle = new BattleManager();
  completeTutorial(battle);
  battle.startDefenseRun('zhejiang', '2026-12-23');
  const finish = (battle as unknown as { finishRun(kind: 'victory'): void }).finishRun.bind(battle);
  finish('victory');

  const hooks = new (await import('../assets/scripts/game/RewardedBattleHooks')).RewardedBattleHooks(ads);
  const firstRequest = hooks.claimPostMatchChest(battle);
  const secondRequest = await hooks.claimPostMatchChest(battle);
  assert.equal(secondRequest.outcome.status, 'busy');
  assert.equal(secondRequest.chest, null);

  closeHandler?.({ isEnded: true });
  const firstResult = await firstRequest;
  assert.equal(firstResult.outcome.status, 'completed');
  assert.deepEqual(firstResult.chest, { gold: 180, cardShards: 18, multiplier: 3 });
});

test('skipping a rewarded video does not grant an ad reward or daily pass', async () => {
  const storage = createMemoryStorage();
  let closeHandler: ((result?: { isEnded?: boolean; [key: string]: unknown }) => void) | null = null;

  const fakeAd = {
    async load() {},
    async show() {
      closeHandler?.({ isEnded: false });
    },
    onClose(callback: (result?: { isEnded?: boolean; [key: string]: unknown }) => void) {
      closeHandler = callback;
    },
    onError() {},
  };

  const ads = AdManager.instance;
  ads.configure({
    wxApi: { createRewardedVideoAd: () => fakeAd },
    storage,
    adUnitId: 'test-ad-unit',
  });

  const result = await ads.showRewarded('emergency-mythic-drop');
  assert.deepEqual(result, { status: 'skipped' });
});


test('challenge sharing invokes WeChat share but does not verify a group share', () => {
  const storage = createMemoryStorage();
  let invoked = false;
  const ads = AdManager.instance;
  ads.configure({
    wxApi: {
      shareAppMessage(options) {
        invoked = options.title === 'Defend Zhejiang';
      },
    },
    storage,
    adUnitId: 'test-ad-unit',
  });
  assert.equal(ads.requestChallengeShare({
    title: 'Defend Zhejiang',
    challengeId: 'zhejiang-2026-12-23',
  }), true);
  assert.equal(invoked, true);
});


test('rewarded ad configuration is idempotent for the same WeChat singleton', async () => {
  const storage = createMemoryStorage();
  let closeHandler: ((result?: { isEnded?: boolean; [key: string]: unknown }) => void) | null = null;
  let createCalls = 0;
  let closeRegistrations = 0;
  let errorRegistrations = 0;
  let showCalls = 0;
  const fakeAd = {
    async load() {},
    async show() {
      showCalls++;
      closeHandler?.({ isEnded: true });
    },
    onClose(callback: (result?: { isEnded?: boolean; [key: string]: unknown }) => void) {
      closeRegistrations++;
      closeHandler = callback;
    },
    onError() { errorRegistrations++; },
  };
  const wxApi = { createRewardedVideoAd: () => { createCalls++; return fakeAd; } };
  const ads = AdManager.instance;
  ads.configure({ wxApi, storage, adUnitId: 'test-idempotent-ad' });
  assert.deepEqual(await ads.showRewarded('overdrive-elixir'), { status: 'completed', source: 'ad' });
  ads.configure({ wxApi, storage, adUnitId: 'test-idempotent-ad' });
  assert.deepEqual(await ads.showRewarded('post-match-chest'), { status: 'completed', source: 'ad' });
  assert.equal(createCalls, 1);
  assert.equal(closeRegistrations, 1);
  assert.equal(errorRegistrations, 1);
  assert.equal(showCalls, 2);
});

test('rewarded ad errors quarantine late callbacks from future reward requests', async () => {
  const storage = createMemoryStorage();
  let closeHandler: ((result?: { isEnded?: boolean; [key: string]: unknown }) => void) | null = null;
  let errorHandler: ((error: unknown) => void) | null = null;
  let showCalls = 0;
  let markShowStarted!: () => void;
  const showStarted = new Promise<void>((resolve) => { markShowStarted = resolve; });
  const fakeAd = {
    async load() {},
    async show() {
      showCalls++;
      markShowStarted();
    },
    onClose(callback: (result?: { isEnded?: boolean; [key: string]: unknown }) => void) {
      closeHandler = callback;
    },
    onError(callback: (error: unknown) => void) {
      errorHandler = callback;
    },
  };
  const ads = AdManager.instance;
  const wxApi = { createRewardedVideoAd: () => { createCalls++; return fakeAd; } };
  ads.configure({ wxApi, storage, adUnitId: 'test-ad-late-callback' });

  const firstRequest = ads.showRewarded('overdrive-elixir');
  await showStarted;
  assert.equal(showCalls, 1, 'the first native ad must have entered show() before its error callback');
  errorHandler?.(new Error('video overlay failed'));
  assert.deepEqual(await firstRequest, { status: 'completed', source: 'daily-free-pass' });

  // Same configuration must preserve quarantine; a delayed close event must not complete a new request.
  ads.configure({ wxApi, storage, adUnitId: 'test-ad-late-callback' });
  const secondRequest = ads.showRewarded('post-match-chest');
  closeHandler?.({ isEnded: true });
  assert.deepEqual(await secondRequest, { status: 'unavailable', offerShareFallback: true });
  assert.equal(showCalls, 1, 'a quarantined ad object must never be shown again this session');
  assert.equal(createCalls, 1, 'same-configuration setup must not recreate the native singleton');
});

test('resetting during rewarded load releases the request and prevents a late show', async () => {
  const storage = createMemoryStorage();
  let closeHandler: ((result?: { isEnded?: boolean; [key: string]: unknown }) => void) | null = null;
  let completeLoad: (() => void) | null = null;
  let showCalls = 0;
  const fakeAd = {
    load() {
      return new Promise<void>((resolve) => { completeLoad = resolve; });
    },
    async show() { showCalls++; },
    onClose(callback: (result?: { isEnded?: boolean; [key: string]: unknown }) => void) {
      closeHandler = callback;
    },
    onError() {},
  };
  const wxApi = { createRewardedVideoAd: () => fakeAd };
  const ads = AdManager.instance;
  ads.configure({ wxApi, storage, adUnitId: 'test-ad-reset' });
  const request = ads.showRewarded('overdrive-elixir');
  assert.ok(completeLoad, 'load must have started');
  ads.resetInFlightRequest();
  assert.deepEqual(await request, { status: 'completed', source: 'daily-free-pass' });
  completeLoad?.();
  await Promise.resolve();
  assert.equal(showCalls, 0, 'a reset during load must prevent the later show() call');
  const next = ads.showRewarded('post-match-chest');
  closeHandler?.({ isEnded: true });
  assert.deepEqual(await next, { status: 'unavailable', offerShareFallback: true });
});

test('rewarded-video load failure falls back without blocking the run', async () => {
  const storage = createMemoryStorage();
  const fakeAd = {
    async load() {
      throw new Error('no fill');
    },
    async show() {},
    onClose() {},
    onError() {},
  };
  const ads = AdManager.instance;
  ads.configure({
    wxApi: { createRewardedVideoAd: () => fakeAd },
    storage,
    adUnitId: 'test-ad-unit-no-fill',
  });

  const result = await ads.showRewarded('overdrive-elixir');
  assert.deepEqual(result, { status: 'completed', source: 'daily-free-pass' });
});
