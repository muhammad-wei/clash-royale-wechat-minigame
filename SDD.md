# Clash Royale-style WeChat Mini-game — Software Design Document (SDD)

## 1. Overview

| Item | Value |
|------|-------|
| Product | Clash Royale Mini — real-time lane card battler |
| Platform | WeChat Mini-game (SDD) + browser prototype |
| Tech stack | Vanilla JS, HTML5 Canvas API (WeChat `wx.createCanvas` compatible) |
| Render resolution | 750 × 1334 (WeChat rpx design width 750) |
| Players | 1 human (bottom) vs 1 AI (top) |
| Match length | 3 minutes (2:00 base + 1:00 overtime if tied) |
| Win condition | Destroy enemy King tower, or more crowns when time expires |

## 2. Core gameplay (Clash Royale-inspired)

- **Lanes**: 3 horizontal lanes. Units march from their side toward the opponent's side within a lane.
- **Elixir**: Starts at 3, regenerates to a max of 10 over time. Each card has an elixir cost.
- **Deck**: 8 cards chosen before battle; 4 drawn in hand, refill after playing.
- **Towers per side**: 1 King tower (center, high HP) + 2 Princess towers (left/right). A Princess tower is "active" until destroyed; units can only target the enemy King tower once the two Princess towers on that side are gone (simplified: units always target the nearest enemy building/tower in lane, falling back to King tower).
- **Combat**: Units deal damage to the first enemy unit/building in range within their lane. Ranged units shoot projectiles; melee units deal contact damage.
- **Crowns**: 1 crown per enemy tower destroyed (Princess = 1, King = 1). Max 3 crowns ends the match instantly.
- **AI**: Simple rule-based AI that plays the highest-value affordable card into a lane targeting the weakest enemy tower.

## 3. Architecture

```
index.html            # Browser test harness (canvas fallback)
app.js                # WeChat Mini-game entry (shims wx, boots engine)
game.json             # WeChat page config
project.config.json   # WeChat project config
src/
  engine.js           # Game loop, state machine, input, timing
  world.js            # Board, lanes, towers, projectiles, spatial queries
  units.js            # Unit definitions, spawning, movement, combat
  cards.js            # Card catalog (cost, stats, rarity)
  ai.js               # Opponent AI
  ui.js               # HUD: elixir, hand, crowns, timer, end screen
  adapter.js          # WeChat <-> browser adapter (canvas, input, assets)
```

### 3.1 Adapter (`src/adapter.js`)
WeChat Mini-games expose `wx.createCanvas()` and a 2D context whose API is a subset of HTML5 Canvas 2D. The adapter:
- Returns a canvas/context in both environments.
- Normalizes touch events (`wx.onTouchStart` / mouse/touch).
- Provides `loadImage(url)` returning an `Image`/`CanvasImage` fallback (colored rect if asset missing).
- Provides `requestAnimationFrame` and `setTimeout`.

### 3.2 Engine (`src/engine.js`)
- Fixed timestep: 60 FPS logic, delta-time rendering.
- State machine: `MENU` → `DECK` → `BATTLE` → `RESULT`.
- Owns the `World`, two `Player`s, the `AI`, and `UI`.
- `tick(dt)` updates world, AI, UI; `render(ctx)` draws everything.

### 3.3 World (`src/world.js`)
- 3 lanes with y-centers; each lane has an x-range.
- Towers: owner, lane, x position, HP, type (king/princess).
- Entities array (units + projectiles), spatial partition per lane.
- `spawnUnit(def, owner, lane)` → places unit at owner's back edge of lane.
- `applyDamage(target, amount, source)` → handles HP, death, tower destruction → crowns.

### 3.4 Units (`src/units.js`)
Unit stats template: `{name, cost, hp, dmg, atkRate, range, speed, type('melee'|'ranged'), targetPriority}`.
- Movement: move toward enemy side along lane x; stop when an enemy target is in range.
- Combat: cooldown-based attacks; ranged units spawn projectiles.
- Death: remove from world; if it was a tower, award crown.

### 3.5 Cards (`src/cards.js`)
Catalog with cost and unit/template reference. Example cards (elixir cost → stats):
- Archer (3, ranged, low HP)
- Knight (3, melee, tank)
- Giant (5, building-target tank, slow)
- Musketeer (4, ranged, long range)
- Cannon (3, building, defensive)
- Fireball (3, spell, AoE damage)

## 4. Data model

### Card
```
{ id, name, cost, rarity, type('unit'|'spell'|'building'), unitDef }
```

### Player
```
{ elixir, elixirMax=10, elixirRate, hand=[4 cards], deck=[8], crowns=0,
  towers=[king, princessL, princessR], elixirBarFill }
```

### Unit (instance)
```
{ id, owner, lane, x, y, hp, maxHp, dmg, range, speed, atkCooldown, atkRate,
  target, alive, spawnedAt }
```

## 5. UI layout (750 × 1334)

- Top bar: player crowns (left), timer (center), AI crowns (right).
- Mid: battlefield (canvas) with 3 lanes + towers at both ends.
- Bottom: elixir bar (center-left), hand of 4 cards (center-right) with cost badges and cooldown overlays.
- End screen: victory/defeat, crowns, replay button.

## 6. AI behaviour (rule-based)

Every ~1.2s:
1. Compute affordable cards (`cost <= elixir`).
2. Pick the card whose target lane's enemy tower has the lowest HP / highest kill potential.
3. Play into a lane with a friendly unit advantage or empty enemy lane.
4. If no good move, wait / cycle.

Difficulty scales by elixir regeneration rate and card costs.

## 7. Controls

- Drag a card from hand onto a lane → spawn unit if enough elixir.
- Tap a card → shows cost/preview; drag to confirm placement.
- Visual feedback: highlight valid lane, show "not enough elixir" tint.

## 8. Assets (placeholder)

No external art required. Everything is drawn with Canvas 2D primitives:
- Towers: colored rectangles with HP bars.
- Units: colored circles/rects (player = blue, AI = red).
- Projectiles: small dots.
- Lanes: subtle horizontal bands.
- UI: rounded rects, text, gradients.

Replace `assets/*.png` later with real sprite art.

## 9. Build & run

- Browser: open `index.html` directly.
- WeChat DevTools: import this folder as a WeChat Mini-game project (`project.config.json`), preview in the simulator.

## 10. Future work

- Real-time PvP via WeChat cloud / sockets.
- Card collection & deck editor.
- Replays, rankings, sound effects, particle explosions.
