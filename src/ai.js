/**
 * ai.js
 * Lightweight rule-based opponent with an independent deck and hand.
 */

import { DEFAULT_AI_DECK, CARD_DEFS } from './cards.js';

const THINK_INTERVAL = 1.1;

function shuffled(items) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export default class AI {
  constructor(world, engine) {
    this.world = world;
    this.engine = engine;
    this.timer = 0;
    this.deck = shuffled(DEFAULT_AI_DECK);
    this.hand = [];
    this.drawToFill();
  }

  drawOne() {
    if (this.deck.length === 0) this.deck = shuffled(DEFAULT_AI_DECK);
    return this.deck.pop();
  }

  drawToFill() {
    while (this.hand.length < 4) this.hand.push(this.drawOne());
  }

  cardDef(id) {
    return CARD_DEFS.find((card) => card.id === id);
  }

  tick(dt) {
    if (this.engine.state !== 'BATTLE') return;
    this.timer += dt;
    if (this.timer < THINK_INTERVAL) return;
    this.timer %= THINK_INTERVAL;

    if (this.world.ai.elixir >= 10 || Math.random() < 0.75) {
      this.tryPlay();
    }
  }

  tryPlay() {
    const side = this.world.ai;
    const affordable = this.hand
      .map((id) => ({ id, def: this.cardDef(id) }))
      .filter(({ def }) => def && def.unitDef && def.cost <= side.elixir);
    if (!affordable.length) return false;

    let best = null;
    for (const { id, def } of affordable) {
      for (let lane = 0; lane < 3; lane++) {
        const score = this.scorePlay(def, lane);
        if (!best || score > best.score) best = { id, def, lane, score };
      }
    }
    return best ? this.playCard(best.id, best.def, best.lane) : false;
  }

  scorePlay(def, lane) {
    const tower = this.world.player.towers.find((item) => item.lane === lane && item.alive);
    const damagedRatio = tower ? 1 - tower.hp / tower.maxHp : 0.4;
    const playerPressure = this.world.units.filter(
      (unit) => unit.alive && unit.owner === 'player' && unit.lane === lane
    ).length;
    const aiSupport = this.world.units.filter(
      (unit) => unit.alive && unit.owner === 'ai' && unit.lane === lane
    ).length;
    const defenseValue = def.type === 'building' ? playerPressure * 9 : 0;
    return 20 + damagedRatio * 25 + defenseValue + aiSupport * 3
      - playerPressure * 12 - def.cost * 1.5 + Math.random() * 3;
  }

  playCard(id, def, lane) {
    const side = this.world.ai;
    if (!def || !def.unitDef || side.elixir < def.cost) return false;

    const spawned = this.world.spawnUnit(def.unitDef, 'ai', lane);
    if (!spawned) return false;

    side.elixir = Math.max(0, side.elixir - def.cost);
    const handIndex = this.hand.indexOf(id);
    if (handIndex >= 0) this.hand.splice(handIndex, 1);
    this.drawToFill();
    return true;
  }
}

export function regenElixir(side, dt) {
  if (!side || !Number.isFinite(dt) || dt <= 0) return;
  side.elixir = Math.min(side.elixirMax ?? 10, Math.max(0, side.elixir + dt));
}
