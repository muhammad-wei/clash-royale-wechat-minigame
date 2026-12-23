# Lane Strategy Mini-game (working title)

An original real-time lane strategy card battler for WeChat Mini-game, with a browser prototype for fast iteration. The three-stage product requirements and release gates live in [SPEC.md](./SPEC.md); implementation architecture lives in [SDD.md](./SDD.md).

## Product and delivery docs

- [SPEC.md](./SPEC.md) — three-stage scope, requirements, acceptance criteria, KPIs, and release gates.
- [SDD.md](./SDD.md) — current technical architecture and gameplay rules.

## Technology

- Vanilla JavaScript with ES modules.
- HTML5 Canvas 2D.
- WeChat Mini-game APIs behind a small platform adapter.
- No runtime framework or build step.

## Project structure

```
SPEC.md                  # Three-stage product requirements and acceptance criteria
SDD.md                   # Technical design and implementation architecture
game.js                  # WeChat Mini-game entry point
index.html               # Browser prototype entry
app.js                   # Browser/alternate entry
project.config.json      # WeChat project configuration
game.json / sitemap.json
package.json
src/
  adapter.js              # WeChat/browser canvas, input, timing adapter
  engine.js               # Game loop, match state machine, timer and results
  world.js                # Battlefield, towers, units, projectiles and combat
  cards.js                # Card catalog, unit stats and default decks
  ai.js                   # AI opponent and energy regeneration
  ui.js                   # Menus, HUD, card dragging and result screen
test_headless.mjs         # Headless gameplay and regression tests
setup_globals.mjs         # Minimal DOM/canvas shims for Node tests
```

## Run locally

- **Browser:** open `index.html` directly.
- **WeChat DevTools:** import this directory as a WeChat Mini-game project using `project.config.json`.
- **Automated checks:** `npm test` runs the headless regression suite; `npm run check` checks JavaScript syntax.

## Stage 1 gameplay

- Three horizontal battle lanes.
- One human player versus a rule-based AI.
- Eight-card deck, four-card hand, energy regeneration (starts at 3, capped at 10).
- Drag cards to the player's half of the battlefield to deploy units or defensive structures.
- Princess and King towers, projectiles, crowns, a 2-minute match and up to 1 minute of overtime.
- Ads and PvP are intentionally excluded from the first playable release.

## Development status

The current branch is implementing **Stage 1 — Playable Core**. Stage 2 retention systems and Stage 3 acquisition/IAA work must not begin until the applicable SPEC acceptance gates are met.

## Originality and IP

The project uses broad real-time lane-battler genre conventions only. The released game must have its own brand, characters, art, UI identity, writing, sound, and game balance. Do not use third-party game assets, logos, or characters.
