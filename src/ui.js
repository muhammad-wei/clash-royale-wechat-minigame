/**
 * ui.js
 * HUD, menus, and touch input for the battle.
 *
 * Layout (750 x 1334):
 *   - Top: crowns | timer | crowns
 *   - Middle: battlefield (world renders)
 *   - Bottom: elixir bar + 4-card hand (drag to lane to play)
 */

import { CARD_DEFS } from './cards.js';

const W = 750;
const H = 1334;

const LANE_Y = [420, 640, 860];
const HAND_Y = 1200;
const CARD_W = 110;
const CARD_H = 100;
const HAND_START_X = 90;
const CARD_GAP = 16;

export default class UI {
  constructor(engine) {
    this.engine = engine;
    this.world = engine.world;

    // Dragged card state
    this.dragging = false;
    this.dragCardId = null;        // card id string being dragged
    this.dragIndex = null;         // index in hand
    this.dragStart = { x: 0, y: 0 };
    this.dragPos = { x: 0, y: 0 };
    this.dragOriginalIndex = null;

    // Menu buttons
    this.menuButtons = [];
  }

  // ================= lifecycle =================
  showMenu() {
    this.menuButtons = [
      { label: 'Start Battle', x: W / 2, y: 700, w: 340, h: 60, action: 'start' },
      { label: 'How to Play', x: W / 2, y: 780, w: 340, h: 50, action: 'help' },
    ];
  }

  showBattleHUD() {
    this.dragging = false;
  }

  showResult() {
    this.dragging = false;
  }

  tick(dt) {
    // no per-frame UI animation needed
  }

  // ================= card def lookup =================
  cardDefForId(id) {
    return CARD_DEFS.find((c) => c.id === id);
  }

  // ================= input =================
  onMenuInput(ev) {
    const pts = ev.touches;
    if (ev.type !== 'touchend' || pts.length === 0) return;
    const p = pts[0];
    for (const b of this.menuButtons) {
      if (this.ptInRect(p, b)) {
        if (b.action === 'start') this.engine.startMatch();
      }
    }
  }

  onResultInput(ev) {
    const pts = ev.touches;
    if (ev.type !== 'touchend' || pts.length === 0) return;
    const p = pts[0];
    // replay button approx
    const bx = W / 2, by = 1060, bw = 300, bh = 56;
    if (p.x >= bx - bw / 2 && p.x <= bx + bw / 2 && p.y >= by - bh / 2 && p.y <= by + bh / 2) {
      this.engine.startMatch();
    }
  }

  onTouchStart(pts) {
    if (!this.world) return;
    const p = pts[0];
    // Check if starting on a card in hand
    const side = this.world.player;
    const hand = side.hand;
    for (let i = 0; i < hand.length; i++) {
      const cx = HAND_START_X + i * (CARD_W + CARD_GAP);
      const rect = { x: cx - CARD_W / 2, y: HAND_Y - CARD_H / 2, w: CARD_W, h: CARD_H };
      if (this.ptInRect(p, rect)) {
        this.dragging = true;
        this.dragCardId = hand[i];
        this.dragIndex = i;
        this.dragOriginalIndex = i;
        this.dragStart = { x: p.x, y: p.y };
        this.dragPos = { x: cx, y: HAND_Y };
        // Remove from hand so it doesn't render in place while dragging
        hand.splice(i, 1);
        return;
      }
    }
  }

  onTouchMove(pts) {
    if (!this.dragging || pts.length === 0) return;
    const p = pts[0];
    this.dragPos = { x: p.x, y: p.y };
  }

  onTouchEnd(pts) {
    if (!this.dragging) return;
    const p = pts[0];
    const side = this.world.player;

    // Determine which lane was targeted (based on x position over battlefield)
    const lane = this.laneForX(p.x);
    const played = this.tryPlayCard(lane);

    if (!played) {
      // Return card to hand at original index (or nearest open slot)
      this.returnCardToHand();
    }

    this.dragging = false;
    this.dragCardId = null;
    this.dragIndex = null;
  }

  laneForX(x) {
    // 3 lanes across width; map x to lane 0..2
    if (x < 250) return 0;
    if (x < 500) return 1;
    return 2;
  }

  tryPlayCard(lane) {
    const { engine } = this;
    if (!engine || !engine.world) return false;
    const world = engine.world;
    const side = world.player;
    const def = this.cardDefForId(this.dragCardId);
    if (!def) return false;
    if (side.elixir < def.cost) return false; // not enough elixir

    world.spendElixir(side, def.cost);
    world.spawnUnit(def.unitDef, 'player', lane);
    return true;
  }

  returnCardToHand() {
    const side = this.world.player;
    // Put back at original index if slot free, else push
    const idx = this.dragOriginalIndex;
    if (idx >= 0 && idx <= side.hand.length && !(idx < side.hand.length && side.hand[idx] === this.dragCardId)) {
      // slot was vacated; put back there
      side.hand.splice(idx, 0, this.dragCardId);
    } else {
      side.hand.push(this.dragCardId);
    }
  }

  ptInRect(p, r) {
    return p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
  }

  // ================= render =================
  renderMenu(ctx) {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.fillRect(0, 0, W, H);

    ctx.fillStyle = '#fbbf24';
    ctx.font = 'bold 44px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('CLASH ROYALE MINI', W / 2, 330);

    ctx.fillStyle = '#e2e8f0';
    ctx.font = '18px sans-serif';
    ctx.fillText('WeChat Mini-game  (SDD)', W / 2, 380);

    for (const b of this.menuButtons) {
      this.drawButton(ctx, b.label, b.x, b.y, b.w, b.h);
    }

    ctx.fillStyle = '#94a3b8';
    ctx.font = '14px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Tap to start', W / 2, 880);
  }

  drawButton(ctx, label, x, y, w, h) {
    ctx.fillStyle = '#3b82f6';
    ctx.beginPath();
    ctx.roundRect(x - w / 2, y - h / 2, w, h, 12);
    ctx.fill();
    ctx.strokeStyle = '#60a5fa';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 18px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(label, x, y + 6);
  }

  renderBattleHUD(ctx) {
    const world = this.engine.world;
    const p = world.player;
    const a = world.ai;

    // ---- Top bar: crowns + timer ----
    // Player crowns (left)
    ctx.fillStyle = '#3b82f6';
    ctx.font = 'bold 22px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`You ♔ ${p.crowns}`, 30, 40);

    // AI crowns (right)
    ctx.textAlign = 'right';
    ctx.fillStyle = '#ef4444';
    ctx.fillText(`AI ♔ ${a.crowns}`, W - 30, 40);

    // Timer (center)
    ctx.textAlign = 'center';
    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 24px sans-serif';
    const timeLeft = Math.max(0, this.engine.matchTimeLimit - this.engine.matchTime);
    const m = Math.floor(timeLeft / 60);
    const s = Math.floor(timeLeft % 60).toString().padStart(2, '0');
    ctx.fillText(`${m}:${s}`, W / 2, 40);
    if (this.engine.overtime) {
      ctx.fillStyle = '#ef4444';
      ctx.font = 'bold 15px sans-serif';
      ctx.fillText('SUDDEN DEATH', W / 2, 66);
    }

    // ---- Bottom: elixir bar ----
    const barX = W / 2;
    const barY = 1110;
    const barW = 340;
    const barH = 24;
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.roundRect(barX - barW / 2, barY - barH / 2, barW, barH, 12);
    ctx.fill();
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 2;
    ctx.stroke();

    const fill = p.elixir / p.elixirMax;
    ctx.fillStyle = p.elixir >= 10 ? '#fbbf24' : '#3b82f6';
    ctx.beginPath();
    ctx.roundRect(barX - barW / 2, barY - barH / 2, barW * fill, barH, 10);
    ctx.fill();

    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 18px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`Elixir ${Math.floor(p.elixir)}/10`, barX, barY + 6);

    // Elixir number big when full
    if (p.elixir >= 10) {
      ctx.fillStyle = '#fbbf24';
      ctx.font = 'bold 26px sans-serif';
      ctx.fillText('MAX', barX, barY - 34);
    }

    // ---- Hand of cards ----
    const hand = p.hand;
    for (let i = 0; i < hand.length; i++) {
      const cx = HAND_START_X + i * (CARD_W + CARD_GAP);
      const def = this.cardDefForId(hand[i]);
      const affordable = p.elixir >= (def ? def.cost : 99);
      this.drawCard(ctx, cx, HAND_Y, def, affordable, i === this.dragIndex && this.dragging);
    }

    // Dragged card (drawn on top, follows finger)
    if (this.dragging && this.dragCardId) {
      const def = this.cardDefForId(this.dragCardId);
      const affordable = p.elixir >= (def ? def.cost : 99);
      this.drawCard(ctx, this.dragPos.x, this.dragPos.y, def, affordable, true);
      // lane hint
      const lane = this.laneForX(this.dragPos.x);
      const laneY = LANE_Y[lane];
      ctx.strokeStyle = affordable ? '#22c55e' : '#ef4444';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(this.dragPos.x, this.dragPos.y + 52);
      ctx.lineTo(this.dragPos.x, laneY - 60);
      ctx.stroke();
    }

    // Not enough elixir tint on unaffordable cards is handled by drawCard color.
  }

  drawCard(ctx, x, y, def, affordable, dragged) {
    const hw = CARD_W / 2;
    const hh = CARD_H / 2;
    ctx.save();
    ctx.translate(x, y);
    if (dragged) {
      ctx.scale(1.12, 1.12);
      ctx.shadowColor = 'rgba(0,0,0,0.4)';
      ctx.shadowBlur = 12;
      ctx.shadowOffsetY = 6;
    }

    // Card bg
    ctx.fillStyle = affordable ? '#ffffff' : '#94a3b8';
    ctx.beginPath();
    ctx.roundRect(-hw, -hh, CARD_W, CARD_H, 10);
    ctx.fill();
    ctx.strokeStyle = affordable ? '#3b82f6' : '#64748b';
    ctx.lineWidth = dragged ? 3 : 2;
    ctx.stroke();

    if (!def) {
      ctx.restore();
      return;
    }

    // Cost badge (top-left)
    ctx.fillStyle = affordable ? '#1e293b' : '#ef4444';
    ctx.beginPath();
    ctx.arc(-hw + 16, -hh + 16, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(def.cost, -hw + 16, -hh + 16);

    // Name
    ctx.fillStyle = affordable ? '#0f172a' : '#cbd5e1';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(def.name, 0, -6);

    // Type dot
    ctx.fillStyle = def.type === 'unit' ? '#22c55e' : '#f59e0b';
    ctx.beginPath();
    ctx.arc(0, 16, 6, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  renderResult(ctx) {
    const { engine } = this;
    const w = engine.winner;

    // Overlay
    ctx.fillStyle = 'rgba(0,0,0,0.65)';
    ctx.fillRect(0, 0, W, H);

    const isVictory = w === 'player';
    ctx.fillStyle = isVictory ? '#22c55e' : '#ef4444';
    ctx.font = 'bold 44px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(isVictory ? 'VICTORY' : 'DEFEAT', W / 2, 420);

    ctx.fillStyle = '#e2e8f0';
    ctx.font = '20px sans-serif';
    ctx.fillText(`You ${engine.world.player.crowns}  -  ${engine.world.ai.crowns} AI`, W / 2, 470);
    ctx.fillText(engine.endReason, W / 2, 500);

    // Replay button
    this.drawButton(ctx, 'Replay', W / 2, 1060, 300, 56);
  }
}
