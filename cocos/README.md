> **TapTap development note (current product):** the historical `BattleSceneController.ts` instructions below describe the retained WeChat wave-defense prototype. Do not use that controller for the TapTap game. The new offline duel mode uses `assets/scripts/DuelBattleSceneController.ts`, `duel/DuelMatchRuntime.ts` and `duel/DuelScenePresenter.ts`. The repository contains Cocos source payloads, not a complete Creator project or serialized scene.

# Clash Kingdom — Cocos Creator / TypeScript implementation

This folder is the Cocos Creator runtime target. The root-level Canvas/JavaScript prototype is retained as a reference harness, not the production runtime. The current scene is vector-first and contains one static Squire sprite prototype; terrain, bridges, towers, most units, combat feedback and UI still use Cocos Graphics/Labels. The production art contract is documented in ART_DIRECTION.md, ART_BIBLE.md and ASSET_INVENTORY.md.

## Recommended project setup

1. Create a new **Cocos Creator 3.x TypeScript** project in the Cocos Creator editor.
2. Copy cocos/assets/scripts/game/ into the new project's assets/scripts/game/ directory.
3. Keep the game modules engine-independent. Create the scene and visuals in Cocos Creator and call BattleManager.update(dt) from a scene component's update(dt). BattleManager accumulates render delta and advances rules at a fixed 1/60-second step.
4. Use the project editor's **Build** panel and choose **WeChat Mini Game**. Set your real WeChat AppID there; do not use the sample AppID supplied by an engine template.
5. Preview the generated package in WeChat DevTools and test on physical devices before submitting.

Cocos Creator's WeChat workflow generates the platform package and configuration from the editor's Build panel; the exact UI options depend on your installed Creator version. See the [Cocos Creator WeChat Mini Game publishing guide](https://docs.cocos.com/creator/3.7/manual/zh/editor/publish/publish-wechatgame.html).

## Modules

| Module | Responsibility |
|---|---|
| BattleManager.ts | Fixed-step simulation, two-lane combat, tower HP, energy/hand cycle, unit squads, delayed projectile impacts, pause/resume, win/loss, guarded replay reset, timed status effects and capped Field Medic healing |
| WaveSpawner.ts | 45-second tutorial waves, Stage 2 warm-up/choke-point timing, deterministic province-seeded ghost factions and paired vanguard/support packets; siege enemies use ranged attacks |
| AdManager.ts | Rewarded-video lifecycle, completion-only grants, one daily local fallback pass, optional share invocation |
| RewardedBattleHooks.ts | Maps rewarded placements to revive, overdrive, Mythic hand replacement and chest multiplier |
| DeckAndCardData.ts | Typed 12-card catalogue, 8-card baseline deck with Field Medic, unit-count squads, on-hit effects, support-heal stats, Mythic options and JSON-schema-like validation contract |
| ProvinceLeaderboard.ts | Local device contribution points and clearly labelled simulated rival scores |
| BattleTypes.ts | Shared state/event contracts for projectile launch, confirmed impact, unit death, slow/heal status and the 2-bridge board |

### Tactical target priorities

- Friendly melee units engage the nearest enemy in their lane and attack range.
- Friendly ranged units, support units and defensive buildings prioritize the highest-threat enemy currently in range: siege, elite, brute, raider, then scout. Ties resolve by distance, then stable unit ID.
- Princess and King Towers use the same threat order among enemies in their firing range, then prefer the enemy closest to the defended side.
- Ordinary enemies prefer a Shieldbearer as their frontline target when it is in range; Tempest Titan is the next tank preference, then the nearest defender.
- Siege enemies prioritize defensive buildings (for example, Ballista or Frost Turret) when one is in range; otherwise they attack the nearest defender.

These are deterministic first-pass AI rules. They are tactical preferences, not hard taunts or pathfinding; future balance work should test whether they create meaningful counterplay without making the enemy behaviour feel unfair.

### First-pass damage counters

- Melee: +15% damage against Scout/Raider.
- Ranged and support: +20% damage against Brute/Elite.
- Defensive buildings: +25% damage against Siege.
- Meteor Fall uses its listed spell damage without a role bonus.
- Splash secondary hits use 45% of the adjusted primary damage. Projectile events retain the attacker's role to resolve the correct counter after travel time.

These are starting balance values and should be adjusted using playtest results.

### Field Medic and combined-arms waves

Field Medic is part of the eight-card starter deck. Its support action selects the most injured nearby friendly unit in the same lane, heals by up to 125 HP (never exceeding max HP), and emits a typed `unit-healed` event. While a wounded ally is in range, the medic prioritizes healing; otherwise it fires a light ranged bolt. The renderer shows healing as a green floating `+HP` value. Bridge Runner is now progression content so the starter deck remains at eight cards while exposing the healer in the playable core.

Stage 2 choke-point waves use deterministic paired packets: a vanguard and a support escort share one lane, and a second pair (when present) pressures the opposite lane. Vanguard members spawn slightly ahead of their paired support. The first packet cadence alternates elite/raider and brute/siege combinations; additional vanguards retain the selected ghost faction's roster flavor.

Confirmed `combat-hit` events now also produce short floating damage numbers using the resolved post-counter damage. The controller keeps a bounded label pool and clears transient combat text/effects when the match ends; this avoids creating a new Cocos Label node for every hit.

## Squire faction palette pipeline

The Squire remains one canonical image. The player sprite uses the existing source PNG; the enemy sprite is a palette-only derivative generated from that exact PNG with an RGB material mask. The runtime catalog keeps the same logical key and display size for both sides, while the controller loads the matching side texture. Missing files preserve the vector fallback.

Author the mask and export the enemy skin using [tools/art/README.md](../tools/art/README.md). Do not create a separate enemy concept image.

## Production art contract

- The current art tree is still a prototype: only the static Squire PNG is integrated; the rest of the battlefield remains vector-first.
- See ART_DIRECTION.md, ART_BIBLE.md and ASSET_INVENTORY.md before creating or importing new art.
- A unit archetype has one canonical model/rig shared by both sides. Enemy/player variants use the same proportions, equipment, weapon and animation; only the faction palette/skin changes.
- Do not create separate enemy and friendly Prefabs with different body geometry. Use one prefab/rig and choose the palette skin from the unit's side.
- The static Squire PNG is not a rigged production character. The first production milestone is a shared Squire rig with two palette-only skins.

## Cocos scene and prefab wiring

Create a portrait scene with a 2-lane board. The normalized battlefield model places one bridge at progress 0.5 in each lane. The current runtime controller draws a first-pass vector representation directly through Cocos Graphics. The immutable grass/river/bridge arena is cached in its own Graphics node at scene load; only the foreground battle/UI layer is cleared and redrawn each frame. The prefab keys below are the planned upgrade path for replacing selected vector silhouettes with production sprites and animations. Follow the staged art pipeline in SDD.md: approve a small style proof before bulk-producing assets, then bind final SpriteFrames/animations through these stable keys. Gameplay stats, collision and targeting stay in the simulation rather than in the art assets:

- bridge-left, bridge-right
- tower-princess-left, tower-princess-right, tower-king
- unit-squire, unit-shieldbearer, unit-ranger, unit-longbow
- unit-spear-trio, unit-bombardier, unit-bridge-runner, unit-field-medic
- building-ballista, building-frost-turret
- unit-tempest-titan, effect-meteor-fall

These are logical keys, not existing art files. Add the actual Prefabs/Sprites/AnimationClips in the Cocos editor and write a scene controller that maps a BattleManager.getSnapshot() result to Node positions and prefab instances. Do not put asset loading, Node transforms, or rendering code in the battle simulation.

### Minimal scene-controller pattern

    import { Component, sys } from 'cc';
    import { BattleManager } from './game/BattleManager';
    import { AdManager } from './game/AdManager';
    import { RewardedBattleHooks } from './game/RewardedBattleHooks';
    import { ProvinceLeaderboard } from './game/ProvinceLeaderboard';

    export class BattleSceneController extends Component {
      private battle!: BattleManager;
      private rewarded = new RewardedBattleHooks();
      private provinceBoard!: ProvinceLeaderboard;

      onLoad() {
        const storage = {
          getItem: (key: string) => sys.localStorage.getItem(key),
          setItem: (key: string, value: string) => sys.localStorage.setItem(key, value),
        };

        this.battle = new BattleManager({ storage });
        this.provinceBoard = new ProvinceLeaderboard(storage);
        const wxApi = (globalThis as unknown as { wx?: unknown }).wx;
        AdManager.instance.configure({
          wxApi: wxApi as never,
          storage,
          adUnitId: 'YOUR_REWARDED_VIDEO_AD_UNIT_ID',
        });

        this.battle.onEvent((event) => {
          if (event.type === 'last-stand-offer') {
            // Open the Last Stand modal. Primary button:
            // void this.rewarded.offerLastStand(this.battle);
            // Continue-without-ad button: this.battle.resume().
          }
          if (event.type === 'tutorial-completed') {
            // Show the starter chest, then ask the player to select a province/city.
          }
          if (event.type === 'province-selection-required') {
            // After selection: this.battle.selectProvince(provinceId);
            // then this.battle.startDefenseRun().
          }
          if (event.type === 'match-ended') {
            const contribution = event.result.kind === 'victory' ? 3
              : event.result.kind === 'draw' ? 2 : 1;
            this.provinceBoard.addContribution(this.battle.provinceId, contribution);
            // Present provinceBoard.getSnapshot(this.battle.provinceId) with the
            // visible "local simulation" disclaimer in the leaderboard UI.
          }
        });

        if (!this.battle.tutorialCompleted) {
          this.battle.startTutorial();
        } else if (this.battle.provinceId === 'unassigned') {
          // Returning player who has not selected a province yet.
          // Open the province picker directly.
        } else {
          // Returning player: open the home/menu scene, not the tutorial again.
        }
      }

      update(dt: number) {
        this.battle.update(dt);
        const snapshot = this.battle.getSnapshot();
        // TODO: map snapshot.bridges, snapshot.towers, snapshot.playerUnits,
        // snapshot.enemyUnits, snapshot.hand, snapshot.tacticalSlotCardId and snapshot.energy to Cocos Nodes.
      }

      async onOverdriveButtonTapped() {
        // Bind this method to an actual Button click.
        await this.rewarded.offerOverdrive(this.battle);
      }
    }

The snippet is a scene-integration template, not a complete scene. Add Node/prefab properties and render synchronization in your actual scene controller.

### App lifecycle safety

`BattleSceneController` listens to Cocos Creator's `Game.EVENT_HIDE` / `Game.EVENT_SHOW`. If the app is hidden during active play, `AppLifecyclePause` pauses the simulation and clears the currently selected card. When the app returns, the pause overlay remains visible and requires an explicit Continue tap. The lifecycle helper only resumes a pause it owns; it does not interfere with a pause already opened by a player or a rewarded-video flow. Both Cocos event listeners and the battle-event subscription are detached in `onDestroy()`.



### Lifecycle pause contract

- Active tutorial/battle: app hide pauses the simulation.
- Foreground show: remains paused until an explicit Continue tap.
- A pause already owned by manual controls or rewarded-ad flow is never overridden.
- Cocos listeners and BattleManager subscriptions are detached on scene destruction.

## WeChat rewarded video integration

In AdManager.ts, replace YOUR_REWARDED_VIDEO_AD_UNIT_ID with the rewarded-video Ad Unit ID configured in the WeChat Mini Game console. Or pass it to AdManager.instance.configure() as shown above.

Reward controls are wired into `BattleSceneController`: the battle HUD exposes Overdrive and Emergency Mythic once per run, Last Stand presents video revive and no-video continuation, and the result screen provides separate base and optional triple chest actions. A single in-flight guard prevents overlapping taps. Replace the placeholder rewarded-video Ad Unit ID in `AdManager.ts` with the value from the WeChat console before expecting real video playback; without it, the documented daily fallback path is used.

Reward rules:
- Only an onClose event with isEnded === true counts as a completed rewarded view.
- Closing/skipping early gives no ad reward.
- SDK unavailable, load failure or no-fill may consume at most one local daily free pass.
- Once that daily pass has been consumed, the UI may offer an optional share challenge; the user can also continue without the bonus.
- A share action never grants a rewarded-ad benefit automatically.
- The post-match base chest remains claimable even when the video is skipped or unavailable.

The four placements are intentionally non-mandatory:
1. **Last Stand Revive:** one offer per run when King Tower HP falls below 15%; successful completion wipes current enemies and restores at least 50% King HP.
2. **Overdrive Elixir:** one use per run; doubles energy regeneration for 45 simulation seconds.
3. **Emergency Mythic Drop:** one use per run; replaces the current hand with the high-cost Tempest Titan / Meteor Fall options.
4. **Post-match chest:** one rewarded completion may multiply the base chest by three. Base rewards are still claimable without an ad.

The daily free pass is client-side convenience logic, not a secure entitlement. Do not attach real-money value, transferable assets, or competitive ranking power to it.

## Social sharing and province board

AdManager.requestChallengeShare() calls wx.shareAppMessage after the user explicitly taps a challenge button. Modern WeChat builds must not assume that share callbacks or a group ID will be returned in a way that can verify a completed group share. Therefore:
- Sharing is voluntary and does not block core gameplay.
- The bonus tactical reserve card slot unlocks after 90 seconds of Stage 2 survival. Render snapshot.tacticalSlotCardId as a separate extra slot; it refills after the player deploys it. Call battle.deployCard(cardId, lane, 'hand') for a normal card and battle.deployCard(cardId, lane, 'reserve') for the extra slot, so duplicate card IDs do not consume the wrong slot. It is not unlocked by a forced/unverifiable group-share condition.
- Incoming challenge parameters can seed a local challenge run, but are not proof that a user shared a card to a group.

ProvinceLeaderboard stores the player's contribution only on the current device and generates deterministic ghost competitors. Its UI must show the local-simulation disclaimer. It is **not** a real province-wide leaderboard. A real shared board needs a small serverless data service (for example, a CloudBase/Cloud Function aggregation endpoint); that is separate from—and much cheaper than—real-time multiplayer networking.

## Timing and IAA policy note

- The onboarding tutorial is 45 seconds and is not treated as a normal monetized battle.
- Standard defense runs are 150 seconds by default and must remain inside the strict 90–180 second design range. The choke-point wave phase begins at 60 seconds into the run.
- Do not prolong a match artificially to chase an ad incentive. Public reporting on the August 2026 WeChat IAA update describes a **historical cumulative active-time threshold above three minutes for qualifying paid-acquired or reactivated users**, not a universal per-match requirement for every organic user. Verify the current eligibility, source attribution, incentive programme and revenue share in the live developer/advertising console before making business decisions.
- Balance Stage 2 so a skilled player can win without watching ads. Rewarded ads should offer recovery or convenience, not be the only viable route through a deliberately impossible wall.

## Type checking and validation

This repository keeps the battle simulation engine-independent. The `cocos/` directory is a source payload intended to be copied into a separate Cocos Creator 3.x TypeScript project; it is not a complete Creator project and therefore does not contain Creator-managed engine declarations or `tmp/tsconfig.cocos.json`.

From the repository root, run:

    npm install
    npm run check
    npm test

The repository check type-checks `assets/scripts/game/**/*.ts` only. It deliberately does not pretend to type-check `BattleSceneController.ts` without the real Cocos engine API. Do not add a bare `declare module 'cc'` shim: it hides missing engine declarations instead of validating the controller against Creator's actual API.

For scene-controller validation, copy `cocos/assets/scripts/` into the `assets/scripts/` directory of the host Creator project, open that project in the matching Cocos Creator 3.8.x editor, and let Creator generate its project TypeScript configuration. The host project's `tsconfig.json` should extend Creator's generated `./tmp/tsconfig.cocos.json` so the editor-provided engine declarations and module-resolution settings are used.

GitHub Actions are intentionally not used in this project workflow; repository checks are run locally. The Cocos Creator editor remains the source of truth for the final platform build. A passing repository check does not replace Creator preview, WeChat DevTools, and physical-device testing.


## First playable runtime adapter

The repository now includes `assets/scripts/BattleSceneController.ts`. It creates an asset-free vector battlefield at runtime and connects the existing simulation to touch input, card selection, lane deployment, pause/resume, province selection, tutorial progression and result-chest claiming. This is the first playable integration layer; it intentionally uses original vector shapes instead of placeholder third-party art.

1. Open or create a **Cocos Creator 3.x TypeScript** project.
2. Copy the complete `cocos/assets/scripts/` directory into the project's `assets/scripts/` directory (including `game/`).
3. Create a portrait scene with a Canvas and Camera. Add `BattleSceneController` to the Canvas node.
4. Set the Canvas design resolution to **750 × 1334**, portrait, with a fit policy appropriate for your target devices.
5. Preview in Creator. Complete the tutorial, choose one of the local simulation factions, start a defense run, select a card in the bottom tray, then tap the left or right lane to deploy it.
6. Pause/resume, allow the match to finish, and claim the base result chest. Rewarded ads remain optional and are not required for this playable checkpoint.

### Visual readability follow-up

The first editor screenshot exposed overlapping per-unit name labels and oversized round tower shadows. The controller now removes per-unit text labels, uses deterministic lane formation offsets, adds smaller role/card-specific equipment cues, renders tower shadows as flattened ellipses, and localizes the battlefield title and card names for Chinese-language playtesting. The ellipsis drawing uses the Cocos Creator 3.8 `Graphics.ellipse(cx, cy, rx, ry)` API.

### Combat event-driven presentation

The simulation uses distinct typed events for projectile launch, confirmed combat impact and unit death. Ranged units and towers now enqueue deterministic projectiles with a short fixed travel time; damage is applied only when the projectile reaches a still-valid target. If the target moves during flight, the renderer tracks its current lane position. If the target dies first, the projectile fizzles without applying damage. Melee attacks remain immediate, while lane spells resolve immediately with a dedicated area-impact effect. Siege enemies are preserved as ranged enemy units with their own crossbow silhouette; scouts, brutes and elites also carry distinct visual identity. The Spear Trio card creates three separately targetable fighters while splitting the card's total HP and damage across the group. Frost Turret attaches a timed 55% movement/attack-rate slow to its projectile; the status begins on impact, expires after its configured duration and is shown with a frost ring.

`BattleSceneController` draws projectile trails/arrowheads, melee slash flashes, spell rings, confirmed impact pulses and short team-colored death bursts after defeated units are removed from the simulation.

- Projectile travel and damage resolution run on the fixed 60 Hz simulation clock.
- Pausing freezes both pending projectile resolution and its visual flight; resuming continues from the remaining travel time.
- The queue is cleared at the end of a match and on tutorial completion. A Last Stand pause preserves unprocessed projectiles.
- Visual effects are time-limited and capped (48 projectiles, 48 hit effects, 24 death effects) to prevent unbounded accumulation.
- Subtle footstep/gait motion is visual-only; it does not alter the fixed-step simulation or gameplay positions.
- Friendly units face toward the enemy entrance and enemies face toward the defended towers; the facing transform mirrors equipment and health-bar placement.
- Tower HUD shows live HP percentages and clear stable/warning/critical/destroyed states. Warning and critical towers receive persistent ring cues; tower-damaged events trigger bounded short impact pulses.
- The 45-second tutorial prompt changes with first deployment, frontline observation/energy regeneration, tower-health monitoring and completion.
- The four-card hand shows affordability through dimmed styling. Selecting a card displays its name, cost and deployment instruction; insufficient energy updates as it regenerates. Both lane tap zones receive a subtle overlay and independent availability labels. Only eligible routes are highlighted, unit/building cards preview their deployment point, and spells mark the most advanced living enemy in each eligible lane. Failed deployment taps explain the specific reason (including an empty spell lane), and successful use confirms the lane. The extra tactical reserve slot is a distinct selectable chip and deploys through its own `reserve` source.
- Combat effects are driven by real simulation events, not by looping decorative animations.

The repository's `cc-shim.d.ts` exists only so the engine-independent repository typecheck can resolve the Cocos module in a plain Node environment. The Cocos Creator editor supplies the real `cc` module declarations during an editor build. Do not copy the shim into a Cocos project if the editor reports duplicate declarations; the actual editor project should use its bundled Cocos typings.

**Implementation note:** Terrain is cached in a static Graphics layer. Dynamic units, towers, HUD and time-limited combat effects are rendered separately; effect queues are capped to prevent unbounded growth.

**Not yet verified:** Creator editor compilation, generated WeChat package, device touch scaling, rendering performance or physical-device behavior. Those require opening the project in the installed Cocos Creator version and testing through WeChat DevTools.


### Replay state safety

`startDefenseRun()` rejects calls while the battle is active, in tutorial, or paused. This prevents duplicate taps or scene callbacks from wiping a live match. A new run remains available from the result flow and resets towers, units, energy, hand/deck cursor, tactical slot, pending projectiles and one-per-run reward flags.


### Live lane-pressure HUD

The top HUD compares both routes in real time. Each route displays its living enemy count and a safe, warning or critical label based on normalized enemy progress: warning at 55% progress (or a two-enemy group at 45%), critical at 82% (or a four-enemy group at 45%). The readout ignores defeated/invalid units and evaluates lanes independently. It is a presentation-only summary and does not change combat decisions.


### Enemy class visual emblems

Each enemy displays a small emblem above its health bar. Scout, Raider, Brute, Elite and Siege each have a distinct geometric mark and color palette. The marks are rendered directly with Cocos Graphics and do not create per-unit text nodes or require external art assets.


### Attack anticipation cues

Combat units briefly show a small team-colored weapon-side tell during the final 22% of a valid attack cooldown. The cue is derived from simulation cooldown state and never changes damage timing. Support units are excluded because their cooldown may represent healing rather than an attack. First attacks do not flash prematurely.


### Locomotion and attack follow-through

Unit gait now follows actual normalized-position changes between render frames. The renderer maintains a per-active-unit progress cache and removes entries for departed units. A brief ranged muzzle flash or melee swing/follow-through is shown immediately after a strike, separate from the existing pre-strike anticipation cue. Support healing cooldowns are excluded from weapon effects. All animation is visual-only.


### Input priority and pause control

The pause button is resolved before selected-card lane deployment. Its hitbox follows the visible control with a small touch margin; taps elsewhere on the battlefield retain their deployment behavior. The hit-test helper is engine-independent and regression-tested.


### Result-screen hit testing

Result actions use a pure button hit-test helper aligned to the rendered chest and restart controls. The empty gap between base and triple reward buttons, and decorative portions of the result panel, do not trigger either action. Boundary and invalid-coordinate cases are regression-tested.


### Intermission province board and challenge sharing

The live Cocos scene now integrates ProvinceLeaderboard: run results add local contribution points and the intermission menu can open a board that labels all rival entries as simulated and explicitly says scores are not shared. The adjacent share action is optional and user-initiated. Its challenge ID contains an allow-listed province and validated calendar day; a recipient's supported WeChat launch/enter query is parsed and applied to the next defense run so both players use the same deterministic province/day seed. Invalid challenge values are ignored.


The Cocos scene also listens for WeChat show events, not just the cold-launch options. A valid incoming challenge opened while the game is already alive is queued for the next run; an active battle's province/seed is never mutated mid-match. The WeChat show listener is detached when the scene is destroyed.

The initial challenge resolver prefers a valid `getEnterOptionsSync()` query and falls back to `getLaunchOptionsSync()` only when the current enter query does not contain a valid challenge. This avoids a non-null launch-options object masking the actual entry challenge.


### Modal and picker input

Last Stand buttons and province picker buttons use dedicated engine-independent hit-test helpers with finite-coordinate guards. Touches outside visible controls are inert instead of being coerced into a reward or province choice. Boundary cases are regression-tested.


### Rewarded ad error isolation

AdManager binds native callbacks to a specific ad-object generation. Timeout/error/reset quarantines that object for the current configuration because native close events contain no request identifier. Stale callbacks are ignored, and an older request cannot clear the busy flag of a newer request after reconfiguration.


#### WeChat rewarded-video singleton setup

`AdManager.configure()` is idempotent when called again with the same WeChat API object and Ad Unit ID. It preserves the existing rewarded-video instance, its one-time `onClose` / `onError` subscriptions, and a quarantined state after native failure. Only a genuinely different API object or placement invalidates that configuration generation.

`resetInFlightRequest()` settles the current placement immediately via the non-ad fallback path, quarantines the active ad instance, and ignores any late native close callback. It does not leave the awaiting UI blocked until the hard timeout.

The reward request is checked again after `load()` and before `show()`. A reset during loading cannot leave a late async continuation that opens the ad after the reward modal has been dismissed.


### First production-pipeline prototype: Squire sprite

- Prototype PNG: `assets/resources/art/characters/squire/squire.png` (278×320, transparent, approximately 22 KB).
- Runtime resource address: `art/characters/squire/squire`. The scene loads it as an `ImageAsset`, creates a `SpriteFrame` with `SpriteFrame.createWithImage`, then assigns it to a custom-size Cocos `Sprite`.
- Only friendly `cardId === 'squire'` units currently resolve to the `unit-squire` art key. Enemy units, buildings and all other cards remain on the vector renderer until matching original assets are ready.
- Character nodes are cached by combat-unit ID and removed when the corresponding unit leaves the battle snapshot. Their position uses the same visual pose function as the vector overlays, so movement bob and strike follow-through stay synchronized.
- The sprite layer sits above the cached battlefield and below the dynamic Graphics layer; health bars, enemy emblems, hit effects and UI remain renderer-owned overlays.
- Missing or failed image imports leave the original vector Squire intact. Cocos Creator generates import metadata when the PNG is first imported into the editor project.
- The image is an AI-generated style prototype, not a final approved release asset. Review orientation, silhouette, sprite scale and legibility in Cocos Preview before producing more characters.


## Current TapTap duel scene (separate from the legacy WeChat mode)

**Visual direction locked:** TapTap uses the painted 2.5D path (2D sprites + 2D skeletal animation, fixed elevated battlefield camera). See [TAPTAP_2D_ART_PIPELINE.md](TAPTAP_2D_ART_PIPELINE.md) for the DGX Spark concept brief, palette-only faction workflow, Squire proof pack, staging paths and approval criteria. The current Preview is still a vector-art technical prototype; successful interaction testing is not art approval.

The TapTap duel vertical slice uses an isolated Cocos component:

- `assets/scripts/DuelBattleSceneController.ts` — creates the portrait vector arena and HUD, handles card selection/deployment, pause/lifecycle and replay.
- `assets/scripts/duel/DuelMatchRuntime.ts` — fixed 60 Hz stepping, AI scheduler integration, bounded frame catch-up and pause control.
- `assets/scripts/duel/DuelScenePresenter.ts` — pure rendering projection and player-relative touch mapping. It has no Cocos imports and is covered by Node tests.

To preview this mode in the host Cocos Creator 3.8.8 project:

1. Copy the complete `cocos/assets/scripts/` tree into the host project's `assets/scripts/` tree. Do not replace or delete the legacy controller. When approved TapTap art is added, copy only `cocos/assets/resources/taptap/` into the host project's `assets/resources/taptap/`; do not copy quarantined or unapproved prototype art.
2. Open the host project in Creator and create a portrait scene with a Canvas and its UI Camera.
3. Set the Canvas design resolution to **750 × 1334** and add `DuelBattleSceneController` to the Canvas root.
4. Run Creator Preview. The bilingual home screen appears first and shows the fixed eight-card starter deck. Tap **START BATTLE / 开始战斗** to begin the baseline AI match.
5. Tap one of the four cards, then tap a legal deployment area in the lower half of the board. Use the upper-right control to pause/resume.
6. Allow a match to end. Test **PLAY AGAIN / 再来一局**, then test **MAIN MENU / 返回主菜单** and start a fresh battle.

The home screen currently previews the fixed starter deck; an editable deck builder and persistent settings are not implemented yet. The first pass uses runtime-generated vector graphics, not production tower/unit artwork or skeletal animation. Two bridge visuals are rendered, but physical bridge/pathfinding constraints are not yet part of the duel simulation. The component is not type-checked by the repository's Node-only tsconfig because the real `cc` module declarations are supplied by Creator; the editor and Preview are the source of truth for this integration. Do not mark the Cocos playable gate complete until it has been opened and exercised in Creator 3.8.8.


### TapTap Creator smoke-test record

On 2026-12-25 the user confirmed that Cocos Creator **3.8.8** compiled the TapTap scene and Preview showed the Home screen. Start Battle, card selection, legal unit deployment and Pause/Resume all worked; no Console errors were reported. Match completion/result actions, repeated replay cycles, production-art import, Android packaging and physical-device behavior have not yet been verified. The current visual result remains a vector-art technical prototype, not release-quality art.
