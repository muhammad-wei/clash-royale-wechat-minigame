# Software Design Document — Cocos Creator / TypeScript PvE Architecture

**Product:** Clash Kingdom  
**Platform:** WeChat Mini Game  
**Engine target:** Cocos Creator 3.x  
**Language:** TypeScript  
**Product requirements:** [SPEC.md](../SPEC.md)

## 1. Architecture overview

The new runtime is offline-first. Battle state, deterministic waves, local ghost factions, player units, tower HP, energy, and card rotation run on the device. No real-time PvP server or matchmaking service is needed.

The root-level Canvas/JavaScript prototype is retained temporarily as a reference and must not be mistaken for the Cocos production runtime.

Cocos Creator owns scenes, Nodes, Prefabs, SpriteFrames, animation and input. The game simulation modules remain independent of Cocos APIs so they can be tested without rendering.

    Cocos Scene / Component
        |
        +-- BattleManager.update(dt)
        |      |
        |      +-- WaveSpawner
        |      +-- tower / unit / energy simulation
        |      +-- card deployment and result state
        |
        +-- RewardedBattleHooks
        |      |
        |      +-- AdManager -> wx.createRewardedVideoAd
        |
        +-- ProvinceLeaderboard -> local storage
        |
        +-- Renderer / Prefab mapping -> Cocos Nodes

## 2. Modules

### 2.1 BattleTypes.ts

Defines LaneId, BattlePhase, BattleTower, CombatUnit, EnemySpawn, BattleResult, BattleEvent, and TWO_BRIDGE_LAYOUT. The bridge layout exposes one named bridge for each lane at normalized progress 0.5.

### 2.2 DeckAndCardData.ts

Contains:
- CardDefinition / UnitCardStats / SpellEffect TypeScript contracts.
- A JSON-Schema-like card data contract for authoring tools.
- Twelve data-driven cards: Squire, Shieldbearer, Ranger, Longbow Adept, Spear Trio, Bombardier, Bridge Runner, Field Medic, Ballista, Frost Turret, Tempest Titan, Meteor Fall.
- An eight-card starter deck and high-cost Mythic hand options.

Each card definition includes a prefabKey. The key maps to a Prefab authored in Cocos Creator; the data module does not load assets itself.

### 2.3 WaveSpawner.ts

Pure deterministic scheduling:
- Tutorial waves at fixed early intervals, scaled down for the 45-second guaranteed-clear onboarding skirmish.
- Standard warm-up waves before 60 seconds.
- The first choke-point wave at exactly 60 seconds.
- Increasing enemy count, cadence and composition after the choke point, bounded by the run end.
- A daily seed and selected province/city ID select a deterministic fictional ghost faction roster. Choke-point waves deploy as deterministic two-unit packets: vanguard and support share a lane, and a second packet alternates to the other lane when the group contains four units. Vanguards spawn slightly ahead of odd-indexed support escorts.

Ghost factions are local simulation templates. They do not represent actual players, recorded decks, or live provinces.

### 2.4 BattleManager.ts

Owns all simulation state:
- Phase: idle, tutorial, intermission, battle, paused, result.
- Match elapsed time and standard run duration (default 150 seconds, configurable only within 91–179 seconds).
- A phase guard rejects startDefenseRun() during tutorial, battle, or pause. Restart is allowed from result and resets all run-scoped state before the next battle.
- Two Princess Towers and one King Tower.
- Player units and enemy units, each assigned to left/right lane and normalized progress.
- Energy, energy cap, baseline regeneration, 45-second overdrive window.
- Eight-card deck, four-card hand and card cycling, plus a separate fifth reserve card that unlocks after 90 seconds of survival and refills when played.
- Card deployment from the normal hand or bonus reserve slot, lane spells, structure immobility, tower damage, result chest and one-time reward flags.
- Pause/resume semantics. Simulation time only advances in tutorial/battle phases.

#### Card deployment validation and feedback

BattleManager exposes `getCardDeploymentFailure(cardId, lane, source)` as a read-only preflight. It returns a typed reason for an inactive phase, unknown card, insufficient energy, a card no longer present in the selected hand/reserve source, an empty spell lane, or unsupported card data. `deployCard()` uses the same preflight before it spends energy or rotates the hand. The Cocos controller displays the selected card's name/cost, continuously reflects whether current energy is sufficient, explains failed lane taps, and confirms successful use with the lane name. While a card is selected, it overlays both lane hit zones, labels them independently using the same preflight, and highlights only eligible routes. Unit/building cards show their intended player-side drop point; lane spells show the most advanced living enemy as the current target. A lane with no living enemy is visually disabled for a spell. This keeps interaction messaging out of the simulation and makes deployment rules testable without Cocos.

The normalized progress axis begins at the enemy spawn edge (0) and ends at player defenses (1). The bridge in each lane is placed at 0.5. The Cocos renderer converts progress to local Node coordinates. Battle rules advance at a fixed 1/60-second step with bounded catch-up; renderer frame rate does not directly control combat step size.

#### Tower health and tutorial guidance

The shared `getTowerHealthStatus(hp, maxHp, alive)` contract drives both the Cocos HUD and engine-independent tests. A live tower is stable above 55% HP, warning at or below 55%, and critical at or below 30%; zero HP or an inactive tower is destroyed. The HUD shows percentage/state text, keeps warning/critical rings visible, and animates a bounded 0.48-second impact ring from `tower-damaged` events. The 45-second tutorial presents context-sensitive prompts: deploy a first defender, observe the frontline and automatic energy regeneration, then monitor tower health before the training ends. These are presentation cues only; they do not change simulation rules or wave timing.

#### Enemy visual identity

The vector renderer draws a compact class emblem above each enemy health bar. Scout, Raider, Brute, Elite and Siege have separate geometric marks and palettes, keyed by the typed `EnemyKind` through `getEnemyVisualMark()`. The helper is engine-independent and returns null for units without an enemy kind; the renderer also gates emblems to the enemy side. Emblems are drawn with existing Graphics primitives, so they add no sprite dependencies and create no per-unit Label nodes. These marks supplement, rather than replace, the existing body silhouettes and colors.

#### Live lane-pressure readout

`getLaneThreatSummary(enemies, lane)` derives a compact route warning from living enemy progress without mutating BattleManager state. Progress is normalized from enemy spawn (0) toward player defenses (1). A route is warning when its most advanced enemy reaches 55% progress or at least two living enemies reach 45%; it is critical when one enemy reaches 82% or at least four reach 45%. Otherwise it is safe. Defeated units and non-finite progress values are excluded, and left/right lanes are evaluated independently. The renderer displays both summaries and living enemy counts beside the match timer. This is an information-only HUD aid; it does not alter targeting, wave cadence, or combat balance.

#### Deterministic tactical targeting

- Friendly melee units acquire the nearest enemy in range.
- Friendly ranged, support and building attackers prioritize enemy threat in range (`siege > elite > brute > raider > scout`), with distance and unit ID as deterministic tie-breakers.
- Princess and King Towers use the same enemy threat order, then select the most advanced target.
- Standard enemy units prefer a Shieldbearer when it is within attack range; Tempest Titan is the secondary tank preference, then nearest distance.
- Siege enemies prefer defensive buildings in range before mobile infantry, giving Ballista/Frost Turret placements a clear counterplay interaction.

These are initial AI heuristics. They do not use hidden randomness, so identical battle state produces identical target selection. The priority list must be rebalanced from playtest data rather than treated as final competitive tuning.

#### Role-based damage matchups

- Melee attacks deal 1.15× damage to scout and raider enemies.
- Ranged and support attacks deal 1.20× damage to brute and elite enemies.
- Defensive building attacks deal 1.25× damage to siege enemies.
- Meteor Fall remains at its authored spell damage and does not inherit unit-role bonuses.
- Splash secondary damage uses 45% of the adjusted primary damage. Damage is rounded to the nearest integer before application, and combat-hit events report the adjusted primary damage.

The attacking role is stored on a launched projectile so the matchup remains correct even if the attacker is removed before impact.

#### Support healing

Field Medic has explicit `healAmount` and `healInterval` stats in the card definition. Each simulation step it searches living player units (excluding itself) in the same lane and within its attack range. It prioritizes the lowest HP ratio, then the largest missing HP, then stable unit ID. A heal is capped to the target's missing HP and emits `unit-healed`; the support unit holds position while an injured ally is in range and uses the same attack cooldown for healing cadence. When no ally needs healing, it returns to its ranged attack behavior. Healing resolution is deterministic and entirely local.

The tutorial is 45 seconds and guaranteed to clear: enemy waves cannot destroy tutorial towers. It grants its starter chest once and transitions to province selection. The regular defensive run begins after selection and lasts 150 seconds by default. Stage 2 begins at 60 seconds into that run.

### 2.5 AdManager.ts

Singleton wrapper for the WeChat rewarded-video lifecycle:
- Configure the runtime WeChat API, local storage adapter and adUnitId.
- Create the rewarded video instance lazily.
- Load then show on user action.
- Grant the ad reward only when onClose returns isEnded === true.
- Treat early close as skipped.
- On missing API, load failure or no fill, consume at most one device-local daily fallback pass.
- When the pass is already consumed, return an optional-share fallback state; the UI must allow the user to continue without the optional reward.

The ad manager does not modify the battle directly. RewardedBattleHooks applies the reward after confirmation.

### 2.6 RewardedBattleHooks.ts

Orchestrates four placements:
- Last Stand Revive: pause at King HP <15%; successful completion clears current enemy units and restores at least 50% King HP.
- Overdrive Elixir: doubles energy regeneration for 45 simulation seconds.
- Emergency Mythic Drop: replaces the hand with Tempest Titan / Meteor Fall options.
- Post-match chest: multiplies the base chest by three once.

The Cocos scene exposes both battle boosts as visible optional controls, offers revive-or-continue choices at Last Stand, and separates base chest claim from the video multiplier. The reward adapter and scene both guard duplicate requests; one-per-run boost availability is checked before an ad is started. Skipped or unavailable boosts resume without granting the effect; a skipped/unavailable chest video still claims only the base chest.

No reward may be granted on a skipped view. Base chest remains available without an ad.

### 2.7 ProvinceLeaderboard.ts

Device-local contribution ledger and deterministic ghost entries. The board returns mode=local-simulation and an explicit disclaimer. This class cannot create a cross-device ranking because local storage is private to the current device.

A later real shared leaderboard could use a serverless aggregation function with write validation/rate limits. That service is not part of Stage 1 and does not require real-time multiplayer networking.

## 3. Runtime lifecycle

### 3.1 Tutorial

1. Scene creates BattleManager with a local storage adapter.
2. Scene subscribes to BattleEvent.
3. Call startTutorial().
4. Call update(dt) from the Cocos component lifecycle.
5. At 45 seconds, BattleManager transitions to intermission, persists tutorial completion, emits tutorial-completed and province-selection-required.
6. The Cocos scene either applies a validated incoming friend-challenge province/day seed or opens the province picker; after selection, the intermission menu exposes the local board, optional share action and start-run control.

### 3.2 Defensive run

1. startDefenseRun() starts a new 150-second run and seeds WaveSpawner with province and daily seed.
2. Warm-up waves appear before 60 seconds.
3. At exactly 60 simulation seconds, BattleManager emits stage-changed(choke-point).
4. Enemy and player units advance on their lane, attack in range, and are cleaned up when defeated.
5. Princess towers absorb their lane. If a Princess Tower falls, that lane's enemies target the King.
6. If King HP falls below 15%, BattleManager pauses and emits last-stand-offer once.
7. King destruction ends in defeat; survival until timeout ends in victory.

### 3.3 Local province board and seeded challenges

The scene constructs `ProvinceLeaderboard` with the same local storage adapter used by `BattleManager`. A completed run contributes 3 points for victory, 2 for draw or 1 for defeat. The intermission board sorts the local device and deterministic simulated rivals, and explicitly discloses that scores are local and not shared. No real cross-device ranking is implied.

The adjacent share action is user-initiated and calls `RewardedBattleHooks.shareChallenge`. Its challenge ID is a validated pair of supported province ID and calendar-day seed. `BattleSceneController` reads `getLaunchOptionsSync` / `getEnterOptionsSync`, and listens for WeChat `onShow` options when a shared link opens an already-running mini game. Valid challenges select the same province/day seed for the next run; an incoming challenge never mutates an active run. Invalid IDs are ignored. The `onShow` listener is removed when the scene is destroyed.

### 3.4 Pause and rewarded ads

BattleManager phase becomes paused. Its update(dt) returns immediately while paused, so match time, wave scheduling, energy, movement and attack cooldowns do not advance during a native ad overlay.

Cocos UI opens a modal and calls RewardedBattleHooks from the button's user gesture. On a completed ad or daily fallback pass, the requested battle effect is applied. On skip/failure/dismissal, the run resumes without the reward.

The Cocos host listens to `Game.EVENT_HIDE` and `Game.EVENT_SHOW`. Hiding the app automatically pauses an active tutorial or defensive run. Returning to the foreground does not auto-resume; the player must tap Continue. `AppLifecyclePause` tracks only pauses it initiated, so an existing manual pause or rewarded-ad pause remains owned by its original flow. Event listeners and the BattleManager subscription are removed when the scene is destroyed.

## 4. Data persistence

Storage is injected through a minimal getItem/setItem interface. The Cocos scene can adapt sys.localStorage.

Current keys include:
- lane-strategy:tutorial-completed
- lane-strategy:tutorial-chest
- lane-strategy:province
- lane-strategy:wallet-gold
- lane-strategy:wallet-shards
- lane-strategy:rewarded-fallback-day
- lane-strategy:province-points:<provinceId>:<day>

Local storage is convenience persistence only. It is not tamper-resistant and must not be treated as a secure source for real-money entitlements, competitive ranking, or user identity.

## 5. Cocos scene / prefab integration

The repository contains the engine-independent TypeScript domain modules and a runtime-generated `BattleSceneController`, but it does not yet contain a serialized Cocos scene or production art bundle. In the Cocos Creator editor:
- Create a portrait Canvas scene and attach `BattleSceneController` to the Canvas node.
- The controller creates its static battlefield and dynamic graphics layers, binds touch input, subscribes to battle events and advances `BattleManager` from the component update loop.
- Keep the Cocos editor's bundled `cc` declarations authoritative; the repository shim exists only for the plain Node typecheck and must not create duplicate declarations in the editor.
- Production sprites/prefabs remain a separate asset-integration milestone. Preserve the stable logical prefab keys in `DeckAndCardData` when replacing vector placeholders.
- Configure the WeChat AppID and build using Cocos Creator's WeChat Mini Game target.

Prefab art and animation are intentionally separate from the simulation. Placeholder art can use original simple shapes while balancing is underway.

### 5.1 Clash Kingdom art pipeline

The art-production source of truth is:
- [Visual direction and asset contract](cocos/ART_DIRECTION.md)
- [Art Production Bible](cocos/ART_BIBLE.md)
- [Production Art Asset Inventory](cocos/ASSET_INVENTORY.md)

The project remains a **2D sprite / 2D skeletal presentation with a fixed 2.5D battlefield camera**. Do not pivot the current production pass to 3D models.

1. **Playable blockout:** keep the current vector renderer while combat rules, card balance and pacing are still changing.
2. **Canonical character rule:** create one base design per unit archetype. Friendly and enemy counterparts share the exact same proportions, silhouette, equipment, weapon, rig, attachments, pivot and animation clips. The faction change is a palette/skin swap only; never generate separate enemy geometry.
3. **Squire proof:** upgrade the existing static Squire PNG prototype into one 2D rig with idle, move, attack, hit and death clips. Provide player and enemy palette skins on the same source rig and verify the two variants align exactly.
4. **Cocos proof:** evaluate Spine 3.8-compatible exports through Cocos Creator 3.8.8's Spine Skeleton component. Verify editor import and WeChat Mini Game preview before committing to bulk production. The current SpriteFrame Squire remains a fallback until the rigged proof passes.
5. **Style proof pack:** pair the Squire's two palette variants with one border-watch tower, one Squire card illustration and one terrain/bridge sample. Approve camera, material treatment, small-screen readability, pivots and alpha before producing the full art set.
6. **Production asset pass:** produce the remaining units, structures, terrain, card illustrations, UI and event-driven effects according to ASSET_INVENTORY.md. Reuse rig families only where body proportions and motion requirements match. Spear Trio uses three instances of one character asset.
7. **Integration and polish:** replace vector placeholders incrementally using stable logical keys. Keep collision, attack ranges, targeting, movement and damage in BattleManager; the renderer owns node placement, rig animation and visual effects. Animation callbacks never decide gameplay outcomes.

Qwen image generation is a concept/reference tool, not a rigging or animation exporter. Preserve source layers and rig projects alongside Cocos runtime exports. A single generated image is not a production skeletal character.
Changing the product brand must not rename the existing lane-strategy local-storage keys: they contain player tutorial, wallet, province and reward-fallback state from earlier builds. A storage-key migration needs an explicit copy-and-retire path, not a silent prefix change.

## 6. Balancing and analytics

The first tuning values are hypotheses, not balanced production numbers. Track:
- Lane pick and card usage.
- Enemy wave survival and tower damage by second.
- Card deployment timing and energy overflow.
- Win/loss and time-to-defeat distributions.
- Last Stand offer rate and completion.
- Overdrive / Mythic opt-in and completion.
- Post-match chest opt-in, ad fill and eCPM.
- D1/D7 retention and acquisition source.

The choke point should create tension but remain winnable without ads by a skilled player. Optimize for return play and user trust, not maximum forced ad views per session.

## 7. Build and checks

Type-check the engine-independent game modules with:

    npm install
    npm run typecheck:cocos

Then open the Cocos Creator project and build the WeChat Mini Game package through the editor. Verify touch, screen scaling, native ad overlay, app hide/show and data persistence in WeChat DevTools and physical devices. A TypeScript check is not a substitute for a platform build.


### Combat anticipation layer

The Cocos renderer derives a short windup cue from each combat unit's remaining attack cooldown. It appears only in the final 22% of the interval, uses team colors, and intensifies near the strike. The pure helper is unit-tested for boundaries and invalid values. This is strictly visual; attack timing and damage resolution remain in BattleManager.


### Movement and attack animation state

The renderer infers locomotion from consecutive simulation progress snapshots rather than cooldown heuristics. This keeps gait synchronized with actual movement and avoids walking-in-place while a unit is attacking. Attack follow-through uses a pure cooldown-window helper and vector weapon cues; the visual state is non-authoritative and cannot affect deterministic combat.

The cold-start challenge resolver separately inspects enter and launch option queries, preferring a valid current entry and falling back to the launch query. It does not allow an empty-but-present launch options object to shadow a valid enter challenge.


#### Cocos touch hit-test safety

Modal actions are resolved before battlefield deployment. The Last Stand revive/continue buttons, three province-picker choices, pause button, result chest actions, and restart action each use a dedicated finite-coordinate hitbox matched to the rendered button bounds. Taps outside visible province choices do not coerce to the nearest option; the gap between optional chest actions is inert. These hit-test helpers are independent of Cocos and covered by unit tests.

#### Rewarded ad callback isolation

WeChat `RewardedVideoAd` close/error callbacks do not carry a request identifier. The manager therefore associates each callback listener with the current ad-object generation. An ad instance that times out, errors or is manually reset while active is quarantined for the remainder of the configured session; its late callbacks cannot resolve a later placement. Reconfiguration invalidates callbacks from the old generation, and an old request's `finally` block cannot clear a newer request's busy state.


#### WeChat rewarded-video singleton setup

`AdManager.configure()` is idempotent when called again with the same WeChat API object and Ad Unit ID. It preserves the existing rewarded-video instance, its one-time `onClose` / `onError` subscriptions, and a quarantined state after native failure. Only a genuinely different API object or placement invalidates that configuration generation.

A manual in-flight reset resolves the active close promise as an error before invalidating the request token, allowing its caller to leave the ad overlay path immediately. The active native ad object is quarantined so its later close event cannot affect a subsequent placement.

The async reward flow revalidates its request ID, ad object and ad generation after `load()` resolves and before calling `show()`. If the app reset the request during loading, the stale continuation returns without displaying native UI.


### 5.2 First SpriteFrame resource integration

The first artwork resource lives under `assets/resources/art/characters/squire/squire.png` and is addressed at runtime as `art/characters/squire/squire`. `BattleSceneController` loads it as an `ImageAsset`, creates a `SpriteFrame` and caches a custom-size Sprite Node by combat-unit ID. The dedicated character layer renders over the static arena and under dynamic Graphics overlays. Only the friendly Squire is mapped initially; vector body rendering remains the fallback for any unit with no loaded definition. Cocos generates image import metadata when the asset is opened in the editor. This integration must be visually checked in Creator Preview before further character art is commissioned.
