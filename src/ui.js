/**
 * ui.js
 * Menus, battle HUD and touch interaction.
 */

import { CARD_DEFS } from './cards.js';

const W = 750;
const H = 1334;
const LANE_Y = [420, 640, 860];
const LANE_HALF_HEIGHT = 100;
const HAND_Y = 1200;
const CARD_W = 110;
const CARD_H = 100;
const HAND_START_X = 90;
const CARD_GAP = 16;
const DEPLOY_MIN_X = 125;
const DEPLOY_MAX_X = 360;

export default class UI {
  constructor(engine) {
    this.engine = engine;
    this.world = engine.world;
    this.dragging = false;
    this.dragCardId = null;
    this.dragIndex = null;
    this.dragStart = { x: 0, y: 0 };
    this.dragPos = { x: 0, y: 0 };
    this.dragOriginalIndex = null;
    this.menuButtons = [];
    this.showHelp = false;
  }

  showMenu() {
    this.showHelp = false;
    this.menuButtons = [
      { label: 'Start Battle', x: W / 2, y: 700, w: 340, h: 60, action: 'start' },
      { label: 'How to Play', x: W / 2, y: 780, w: 340, h: 50, action: 'help' },
    ];
  }

  showBattleHUD() {
    this.dragging = false;
    this.dragCardId = null;
  }

  showResult() {
    this.dragging = false;
    this.dragCardId = null;
  }

  tick() {}

  cardDefForId(id) {
    return CARD_DEFS.find((card) => card.id === id);
  }

  onMenuInput(ev) {
    if (ev.type !== 'touchend' || !ev.touches?.length) return;
    const point = ev.touches[0];
    if (this.showHelp) {
      this.showHelp = false;
      return;
    }
    for (const button of this.menuButtons) {
      if (!this.ptInRect(point, button)) continue;
      if (button.action === 'start') this.engine.startMatch();
      if (button.action === 'help') this.showHelp = true;
      return;
    }
  }

  onResultInput(ev) {
    if (ev.type !== 'touchend' || !ev.touches?.length) return;
    const point = ev.touches[0];
    const button = { x: W / 2 - 150, y: 1032, w: 300, h: 56 };
    if (this.ptInRect(point, button)) this.engine.startMatch();
  }

  onTouchStart(points) {
    if (!this.world || this.dragging || !points?.length) return;
    const point = points[0];
    const hand = this.world.player.hand;
    for (let index = 0; index < hand.length; index++) {
      const centerX = HAND_START_X + index * (CARD_W + CARD_GAP);
      const rect = {
        x: centerX - CARD_W / 2,
        y: HAND_Y - CARD_H / 2,
        w: CARD_W,
        h: CARD_H,
      };
      if (!this.ptInRect(point, rect)) continue;

      this.dragging = true;
      this.dragCardId = hand[index];
      this.dragIndex = index;
      this.dragOriginalIndex = index;
      this.dragStart = { x: point.x, y: point.y };
      this.dragPos = { x: point.x, y: point.y };
      hand.splice(index, 1);
      return;
    }
  }

  onTouchMove(points) {
    if (!this.dragging || !points?.length) return;
    this.dragPos = { x: points[0].x, y: points[0].y };
  }

  onTouchEnd(points) {
    if (!this.dragging) return;
    // WeChat may deliver an empty changedTouches array on cancellation.
    const point = points?.length ? points[0] : this.dragPos;
    const lane = this.laneForY(point.y);
    const validDrop = lane !== null && point.x >= DEPLOY_MIN_X && point.x <= DEPLOY_MAX_X;
    const played = validDrop && this.tryPlayCard(lane, point.x);

    if (!played) this.returnCardToHand();

    this.dragging = false;
    this.dragCardId = null;
    this.dragIndex = null;
    this.dragOriginalIndex = null;
  }

  laneForY(y) {
    if (!Number.isFinite(y)) return null;
    let nearestLane = null;
    let nearestDistance = Infinity;
    for (let lane = 0; lane < LANE_Y.length; lane++) {
      const distance = Math.abs(y - LANE_Y[lane]);
      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearestLane = lane;
      }
    }
    return nearestDistance <= LANE_HALF_HEIGHT ? nearestLane : null;
  }

  tryPlayCard(lane, x) {
    const world = this.engine?.world;
    if (!world || this.engine.state !== 'BATTLE') return false;
    const side = world.player;
    const card = this.cardDefForId(this.dragCardId);
    if (!card || !card.unitDef || side.elixir < card.cost) return false;

    const spawned = world.spawnUnit(card.unitDef, 'player', lane, x);
    if (!spawned) return false;
    if (!world.spendElixir(side, card.cost)) {
      spawned.alive = false;
      world.units = world.units.filter((unit) => unit !== spawned);
      return false;
    }
    return true;
  }

  returnCardToHand() {
    const hand = this.world?.player?.hand;
    if (!hand || !this.dragCardId) return;
    const index = this.dragOriginalIndex;
    if (Number.isInteger(index) && index >= 0 && index <= hand.length) {
      hand.splice(index, 0, this.dragCardId);
    } else {
      hand.push(this.dragCardId);
    }
  }

  ptInRect(point, rect) {
    return point.x >= rect.x && point.x <= rect.x + rect.w
      && point.y >= rect.y && point.y <= rect.y + rect.h;
  }

  renderMenu(ctx) {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#fbbf24';
    ctx.font = 'bold 44px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('LANE STRATEGY', W / 2, 330);
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '18px sans-serif';
    ctx.fillText('Real-time tactical card battler', W / 2, 380);

    if (this.showHelp) {
      ctx.fillStyle = 'rgba(2, 6, 23, 0.94)';
      ctx.beginPath();
      ctx.roundRect(65, 470, 620, 360, 18);
      ctx.fill();
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 24px sans-serif';
      ctx.fillText('HOW TO PLAY', W / 2, 520);
      ctx.font = '18px sans-serif';
      ctx.fillText('Drag a card into one of the three lanes.', W / 2, 585);
      ctx.fillText('Deploy only on your half of the battlefield.', W / 2, 625);
      ctx.fillText('Energy regenerates over time. Manage it wisely.', W / 2, 665);
      ctx.fillText('Destroy towers to earn crowns and win.', W / 2, 705);
      ctx.fillStyle = '#fbbf24';
      ctx.font = 'bold 16px sans-serif';
      ctx.fillText('Tap anywhere to close', W / 2, 780);
      return;
    }

    for (const button of this.menuButtons) {
      this.drawButton(ctx, button.label, button.x, button.y, button.w, button.h);
    }
    ctx.fillStyle = '#94a3b8';
    ctx.font = '14px sans-serif';
    ctx.fillText('Single-player prototype', W / 2, 880);
  }

  drawButton(ctx, label, x, y, width, height) {
    ctx.fillStyle = '#3b82f6';
    ctx.beginPath();
    ctx.roundRect(x - width / 2, y - height / 2, width, height, 12);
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
    const player = world.player;
    const opponent = world.ai;

    ctx.fillStyle = '#3b82f6';
    ctx.font = 'bold 22px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`You ♔ ${player.crowns}`, 30, 40);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#ef4444';
    ctx.fillText(`AI ♔ ${opponent.crowns}`, W - 30, 40);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 24px sans-serif';
    const timeLeft = Math.max(0, this.engine.matchTimeLimit - this.engine.matchTime);
    const minutes = Math.floor(timeLeft / 60);
    const seconds = Math.floor(timeLeft % 60).toString().padStart(2, '0');
    ctx.fillText(`${minutes}:${seconds}`, W / 2, 40);
    if (this.engine.overtime) {
      ctx.fillStyle = '#ef4444';
      ctx.font = 'bold 15px sans-serif';
      ctx.fillText('SUDDEN DEATH', W / 2, 66);
    }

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
    ctx.fillStyle = player.elixir >= 10 ? '#fbbf24' : '#3b82f6';
    ctx.beginPath();
    ctx.roundRect(barX - barW / 2, barY - barH / 2, barW * (player.elixir / player.elixirMax), barH, 10);
    ctx.fill();
    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 18px sans-serif';
    ctx.fillText(`Energy ${Math.floor(player.elixir)}/10`, barX, barY + 6);

    for (let index = 0; index < player.hand.length; index++) {
      const centerX = HAND_START_X + index * (CARD_W + CARD_GAP);
      const card = this.cardDefForId(player.hand[index]);
      this.drawCard(ctx, centerX, HAND_Y, card, !!card && player.elixir >= card.cost, false);
    }

    if (this.dragging && this.dragCardId) {
      const card = this.cardDefForId(this.dragCardId);
      const lane = this.laneForY(this.dragPos.y);
      const canDrop = lane !== null && this.dragPos.x >= DEPLOY_MIN_X
        && this.dragPos.x <= DEPLOY_MAX_X && player.elixir >= (card?.cost ?? Infinity);
      if (lane !== null) {
        ctx.fillStyle = canDrop ? 'rgba(34,197,94,0.12)' : 'rgba(239,68,68,0.12)';
        ctx.fillRect(DEPLOY_MIN_X, LANE_Y[lane] - LANE_HALF_HEIGHT, DEPLOY_MAX_X - DEPLOY_MIN_X, LANE_HALF_HEIGHT * 2);
        ctx.strokeStyle = canDrop ? '#22c55e' : '#ef4444';
        ctx.lineWidth = 3;
        ctx.strokeRect(DEPLOY_MIN_X, LANE_Y[lane] - LANE_HALF_HEIGHT, DEPLOY_MAX_X - DEPLOY_MIN_X, LANE_HALF_HEIGHT * 2);
      }
      this.drawCard(ctx, this.dragPos.x, this.dragPos.y, card, canDrop, true);
    }
  }

  drawCard(ctx, x, y, card, affordable, dragged) {
    const halfW = CARD_W / 2;
    const halfH = CARD_H / 2;
    ctx.save();
    ctx.translate(x, y);
    if (dragged) {
      ctx.scale(1.12, 1.12);
      ctx.shadowColor = 'rgba(0,0,0,0.4)';
      ctx.shadowBlur = 12;
      ctx.shadowOffsetY = 6;
    }
    ctx.fillStyle = affordable ? '#ffffff' : '#94a3b8';
    ctx.beginPath();
    ctx.roundRect(-halfW, -halfH, CARD_W, CARD_H, 10);
    ctx.fill();
    ctx.strokeStyle = affordable ? '#3b82f6' : '#64748b';
    ctx.lineWidth = dragged ? 3 : 2;
    ctx.stroke();
    if (card) {
      ctx.fillStyle = affordable ? '#1e293b' : '#ef4444';
      ctx.beginPath();
      ctx.arc(-halfW + 16, -halfH + 16, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(card.cost), -halfW + 16, -halfH + 16);
      ctx.fillStyle = affordable ? '#0f172a' : '#475569';
      ctx.font = 'bold 13px sans-serif';
      ctx.fillText(card.name, 0, -6);
      ctx.fillStyle = card.type === 'building' ? '#f59e0b' : '#22c55e';
      ctx.beginPath();
      ctx.arc(0, 16, 6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  renderResult(ctx) {
    const { engine } = this;
    ctx.fillStyle = 'rgba(0,0,0,0.68)';
    ctx.fillRect(0, 0, W, H);
    const isDraw = engine.winner === 'tie';
    const isVictory = engine.winner === 'player';
    ctx.fillStyle = isDraw ? '#fbbf24' : isVictory ? '#22c55e' : '#ef4444';
    ctx.font = 'bold 44px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(isDraw ? 'DRAW' : isVictory ? 'VICTORY' : 'DEFEAT', W / 2, 420);
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '20px sans-serif';
    ctx.fillText(`You ${engine.world.player.crowns}  -  ${engine.world.ai.crowns} AI`, W / 2, 470);
    ctx.fillText(engine.endReason, W / 2, 500);
    this.drawButton(ctx, 'Replay', W / 2, 1060, 300, 56);
  }
}
