# Clash Kingdom — Visual Direction and Asset Contract

**Status:** Initial production art direction; subject to visual-proof review  
**Target:** Cocos Creator 3.8.8, 2D battlefield camera  
**Art principle:** A readable, tactile frontier-fantasy skirmish—not a glossy collectible-card clone.

## 1. World identity

Clash Kingdom takes place along an old borderland road where weather-beaten stone keeps, timber bridges and overgrown causeways divide two rival forces. The player's defenders are practical wardens, scouts and field engineers. Enemy groups are recognizable by equipment and battlefield role, not by exaggerated royal caricatures.

The visual identity should feel like an illustrated strategy field guide brought to life: grounded materials, expressive silhouettes, restrained ornament and crisp combat readability.

## 2. Shape language and rendering

- Use hand-painted 2D sprites with a subtle 2.5D top/front view. Keep the camera, light direction and contact shadows consistent across every asset.
- Prefer broad, readable masses and a few distinctive details over tiny surface decoration. Character silhouettes must remain recognizable at the current battlefield scale.
- Use softly faceted forms, brush-textured material edges and controlled highlights. Avoid plastic gloss, toy-like over-rounding, excessive bevels and noisy micro-detail.
- Characters are compact battlefield figures with clear weapon and role silhouettes. Do not use recognizable character archetypes, costumes, faces or poses from other commercial games.
- Buildings use weathered masonry, timber braces and functional mechanical details. Bridges and terrain should look like parts of one coherent place.

## 3. Palette

Use the existing vector battlefield palette as the compatibility baseline, then refine it with painted material swatches:

| Purpose | Direction |
| --- | --- |
| Player faction | Deep river teal, muted steel blue, pale sea-glass highlights |
| Enemy faction | Oxide red, burnt umber, charcoal iron, restrained ember accents |
| Shared world | Moss green, slate grey, warm limestone, aged timber |
| Elite / mythic accent | Weathered brass and storm-glass cyan; sparingly used |
| UI surfaces | Deep blue-green, parchment, muted bronze |

Faction color should occupy armor trim, cloth tabs and small insignia—not replace the underlying material palette. Combat effects may be brighter than units, but must remain brief and localized.

## 4. Proof-sheet assets

The first visual proof should be a sheet of isolated assets on a neutral background, not a gameplay screenshot or copied interface. It must show:

1. **Friendly Squire:** full-body front/three-quarter sprite, readable sword-and-buckler silhouette, player palette.
2. **Enemy Raider:** full-body sprite with a distinct curved weapon / scavenged armor silhouette, enemy palette.
3. **Princess Tower equivalent:** one compact border-watch tower with masonry, timber and a functional defensive platform.
4. **Squire card face:** original painted character vignette inside a bespoke field-guide frame; no copied card frame, cost badge or layout.
5. **Terrain sample:** one seamless-looking slice containing path, grass, stone edging and bridge material, matching the same camera and lighting.

Keep each proof asset separate, clearly spaced and at a consistent visual scale. Do not add logos, match HUD, player names, score panels, timers or other game's recognizable interface conventions.

## 5. Runtime asset contract

- Keep simulation and card balance independent of art. The card prefab key remains the stable lookup identifier.
- The renderer must support a vector fallback until approved sprites are integrated.
- Use transparent PNG for character/building sprites; use repeatable or tileable source textures for terrain; use separate atlas regions for UI icons and effects.
- Define per-asset pivot/foot point, intended world size, frame bounds and animation state names before importing production batches.
- Character sprite origin should sit at the ground/contact point. Health bars and status effects remain renderer-owned overlays, not baked into artwork.
- Do not bake team rings, health bars, class emblems, hit flashes, card costs or text into unit sprites.
- Preserve a single coherent palette and light direction across the Squire, Raider, tower, card vignette and terrain sample.

## 6. Acceptance gate before bulk production

Approve the proof only when:
- All five samples clearly belong to the same world and rendering style.
- Friendly/enemy silhouettes and faction colors remain distinguishable at battlefield size.
- The tower reads clearly without overwhelming nearby units.
- The card illustration remains legible when reduced to the live hand size.
- Terrain has enough contrast for unit feet, projectiles and lane overlays.
- Assets are original and do not reproduce protected characters, logos, UI layouts or distinctive trade dress.

Bulk asset production starts only after this proof is reviewed. The initial vector renderer remains the functional fallback until then.


## 7. First sprite prototype status

The Squire concept has been exported as a transparent 278×320 PNG at `assets/resources/art/characters/squire/squire.png`. It is integrated through the stable `unit-squire` art key and a Cocos runtime `ImageAsset` → `SpriteFrame` pipeline. The sprite is currently limited to friendly Squire combat units; all other characters continue to use vector fallbacks. This validates the pipeline shape, not the complete art direction. The sprite must still be reviewed at battlefield scale in Cocos Preview before the Raider, tower or terrain production batch begins.
