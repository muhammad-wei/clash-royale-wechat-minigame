# TapTap — Painted 2.5D Art Pipeline

**Status:** Direction A selected on 2026-12-25; first proof pack not yet produced or approved  
**Runtime:** Cocos Creator 3.8.8  
**Presentation:** 2D sprites and 2D skeletal animation in a fixed elevated 2.5D portrait battlefield  
**Primary art pipeline:** DGX Spark for concept generation; Mac for source cleanup, Cocos integration and device validation

## 1. Locked visual decision

TapTap uses **high-quality hand-painted 2.5D fantasy art**, not full 3D models and not procedural vector characters.

The battlefield should read as a compact, physical frontier-fantasy diorama: weathered limestone keeps, aged timber bridges, layered grass and stone paths, shallow blue-green water, moss and restrained vegetation. Characters use expressive but grounded proportions, painterly material transitions, clean silhouettes and selective highlights. The result should feel like a coherent illustrated strategy world rather than a collection of unrelated AI images.

Keep the current portrait, fixed elevated top/front camera. Keep two lanes and two bridges legible. All environment, unit and structure assets must share the same camera angle, light direction, scale language and material treatment.

### Visual quality target

- Hand-painted 2D character and environment art with visible but controlled brush texture.
- Broad readable material masses, subtle edge wear, soft faceting and warm directional light.
- Grounded contact shadows; no floating characters or detached feet.
- Dense enough to feel authored, restrained enough to remain clear at actual phone size.
- Deep river teal / muted steel blue for the player faction; oxide red / burnt umber for the opponent; shared neutral iron, leather, wood, skin, stone and vegetation.
- Bespoke parchment, dark blue-green and weathered-bronze UI surfaces, with custom card illustrations and resource iconography.

Do not use flat vector silhouettes as final character art, low-poly 3D renders, generic glossy plastic, photorealistic asset dumps, noisy micro-textures, stock-art collage, or copied layouts/characters from another game.

## 2. Non-negotiable production rules

1. **One canonical model per archetype.** Player and opponent versions have exactly the same body, equipment, silhouette, proportions, rig, attachments, pivots and animation timing.
2. **Faction palette only.** Derive the opponent palette from the approved canonical source using material masks. Never generate a separate opponent character image.
3. **Simulation owns gameplay.** Cocos positions sprites from the simulation snapshot. Animation must never move units along lanes, decide hits or change combat values.
4. **Renderer owns presentation.** Health bars, team markers, class emblems, damage numbers, status rings and VFX remain separate from the character artwork.
5. **No bulk generation before proof approval.** The Squire, one tower, one bridge/terrain slice and one card illustration must pass the proof gate first.
6. **Keep quarantined or rejected art out of runtime assets.** Generate and review in staging outside `cocos/assets/resources`. Do not overwrite or silently promote any existing prototype PNG.

## 3. First proof pack (P0)

Produce these assets as one coherent miniature visual system:

| Proof asset | Purpose | Minimum acceptance |
|---|---|---|
| Canonical Squire | First reusable humanoid archetype | Full body, readable silhouette, suitable for clean layer separation and 2D rigging |
| Squire material mask | Derive faction palette | Cloth, painted armor and faction trim isolated; neutral skin/leather/iron remain unchanged |
| Opponent Squire skin | Verify shared model rule | Pixel-aligned output derived from the same source and mask; identical alpha and dimensions |
| Squire 2D rig | Verify animation pipeline | One shared rig with idle, move, attack, hit and death clips |
| Border-watch tower | Establish building treatment | Compact weathered masonry, timber and defensive platform; transparent sprite, clean ground footprint |
| Bridge + terrain slice | Establish environment treatment | Painted grass, stone path, river edge and timber bridge with consistent top/front perspective |
| Squire card illustration | Establish card-art quality | Original painted vignette; no game UI copied from another title |

The first static image is a concept/source candidate, not a production-ready rig. Generated art must be manually cleaned, separated into riggable layers, masked and reviewed before runtime import.

## 4. Squire concept-generation brief (DGX Spark)

Use Qwen-Image-2512-Lightning on DGX Spark for concept exploration. Generate **one canonical Squire only**. Do not ask the model for blue and red versions in separate generations.

### Main prompt

> Create one original full-body Squire infantry character for a premium hand-painted 2.5D fantasy strategy game. The design belongs to a weathered frontier kingdom: a capable young foot soldier with compact heroic proportions, a practical rounded steel cap/helmet, layered muted-steel armor, dark weathered leather straps, a deep river-teal cloth tabard, a small functional shield and a simple short sword. Give the face and equipment a memorable but restrained identity; avoid exaggerated toy proportions.
>
> Show the character in a consistent elevated top/front three-quarter strategy-game view, facing toward the top edge of the image as if advancing up a portrait battlefield. Keep the entire body, shield, weapon and both feet visible. The feet must meet one clear ground-contact baseline. Use broad hand-painted material shapes, subtle brush texture, soft faceting, selective warm edge highlights, realistic material separation and a soft compact contact shadow. Use one warm key light from the upper left. The character must remain immediately recognizable when reduced to approximately 50 by 58 pixels.
>
> Single isolated character, centered, consistent proportions, clean outer silhouette, no cropped equipment. Plain neutral background for clean extraction (or transparent alpha when the workflow supports reliable transparency). Original design only.

### Negative prompt / rejection list

> No text, logo, watermark, card frame, interface, second character, alternate faction version, background scene, ground platform, action blur, excessive particles, photorealism, 3D render, low-poly geometry, flat vector shapes, anime styling, plastic gloss, oversized fantasy weapon, faction-specific opponent redesign, cropped feet, cropped shield, or inconsistent perspective.

### Review before rigging

- Inspect the source at full resolution and as a 50×58 pixel thumbnail.
- Confirm feet, shield, sword, helmet and body silhouette are all intact.
- Reject tiny details that collapse into noise at battlefield size.
- Keep editable source/layers. Do not rely on a flattened PNG as the only retained source.
- Manually separate torso, head/helmet, upper/lower arms, hands, upper/lower legs, feet, shield, weapon, straps and cloth panels with clean overlap and pivots.
- If generated alpha has fringes or holes, repair it in the source editor; do not hide defects with a runtime outline.

## 5. Faction palette derivation

The approved Squire source is the only canonical geometry. Create a same-size RGB material mask:
- Red channel: faction cloth/tabard.
- Green channel: painted armor/enamel.
- Blue channel: faction trim/insignia.
- Black/transparent: skin, leather, neutral iron, weapon, wood, shadow and all unchanged regions.

Use the existing `tools/art/export_faction_skins.py` with explicit source/mask/output paths to derive the opponent skin. Its output must preserve source dimensions, alpha and all unmasked pixels. The opponent version is not accepted if shape, equipment, pose or silhouette differs by even one independently authored design decision.

Store the canonical source, masks and rig source outside runtime resources. Suggested staging layout:

```text
art-source/taptap/
  characters/squire/concept/
  characters/squire/layers/
  characters/squire/masks/
  characters/squire/rig/
  buildings/border-watch-tower/
  terrain/bridge-slice/
  cards/squire/
```

Only reviewed runtime exports move into:

```text
cocos/assets/resources/taptap/art/
  characters/squire/
  buildings/border-watch-tower/
  terrain/bridge-slice/
  cards/squire/
```

This TapTap-specific namespace keeps its new art independent from legacy WeChat assets and unapproved prototypes.

## 6. Rig and animation standard

Use one 2D cutout / Spine-compatible rig for the canonical Squire. Keep the same rig and animation clips for both palette skins. Required clips:
- `idle`: guarded stance and subtle breathing.
- `move`: readable leg/arm cadence; no root translation.
- `attack`: anticipation, strike and recovery.
- `hit`: short damage reaction.
- `death`: readable fall/collapse.
- `spawn`: optional short deployment entrance.

The renderer sets the root position from the simulation and chooses the presentation state. The animation only articulates the character around that root. The combat simulation remains authoritative for attack cooldown, projectile launch, impact, damage, death and status effects.

Buildings generally use static painted sprites with optional small component animations. Terrain uses reusable painted layers and modular bridge pieces; it must not be one baked screenshot of the whole arena.

## 7. Integration order

1. Generate and review the canonical Squire concept on DGX Spark.
2. Clean source and produce the player palette plus same-source opponent material-mask export.
3. Complete the shared 2D rig and required clips.
4. Import only the accepted Squire assets into Cocos Creator 3.8.8 and verify scale, pivot, palette switching, orientation, animation pause/resume and missing-resource fallback.
5. Produce one tower and one bridge/terrain slice in the same style.
6. Integrate the sample pack into the TapTap Duel scene; retain procedural fallback until every imported asset passes.
7. Approve the proof pack before expanding the remaining card roster, buildings, effects and UI.

## 8. Definition of done

The proof pack is not approved until:
- Player/opponent Squire textures align pixel-for-pixel and use the same source/rig.
- The five required animation states are visually clear at actual phone size.
- The ground pivot and facing are consistent in both simulation seats.
- Tower and terrain materials match the Squire's painted world.
- The card illustration remains legible at live hand size.
- Cocos Creator 3.8.8 imports and plays the assets without missing files, alpha fringes, sorting defects or visible frame/pivot jumps.
- All changes are original and do not reproduce protected character designs, brand marks, sounds, UI layouts or distinctive trade dress.

Until then, the art pack remains **Prototype / Awaiting Review**, and TapTap remains a playable technical prototype rather than a visually release-ready game.


## Repository-owned Squire generation workflow

The reproducible DGX Spark generator is `tools/art/generate_taptap_squire.py`; its canonical prompt is `tools/art/prompts/taptap_squire_canonical_v001.txt`. The base model and Lightning LoRA remain external local dependencies and are never committed.

Use the existing environment and run from the repository root:

```bash
PY="$HOME/Projects/spotdiff/.venv/bin/python"
"$PY" tools/art/generate_taptap_squire.py --check-only
"$PY" tools/art/generate_taptap_squire.py
```

The generator runs offline, checks the local model snapshot, all expected transformer/text-encoder shards, the exact LoRA SHA256, CUDA/BF16 support and output collisions before generation. Defaults are 1056x1584, seed 20261225, the official LightX2V Lightning scheduler, 4 steps and true CFG 1.0. It writes one PNG plus metadata into `art-source/taptap/characters/squire/concept/`, never into Cocos runtime resources. Existing outputs are not overwritten unless `--force` is explicitly passed; prefer a new output path and seed for each iteration.

Generated concepts stay local for review by default. Do not commit model files or large unreviewed PNGs. After approval, choose Git LFS or an external asset store for editable source. Never overwrite or promote the legacy/quarantined Squire prototype.
