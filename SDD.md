# Software Design Document (SDD)

**Product:** Lane Strategy Mini-game (working title)  
**Platform:** WeChat Mini-game, with browser prototype  
**Implementation status:** Stage 1 — Playable Core  
**Product requirements:** [SPEC.md](./SPEC.md)

## 1. Purpose and scope

This document describes the technical design for the current implementation. The product scope, three-stage roadmap, acceptance criteria, and release gates are defined in `SPEC.md`.

The first release is a single-player, real-time lane strategy card battler. The player deploys cards against a rule-based AI. Real-time PvP, account systems, progression, analytics, and IAA are intentionally deferred.

## 2. Runtime and coordinate system

- Canvas logical size: 750 × 1334.
- Rendering: Canvas 2D, no external runtime dependencies.
- JavaScript: ES modules.
- Browser and WeChat platform differences are isolated in `src/adapter.js`.
- The board has three horizontal lanes with Y centers at 420, 640, and 860.
- The X axis is the marching direction. Player units advance toward increasing X; AI units advance toward decreasing X.
- The player's deployment zone is the left half of the board. Lane selection is based on the drop point's Y coordinate, not its X coordinate.
- The coordinate system is logical and must be normalized by the adapter for device dimensions.

## 3. Match rules

### 3.1 Match lifecycle

`MENU → BATTLE → RESULT`

A replay creates a fresh World and AI instance and resets all match state.

### 3.2 Battle setup

- One player and one AI opponent.
- Three lanes: upper, middle, lower.
- Each side has two Princess towers in the outer lanes and one King tower in the middle lane.
- Towers belonging to opposite sides occupy opposite X edges; they must never overlap.
- Each side starts with 3 energy; maximum energy is 10; regeneration is 1 energy per second.
- The player uses an eight-card deck with four cards visible in hand. A successfully played card costs energy and draws one replacement.

### 3.3 Match timing and result

- Base time: 120 seconds.
- At 120 seconds, a non-tied crown score ends the match.
- A tied score enters overtime, extending the match limit to 180 seconds.
- In overtime, the next tower destroyed decides the winner.
- If the match remains tied at 180 seconds, the result is a draw.
- King tower destruction ends the match immediately.

### 3.4 Card deployment

- Drag a card from the hand onto the battlefield.
- The Y coordinate selects the lane.
- The X coordinate must be inside the player's deployment half.
- The card must have a valid unit/structure definition and sufficient energy.
- An invalid drop returns the selected card to its original hand slot and spends no energy.
- A valid play spends energy once, spawns one entity, and draws one replacement card.

### 3.5 Entity and combat rules

- Moving units travel along their assigned lane toward the opponent's tower.
- Defensive structures are stationary and attack enemies within their lane and range.
- Melee attacks apply damage directly once per attack interval.
- Ranged attacks create a projectile that tracks the intended target; damage is applied once on impact.
- A projectile must not retarget an unrelated object after launch.
- Towers fire projectiles at the nearest valid enemy unit in the same lane and within range.
- Destroyed entities cannot receive further damage or award duplicate crowns.

## 4. Architecture

```
game.js / app.js
       │
       ▼
src/adapter.js ─────────────── WeChat / browser canvas, touch and timing
       │
       ▼
src/engine.js ──────────────── Fixed-step loop and MENU/BATTLE/RESULT state
       ├── src/world.js ────── Towers, units, projectiles, deployment and combat
       ├── src/ai.js ───────── AI deck/hand, decision loop, energy regeneration
       └── src/ui.js ───────── Menus, card hand, drag/drop, HUD and results

src/cards.js ───────────────── Card definitions and default decks
test_headless.mjs ──────────── Headless gameplay and regression tests
setup_globals.mjs ──────────── Minimal browser API stubs for Node
```

### 4.1 Adapter

The adapter exposes a consistent interface for:
- Canvas/context acquisition.
- Touch/mouse event normalization into logical 750 × 1334 coordinates.
- Animation-frame scheduling and cancellation.
- Timing and canvas clearing.

Platform-specific APIs must not leak into the simulation or UI rules.

### 4.2 Engine

The engine owns:
- Match state and result.
- Fixed-step simulation scheduling.
- Match clock, overtime and draw resolution.
- World, AI and UI lifecycle.
- Routing normalized input to the appropriate screen.

The simulation uses a 1/60-second fixed timestep. Frame catch-up must be bounded and excess elapsed time must not accumulate without limit after a background pause.

### 4.3 World

The World owns:
- Independent player and AI tower objects.
- Player energy, player deck and player hand.
- Active units and projectiles.
- Unit/building deployment.
- Target selection, combat, death, tower destruction and crown assignment.

The AI's own deck and hand are owned by the AI subsystem; they must not alias the player's data.

### 4.4 AI

The AI makes periodic rule-based decisions using:
- Its own deck and hand.
- Current energy.
- Lane pressure and tower health.
- Available affordable cards.

AI card plays use the same World deployment and combat rules as player plays.

### 4.5 UI

The UI owns:
- Menu and result interactions.
- Card drag lifecycle.
- Player hand display.
- Lane preview and deployment validation feedback.
- Energy, crowns, timer and result display.

It requests deployment from World through the Engine; it must not independently alter combat state.

## 5. Data model

### Card definition

```js
{
  id: string,
  name: string,
  cost: number,
  rarity: string,
  type: 'unit' | 'building',
  unitDef: string
}
```

### Unit definition

```js
{
  name: string,
  type: 'melee' | 'ranged' | 'building',
  hp: number,
  dmg: number,
  range: number,
  speed: number,
  atkRate: number,
  radius: number
}
```

### Unit instance

A unit instance stores its unique ID, owner, lane, position, definition, current/max HP, attack cooldown, current target, alive state, and whether it is a stationary structure.

### Tower instance

A tower stores owner, lane, type, position, current/max HP, attack damage, range, attack interval, dimensions, and alive state.

### Projectile instance

A projectile stores its unique ID, owner, position, speed, damage, visual radius, and a reference to the original target. It is removed after impact or when its target is destroyed.

## 6. Tests and quality gates

The headless test suite must cover at least:
- Tower geometry and owner separation.
- Lane selection from vertical drop coordinate.
- Valid and invalid deployment.
- Energy spending and card cycling.
- Player/AI deck and hand isolation.
- Melee damage once per attack.
- Ranged projectile damage once, on the original target.
- Defensive structure immobility and attack behavior.
- Tower destruction and exactly-once crown assignment.
- Base-time resolution, overtime entry, overtime crown resolution, and draw at 180 seconds.
- Replay state reset.

Run:
- `npm test`
- `npm run check`

Manual verification remains required in both browser and WeChat DevTools because headless tests cannot validate actual touch behavior, screen scaling, or device rendering.

## 7. Deferred architecture

The following are not part of Stage 1:
- PvP networking, matchmaking, server authority, anti-cheat, or reconnection.
- Player authentication, cloud saves, leaderboards, social features.
- Progression and live-ops systems (Stage 2).
- Analytics and IAA integration (Stage 2/3, gated by SPEC).

These must be separately designed before implementation rather than added as ad hoc code.
