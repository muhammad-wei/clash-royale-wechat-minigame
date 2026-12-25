# Clash Kingdom — TapTap Product Specification

**Status:** Active product source of truth  
**First platform:** Android  
**Distribution target:** TapTap  
**Engine:** Cocos Creator 3.8.8  
**Initial mode:** Offline single-player versus tactical AI  
**Languages:** Simplified Chinese and English  
**Monetization at first release:** None

> This specification supersedes the historical WeChat Mini Game / wave-defense / IAA requirements previously documented here. Legacy code may remain temporarily in the repository, but it is not part of the current product.

## 1. Product vision

Clash Kingdom is an original real-time tactical card battler. Two rival kingdoms contest a compact battlefield with two lanes and two bridges. Each side manages an identical type of deck, rotating hand and regenerating energy pool, deploying units, defensive structures and spells to break the opposing keep while protecting its own.

The first release is a polished offline game against an AI opponent. It must feel like a complete strategy game, not a wave-survival prototype or a thin reskin of an existing title.

## 2. Product principles

1. **Original IP.** All names, characters, silhouettes, art, animation, sound, UI, effects and writing must be original. Genre conventions may inform the design; proprietary expression must not be copied.
2. **Rule symmetry.** Human and AI seats share the same battle state model, card catalogue, energy rules, hand cycling, deployment validation, targeting and combat resolution. Only decision-making and input differ.
3. **Tactical agency.** Winning must depend on lane choice, timing, resource management, counters and pressure—not predetermined enemy waves.
4. **Offline-first.** The first release must be fully playable without login, network access, matchmaking or a backend.
5. **Quality over feature count.** A small, balanced, readable card set and complete match loop are preferable to many shallow systems.
6. **Presentation serves readability.** Unit silhouettes, team identity, attack telegraphs, health and deployment zones must remain clear on phone screens.

## 3. Target player experience

A player should be able to:
- understand the objective and deployment rules without a long tutorial;
- inspect the four-card hand, card costs and current energy at a glance;
- deploy cards to either lane within their legal territory;
- recognize immediate threats and understand why a lane is under pressure;
- counter an opponent's composition and adapt when a tower falls;
- finish a short match with a clear victory, defeat or draw result;
- replay quickly and improve through learning rather than grinding.

## 4. Match rules

### 4.1 Battlefield

- Two lanes: left and right.
- One bridge per lane, positioned near the center.
- Each side owns two lane towers and one central keep.
- North and south are simulation seats, not fixed player/enemy roles.
- Both seats use mirrored structure stats and the same combat rules.
- Deployment occurs on the deploying side's half, within a validated depth range.

### 4.2 Resources and cards

- Each side has its own energy pool, capped at 10.
- Energy regenerates continuously at the same configured rate for both sides.
- Each side has an eight-card deck and a four-card hand.
- Playing a card spends its listed energy cost, moves it to discard and draws the next card.
- When the draw pile empties, discard is deterministically shuffled back into the draw pile.
- Both sides use the same card definitions. Initial card catalogue is a prototype balance set and must be playtested before release.
- A rejected deployment must not change energy, hand, deck, discard, units or towers.

### 4.3 Combat

- Simulation runs at a deterministic fixed 60 Hz step.
- Units move toward the opposing structures unless they are stationary buildings.
- Units prioritize a valid opposing unit in their lane and attack when in range; otherwise they attack the lane tower, then the keep after the lane tower is destroyed.
- Towers defend their lane. The keep can defend against a lane only after that lane's tower has fallen.
- Destroying the opposing keep wins the match.
- At the match time limit, compare remaining structure health as a normalized total; higher score wins, equal score draws.
- Pause, rendering frame rate, audio, animation callbacks and UI must never change simulation outcomes.

The current simulation is an early rules foundation. Ranged and tower projectile travel plus batched damage resolution are implemented in the domain prototype. Area-of-effect unit attacks, healing, status effects, collision spacing, pathfinding and richer target priorities are not yet implemented and must be designed and tested before release.

## 5. AI opponent

- AI controls a complete participant state, not a scripted enemy spawn list.
- AI uses the same hand, deck, energy and deployment command interface as the human.
- It must evaluate threats, lane pressure, card cost and available counters.
- AI decisions must be deterministic for a given state and configuration during the initial offline mode.
- Difficulty should come from decision quality and reaction policy, not hidden resource advantages.
- AI must never access information the player cannot see unless a future difficulty setting explicitly discloses an intentional handicap.

The current AI module is a baseline heuristic, not release-quality opponent behavior. A deterministic fixed-tick scheduler now controls its decision cadence and applies commands through the shared deployment validator; Cocos scene integration and full-match playtesting remain outstanding.

## 6. Visual direction and asset rules

- Original painterly 2.5D fantasy battlefield: weathered stone, timber, moss, restrained metalwork and readable silhouettes.
- Friendly palette: teal / steel-blue.
- Opposing palette: oxide-red / dark iron.
- **Shared character model rule:** both factions use the same base model, proportions, silhouette, equipment structure, weapon, rig and animation clips. Faction distinction is achieved through material/palette variants only.
- Preserve neutral material regions such as skin, leather, wood and metal when applying faction palettes.
- Character rigs and animation must drive movement, attacks, hit reactions and defeat states. Gameplay remains authoritative; animation events cannot decide damage or match outcomes.
- The asset pipeline must deliver usable game assets, not concept art alone: source files, texture/material masks, rig, animation clips, exported runtime data, thumbnails/icons and licensing/provenance notes.

## 7. Platform and release scope

### Included in first release

- Cocos Creator 3.8.8 Android build.
- Offline single-player battle against AI.
- Home screen, deck selection, battle HUD, pause/settings, result and replay.
- A small balanced starter card set.
- Local settings and progression only where they improve the core loop.
- Simplified Chinese and English.
- Responsive layout for common Android phone aspect ratios.
- Clear privacy, permissions and attribution disclosures appropriate to the shipped build.

### Explicitly excluded from first release

- WeChat Mini Game runtime, WeChat APIs and WeChat DevTools.
- Rewarded ads, interstitial ads, IAP and ad-driven balancing.
- Online PvP, matchmaking, accounts, cloud saves and leaderboards.
- Mandatory login, social sharing or referral gates.
- Complex guilds, clans, battle passes and live operations.

## 8. Acceptance gates

### Gate A — simulation foundation

- Both seats can deploy any legal card through the same command API.
- Equivalent mirrored commands create equivalent unit stats and resource changes.
- Rejected commands are atomic.
- Deterministic fixed-step simulation produces identical state from identical seed, commands and tick sequence.
- Melee strikes and projectile impacts are batch-resolved so entity ID iteration order does not decide whether a unit killed during a tick completes its already-qualified attack.
- Ranged units and towers launch deterministic projectiles; damage applies on impact, and projectiles aimed at destroyed targets do not apply damage.
- Towers, unit combat, keep destruction and time-limit result are covered by tests.
- AI emits legal commands and never receives extra resources.
- AI decision cadence is deterministic in simulation ticks and stops after match end.

### Gate B — playable Cocos vertical slice

- Home → match → result → replay works in Creator Preview.
- Touch deployment and HUD are legible and responsive on phone aspect ratios.
- AI can play a full match without wave-spawner behavior.
- No blocking console errors, missing required assets or stuck match states.
- Pause/resume does not advance simulation while paused.

### Gate C — production-ready content

- Core cards have distinct tactical roles and readable counterplay.
- Both factions share the same base character models and animations with material variants.
- All required animations, effects, audio and UI assets are integrated.
- Match duration, AI difficulty and card balance are playtested.

### Gate D — Android release candidate

- Android build installs and runs on at least one physical device.
- Test low, medium and high supported screen sizes / aspect ratios.
- Verify lifecycle interruption, audio focus, persistence and performance.
- No critical crashes, softlocks, progression loss or unfair AI advantage.
- Store listing, screenshots, age/content declarations, privacy information and third-party asset attribution are ready for TapTap review.

A gate is complete only when its evidence is recorded. Code existing is not proof of editor, device or release validation.
