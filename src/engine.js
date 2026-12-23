/**
 * engine.js
 * Fixed-step match loop, state lifecycle and input orchestration.
 */

import adapter from './adapter.js';
import World from './world.js';
import AI from './ai.js';
import UI from './ui.js';

const W = 750;
const H = 1334;
const FIXED_DT = 1 / 60;
const MATCH_BASE_SECONDS = 120;
const OVERTIME_SECONDS = 60;
const MAX_FRAME_DELTA = 0.1;
const MAX_SUBSTEPS = 5;

export default class Engine {
  constructor() {
    this.adapter = adapter;
    this.ctx = adapter.ctx;
    this.canvas = adapter.canvas;
    this.state = 'MENU';
    this.running = false;
    this.rafId = null;
    this.lastTime = 0;
    this.accumulator = 0;
    this.world = null;
    this.ai = null;
    this.ui = null;
    this.matchTime = 0;
    this.matchTimeLimit = MATCH_BASE_SECONDS;
    this.overtime = false;
    this.winner = null;
    this.endReason = '';
    this.touches = [];

    adapter.onInput((event) => this.onInput(event));
    this.resetToMenu();
  }

  resetToMenu() {
    this.state = 'MENU';
    this.ui = new UI(this);
    this.ui.showMenu();
    if (!this.running) this.startLoop();
  }

  startMatch() {
    this.world = new World(this);
    this.ai = new AI(this.world, this);
    this.matchTime = 0;
    this.matchTimeLimit = MATCH_BASE_SECONDS;
    this.overtime = false;
    this.winner = null;
    this.endReason = '';
    this.state = 'BATTLE';
    this.ui = new UI(this);
    this.ui.showBattleHUD();
    this.accumulator = 0;
    this.lastTime = adapter.now();
    if (!this.running) this.startLoop();
  }

  endMatch(winner, reason) {
    if (this.state !== 'BATTLE') return;
    this.state = 'RESULT';
    this.winner = winner;
    this.endReason = reason;
    this.ui.showResult();
  }

  startLoop() {
    if (this.running) return;
    this.running = true;
    this.lastTime = adapter.now();
    this.accumulator = 0;

    const loop = (now) => {
      if (!this.running) return;
      const nowMs = typeof now === 'number' ? now : adapter.now();
      const rawDelta = Math.max(0, (nowMs - this.lastTime) / 1000);
      this.lastTime = nowMs;
      this.accumulator += Math.min(rawDelta, MAX_FRAME_DELTA);

      let steps = 0;
      while (this.accumulator >= FIXED_DT && steps < MAX_SUBSTEPS) {
        this.tick(FIXED_DT);
        this.accumulator -= FIXED_DT;
        steps++;
      }

      // Discard excess catch-up after a background pause instead of carrying
      // an ever-growing backlog into subsequent frames.
      if (steps === MAX_SUBSTEPS && this.accumulator >= FIXED_DT) {
        this.accumulator = 0;
      }

      this.render();
      this.rafId = adapter.requestAnimationFrame(loop);
    };

    this.rafId = adapter.requestAnimationFrame(loop);
  }

  stopLoop() {
    this.running = false;
    if (this.rafId !== null) {
      adapter.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  tick(dt) {
    if (this.state === 'BATTLE') {
      this.world.tick(dt);
      if (this.state !== 'BATTLE') return;
      this.ai.tick(dt);
      this.ui.tick(dt);
      this.matchTime += dt;

      if (!this.overtime && this.matchTime >= MATCH_BASE_SECONDS) {
        if (this.world.player.crowns !== this.world.ai.crowns) {
          this.endMatch(
            this.world.player.crowns > this.world.ai.crowns ? 'player' : 'ai',
            'time'
          );
          return;
        }

        this.overtime = true;
        this.matchTimeLimit = MATCH_BASE_SECONDS + OVERTIME_SECONDS;
      }

      if (this.overtime && this.matchTime >= this.matchTimeLimit) {
        const playerCrowns = this.world.player.crowns;
        const aiCrowns = this.world.ai.crowns;
        const winner = playerCrowns === aiCrowns
          ? 'tie'
          : playerCrowns > aiCrowns ? 'player' : 'ai';
        this.endMatch(winner, 'draw-timeout');
      }
    } else if (this.state === 'RESULT') {
      this.ui.tick(dt);
    }
  }

  render() {
    const { ctx } = this;
    this.adapter.clear();

    const gradient = ctx.createLinearGradient(0, 0, 0, H);
    gradient.addColorStop(0, '#0b1626');
    gradient.addColorStop(1, '#121f33');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, W, H);

    if (this.state === 'MENU') {
      this.ui.renderMenu(ctx);
    } else if (this.state === 'BATTLE') {
      this.world.render(ctx);
      this.ui.renderBattleHUD(ctx);
    } else if (this.state === 'RESULT') {
      this.world.render(ctx);
      this.ui.renderBattleHUD(ctx);
      this.ui.renderResult(ctx);
    }
  }

  onInput(event) {
    if (this.state === 'MENU') {
      this.ui.onMenuInput(event);
      return;
    }
    if (this.state === 'RESULT') {
      this.ui.onResultInput(event);
      return;
    }
    if (this.state !== 'BATTLE') return;

    this.touches = event.touches || [];
    if (event.type === 'touchstart') {
      this.ui.onTouchStart(this.touches);
    } else if (event.type === 'touchmove') {
      this.ui.onTouchMove(this.touches);
    } else if (event.type === 'touchend') {
      this.ui.onTouchEnd(this.touches);
      this.touches = [];
    }
  }

  isPlayerTurn() {
    return this.state === 'BATTLE';
  }
}
