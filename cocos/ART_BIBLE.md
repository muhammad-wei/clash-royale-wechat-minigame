# Clash Kingdom — Art Production Bible

**Version:** 1.0  
**Status:** Production contract; first rigged proof not yet approved  
**Runtime:** Cocos Creator 3.8.8 / TapTap Android (primary); legacy WeChat mode remains separate  
**Visual format:** Hand-painted 2D assets presented as a fixed-view 2.5D strategy battlefield

This document turns the selected painted 2.5D direction into a repeatable asset pipeline for the TapTap Android game. It is aligned with the 2D Cocos renderer and does not authorize a move to full 3D models. Legacy WeChat assets may reuse compatible approved source art, but TapTap runtime assets are staged and integrated separately.

## 1. Product and visual goals

Clash Kingdom is an original offline-first two-lane defense battler. Its battlefield should feel like a compact, physical frontier diorama viewed from a stable elevated top/front angle. Materials should look weathered and hand-painted, but the final game must prioritise immediate tactical readability over surface detail.

The art must support:
- Fast reading of both lanes and their bridges.
- Clear identification of units, buildings, projectiles and tower danger.
- Readable character roles at small on-screen sizes.
- Distinct player/enemy affiliation without changing the character model.
- A coherent world across battlefield art, cards, UI, animation, visual effects and audio.

The visual system must remain original. Use broad genre conventions only; do not imitate another game's characters, card framing, UI composition, typography, names, iconography or sounds.

## 2. Camera, scale and composition

### 2.1 Battlefield camera

- Retain the existing portrait battlefield and fixed 2.5D top/front perspective.
- Avoid perspective drift between generated assets. Character feet, bridge surfaces, tower bases and terrain paths must agree on the same camera angle.
- Character artwork is authored at a high enough source resolution for clean down-scaling, then approved at its actual Cocos display size.
- Keep the light direction consistent. Contact shadows should be soft, compact and attached to the ground point.
- Do not add a second perspective or turntable view to the runtime atlas unless a different game screen explicitly needs it.

### 2.2 Silhouette hierarchy

At battlefield size, the player must read, in this order:
1. Unit versus building versus projectile.
2. Current team affiliation.
3. Broad gameplay role.
4. Fine equipment/material detail.

Prefer large, clean material shapes and one or two useful details. Remove micro-texture that turns into visual noise after down-scaling. Weapon silhouettes should be readable, but faction variants must not change the weapon.

### 2.3 Grounding and pivots

- Character root/pivot is at the foot contact point, not the image centre.
- Buildings pivot at their ground footprint centre.
- Projectiles pivot at their visual origin or centre as appropriate.
- Health bars and status effects are positioned by Cocos, not baked into source art.
- The renderer owns facing/mirroring. Do not create a second mirrored model for the opposite direction.

## 3. Faction identity: one canonical model, palette-only variants

This is a hard product rule.

### 3.1 Canonical unit design

For each unit archetype, create one canonical source design. Both factions use the same body and equipment design. Their counterpart assets must match in:
- Exact body proportions and silhouette.
- Head, face/helmet outline and armor construction.
- Clothing, straps, shield, weapon and other equipment layout.
- Bone hierarchy, mesh/attachment layout and pivots.
- Animation names, key poses, timing and hit/attack beats.
- Runtime scale and ground-contact point.

A faction change is a palette/skin change only. It must not introduce a different weapon, helmet, armor silhouette, body mass, animation or pose.

Different gameplay archetypes (for example, a light fighter versus a heavy defender) may have different canonical designs. That difference belongs to the archetype and must be shared by either faction; it must never be invented solely to distinguish red from blue.

### 3.2 Palette contract

| Material region | Player skin | Enemy skin | Rule |
| --- | --- | --- | --- |
| Faction cloth/tabard | Deep river teal | Oxide red | Same geometry and region |
| Armor paint/enamel | Muted steel blue | Burnt umber / oxide red | Same geometry and region |
| Faction trim/insignia | Pale sea-glass | Restrained ember accent | Same shape and position |
| Base iron | Charcoal / weathered steel | Same charcoal / weathered steel | Keep neutral unless a small controlled tint is required |
| Leather/straps | Weathered brown | Same weathered brown | No faction shape change |
| Skin | Natural muted tones | Same natural muted tones | Never apply a global faction tint |
| Wood | Aged timber | Same aged timber | No faction shape change |

The exact RGB/HEX swatches will be locked from the first accepted proof sheet. Until then, these are descriptive palette roles rather than final color tokens.

### 3.3 How to author the two variants

Preferred options, in order:
1. One shared rig and attachment set with two Spine skins that replace only color artwork/attachments of identical geometry.
2. One shared source atlas plus a controlled palette mask/material that recolors only authored faction regions.
3. If the first two approaches cannot be made reliable on the target WeChat runtime, two exported texture atlases generated from the same canonical layered source, while retaining the exact same skeleton, slot layout, dimensions and animation data.

Do not use a whole-character tint that turns skin, leather, timber or neutral metal into faction colors. Do not hand-generate the red counterpart independently with an image model; independently generated outputs will drift in shape and detail.

## 4. Character rig and animation standard

### 4.1 2D rig, not a 3D character

The current project uses a 2D battlefield renderer. The first production rig should therefore be a 2D skeletal/cutout rig, not a 3D mesh or Blender character. Cocos Creator 3.8 has a Spine Skeleton component and imports Spine JSON/binary data with atlas textures. Official references:
- [Cocos Creator 3.8 — Spine assets](https://docs.cocos.com/creator/3.8/manual/en/asset/spine.html)
- [Cocos Creator 3.8 — Spine Skeleton component](https://docs.cocos.com/creator/3.8/manual/en/editor/components/spine.html)

Use Spine 3.8-compatible exports for the first proof. Keep the source authoring project and layered art; do not retain only the exported runtime files. Confirm the editor import, WeChat Mini Game build and actual preview before committing to large-scale production.

### 4.2 Rig hierarchy

The exact bone count is determined by the approved design, but the first humanoid rig should cover:
- Root/ground pivot.
- Pelvis/hips and torso.
- Neck/head.
- Left/right upper arm, forearm and hand.
- Left/right upper leg, lower leg and foot.
- Weapon and shield attachment points where needed.

Use the smallest rig that can produce a convincing walk, attack and reaction. Avoid excessive bones and deformations that add cost without improving the small in-game presentation.

### 4.3 Required animation clips

The first Squire proof must include:

| Clip key | Purpose | Loop | Notes |
| --- | --- | --- | --- |
| idle | Standing/guarding | Yes | Subtle breathing and weight shift only |
| move | Lane movement | Yes | Foot cadence; no root translation |
| attack | Melee strike | No | One clear anticipation, strike and recovery |
| hit | Taking damage | No | Brief readable reaction |
| death | Defeat/removal | No | Clear fall/collapse; short duration |
| spawn | Deployment entry | No / optional | Used only if it improves deployment feedback |

For ranged archetypes, add a role-specific attack_ranged clip with a clear release pose. For buildings, use a separate lightweight presentation set (idle, attack, damaged, destroyed) only where it adds value. Do not force every asset to use every clip.

### 4.4 Animation versus simulation

- BattleManager owns movement along normalized lane progress, attack cooldowns, target selection, projectile travel, hit confirmation and damage.
- The Cocos renderer places the character Node from the simulation snapshot.
- The skeleton animates limbs and equipment around that position. Its walk cycle must not move the character along the lane.
- Existing typed events such as projectile-launched, combat-hit, unit-died, unit-slowed and unit-healed drive projectile, impact and status visuals.
- Attack anticipation/recovery should use the simulation's authoritative cooldown/state. If a later integration needs an explicit attack-start presentation event, add it to the typed renderer contract; never let an animation callback decide whether damage happened.
- Animations may be interrupted by hit/death or paused with the battle, but they must not mutate card stats or battle state.

## 5. Asset production pipeline

### Stage 0 — Style lock

1. Keep the generated fortress image as an environment reference only; it is not a production scene asset.
2. Use Qwen-Image-2512-Lightning for concept exploration, shape/material studies and controlled reference sheets.
3. Reject overly photorealistic outputs and prompts that vary faction equipment.
4. Lock the Squire's proportions, camera, light direction, ground pivot and material regions before rigging.

### Stage 1 — Canonical Squire source and palette pair

The current enemy wave contract stores `enemyKind` but not a card/archetype ID. The first enemy palette entry is therefore a catalog capability only; wave-to-art archetype mapping remains a separate explicit design task. Do not guess this mapping or use faction color as a substitute for gameplay-role readability.

1. The current `squire.png` is the single canonical source image (278×320).
2. Create one RGB material mask: red=cloth, green=painted armor, blue=faction trim. Keep all neutral materials unmasked.
3. Run `tools/art/export_faction_skins.py` to derive the enemy palette from the source. It preserves dimensions, alpha and unmasked pixels.
4. Do not prompt Qwen for an independent enemy Squire image. Independently generated outputs cannot guarantee identical geometry or equipment.
5. Review both PNGs side by side at full resolution and at their actual 50×58 battlefield size.

Qwen can provide images and references. It does not produce a production-ready rig, bone hierarchy, skin weights, Spine project or synchronized animation clips by itself.

### Stage 2 — Rig and animation proof

1. Split the canonical character into consistent 2D body/equipment parts while preserving overlap and pivots.
2. Build one shared 2D cutout rig for both palettes. The palette texture changes, but skeleton, attachments, pivots and clips remain the same.
3. Build idle, move, attack, hit and death clips. Add spawn only if it improves deployment feedback.
4. Export/implement one runtime asset and switch the palette skin by faction; do not create separate blue/red prefab geometry.
5. Verify in Cocos Creator 3.8.8 and WeChat DevTools before committing to large-scale production.

### Stage 3 — Style proof pack

Pair the Squire palette/rig proof with one border-watch tower, one Squire card illustration and one terrain/bridge sample. Approve camera, materials, small-screen readability, pivots and alpha before producing the full art set.

### Stage 4 — Expand the art library

After the Squire proof is accepted:
- Group humanoid cards into reusable rig families only where proportions and motion requirements genuinely match.
- Reuse the same model/rig for repeated squads (Spear Trio is three instances of one character asset).
- Build buildings as static sprites or lightweight component animations; most do not need a humanoid skeleton.
- Build terrain as reusable background/edge/bridge pieces with consistent perspective.
- Build card illustrations from canonical character/building artwork plus bespoke frames.
- Build event-driven combat effects and UI as separate renderer-owned assets.

### Stage 5 — Integration and polish

1. Replace vector placeholders incrementally using stable logical keys.
2. Preserve the vector fallback until the imported asset passes preview.
3. Keep collision, attack range, targeting and hit resolution in simulation code.
4. Tune animation timing, sprite scale, sorting, alpha, shadows and effect layering.
5. Profile texture memory, draw calls, animation cost and frame pacing on representative WeChat devices.
6. Verify orientation, safe areas, screen scaling, pause/resume, replay and resource cleanup.


## 6. Runtime asset layout and naming

Keep source authoring files separate from runtime resources.

Suggested source groups:
- art-source/characters/<archetype>/concept
- art-source/characters/<archetype>/layered
- art-source/characters/<archetype>/rig
- art-source/buildings
- art-source/terrain
- art-source/cards
- art-source/effects
- art-source/ui
- art-source/audio

Suggested Cocos resource groups:
- cocos/assets/resources/art/characters/<archetype>
- cocos/assets/resources/art/buildings
- cocos/assets/resources/art/terrain
- cocos/assets/resources/art/cards
- cocos/assets/resources/art/effects
- cocos/assets/resources/art/ui
- cocos/assets/resources/art/audio

Use existing logical keys such as unit-squire, unit-shieldbearer, tower-princess-left, building-ballista and effect-meteor-fall. Logical keys identify gameplay/render mappings; resource paths and prefab IDs can change only through an explicit catalog update.

Each production asset manifest entry must record:
- Logical key and source file.
- Cocos resource path / prefab path.
- Display size in battlefield units.
- Pivot/ground-contact coordinates.
- Atlas dimensions and texture format.
- Animation clip names and loop behavior.
- Faction skin names and the exact palette regions allowed to change.
- Loading/fallback behavior.
- Review status and runtime verification status.

## 7. Effects, buildings, terrain, UI and audio

### 7.1 Buildings

Buildings usually do not need a humanoid skeleton:
- Princess Tower: one canonical model, instanced in both lanes.
- King Tower: one canonical model.
- Ballista and Frost Turret: separate gameplay structures with their own static body and simple firing/damage states.
- Any future mirrored enemy counterpart must reuse the same building geometry and only change its faction palette.

### 7.2 Terrain and environment

Create a small, reusable kit rather than a single painted gameplay screenshot:
- Grass/ground base.
- River/water surface.
- Bridge deck and stone/wood edge.
- Lane/path border and arena edge.
- Limited moss, rock and vegetation accents.
- Contact-shadow layer kept separate from unit art.

Tiles must meet without visible seams and must preserve strong unit-foot/projectile contrast.

### 7.3 Combat effects

Create short, event-driven assets for:
- Melee swing and confirmed impact.
- Arrow/bolt/Ballista projectile and impact.
- Meteor Fall cast, descent and area impact.
- Frost projectile and slow-status ring.
- Field Medic heal pulse.
- Unit death and deployment spawn.
- Tower damage/warning/destroyed states.

Effects should be pooled or otherwise bounded. They must play from real simulation events and never run as a substitute for combat logic.

### 7.4 UI and cards

Create a bespoke field-guide visual language:
- Card face illustrations for all twelve current card definitions.
- Card frames and rarity/energy treatments.
- Energy/resource iconography.
- Tower HP and lane-pressure indicators.
- Deployment lane highlights and drop-point feedback.
- Tutorial, intermission, pause, result and province-board panels.
- Button states, focus/pressed states and accessibility contrast.

Keep all text, costs, names, dynamic numbers and state labels as engine-rendered UI. Do not bake them into illustrations.

### 7.5 Audio

Prepare a coherent sound set:
- Background music loop.
- UI tap/confirm/cancel.
- Unit footsteps and deploy cues.
- Melee/ranged attack, projectile and impact.
- Hit, defeat and tower damage.
- Frost, healing and meteor effects.
- Victory, defeat and result rewards.

Audio is not present in the current Cocos art tree and must be treated as a production dependency, not an assumed finished system.

## 8. Quality gates

### Gate A — Squire proof

- One canonical character design.
- Two palette-only faction skins, aligned pixel-for-pixel.
- One shared skeleton, attachment layout and animation set.
- Five core animations (idle/move/attack/hit/death).
- Same ground pivot, scale and facing behavior.
- Cocos import and runtime skin switching verified.

### Gate B — Art proof pack

- Squire proof plus tower, terrain sample and card illustration.
- Common rendering style, palette, perspective and shadow.
- Readable at live battle/card size.
- No conflicting faction silhouettes.
- Approved before mass production.

### Gate C — Production integration

- Every asset key used by the playable roster resolves to approved art or an intentional fallback.
- No unit or tower is missing, stretched, mis-pivoted or layered incorrectly.
- Attack and projectile visuals align with the deterministic simulation.
- Effects remain bounded and do not hide target state.
- WeChat DevTools and physical-device checks cover representative load/performance cases.
- No unused duplicate factions, rigs or unreferenced high-resolution textures.

## 9. Out of scope for this art pass

- Full 3D character meshes, 3D skeletal rigs and free-camera rendering.
- Independently designed enemy versions of friendly models.
- A separate art model for every individual squad member.
- Decorative assets that do not improve battlefield readability.
- Animation-driven movement or damage authority.
