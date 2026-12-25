# Clash Kingdom — Software Design Document

**Status:** Active technical source of truth  
**Engine:** Cocos Creator 3.8.8  
**First platform:** Android  
**Architecture style:** Engine-independent deterministic domain simulation + Cocos presentation adapter

> This document supersedes the historical WeChat PvE wave-defense architecture. The legacy BattleManager, WaveSpawner, ad hooks and WeChat lifecycle code are retained temporarily for reference only. New TapTap gameplay must not depend on them.

## 1. Architecture goals

- One authoritative battle simulation shared by both sides.
- No Cocos imports in domain simulation modules.
- Deterministic fixed-step updates and stable iteration order.
- Commands are validated before any mutation.
- AI produces the same command shape as human input.
- Renderer, animation, audio and platform lifecycle remain outside gameplay rules.
- Test simulation behavior under Node without opening Cocos Creator.

## 2. Current module map

```text
cocos/assets/scripts/
  duel/
    DuelTypes.ts       # match, participant, unit, tower and command contracts
    DuelBattle.ts      # match creation, deployment, fixed-step simulation and projectiles
    DuelAI.ts          # deterministic baseline tactical decision
    DuelAIScheduler.ts # fixed-tick AI cadence and validated command application
    DuelMatchRuntime.ts # render-frame accumulator, pause and player command boundary
    DuelScenePresenter.ts # pure simulation-to-screen projection and touch-to-deploy mapping
    DuelLocalization.ts # English / Simplified Chinese UI and starter-card names
  DuelBattleSceneController.ts # isolated Cocos TapTap duel scene component (engine API)
  game/
    BattleTypes.ts     # shared lane identifiers and legacy battle contracts
    DeckAndCardData.ts # shared card catalogue and starter deck
  BattleSceneController.ts # legacy WeChat scene controller; do not use for TapTap
cocos/tests/
  duel.test.ts         # duel domain tests
  duel-runtime.test.ts # fixed-frame runtime, pause, catch-up and reset tests
  duel-scene-presenter.test.ts # scene projection and touch mapping tests
  duel-full-match.test.ts # full-duration AI-vs-AI result and deterministic replay
  duel-localization.test.ts # bilingual strings and card names
  game.test.ts         # historical battle-system tests
```

The engine-independent AI scheduler, match runtime and scene presenter are implemented. DuelMatchRuntime owns the render-frame accumulator, bounded catch-up, pause/resume, human deployment boundary and AI scheduler invocation before each fixed simulation tick. DuelScenePresenter converts simulation state into portrait-board coordinates, player-relative seat orientation, structures, units, projectiles, hand display and legal touch deployment targets. Both modules deliberately have no Cocos imports. DuelBattleSceneController is the isolated Cocos presentation component; it creates a vector-first board/HUD, English or Simplified Chinese copy from the device language, a starter-deck home screen, touch, pause, lifecycle, result, replay and main-menu navigation. It has not yet been opened or compiled in the real Creator editor. The first menu displays the fixed eight-card starter deck; editable deck construction and local settings are still pending. Do not attach the old BattleSceneController to the new duel state until its WeChat and wave-defense dependencies have been removed and its UI flow has been redesigned.

## 3. Domain contracts

### 3.1 Seats and symmetry

DuelSide is north | south. It deliberately does not encode player/enemy, friendly/hostile or faction palette. Input ownership is supplied by the scene/controller. AI is simply a decision producer for one seat.

Each participant owns:
- energy, maximum energy and regeneration rate;
- draw pile, four-card hand and discard pile.

The battle owns:
- seed, phase, elapsed time and tick;
- both participant states;
- six towers (two lane towers and one keep per side);
- all live units, projectiles and their next entity IDs;
- match winner and duration limit.

### 3.2 Card definitions

DeckAndCardData.ts remains the shared source for card IDs, cost, kind, role and combat stats. DuelBattle.ts consumes this catalogue; it does not create a second card schema.

The current starter deck is eight cards and the opening hand is four cards. Shuffle uses a seeded xorshift generator and a stable Fisher–Yates pass. When discard is recycled, its order is deterministically shuffled using the match seed, side and tick.

### 3.3 Deployment command

DeployCardCommand contains:
- type: deploy-card;
- side;
- card ID;
- lane;
- optional normalized deployment depth.

Both human and AI must call tryDeployCard(state, command). The preflight checks match phase, catalogue membership, hand membership, energy, legal depth and supported card behavior. A rejected command returns a typed reason and does not mutate state.

A successful unit/building deployment creates units from shared card stats. Squad stats are divided evenly across the configured body count. A spell applies its configured lane damage to the nearest opposing target group. Card cost is deducted and hand cycling occurs only after the effect is accepted.

### 3.4 Fixed-step simulation

stepDuelBattle advances exactly 1/60 second:
1. increment tick and derive elapsed time from tick (not accumulated floating-point dt);
2. regenerate both energy pools up to their caps;
3. capture living entities and unit positions at tick start;
4. advance existing projectiles and queue impacts only for targets alive at tick start;
5. collect unit attack and movement intents from the same position snapshot;
6. collect tower attack intents in stable tower-ID order;
7. apply direct and projectile-impact damage as a batch, then remove defeated units;
8. resolve keep destruction or time-limit result.

Ranged/support/building unit attacks and tower attacks create projectiles with a locked target ID. A projectile that reaches a target destroyed before impact is discarded. Projectile travel is deterministic and bounded; it does not depend on render frame rate.

The batched damage phase prevents unit iteration order from deciding whether an already-eligible attacker gets its strike. Attacks are not retroactively cancelled when the attacker also receives lethal damage in the same tick.

stepDuelBattleSeconds is a test/helper that converts duration to whole fixed ticks. DuelMatchRuntime is the engine-independent frame boundary: it accepts finite non-negative frame deltas, caps each admitted frame delta (default 0.25 s), retains no more than 0.25 s of pending simulation time by default, and processes at most five fixed ticks per call. Excess frame time and backlog overflow are reported as dropped. Pause transitions clear the partial accumulator so suspended wall-clock time cannot become simulation catch-up. The runtime invokes the AI scheduler immediately before each fixed tick, and player card intents pass through tryDeployCard. Rendering must not write simulation state except through validated commands.

## 4. Current combat behavior and known limitations

Current prototype behavior:
- units target the nearest opposing unit in the same lane when within attack range;
- ranged/support/building attacks and tower attacks travel as deterministic projectiles and apply damage on impact;
- direct attacks and projectile impacts are accumulated and applied as a batch, so a unit killed in a tick still completes an attack it qualified for at the start of that tick;
- otherwise they attack the surviving lane tower, then the keep;
- buildings do not move;
- towers attack the nearest eligible enemy unit in range;
- the keep can defend a lane only after that lane tower is destroyed;
- keep destruction ends the match; timeout compares normalized remaining HP across all three structures per side.

Not yet implemented:
- splash attacks for units;
- healing and support targeting;
- status effects and duration ticking;
- collision/formation spacing and pathfinding;
- bridge crossing constraints and lane-switch behavior;
- building lifetime/decay and placement collision;
- richer targeting priorities, retarget cooldowns and attack telegraphs;
- scene-level AI integration, configurable difficulty profiles and match-level policy.

These are explicit follow-up engineering tasks. Do not represent the current prototype as a complete Clash Royale-like combat system.

Projectiles lock a target entity ID at launch. If the target is destroyed before impact, the projectile is discarded. Projectile travel time is derived from normalized distance and clamped to a bounded interval. The renderer can interpolate the projectile from its recorded start/end positions while the simulation remains authoritative.

## 5. AI design

chooseDuelAICommand(state, side, options) reads only the supplied public state and returns either a deploy command or wait. Current baseline scoring:
- estimates lane threat from enemy damage rate, remaining durability and distance to own structures;
- estimates friendly lane pressure;
- scores available cards against defensive or pressure situations;
- applies an energy reserve preference;
- resolves ties by stable card ID and lane ordering.

It does not mutate the battle. DuelAIScheduler.ts owns deterministic decision timing and applies returned commands through tryDeployCard. It is called once immediately before each simulation tick; it does not depend on render-frame timing. This separation allows the AI to be tested independently and prevents AI-only combat rules.

Future AI work should add explicit tactical roles (defend, counter-push, pressure, spell value, cycle), action cadence, threat horizons, resource planning and difficulty profiles. Difficulty may adjust reaction interval and decision quality, but not hidden energy or card stats.

## 6. Cocos integration plan

Create a new scene adapter rather than continuing to grow the legacy controller. It should:
- create the duel with a persisted or generated match seed;
- map local human input to one side and AI to the other;
- own a DuelMatchRuntime and call advanceFrame(deltaTime) from update();
- render from runtime.battle through createDuelSceneSnapshot; use interpolation only for presentation;
- submit player card intents through deployPlayerCard(cardId, lane, depth?);
- map touch coordinates through resolveDuelDeploymentTarget before submitting commands;
- pause through setPaused(true/false), never by merely hiding the scene;
- recreate a battle with createDuelBattle and pass it to runtime.reset(newBattle);
- rely on the runtime to schedule AI decisions at explicit simulation-time intervals;
- display the local player's energy, four-card hand and legal deployment zone; never reveal the opponent's hand;
- display both sides' structures, units, projectiles, a match timer and a clear result;
- provide a Home → Match → Result → Replay / Main Menu loop;
- resolve UI language to Simplified Chinese or English and localize card names;
- keep audio, editable deck settings and local persistence outside the authoritative simulation.

DuelScenePresenter owns renderer-facing geometry and input conversion. It is covered by pure Node tests and must remain free of Cocos imports. DuelLocalization owns English/Simplified Chinese display copy and starter-card names, also without Cocos imports. DuelBattleSceneController owns the Cocos nodes/Graphics/Labels and calls the presenter/runtime. The TapTap controller must not import WeChat globals, ad SDKs, wave schedulers, province leaderboard code or the legacy BattleManager.

## 7. Painted 2.5D character and asset pipeline

**TapTap art direction is locked to painted 2.5D (Direction A).** Retain a fixed elevated top/front portrait battlefield rendered with 2D sprites and 2D skeletal animation. Do not pivot this production pass to full 3D models or a free camera.

The quality target is a hand-painted frontier-fantasy world with weathered limestone, aged timber, moss, grass and shallow blue-green water; expressive readable characters; broad material masses; selective brush texture; soft faceting; controlled highlights; and bespoke parchment / deep blue-green / weathered-bronze UI. All art must share camera, lighting, scale, material and perspective rules. Flat procedural vector silhouettes remain fallback only, not final character art.

The complete TapTap proof pack, generation brief and acceptance criteria are specified in `cocos/TAPTAP_2D_ART_PIPELINE.md`. The first proof is one canonical Squire, a same-source material-mask opponent skin, one shared 2D rig, one tower, one bridge/terrain slice and one card vignette. Do not bulk-generate the roster before the proof passes review.

Art pipeline responsibilities:
- DGX Spark: Qwen-Image-2512-Lightning concept exploration and source generation.
- Staging: keep generated source/layers/masks/rig files in `art-source/taptap/`, outside Creator runtime resources, until reviewed.
- Mac: source cleanup, Cocos Creator 3.8.8 import, scene integration, Preview and Android/device validation.
- Runtime: accepted TapTap exports only under `cocos/assets/resources/taptap/art/`.

Character production requirements:
- One canonical model and shared 2D skeleton per archetype; both factions retain identical proportions, silhouette, equipment, attachments, pivots and animation clips.
- Derive opponent color only through a material mask for faction cloth, painted armor and trim. Keep skin, leather, weapon, wood and neutral metal unchanged.
- Required humanoid states: idle, move, attack, hit and death. Animation is presentation-only; simulation remains authoritative for position, cooldown, hit, damage and death.
- Buildings use painted static sprites / lightweight component animation. Terrain uses reusable painted pieces, never a baked battle screenshot.
- Maintain stable art keys, dimensions, ground pivots, palette paths and fallback behavior.

A failed or missing art import must never block the duel simulation. Keep the current vector fallback until each accepted art asset has passed Creator Preview at actual phone scale. Do not overwrite or promote quarantined/rejected prototype PNGs.

## 8. Validation

Repository checks:
```bash
npm run check
npm run test:cocos
```

These commands validate only the engine-independent TypeScript and automated Node tests. They do not validate the Cocos scene, imported assets, Android export, physical device performance or TapTap submission.

Required validation sequence:
1. automated domain tests;
2. TypeScript check against repository config;
3. open project in Cocos Creator 3.8.8 and resolve import/scene errors;
4. Preview at supported device aspect ratios;
5. build Android package;
6. install and test on physical Android hardware;
7. record device, OS, build hash, test scenarios and results.

## 9. Technical debt and next steps

1. Run the scene-presenter, localization, full-match, simulation and runtime tests locally; confirm the full engine-independent TypeScript surface.
2. Open the imported DuelBattleSceneController in Creator 3.8.8; resolve any editor/compiler/runtime API differences.
3. Validate portrait layout, both UI languages, touch coordinates, player-relative orientation, pause/resume, Home → Match → Result → Replay and Main Menu in Creator Preview.
4. Produce the P0 painted 2.5D Squire/tower/bridge proof pack, verify it in Creator 3.8.8, and lock the reusable Sprite/2D-rig pipeline.
5. Add editable eight-card deck construction, card ownership/unlock rules, local deck persistence and settings.
6. Add replayable player/AI command logs and complete-match gameplay balance tests.
7. Correct combat details before release: healing, status effects, squad spacing, buildings, pathfinding and actual bridge constraints.
7. Complete and approve the painted 2.5D Squire proof pack and integrate its sprite/shared-rig pipeline; then replace vector units, towers, bridges and terrain incrementally.
8. Complete the remaining roster art, custom card/UI assets and simulation-driven VFX after P0 approval.
9. Profile and verify Android builds on physical devices.
