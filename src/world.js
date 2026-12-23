/**
 * world.js
 * Deterministic battle simulation: lanes, towers, units, structures and projectiles.
 */

import { UNIT_DEFS, DEFAULT_PLAYER_DECK } from './cards.js';
import { regenElixir } from './ai.js';

const W = 750;
const H = 1334;
const LANE_Y = [420, 640, 860];
const LANE_X_MIN = 90;
const LANE_X_MAX = 660;
const PLAYER_TOWER_X = 90;
const AI_TOWER_X = 660;
const PLAYER_SPAWN_X = 145;
const AI_SPAWN_X = 605;
const PLAYER_DEPLOY_MIN_X = 125;
const PLAYER_DEPLOY_MAX_X = 360;
const AI_DEPLOY_MIN_X = 390;
const AI_DEPLOY_MAX_X = 625;

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function shuffled(items) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export default class World {
  constructor(engine) {
    this.engine = engine;
    this.units = [];
    this.projectiles = [];
    this.nextId = 1;
    this.player = null;
    this.ai = null;
    this.initPlayers();
  }

  initPlayers() {
    this.player = {
      owner: 'player',
      direction: 1,
      baseX: PLAYER_SPAWN_X,
      towers: this.buildTowers('player'),
      crowns: 0,
      elixir: 3,
      elixirMax: 10,
      deck: shuffled(DEFAULT_PLAYER_DECK),
      hand: [],
    };
    this.ai = {
      owner: 'ai',
      direction: -1,
      baseX: AI_SPAWN_X,
      towers: this.buildTowers('ai'),
      crowns: 0,
      elixir: 3,
      elixirMax: 10,
    };
    this.drawCards(this.player, 4);
  }

  buildTowers(owner) {
    const x = owner === 'player' ? PLAYER_TOWER_X : AI_TOWER_X;
    return LANE_Y.map((y, lane) => {
      const isKing = lane === 1;
      return {
        id: this.nextId++,
        owner,
        lane,
        x,
        y,
        type: isKing ? 'king' : 'princess',
        isTower: true,
        hp: isKing ? 1800 : 1100,
        maxHp: isKing ? 1800 : 1100,
        dmg: isKing ? 90 : 60,
        range: 220,
        atkCooldown: 0,
        atkRate: isKing ? 1.6 : 1.2,
        alive: true,
        width: 70,
        height: 90,
        radius: 38,
      };
    });
  }

  // ---------- entity management ----------
  spawnUnit(defName, owner, lane, placementX = null) {
    const def = UNIT_DEFS[defName];
    if (!def || !Number.isInteger(lane) || lane < 0 || lane >= LANE_Y.length) return null;
    if (owner !== 'player' && owner !== 'ai') return null;

    const isBuilding = def.type === 'building';
    const defaultX = isBuilding
      ? (owner === 'player' ? 235 : 515)
      : (owner === 'player' ? PLAYER_SPAWN_X : AI_SPAWN_X);
    const minX = owner === 'player' ? PLAYER_DEPLOY_MIN_X : AI_DEPLOY_MIN_X;
    const maxX = owner === 'player' ? PLAYER_DEPLOY_MAX_X : AI_DEPLOY_MAX_X;
    const x = clamp(Number.isFinite(placementX) ? placementX : defaultX, minX, maxX);

    const unit = {
      id: this.nextId++,
      owner,
      direction: owner === 'player' ? 1 : -1,
      lane,
      x,
      y: LANE_Y[lane],
      def,
      hp: def.hp,
      maxHp: def.hp,
      dmg: def.dmg,
      range: def.range,
      speed: isBuilding ? 0 : def.speed,
      atkCooldown: 0,
      atkRate: def.atkRate,
      target: null,
      alive: true,
      type: def.type,
      isBuilding,
      spawnedAt: 0,
    };
    this.units.push(unit);
    return unit;
  }

  spawnProjectile(from, target, dmg, speed, owner) {
    if (!from || !target || !target.alive || !Number.isFinite(speed) || speed <= 0) return null;
    const projectile = {
      id: this.nextId++,
      x: from.x,
      y: from.y,
      target,
      targetId: target.id,
      dmg,
      speed,
      owner,
      alive: true,
      radius: 5,
    };
    this.projectiles.push(projectile);
    return projectile;
  }

  resolveProjectile(projectile) {
    if (!projectile?.alive || !projectile.target?.alive) return false;
    const applied = this.dealDamage(projectile.target, projectile.dmg);
    projectile.alive = false;
    return applied;
  }

  dealDamage(target, amount) {
    if (this.engine?.state !== 'BATTLE') return false;
    if (!target || !target.alive || !Number.isFinite(amount) || amount <= 0) return false;
    target.hp = Math.max(0, target.hp - amount);
    if (target.hp === 0) {
      target.alive = false;
      if (target.isTower) this.onTowerDestroyed(target);
    }
    return true;
  }

  onTowerDestroyed(tower) {
    const opponent = tower.owner === 'player' ? this.ai : this.player;
    opponent.crowns += 1;

    if (tower.type === 'king') {
      this.engine.endMatch(opponent.owner, 'king');
      return;
    }
    if (this.engine.overtime) {
      this.engine.endMatch(opponent.owner, 'overtime-crown');
      return;
    }
    if (opponent.crowns >= 3) {
      this.engine.endMatch(opponent.owner, 'crowns');
    }
  }

  // ---------- targeting ----------
  findEnemyUnitTarget(attacker) {
    const enemies = this.units.filter(
      (unit) => unit.alive && unit.owner !== attacker.owner && unit.lane === attacker.lane
    );
    let best = null;
    let bestDistance = Infinity;
    for (const enemy of enemies) {
      const distance = Math.hypot(enemy.x - attacker.x, enemy.y - attacker.y);
      const attackRange = attacker.range + (enemy.def?.radius || 14);
      if (distance <= attackRange && distance < bestDistance) {
        best = enemy;
        bestDistance = distance;
      }
    }
    return best;
  }

  findLaneTower(unit) {
    const enemySide = unit.owner === 'player' ? this.ai : this.player;
    return enemySide.towers.find((tower) => tower.alive && tower.lane === unit.lane) || null;
  }

  findTowerTarget(tower) {
    let best = null;
    let bestDistance = Infinity;
    for (const unit of this.units) {
      if (!unit.alive || unit.owner === tower.owner || unit.lane !== tower.lane) continue;
      const distance = Math.hypot(unit.x - tower.x, unit.y - tower.y);
      if (distance <= tower.range && distance < bestDistance) {
        best = unit;
        bestDistance = distance;
      }
    }
    return best;
  }

  // ---------- main tick ----------
  tick(dt) {
    if (!Number.isFinite(dt) || dt <= 0 || this.engine.state !== 'BATTLE') return;

    for (const unit of [...this.units]) {
      if (this.engine.state !== 'BATTLE') break;
      if (!unit.alive) continue;
      this.updateUnit(unit, dt);
    }
    if (this.engine.state !== 'BATTLE') return;
    this.units = this.units.filter((unit) => unit.alive);

    regenElixir(this.player, dt);
    regenElixir(this.ai, dt);

    // Projectiles follow their original target. They never retarget a nearby entity.
    for (const projectile of this.projectiles) {
      if (this.engine.state !== 'BATTLE') break;
      if (!projectile.alive) continue;
      const target = projectile.target;
      if (!target?.alive) {
        projectile.alive = false;
        continue;
      }

      const dx = target.x - projectile.x;
      const dy = target.y - projectile.y;
      const distance = Math.hypot(dx, dy);
      const step = projectile.speed * dt;
      const hitRadius = (target.isTower ? target.radius : (target.def?.radius || 14)) + projectile.radius;

      if (distance <= step + hitRadius) {
        projectile.x = target.x;
        projectile.y = target.y;
        this.resolveProjectile(projectile);
      } else if (distance > 0) {
        projectile.x += (dx / distance) * step;
        projectile.y += (dy / distance) * step;
      }
    }
    if (this.engine.state !== 'BATTLE') return;
    this.projectiles = this.projectiles.filter((projectile) => projectile.alive);

    // Towers launch a projectile; damage is applied only on impact.
    for (const side of [this.player, this.ai]) {
      for (const tower of side.towers) {
        if (!tower.alive || this.engine.state !== 'BATTLE') continue;
        tower.atkCooldown = Math.max(0, tower.atkCooldown - dt);
        if (tower.atkCooldown > 0) continue;

        const target = this.findTowerTarget(tower);
        if (target) {
          tower.atkCooldown = tower.atkRate;
          this.spawnProjectile(tower, target, tower.dmg, 560, tower.owner);
        }
      }
    }
  }

  updateUnit(unit, dt) {
    unit.atkCooldown = Math.max(0, unit.atkCooldown - dt);

    const enemyUnit = this.findEnemyUnitTarget(unit);
    if (enemyUnit) {
      unit.target = enemyUnit;
      if (unit.atkCooldown <= 0) {
        unit.atkCooldown = unit.atkRate;
        if (unit.type === 'melee') {
          this.dealDamage(enemyUnit, unit.dmg);
        } else {
          this.spawnProjectile(unit, enemyUnit, unit.dmg, 700, unit.owner);
        }
      }
      return;
    }

    // Defensive structures do not move; they only attack enemies in their lane.
    if (unit.isBuilding) {
      unit.target = null;
      return;
    }

    const tower = this.findLaneTower(unit);
    if (!tower) {
      unit.target = null;
      const boundary = unit.owner === 'player' ? LANE_X_MAX : LANE_X_MIN;
      const step = unit.speed * dt;
      unit.x += unit.direction * Math.min(Math.abs(boundary - unit.x), step);
      return;
    }

    const towerEdge = tower.width / 2;
    const unitRadius = unit.def.radius || 14;
    const targetDistance = unit.type === 'melee'
      ? towerEdge + unitRadius + unit.range
      : towerEdge + unit.range;
    const distanceToTower = Math.abs(tower.x - unit.x);

    if (distanceToTower <= targetDistance) {
      unit.target = tower;
      if (unit.atkCooldown <= 0) {
        unit.atkCooldown = unit.atkRate;
        if (unit.type === 'melee') {
          this.dealDamage(tower, unit.dmg);
        } else {
          this.spawnProjectile(unit, tower, unit.dmg, 700, unit.owner);
        }
      }
      return;
    }

    unit.target = null;
    const targetX = tower.x - unit.direction * targetDistance;
    const distance = Math.abs(targetX - unit.x);
    const step = unit.speed * dt;
    unit.x += Math.sign(targetX - unit.x) * Math.min(distance, step);
  }

  // ---------- render ----------
  render(ctx) {
    this.drawLanes(ctx);
    this.drawTowers(ctx);
    this.drawUnits(ctx);
    this.drawProjectiles(ctx);
  }

  drawLanes(ctx) {
    for (const y of LANE_Y) {
      const grad = ctx.createLinearGradient(0, y - 110, 0, y + 110);
      grad.addColorStop(0, 'rgba(255,255,255,0)');
      grad.addColorStop(0.5, 'rgba(255,255,255,0.03)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, y - 110, W, 220);
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(W / 2, 300);
    ctx.lineTo(W / 2, 980);
    ctx.stroke();
  }

  drawTowers(ctx) {
    for (const side of [this.player, this.ai]) {
      for (const tower of side.towers) {
        if (!tower.alive) continue;
        const isKing = tower.type === 'king';
        const isPlayer = tower.owner === 'player';
        ctx.fillStyle = isPlayer ? '#3b82f6' : '#ef4444';
        ctx.beginPath();
        ctx.roundRect(tower.x - tower.width / 2, tower.y - tower.height / 2, tower.width, tower.height, 10);
        ctx.fill();
        ctx.strokeStyle = isPlayer ? '#60a5fa' : '#f87171';
        ctx.lineWidth = 2;
        ctx.stroke();

        if (isKing) {
          ctx.fillStyle = '#fbbf24';
          ctx.beginPath();
          ctx.moveTo(tower.x, tower.y - tower.height / 2 - 14);
          ctx.lineTo(tower.x - 10, tower.y - tower.height / 2 + 6);
          ctx.lineTo(tower.x + 10, tower.y - tower.height / 2 + 6);
          ctx.closePath();
          ctx.fill();
        }
        this.drawHPBar(ctx, tower.x, tower.y - tower.height / 2 - 18, 78, tower.hp / tower.maxHp);
        ctx.fillStyle = 'rgba(255,255,255,0.7)';
        ctx.font = 'bold 13px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(isKing ? 'KING' : 'PRINCESS', tower.x, tower.y + tower.height / 2 + 16);
      }
    }
  }

  drawHPBar(ctx, x, y, width, ratio) {
    const fillRatio = clamp(ratio, 0, 1);
    ctx.fillStyle = '#111827';
    ctx.fillRect(x - width / 2 - 2, y - 2, width + 4, 8);
    ctx.fillStyle = fillRatio > 0.5 ? '#22c55e' : fillRatio > 0.25 ? '#eab308' : '#ef4444';
    ctx.fillRect(x - width / 2, y, width * fillRatio, 6);
  }

  drawUnits(ctx) {
    for (const unit of this.units) {
      if (!unit.alive) continue;
      const isPlayer = unit.owner === 'player';
      ctx.fillStyle = isPlayer ? '#3b82f6' : '#ef4444';
      ctx.beginPath();
      ctx.arc(unit.x, unit.y, unit.def.radius || 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.stroke();
      this.drawHPBar(ctx, unit.x, unit.y - 20, 26, unit.hp / unit.maxHp);

      if (unit.target?.alive) {
        ctx.strokeStyle = 'rgba(255,255,255,0.5)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(unit.x, unit.y);
        ctx.lineTo(unit.target.x, unit.target.y);
        ctx.stroke();
      }
    }
  }

  drawCards(side, count) {
    if (!side?.deck || !side?.hand) return;
    for (let i = 0; i < count; i++) {
      if (side.deck.length === 0) side.deck = shuffled(DEFAULT_PLAYER_DECK);
      side.hand.push(side.deck.pop());
    }
  }

  spendElixir(side, cost) {
    if (!side || !Number.isFinite(cost) || cost < 0 || side.elixir < cost) return false;
    side.elixir = Math.max(0, side.elixir - cost);
    this.drawCards(side, 1);
    return true;
  }

  drawProjectiles(ctx) {
    ctx.fillStyle = '#fbbf24';
    for (const projectile of this.projectiles) {
      ctx.beginPath();
      ctx.arc(projectile.x, projectile.y, projectile.radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
