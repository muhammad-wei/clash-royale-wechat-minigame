# Clash Kingdom — Production Art Asset Inventory

**Audit ref:** feat/stage-1-playable-mvp at 6695135c5899b33e9b3739da8f99d2a7daea0f6d  
**Target:** Cocos Creator 3.8.8 / portrait 2.5D WeChat Mini Game  
**Status:** Repository/source audit; no claim of Cocos editor or device verification

This is the working source of truth for what exists, what is only a vector/runtime placeholder, and what still needs production art. Keep this file synchronized whenever an asset is created, approved, integrated or retired.

Status terms:
- **Prototype:** a real file/code path exists, but it is not an approved production asset.
- **Vector fallback:** the runtime draws the element with Cocos Graphics; no production art file exists.
- **Not started:** no production asset has been identified in the current branch.
- **Planned:** a logical gameplay key or production requirement exists, but its visual asset is not implemented.

## 1. Current repository reality

| Area | Verified current state |
| --- | --- |
| Renderer | Runtime-generated BattleSceneController; cached static terrain Graphics and dynamic Graphics/UI layers |
| Character image | One transparent Squire PNG at cocos/assets/resources/art/characters/squire/squire.png, 278×320 |
| Sprite catalog | BattleSpriteCatalog.ts contains only unit-squire, with a 50×58 runtime size; it resolves only for player-side non-building units |
| Character presentation | Controller loads the image as ImageAsset, creates SpriteFrame, and attaches a Cocos Sprite node per active unit ID |
| Rig/animation | No Spine skeleton data, atlas, rig project or production animation clips are present in the current art tree |
| Other character/building art | Vector/Graphics fallback; no production sprite/Prefab bundle found |
| Scene/prefabs | No serialized Cocos scene or production Prefab bundle is present in this branch; editor scene assembly remains an external integration step |
| Audio | No production audio assets are present in the current Cocos art tree |
| Runtime safety | The vector renderer remains the fallback if the Squire image fails to load |

The Squire PNG demonstrates resource-backed sprite loading only. It is not a complete rigged unit, does not provide an enemy palette skin, and has not been accepted as production art.

## 2. Character and unit assets

The twelve card definitions in DeckAndCardData.ts are the gameplay source for the current art roster. Each archetype must be visually consistent across factions: one canonical design, one shared rig/animation set where rigged, and palette-only faction variants.

| Logical key / card | Type | Current art status | Production requirement | Priority |
| --- | --- | --- | --- | --- |
| unit-squire / Squire | Humanoid unit | **Prototype:** static player-side PNG only | One canonical Squire design; shared 2D rig; player and enemy palette skins with identical geometry; idle/move/attack/hit/death; spawn optional | P0 |
| unit-shieldbearer / Shieldbearer | Humanoid unit | Vector fallback | Decide whether it shares a humanoid rig family; same base design on both sides, palette-only faction change | P1 |
| unit-ranger / Ranger | Humanoid unit | Vector fallback | Reuse a rig family if proportions fit; equipment is archetype-level and identical across factions | P1 |
| unit-longbow / Longbow Adept | Humanoid unit | Vector fallback | Reusable humanoid rig; ranged attack/release animation; identical bow design across factions | P1 |
| unit-spear-trio / Spear Trio | Three-unit squad | Vector fallback | Three instances of one shared character model/rig and one faction skin; never three separately authored fighters | P1 |
| unit-bombardier / Bombardier | Humanoid unit | Vector fallback | Shared humanoid rig if proportions fit; ranged/throw release clip and common hit/death clips | P1 |
| unit-bridge-runner / Bridge Runner | Humanoid unit | Vector fallback | Shared humanoid rig where feasible; role cues must not create faction-specific body models | P1 |
| unit-field-medic / Field Medic | Humanoid support | Vector fallback | Shared humanoid rig where proportions fit; heal/cast presentation and ranged fallback attack | P1 |
| unit-tempest-titan / Tempest Titan | Heavy unit | Vector fallback | One canonical heavy archetype and one shared rig across factions; separate rig family only if approved proportions require it | P1 |
| Enemy kinds: Scout, Raider, Brute, Elite, Siege | Wave roster roles | Typed EnemyKind marks and provisional vector role cues | Map each role to a canonical unit archetype; if a new archetype is required, its same model must be available to either faction. Keep enemy-kind marks as renderer overlays, not body redesigns | P0 mapping / P1 art |

**Rig family rule:** Reuse a skeleton across card archetypes only when body proportions, attachment points and motion requirements genuinely match. Do not force a giant/heavy body onto a light-infantry rig merely to reduce asset count. Faction counterparts always share the exact same archetype source.

## 3. Buildings and defensive structures

| Logical key | Runtime role | Current art status | Production requirement | Priority |
| --- | --- | --- | --- | --- |
| tower-princess-left, tower-princess-right | Two lane towers | Vector Graphics fallback | One canonical Princess Tower asset instanced twice; avoid drawing two subtly different towers | P0 |
| tower-king | Central tower | Vector Graphics fallback | One King Tower asset with clear scale hierarchy and readable HP states | P0 |
| building-ballista | Deployable defensive structure | Vector fallback | Static illustrated body plus projectile/attack presentation and damaged/destroyed state | P1 |
| building-frost-turret | Deployable defensive structure | Vector fallback | Static illustrated body plus frost projectile, slow ring and damaged/destroyed state | P1 |
| bridge-left, bridge-right | Lane bridges | Vector Graphics fallback | One canonical bridge kit instanced at both lane positions; keep path/water edges seamless | P0 |

Buildings generally do not need a humanoid skeleton. Use static sprites with small component animations only where useful.

## 4. Battlefield and environment

| Asset group | Current state | Production requirement | Priority |
| --- | --- | --- | --- |
| Grass/ground base | Cached Graphics | Painted base texture/sprite with safe contrast under characters and UI | P0 |
| River/water | Cached Graphics | Seamless or reusable water surface; restrained motion only if performance permits | P0 |
| Lane/path surfaces and borders | Cached Graphics | Reusable painted path and boundary pieces that preserve lane readability | P0 |
| Bridge deck / stone edging | Bridges currently drawn with Graphics | Reusable bridge pieces aligned to the existing two-lane perspective | P0 |
| Moss, rocks, vegetation, wall fragments | No production assets | Small modular accents, used sparingly and only where they do not obscure targeting | P2 |
| Battlefield background composition | Vector/runtime blockout | One coherent arena background treatment; not a static screenshot pretending to be an interactive map | P1 |

## 5. Card art and UI

| Asset group | Current state | Production requirement | Priority |
| --- | --- | --- | --- |
| Twelve card illustrations | No production card-art set identified | Original illustrations for all current card definitions; reuse canonical unit/building artwork where appropriate | P1 |
| Card frame / rarity / energy treatments | Runtime vector UI | Bespoke frame system and clear cost/rarity states; dynamic text and costs stay as Cocos UI | P1 |
| Energy/resource icons | Runtime vector/text | Consistent icon set with clear states | P1 |
| Tower HP, lane pressure and warning states | Runtime vector/text | Refined UI icons/rings/indicators; keep numerical labels engine-rendered | P1 |
| Deployment lane highlights/drop marker | Runtime overlays | Refined low-opacity overlays and clear available/unavailable states | P1 |
| Tutorial, intermission, pause and result panels | Runtime Graphics/labels | Production panel/background/button-state assets; all text remains dynamic | P1 |
| Province board and challenge presentation | Runtime UI | Original local-simulation visual treatment and clear disclaimer hierarchy | P2 |

Card art must not reproduce another game's card frame, icon placement, cost badges or layout.

## 6. Combat effects and projectiles

The current controller already renders bounded, event-driven vector feedback for projectiles, impacts, deaths, slow and healing. These are functional placeholders, not a finished VFX library.

| Effect | Current state | Production asset requirement | Priority |
| --- | --- | --- | --- |
| Melee anticipation / swing / confirmed hit | Vector Graphics and cooldown-derived cues | Short weapon arc, contact flash and restrained impact | P1 |
| Arrow / bolt / Ballista projectile | Vector trail/arrowhead | Readable projectile, trail and impact pair | P1 |
| Meteor Fall | Vector spell ring/impact | Cast cue, falling meteor, ground impact and short residual | P1 |
| Frost Turret slow | Vector projectile and status ring | Frost shot, impact and timed slow ring | P1 |
| Field Medic heal | Vector floating +HP/status feedback | Heal pulse and restrained positive feedback | P1 |
| Unit deployment | Simple visual placement feedback | Optional spawn/dust/rally effect; must not delay card deployment | P2 |
| Unit death | Bounded vector death burst | Short archetype-appropriate defeat effect; keep silhouette readable | P1 |
| Tower damage / destroyed | Vector rings and pulses | State ring, impact flash and optional debris; tower state remains simulation-driven | P1 |

Effects are renderer-owned and must be driven by the existing typed simulation events. Use pooling or explicit caps; do not create unbounded transient nodes.

## 7. Animation coverage

| Asset family | Required baseline |
| --- | --- |
| Humanoid unit | idle, move, attack, hit, death; spawn optional |
| Ranged unit | Baseline plus a clear attack_ranged / release action when needed |
| Support unit | Heal/cast action; retain a separate ranged attack only if gameplay fallback is used |
| Heavy unit | Same semantic clip keys; timing and weight may differ by archetype but must be shared by both factions |
| Building | idle, attack, damaged, destroyed only where the structure benefits |
| Environment | Static first; optional loops only for water, flags, fire or similar accents |
| VFX | Event-triggered one-shots; no looping damage/effect animation that can drift from battle state |

All character animation clips and pose timing are shared across factions. Only color skin changes.

## 8. Production order and acceptance gates

### P0 — Prove the reusable pipeline

- One Squire source design and one shared 2D rig.
- Two palette-only faction skins, aligned with identical geometry and equipment.
- Idle, move, attack, hit and death clips.
- One Princess Tower, one bridge/terrain slice and one Squire card illustration in the approved style.
- Cocos Creator 3.8.8 import, runtime skin selection, actual battle-scale preview and WeChat DevTools verification.
- Confirm no visible alpha fringes, pivot drift, animation mismatch or performance problem.

### P1 — Complete playable roster presentation

- All eight starter-deck and required tutorial/standard-run units have approved art, using shared rig families where valid.
- King/Princess Towers, Ballista, Frost Turret and bridges are production-ready.
- Card art, primary HUD assets, attack/projectile/impact/healing/frost/death effects are integrated.
- Both factions use the same canonical character/building models with palette changes only.

### P2 — Presentation polish

- Progression-only card art and secondary props.
- Ambient environment loops, refined panel transitions and optional decorative effects.
- Complete audio set and additional impact/reward polish.

Do not bulk-generate every card before P0 is accepted.

## 9. Definition of done

An item is not **Production-ready** until:
1. It has a canonical source file and a registered logical key.
2. It has approved dimensions, pivot, palette and any required animation states.
3. It passes the faction-sharing rule where applicable.
4. It imports and renders in Cocos Creator 3.8.8.
5. Its behavior is driven by the intended renderer/simulation contract.
6. It has passed battle-scale review and WeChat runtime checks where applicable.
7. The inventory row is updated with final paths, status and verification evidence.
