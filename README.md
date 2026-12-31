# Clash Kingdom — TapTap Android

Clash Kingdom is an original, offline-first real-time tactical card battler for Android, with TapTap as the first distribution target. It is inspired by the broad strategy genre, not a reuse of another game's characters, art, names, sounds, UI or proprietary content.

## Current product direction

- **Platform:** Android first; Cocos Creator 3.8.8.
- **Mode:** single-player battles against a tactical AI opponent. No online PvP or matchmaking in the first release.
- **Battlefield:** two lanes and two bridges, with two lane towers and one keep per side.
- **Rules:** both sides use the same deck, hand, energy, card catalogue, deployment validation, unit rules and tower combat.
- **Presentation:** original painterly 2.5D fantasy. Both factions share the same base character meshes/rigs/animations; palette and material variants distinguish teams.
- **Monetization:** no ads or IAP in the initial release. Prioritize a complete, fair and polished game.

## Engineering status

The current development line is `feat/taptap-symmetric-battle-core`.

| Area | Status |
|---|---|
| Engine-independent deterministic duel state | Initial implementation |
| Symmetric card deployment and energy | Initial implementation |
| Fixed 60 Hz simulation with batched simultaneous damage | Initial implementation |
| Baseline tactical AI with lane-threat and spell-area evaluation | Initial implementation |
| Automated duel tests | Added; local execution still required |
| Cocos scene integration | Basic Creator 3.8.8 compile and Preview interactions user-confirmed; full result/replay and device checks remain |
| Rigged character production assets | Not started; Squire concept proof is P0 |
| Android build and device verification | Not started |

## Architecture

- `cocos/assets/scripts/duel/DuelTypes.ts` — symmetric match, participant, tower, unit and command contracts.
- `cocos/assets/scripts/duel/DuelBattle.ts` — deterministic fixed-step battle simulation, batched damage, projectile travel and the single shared card-deployment entry point.
- `cocos/assets/scripts/duel/DuelAI.ts` — deterministic tactical baseline AI. It emits the same commands a human controller uses.
- `cocos/assets/scripts/game/DeckAndCardData.ts` — shared card catalogue and starter deck.
- `cocos/tests/duel.test.ts` — 19 tests covering symmetry, deployment, deck cycling, energy, melee, projectile travel, match resolution and AI decisions.

Legacy WeChat entry points, ad hooks, wave spawner, sharing and local province leaderboard are not part of the TapTap product direction. They remain in the historical source tree temporarily so this migration does not destroy prior work; new TapTap systems must not depend on them.

## Local verification

From the repository root:

```bash
npm install
npm run check
npm run test:cocos
```

The engine-independent tests do not replace opening the project in Cocos Creator 3.8.8, Preview validation, Android export, or physical-device testing. Do not report those platform checks as passed until they have actually been run.

## Art production

- [Painted 2.5D art pipeline](./cocos/TAPTAP_2D_ART_PIPELINE.md) — P0 proof pack and DGX Spark generation.
- [Art direction](./cocos/ART_DIRECTION.md) — camera, style and faction palette rules.
- [Art Bible](./cocos/ART_BIBLE.md) — rig and animation standards.
- [Asset inventory](./cocos/ASSET_INVENTORY.md) — current asset state.
- [Art tooling](./tools/art/README.md) — Squire generator and palette exporter.

## Product documents

- [SPEC.md](./SPEC.md) — current TapTap product requirements and acceptance gates.
- [SDD.md](./SDD.md) — current technical architecture and simulation contracts.
