# Clash Kingdom — WeChat Mini Game

Clash Kingdom is an original two-lane, two-bridge tower-defense card battler for WeChat Mini Game. The target runtime is **Cocos Creator 3.x + TypeScript** with offline-first PvE waves and deterministic local ghost factions.

## Product and technical specifications

- [SPEC.md](./SPEC.md) — three-stage product plan: playable core, retention, then first 1,000 users and IAA.
- [SDD.md](./SDD.md) — Cocos Creator / TypeScript architecture and battle simulation design.
- [cocos/README.md](./cocos/README.md) — Cocos project setup, scene/prefab wiring, WeChat ad integration and limitations.

## Cocos TypeScript source

The new game modules live in cocos/assets/scripts/game/:

- BattleManager.ts — fixed-60Hz two-lane battle simulation, towers, units, energy, hand, pause/resume and results.
- WaveSpawner.ts — guaranteed-clear tutorial, 60-second choke-point waves and deterministic local ghost factions.
- AdManager.ts — rewarded-video wrapper, completion-only grants, one daily local fallback pass and optional challenge sharing.
- RewardedBattleHooks.ts — revive, overdrive, Mythic hand replacement and post-match chest multiplier.
- DeckAndCardData.ts — 12 data-driven cards and the JSON-schema-like card contract.
- ProvinceLeaderboard.ts — local-only contribution board with simulated rival entries.
- BattleTypes.ts — shared TypeScript state/event contracts and the two-bridge layout.

The simulation modules are engine-independent TypeScript. Cocos Creator owns the scene, Nodes, Prefabs, art, animation, UI and WeChat build. The repository does **not yet contain a finished Cocos scene, art bundle or mapped Prefabs**; create a Cocos Creator 3.x TypeScript project and follow cocos/README.md to wire the scene.

## Gameplay direction

- One player defends two Princess Towers and one King Tower.
- Two lanes, with one bridge in each lane.
- First-time 45-second tutorial with a one-time starter chest.
- Province/city selection seeds a fictional local ghost faction.
- Standard 150-second defense run; Stage 2 pressure begins at 60 seconds.
- No real-time PvP server or matchmaking.
- Optional rewarded-video recovery/convenience actions; core runs must remain winnable without ads.
- A bonus reserve card slot unlocks after 90 seconds of Stage 2 survival.
- Province rankings are explicitly labelled as local simulations until a shared serverless aggregation service exists.

## Checks

From the repository root:

    npm install
    npm run check
    npm test

Run these locally before pushing. GitHub Actions are intentionally not part of the current workflow.

## Legacy prototype

The root-level index.html, src/ JavaScript and old entry files are retained as a reference prototype during migration. They are not the target production runtime for the new Cocos architecture.

## Originality and platform policy

Use an original brand, characters, art, UI identity, writing, sound and game balance. Do not copy third-party game assets, logos or characters. Do not require users to share to a group to access core gameplay or rewards that depend on detecting an unverifiable group-share callback.
