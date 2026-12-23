/**
 * world.js
 * The battlefield: 3 lanes, towers, units, projectiles, combat resolution.
 */

import { UNIT_DEFS, CARD_DEFS, cardFor, DEFAULT_PLAYER_DECK, DEFAULT_AI_DECK } from './cards.js';
import { regenElixir } from './ai.js';

const W = 750;
const H = 1334;

// Lane centers (y) and x-range for marching.
const LANE_Y = [420, 640, 860]; // top, middle, bottom lanes
const LANE_X_MIN = 90;
const LANE_X_MAX = 660;

const PLAYER_TOWER_X = 130;
const AI_TOWER_X = 620;

// Towers are placed at the outer edges; king in center lane, princesses in outer lanes.
const TOWER_POS = {
  // [laneIndex] => { x, y }
  0: { x: 150, y: LANE_Y[0] },
  1: { x: 375, y: LANE_Y[1] }, // center = king lane
  2: { x: 600, y: LANE_Y[2] },
};

export default class World {
  constructor(engine) {
    this.engine = engine;

    // Entities
    this.units = [];      // active units
    this.projectiles = []; // active projectiles
    this.nextId = 1;

    // Players
    this.player = null;
    this.ai = null;

    this.initPlayers();
  }

  initPlayers() {
    // Player (bottom) marches left->right (positive x). AI (top) marches right->left.
    this.player = {
      owner: 'player',
      direction: 1,
      baseX: LANE_X_MIN,
      towers: this.buildTowers('player'),
      crowns: 0,
      elixir: 3,
      elixirMax: 10,
      deck: [...DEFAULT_PLAYER_DECK].sort(() => Math.random() - 0.5),
      hand: [],
    };
    this.ai = {
      owner: 'ai',
      direction: -1,
      baseX: LANE_X_MAX,
      towers: this.buildTowers('ai'),
      crowns: 0,
      elixir: 3,
      elixirMax: 10,
      deck: [...DEFAULT_AI_DECK].sort(() => Math.random() - 0.5),
      hand: [],
    };
    // Deal opening hands
    this.drawCards(this.player, 4);
    this.drawCards(this.ai, 4);
  }

  buildTowers(owner) {
    // 3 towers: princess left, king center, princess right.
    const towers = [];
    for (let lane = 0; lane < 3; lane++) {
      const p = TOWER_POS[lane];
      const isKing = lane === 1;
      towers.push({
        owner,
        lane,
        x: p.x,
        y: p.y,
        type: isKing ? 'king' : 'princess',
        hp: isKing ? 1800 : 1100,
        maxHp: isKing ? 1800 : 1100,
        dmg: isKing ? 90 : 60,
        range: 220,
        atkCooldown: 0,
        atkRate: isKing ? 1.6 : 1.2, // seconds per attack
        alive: true,
        width: 70,
        height: 90,
      });
    }
    return towers;
  }

  // ---------- entity management ----------
  spawnUnit(defName, owner, lane) {
    const def = UNIT_DEFS[defName];
    if (!def) return null;

    const laneY = LANE_Y[lane];
    const x = owner === 'player' ? LANE_X_MIN : LANE_X_MAX;
    const y = laneY + (Math.random() * 40 - 20); // slight jitter within lane

    const unit = {
      id: this.nextId++,
      owner,
      lane,
      x,
      y,
      def,
      hp: def.hp,
      maxHp: def.hp,
      dmg: def.dmg,
      range: def.range,
      speed: def.speed,
      atkCooldown: 0,
      atkRate: def.atkRate,
      target: null,
      alive: true,
      type: def.type, // 'melee' | 'ranged' | 'building'
      spawnedAt: 0,
    };
    this.units.push(unit);
    return unit;
  }

  spawnProjectile(from, toX, toY, dmg, speed, owner) {
    this.projectiles.push({
      id: this.nextId++,
      x: from.x,
      y: from.y,
      tx: toX,
      ty: toY,
      dmg,
      speed,
      owner,
      alive: true,
      radius: 5,
    });
  }

  // Deal projectile damage to the nearest enemy unit/tower near (x,y).
  resolveProjectile(p) {
    const candidates = [];
    // enemy units
    for (const u of this.units) {
      if (!u.alive || u.owner === p.owner) continue;
      const d = Math.hypot(u.x - p.x, u.y - p.y);
      if (d <= (u.def.radius || 14) + p.radius) candidates.push({ target: u, d });
    }
    // enemy towers
    const enemySide = p.owner === 'player' ? this.ai : this.player;
    for (const t of enemySide.towers) {
      if (!t.alive) continue;
      const d = Math.hypot(t.x - p.x, t.y - p.y);
      if (d <= 40 + p.radius) candidates.push({ target: t, d });
    }
    if (candidates.length === 0) return;
    candidates.sort((a, b) => a.d - b.d);
    this.dealDamage(candidates[0].target, p.dmg);
  }

  // Attack a target (unit or tower).
  dealDamage(target, amount) {
    target.hp -= amount;
    if (target.hp <= 0) {
      target.hp = 0;
      target.alive = false;
      if (target.type && (target.type === 'king' || target.type === 'princess')) {
        this.onTowerDestroyed(target);
      }
    }
  }

  onTowerDestroyed(tower) {
    const owner = tower.owner;
    const opponent = owner === 'player' ? this.ai : this.player;
    opponent.crowns += 1;

    // Check instant loss conditions
    if (tower.type === 'king') {
      const winner = opponent.owner;
      this.engine.endMatch(winner, 'king');
      return;
    }
    if (opponent.crowns >= 3) {
      this.engine.endMatch(opponent.owner, 'crowns');
    }
  }

  // ---------- main tick ----------
  tick(dt) {
    // Update units
    for (const u of this.units) {
      if (!u.alive) continue;
      this.updateUnit(u, dt);
    }

    // Remove dead units
    this.units = this.units.filter((u) => u.alive);

    // Elixir regen for both sides
    regenElixir(this.player, dt);
    regenElixir(this.ai, dt);

    // Update projectiles
    for (const p of this.projectiles) {
      if (!p.alive) continue;
      const dx = p.tx - p.x;
      const dy = p.ty - p.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 1e-6) continue;
      const step = Math.min(dist, p.speed * dt);
      p.x += (dx / dist) * step;
      p.y += (dy / dist) * step;
      if (step >= dist) {
        // Arrived: deal damage to whatever is at target (target unit or tower)
        this.resolveProjectile(p);
        p.alive = false;
      }
    }
    this.projectiles = this.projectiles.filter((p) => p.alive);

    // Update towers (auto-attack nearest enemy unit in range)
    for (const side of [this.player, this.ai]) {
      for (const t of side.towers) {
        if (!t.alive) continue;
        t.atkCooldown = Math.max(0, t.atkCooldown - dt);
        if (t.atkCooldown <= 0) {
          const target = this.findTowerTarget(t);
          if (target) {
            t.atkCooldown = t.atkRate;
            this.dealDamage(target, t.dmg);
            // muzzle flash / projectile visual
            const tx = target.x + (Math.random() * 12 - 6);
            const ty = target.y + (Math.random() * 12 - 6);
            this.spawnProjectile(t, tx, ty, t.dmg, 560, t.owner);
          }
        }
      }
    }
  }

  findTowerTarget(tower) {
    // Prefer enemy units in range of this tower in the same lane.
    const cand = this.units.filter((u) => u.owner !== tower.owner && u.alive && u.lane === tower.lane);
    let best = null;
    let bestDist = Infinity;
    for (const u of cand) {
      const d = Math.hypot(u.x - tower.x, u.y - tower.y);
      if (d <= tower.range && d < bestDist) {
        bestDist = d;
        best = u;
      }
    }
    return best;
  }

  updateUnit(unit, dt) {
    unit.atkCooldown = Math.max(0, unit.atkCooldown - dt);

    // Find target: enemy unit in same lane within range.
    const enemies = this.units.filter(
      (u) => u.owner !== unit.owner && u.alive && u.lane === unit.lane
    );

    // Move toward enemy base unless engaging.
    let target = null;
    let engageDist = Infinity;
    for (const e of enemies) {
      const d = Math.hypot(e.x - unit.x, e.y - unit.y);
      if (d <= unit.range && d < engageDist) {
        engageDist = d;
        target = e;
      }
    }

    if (target) {
      unit.target = target;
      // Attack if in range
      if (unit.atkCooldown <= 0) {
        unit.atkCooldown = unit.atkRate;
        this.dealDamage(target, unit.dmg);
        if (unit.def.type === 'ranged') {
          this.spawnProjectile(unit, target.x, target.y, unit.dmg, 700, unit.owner);
        }
      }
      // Don't move while attacking
    } else {
      unit.target = null;
      // March toward enemy base along x.
      const step = unit.speed * dt;
      if (unit.owner === 'player') {
        unit.x = Math.min(unit.x + step, LANE_X_MAX);
      } else {
        unit.x = Math.max(unit.x - step, LANE_X_MIN);
      }

      // Check if reached enemy towers: deal contact damage to nearest tower in lane.
      const side = unit.owner === 'player' ? this.ai : this.player;
      const laneTower = side.towers.find((t) => t.lane === unit.lane && t.alive);
      // If no tower in this lane alive, find any alive tower (king).
      const targetTower = laneTower || side.towers.find((t) => t.alive);
      if (targetTower) {
        const d = Math.hypot(unit.x - targetTower.x, unit.y - targetTower.y);
        if (d < 52) {
          // Contact attack
          if (unit.atkCooldown <= 0) {
            unit.atkCooldown = unit.atkRate;
            this.dealDamage(targetTower, unit.dmg);
          }
        }
      }
    }
  }

  // ---------- render ----------
  render(ctx) {
    this.drawLanes(ctx);
    this.drawTowers(ctx);
    this.drawUnits(ctx);
    this.drawProjectiles(ctx);
  }

  drawLanes(ctx) {
    // Subtle lane bands
    for (let i = 0; i < 3; i++) {
      const y = LANE_Y[i];
      const grad = ctx.createLinearGradient(0, y - 110, 0, y + 110);
      grad.addColorStop(0, 'rgba(255,255,255,0)');
      grad.addColorStop(0.5, 'rgba(255,255,255,0.03)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, y - 110, W, 220);
    }
    // Center line
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, H / 2);
    ctx.lineTo(W, H / 2);
    ctx.stroke();
  }

  drawTowers(ctx) {
    for (const side of [this.player, this.ai]) {
      for (const t of side.towers) {
        if (!t.alive) continue;
        const isKing = t.type === 'king';
        const isPlayer = t.owner === 'player';
        // Tower body
        ctx.fillStyle = isPlayer ? '#3b82f6' : '#ef4444';
        ctx.beginPath();
        ctx.roundRect(t.x - t.width / 2, t.y - t.height / 2, t.width, t.height, 10);
        ctx.fill();
        ctx.strokeStyle = isPlayer ? '#60a5fa' : '#f87171';
        ctx.lineWidth = 2;
        ctx.stroke();
        // Crown on king
        if (isKing) {
          ctx.fillStyle = '#fbbf24';
          ctx.beginPath();
          ctx.moveTo(t.x, t.y - t.height / 2 - 14);
          ctx.lineTo(t.x - 10, t.y - t.height / 2 + 6);
          ctx.lineTo(t.x + 10, t.y - t.height / 2 + 6);
          ctx.closePath();
          ctx.fill();
        }
        // HP bar
        this.drawHPBar(ctx, t.x, t.y - t.height / 2 - 18, 78, t.hp / t.maxHp);
        // Label
        ctx.fillStyle = 'rgba(255,255,255,0.7)';
        ctx.font = 'bold 13px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(t.type === 'king' ? 'KING' : 'PRINCESS', t.x, t.y + t.height / 2 + 16);
      }
    }
  }

  drawHPBar(ctx, x, y, width, ratio) {
    ratio = Math.max(0, Math.min(1, ratio));
    ctx.fillStyle = '#111827';
    ctx.fillRect(x - width / 2 - 2, y - 2, width + 4, 8);
    ctx.fillStyle = ratio > 0.5 ? '#22c55e' : ratio > 0.25 ? '#eab308' : '#ef4444';
    ctx.fillRect(x - width / 2, y, width * ratio, 6);
  }

  drawUnits(ctx) {
    for (const u of this.units) {
      if (!u.alive) continue;
      const isPlayer = u.owner === 'player';
      ctx.fillStyle = isPlayer ? '#3b82f6' : '#ef4444';
      ctx.beginPath();
      ctx.arc(u.x, u.y, u.def.radius || 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.stroke();
      // small HP bar above
      this.drawHPBar(ctx, u.x, u.y - 20, 26, u.hp / u.maxHp);
      // attack indicator
      if (u.target) {
        ctx.strokeStyle = 'rgba(255,255,255,0.5)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(u.x, u.y);
        ctx.lineTo(u.target.x, u.target.y);
        ctx.stroke();
      }
    }
  }

  drawCards(side, count) {
    for (let i = 0; i < count; i++) {
      if (side.deck.length === 0) {
        side.deck = [...(side.owner === 'player' ? DEFAULT_PLAYER_DECK : DEFAULT_AI_DECK)]
          .sort(() => Math.random() - 0.5);
      }
      side.hand.push(side.deck.pop());
    }
  }

  spendElixir(side, cost) {
    side.elixir -= cost;
    this.drawCards(side, 1); // refill one card after playing
  }

  drawProjectiles(ctx) {
    ctx.fillStyle = '#fbbf24';
    for (const p of this.projectiles) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
