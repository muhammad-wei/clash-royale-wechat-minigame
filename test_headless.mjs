// Headless smoke test for the Clash Royale engine.
// Stubs a minimal DOM + RAF and drives the game loop for several seconds.

const calls = [];

import './setup_globals.mjs';
import Engine from './src/engine.js';

const engine = new Engine();
console.log('initial state:', engine.state);
engine.startMatch();
console.log('after start:', engine.state, 'player elixir', engine.world.player.elixir);

// Drive the match: spawn a player giant into lane 1 via the UI path
engine.tick(0.016); // first tick

// Simulate a drag+drop: find a knight in hand and "play" it
const world = engine.world;
const side = world.player;
console.log('initial hand:', JSON.stringify(side.hand));
console.log('initial elixir:', side.elixir);

// Pick knight (cost 3). Affordable.
const ui = engine.ui;
// find knight in hand
const hand = side.hand;
const knightIdx = hand.indexOf('knight');
console.log('knight idx:', knightIdx);

// Simulate touch start on card, move into lane 1 (center), end
// We need to compute card rect x. Replicate UI's HAND_START_X logic:
const HAND_START_X = 90, CARD_W = 110, CARD_GAP = 16, HAND_Y = 1200;
const cx = HAND_START_X + knightIdx * (CARD_W + CARD_GAP);

// touchstart
ui.onTouchStart([{ x: cx, y: HAND_Y }]);
console.log('after start drag card:', ui.dragCardId, 'hand len:', hand.length);
// touchmove into lane 1 (x ~ 375)
ui.onTouchMove([{ x: 375, y: 700 }]);
// touchend
ui.onTouchEnd([{ x: 375, y: 700 }]);
console.log('after play: elixir', side.elixir, 'units', world.units.length, 'hand', JSON.stringify(side.hand));

// Run game ticks for ~8 seconds
let t = 0;
let ended = false;
while (t < 12 && !ended) {
  engine.tick(0.016);
  t += 0.016;
  if (engine.state === 'RESULT') { ended = true; break; }
  // print state every second
  if (Math.floor(t * 60) % 60 === 0) {
    console.log(`t=${t.toFixed(1)} p.elixir=${side.elixir.toFixed(1)} units=${world.units.length} p.crowns=${side.crowns} ai.crowns=${world.ai.crowns}`);
  }
}
console.log('FINAL state:', engine.state, 'winner', engine.winner, 'reason', engine.endReason);
console.log('p.crowns', side.crowns, 'ai.crowns', world.ai.crowns, 'units left', world.units.length);
engine.stopLoop();
console.log('SMOKE TEST DONE');
process.exit(0);
