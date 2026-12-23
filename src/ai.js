/**
 * ai.js
 * Rule-based opponent AI. Plays affordable cards into lanes, targeting the
 * weakest / most threatened enemy princess tower, then the king.
 */

import { DEFAULT_AI_DECK, CARD_DEFS } from './cards.js';

const THINK_INTERVAL = 1.1; // seconds between AI decisions

export default class AI {
  constructor(world, engine) {
    this.world = world;
    this.engine = engine;
    this.timer = 0;

    // AI "deck" - shuffled draw pile + hand (hand holds card id strings)
    this.deck = [...DEFAULT_AI_DECK].sort(() => Math.random() - 0.5);
    this.hand = [];
    this.drawToFill();
  }

  drawToFill() {
    while (this.hand.length < 4 && this.deck.length > 0) {
      this.hand.push(this.deck.pop());
    }
    if (this.deck.length === 0) {
      this.deck = [...DEFAULT_AI_DECK].sort(() => Math.random() - 0.5);
    }
  }

  cardDef(id) {
    return CARD_DEFS.find((c) => c.id === id);
  }

  tick(dt) {
    this.timer += dt;
    if (this.timer < THINK_INTERVAL) return;
    this.timer = 0;

    const side = this.world.ai;

    // Elixir regen is handled in World.tick; here we only spend.
    if (side.elixir >= 10) {
      // Force spend when capped: play cheapest affordable unit
      this.tryPlay();
      return;
    }

    if (Math.random() < 0.75) this.tryPlay();
  }

  tryPlay() {
    const side = this.world.ai;
    const affordable = this.hand.filter((id) => {
      const d = this.cardDef(id);
      return d && d.cost <= side.elixir && !!d.unitDef;
    });
    if (affordable.length === 0) return;

    // Score each (card, lane) combo.
    let best = null;
    for (const id of affordable) {
      for (let lane = 0; lane < 3; lane++) {
        const score = this.scorePlay(id, lane, side);
        if (!best || score > best.score) {
          best = { id, lane, score };
        }
      }
    }

    if (best && best.score > 0) this.playCard(best.id, best.lane);
  }

  scorePlay(id, lane, side) {
    const def = this.cardDef(id);
    let score = 0;
    const enemyTower = this.world.player.towers.find((t) => t.lane === lane && t.alive);
    const anyKing = this.world.player.towers.find((t) => t.type === 'king' && t.alive);

    if (enemyTower) {
      const hpRatio = enemyTower.hp / enemyTower.maxHp;
      score += (1 - hpRatio) * 60; // weaker tower = more attractive
      if (enemyTower.type === 'princess') score += 15;
    }
    if (!enemyTower && anyKing) score += 10;

    // Avoid lanes crowded with enemy units.
    const enemyUnitsInLane = this.world.units.filter(
      (u) => u.owner === 'player' && u.alive && u.lane === lane
    ).length;
    score -= enemyUnitsInLane * 12;

    // Prefer cheaper cards to cycle.
    score += (6 - def.cost) * 2;

    score += Math.random() * 8 - 4;
    return score;
  }

  playCard(id, lane) {
    const def = this.cardDef(id);
    if (!def || !def.unitDef) return;
    const side = this.world.ai;
    if (side.elixir < def.cost) return;

    side.elixir -= def.cost;

    // Remove one copy from hand (by id string)
    const idx = this.hand.indexOf(id);
    if (idx >= 0) this.hand.splice(idx, 1);
    this.drawToFill();

    // Spawn unit at AI's back edge of lane
    this.world.spawnUnit(def.unitDef, 'ai', lane);
  }
}

// Elixir regen for any side (called from World.tick)
export function regenElixir(side, dt) {
  const rate = 1.0; // elixir per second, capped at 10
  side.elixir = Math.min(10, Math.max(0, side.elixir + rate * dt));
}
