/**
 * engine.js
 * Game loop, state machine, and top-level orchestration.
 *
 * States:
 *   MENU      -> tap to enter deck select
 *   DECK      -> preview/confirm 8-card deck (fixed default deck here)
 *   BATTLE    -> real-time lane combat (main gameplay)
 *   RESULT    -> victory/defeat screen with replay
 */

import adapter from './adapter.js';
import World from './world.js';
import AI from './ai.js';
import UI from './ui.js';

const W = 750;
const H = 1334;
const FIXED_DT = 1 / 60;

const MATCH_BASE_SECONDS = 120;   // 2:00 base
const OVERTIME_SECONDS = 60;      // 1:00 overtime if tied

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

    // Subsystems
    this.world = null;
    this.ai = null;
    this.ui = null;

    // Match data
    this.matchTime = 0;
    this.matchTimeLimit = MATCH_BASE_SECONDS;
    this.overtime = false;
    this.winner = null; // 'player' | 'ai' | 'tie'
    this.endReason = '';

    // Input state
    this.touches = [];

    // Bind input
    adapter.onInput((ev) => this.onInput(ev));

    // Boot
    this.resetToMenu();
  }

  // ---------- lifecycle ----------
  resetToMenu() {
    this.state = 'MENU';
    this.ui = new UI(this);
    this.ui.showMenu();
    if (!this.running) this.startLoop();
  }

  startMatch() {
    // Build world + players + AI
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
    if (!this.running) this.startLoop();
  }

  endMatch(winner, reason) {
    if (this.state === 'RESULT') return;
    this.state = 'RESULT';
    this.winner = winner;
    this.endReason = reason;
    this.ui.showResult();
  }

  startLoop() {
    this.running = true;
    this.lastTime = adapter.now();
    this.accumulator = 0;
    const loop = (now) => {
      if (!this.running) return;
      const nowMs = typeof now === 'number' ? now : adapter.now();
      const frameTime = (nowMs - this.lastTime) / 1000;
      this.lastTime = nowMs;
      this.accumulator += frameTime;

      // Fixed-step logic updates (cap spiral of death)
      const maxSubsteps = 5;
      let steps = 0;
      while (this.accumulator >= FIXED_DT && steps < maxSubsteps) {
        this.tick(FIXED_DT);
        this.accumulator -= FIXED_DT;
        steps++;
      }

      this.render();
      this.rafId = adapter.requestAnimationFrame(loop);
    };
    this.rafId = adapter.requestAnimationFrame(loop);
  }

  stopLoop() {
    this.running = false;
    if (this.rafId != null) {
      adapter.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  // ---------- core tick ----------
  tick(dt) {
    if (this.state === 'BATTLE') {
      this.world.tick(dt);
      this.ai.tick(dt);
      this.ui.tick(dt);

      this.matchTime += dt;
      if (this.matchTime >= this.matchTimeLimit && !this.overtime) {
        if (!this.overtime && this.world.player.crowns !== this.world.ai.crowns) {
          // Decided before overtime
          this.endMatch(this.world.player.crowns > this.world.ai.crowns ? 'player' : 'ai', 'time');
        } else {
          this.overtime = true;
          this.matchTimeLimit = MATCH_BASE_SECONDS + OVERTIME_SECONDS;
          // Sudden death: next crown wins
        }
      }
      if (this.overtime) {
        // Sudden death ends when someone scores
      }
    } else if (this.state === 'RESULT') {
      this.ui.tick(dt);
    }
  }

  render() {
    const { ctx } = this;
    adapter.clear();

    // Background gradient
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#0b1626');
    grad.addColorStop(1, '#121f33');
    ctx.fillStyle = grad;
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

  // ---------- input ----------
  onInput(ev) {
    if (this.state === 'MENU') {
      this.ui.onMenuInput(ev);
      return;
    }
    if (this.state === 'RESULT') {
      this.ui.onResultInput(ev);
      return;
    }
    // BATTLE
    this.touches = ev.touches;
    if (ev.type === 'touchstart') {
      this.ui.onTouchStart(ev.touches);
    } else if (ev.type === 'touchmove') {
      this.ui.onTouchMove(ev.touches);
    } else if (ev.type === 'touchend') {
      this.ui.onTouchEnd(ev.touches);
      this.touches = [];
    }
  }

  // ---------- helpers ----------
  isPlayerTurn() { return this.state === 'BATTLE'; }
}
