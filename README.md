# Clash Royale Mini — WeChat Mini-game

A Clash Royale-style real-time lane battler built as a **WeChat Mini-game** (SDD / SPEC Driven Development), with a browser prototype.

## Tech
- Vanilla JavaScript, HTML5 Canvas 2D
- WeChat Mini-game compatible (`wx.createCanvas`, `wx.onTouch*`, `wx.requestAnimationFrame`)
- No build step — open `index.html` in a browser, or import this folder into WeChat DevTools

## Project structure
```
SDD.md                 # Software Design Document (game design spec)
game.js                # WeChat Mini-game entry point
index.html             # Browser prototype entry
app.js                 # Browser/alternate entry
project.config.json    # WeChat project config
game.json / sitemap.json
package.json
src/
  adapter.js   # WeChat <-> browser bridge (canvas, input, rAF)
  engine.js    # Game loop, state machine (MENU -> BATTLE -> RESULT)
  world.js     # 3 lanes, towers, units, projectiles, combat
  cards.js     # Card catalog (elixir costs, unit stats)
  ai.js        # Rule-based opponent AI + elixir regen
  ui.js        # HUD (elixir, crowns, timer), draggable hand, end screen
```

## How to run
- **Browser:** open `index.html` directly.
- **WeChat DevTools:** import this folder as a WeChat Mini-game project (`project.config.json`), preview in the simulator.

## Gameplay
- 3 lanes, elixir regen (max 10), 8-card deck (4 in hand)
- Drag a card onto a lane to spawn a unit (green lane hint = valid, red = not enough elixir)
- Destroy enemy Princess towers (1 crown each) and King tower (1 crown)
- First to 3 crowns or most crowns when time expires wins
- Rule-based AI opponent
