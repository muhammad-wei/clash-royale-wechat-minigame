// Headless regression tests for Stage 1 battle rules.
import assert from 'node:assert/strict';
import './setup_globals.mjs';
import World from './src/world.js';
import AI from './src/ai.js';
import UI from './src/ui.js';
import Engine from './src/engine.js';

function createEngineStub() {
  return {
    state: 'BATTLE',
    overtime: false,
    winner: null,
    endReason: '',
    endMatch(winner, reason) {
      if (this.state !== 'BATTLE') return;
      this.state = 'RESULT';
      this.winner = winner;
      this.endReason = reason;
    },
  };
}

function createWorld() {
  const engine = createEngineStub();
  const world = new World(engine);
  return { engine, world };
}

function test(name, fn) {
  fn();
  console.log(`PASS ${name}`);
}

// Geometry: both sides have three towers, but occupy opposite edges.
test('tower layout separates player and AI', () => {
  const { world } = createWorld();
  assert.equal(world.player.towers.length, 3);
  assert.equal(world.ai.towers.length, 3);
  for (let lane = 0; lane < 3; lane++) {
    const playerTower = world.player.towers[lane];
    const aiTower = world.ai.towers[lane];
    assert.equal(playerTower.lane, lane);
    assert.equal(aiTower.lane, lane);
    assert.ok(playerTower.x < aiTower.x);
    assert.equal(playerTower.y, aiTower.y);
  }
  assert.equal(world.player.towers[1].type, 'king');
  assert.equal(world.ai.towers[1].type, 'king');
});

// Player hand and AI hand/deck remain independent.
test('AI owns a separate hand and deck', () => {
  const { engine, world } = createWorld();
  world.player.hand = ['knight', 'archer', 'giant', 'musketeer'];
  const playerHandBefore = [...world.player.hand];
  const ai = new AI(world, engine);
  ai.hand.splice(0, 1);
  ai.drawToFill();
  assert.deepEqual(world.player.hand, playerHandBefore);
  assert.equal(ai.hand.length, 4);
  assert.equal('hand' in world.ai, false);
});

// Touch lane selection is vertical, and deployment consumes exactly one card/cost.
test('touch deploy maps Y to lane and spends energy once', () => {
  const { engine, world } = createWorld();
  world.player.hand = ['knight', 'archer', 'giant', 'musketeer'];
  const ui = new UI({ ...engine, world });
  ui.onTouchStart([{ x: 90, y: 1200 }]);
  assert.equal(ui.dragCardId, 'knight');
  ui.onTouchMove([{ x: 300, y: 640 }]);
  ui.onTouchEnd([{ x: 300, y: 640 }]);
  assert.equal(world.units.length, 1);
  assert.equal(world.units[0].lane, 1);
  assert.equal(world.units[0].owner, 'player');
  assert.equal(world.player.elixir, 0);
  assert.equal(world.player.hand.length, 4);
});

// Invalid drop on opponent half returns the card and spends nothing.
test('invalid deployment returns card and spends no energy', () => {
  const { engine, world } = createWorld();
  world.player.hand = ['knight', 'archer', 'giant', 'musketeer'];
  const ui = new UI({ ...engine, world });
  ui.onTouchStart([{ x: 90, y: 1200 }]);
  ui.onTouchEnd([{ x: 500, y: 640 }]);
  assert.equal(world.units.length, 0);
  assert.equal(world.player.elixir, 3);
  assert.equal(world.player.hand.length, 4);
  assert.equal(world.player.hand[0], 'knight');
});


test('unaffordable card cannot be deployed', () => {
  const { engine, world } = createWorld();
  world.player.hand = ['knight'];
  world.player.elixir = 2;
  const ui = new UI({ ...engine, world });
  ui.onTouchStart([{ x: 90, y: 1200 }]);
  ui.onTouchEnd([{ x: 250, y: 640 }]);
  assert.equal(world.units.length, 0);
  assert.equal(world.player.elixir, 2);
  assert.deepEqual(world.player.hand, ['knight']);
});
\n// Out-of-lane drop is rejected too.
test('drop outside lane bands is rejected', () => {
  const { engine, world } = createWorld();
  world.player.hand = ['knight'];
  const ui = new UI({ ...engine, world });
  ui.onTouchStart([{ x: 90, y: 1200 }]);
  ui.onTouchEnd([{ x: 250, y: 200 }]);
  assert.equal(world.units.length, 0);
  assert.equal(world.player.elixir, 3);
  assert.deepEqual(world.player.hand, ['knight']);
});

// Ranged attack launches a projectile, then applies one hit to its original target.
test('ranged unit damages original target once on projectile impact', () => {
  const { world } = createWorld();
  const archer = world.spawnUnit('archer', 'player', 0);
  const target = world.spawnUnit('knight', 'ai', 0);
  archer.x = 300;
  target.x = 400;
  const initialHp = target.hp;
  world.updateUnit(archer, 0.01);
  assert.equal(target.hp, initialHp);
  assert.equal(world.projectiles.length, 1);
  const projectile = world.projectiles[0];
  const decoy = world.spawnUnit('knight', 'ai', 0);
  decoy.x = projectile.x + 1;
  decoy.y = projectile.y;
  assert.equal(world.resolveProjectile(projectile), true);
  assert.equal(target.hp, initialHp - archer.dmg);
  assert.equal(decoy.hp, decoy.maxHp);
  assert.equal(world.resolveProjectile(projectile), false);
  assert.equal(target.hp, initialHp - archer.dmg);
});

// Building must stay stationary and attack rather than walk toward the enemy.
test('defensive structure remains stationary', () => {
  const { world } = createWorld();
  const cannon = world.spawnUnit('cannon', 'player', 0);
  const enemy = world.spawnUnit('knight', 'ai', 0);
  cannon.x = 250;
  cannon.y = 420;
  enemy.x = 340;
  const initialX = cannon.x;
  world.updateUnit(cannon, 0.1);
  assert.equal(cannon.x, initialX);
  assert.equal(cannon.speed, 0);
  assert.ok(world.projectiles.length >= 1);
});

// A tower awards a crown only once, even if code attempts to damage it again.
test('tower destruction awards exactly one crown', () => {
  const { world } = createWorld();
  const tower = world.ai.towers[0];
  assert.equal(world.dealDamage(tower, tower.maxHp + 1), true);
  assert.equal(world.player.crowns, 1);
  assert.equal(world.dealDamage(tower, 999), false);
  assert.equal(world.player.crowns, 1);
});

// Time limit resolves a winner at base time and a draw after tied overtime.
test('base-time winner is resolved', () => {
  const engine = Object.create(Engine.prototype);
  engine.state = 'BATTLE';
  engine.world = { player: { crowns: 0 }, ai: { crowns: 1 }, tick() {} };
  engine.ai = { tick() {} };
  engine.ui = { tick() {} };
  engine.matchTime = 119.99;
  engine.matchTimeLimit = 120;
  engine.overtime = false;
  engine.endMatch = createEngineStub().endMatch;
  engine.endMatch = engine.endMatch.bind(engine);
  Engine.prototype.tick.call(engine, 0.02);
  assert.equal(engine.state, 'RESULT');
  assert.equal(engine.winner, 'ai');
  assert.equal(engine.endReason, 'time');
});

test('tied match enters overtime then resolves as draw', () => {
  const engine = Object.create(Engine.prototype);
  engine.state = 'BATTLE';
  engine.world = { player: { crowns: 1 }, ai: { crowns: 1 }, tick() {} };
  engine.ai = { tick() {} };
  engine.ui = { tick() {} };
  engine.matchTime = 119.99;
  engine.matchTimeLimit = 120;
  engine.overtime = false;
  engine.winner = null;
  engine.endReason = '';
  engine.endMatch = function (winner, reason) {
    if (this.state !== 'BATTLE') return;
    this.state = 'RESULT';
    this.winner = winner;
    this.endReason = reason;
  };
  Engine.prototype.tick.call(engine, 0.02);
  assert.equal(engine.overtime, true);
  assert.equal(engine.matchTimeLimit, 180);
  engine.state = 'BATTLE';
  engine.matchTime = 179.99;
  Engine.prototype.tick.call(engine, 0.02);
  assert.equal(engine.state, 'RESULT');
  assert.equal(engine.winner, 'tie');
  assert.equal(engine.endReason, 'draw-timeout');
});

// During overtime, the next tower crown immediately ends the match.
test('overtime tower destruction is sudden death', () => {
  const engine = createEngineStub();
  engine.overtime = true;
  const world = new World(engine);
  const tower = world.ai.towers[0];
  world.dealDamage(tower, tower.maxHp);
  assert.equal(engine.state, 'RESULT');
  assert.equal(engine.winner, 'player');
  assert.equal(engine.endReason, 'overtime-crown');
});

console.log('All Stage 1 regression tests passed.');
