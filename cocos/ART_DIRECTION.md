# Clash Kingdom — Visual Direction and Asset Contract

**Status:** Production direction v1.1; TapTap direction A (painted 2.5D) selected 2026-12-25; proof-pack approval is pending  
**Engine target:** Cocos Creator 3.8.8  
**Rendering target:** 2D sprites and 2D skeletal animation, presented through a fixed 2.5D battlefield camera  
**Art principle:** A readable, tactile frontier-fantasy skirmish—not a glossy collectible-card clone.

This is the concise visual contract. See [ART_BIBLE.md](ART_BIBLE.md) for the production workflow and [ASSET_INVENTORY.md](ASSET_INVENTORY.md) for the item-by-item asset audit.

## 1. World identity

Clash Kingdom takes place along an old borderland road where weather-beaten stone keeps, timber bridges and overgrown causeways divide two rival forces. The world should feel like an illustrated strategy field guide brought to life: grounded materials, expressive but simple shapes, restrained ornament and crisp combat readability.

The visual identity is painterly and tactile. Use broad material masses, selective brush texture, soft faceting and controlled highlights. Avoid photorealistic architectural renders, noisy micro-textures, plastic gloss and excessive bevels.

## 2. Camera and rendering

- Use hand-painted 2D character/building sprites and 2D skeletal animation where it materially improves repeated character motion.
- Retain the current portrait battlefield and fixed elevated top/front 2.5D view. Do not pivot this production pass to full 3D models or a free orbiting camera.
- Keep light direction, shadow softness, character facing, contact points and perspective consistent across assets.
- Design for the actual small battlefield display size first; concept art may be larger, but final silhouettes must remain legible when reduced.
- Use Cocos Sprite/SpriteFrame for static or frame-based assets and evaluate the Cocos Spine Skeleton component for the first reusable humanoid rig. Editor and WeChat runtime verification are required before scaling the approach.

## 3. Non-negotiable faction rule: one model, two palettes

For each unit archetype, there is **one canonical character design** shared by both factions.

Friendly and enemy counterparts must retain exactly the same:
- Body proportions, height, silhouette and head/helmet outline.
- Armor construction, clothing cut, equipment layout and weapon/shield design.
- 2D rig, bone hierarchy, mesh/attachments, pivots and animation clips.
- Animation timing, attack poses and movement cycles.

The faction variant changes **color only**. Use two controlled palette skins (or equivalent palette-mask materials):
- Player: deep river teal, muted steel blue and pale sea-glass highlights.
- Enemy: oxide red, burnt umber and charcoal iron, with restrained ember accents.

Do not create a separate enemy helmet, weapon, armor set, body shape, rig or animation. Do not use different silhouettes to make the two sides readable. A renderer-owned team marker or health-bar treatment is allowed because it is not part of the character model.

Different gameplay archetypes may have different canonical designs when their role requires it. However, each archetype's player/enemy counterpart must use that same archetype design and only swap its faction palette. A role or enemy-kind emblem is an overlay, not a license to invent a faction-specific body.

## 4. Shared world palette

| Purpose | Direction |
| --- | --- |
| Player faction | Deep river teal, muted steel blue, pale sea-glass highlights |
| Enemy faction | Oxide red, burnt umber, charcoal iron, restrained ember accents |
| Shared world | Moss green, slate grey, warm limestone, aged timber |
| Elite / mythic accent | Weathered brass and storm-glass cyan; used sparingly |
| UI surfaces | Deep blue-green, parchment, muted bronze |
| Combat feedback | Brief, high-contrast signals that do not overwhelm the unit palette |

Faction colors should occupy the same material regions on both variants. Keep skin, leather, wood, base iron and environmental materials consistent; recolor only authored faction-controlled regions. Do not globally tint the entire character if that also changes skin, wood, leather or neutral metal.

## 5. First visual proof pack

The first proof is a sheet of isolated original assets on a neutral background—not a gameplay screenshot or a copied interface. It must contain:

1. **One Squire design shown twice:** same pose, equipment, proportions and silhouette, once in the player palette and once in the enemy palette. The two images must align exactly when overlaid.
2. **One Squire rig proof:** shared skeleton and the required animation states listed in ART_BIBLE.md; this is one rig, not one rig per faction.
3. **One border-watch tower:** compact weathered masonry, timber and a functional defensive platform.
4. **One Squire card illustration:** an original painted vignette in a bespoke field-guide frame.
5. **One terrain sample:** grass, path, stone edging and bridge material in the same camera and lighting.

Keep the samples separate and consistently scaled. Do not add logos, match HUD, player names, score panels, timers or recognisable interface layouts from another game.

## 6. Runtime asset contract

- Keep simulation, card balance, collision, targeting and world movement independent of art.
- Preserve the existing logical prefab/art keys in DeckAndCardData.ts; visual assets are resolved by the renderer/catalog.
- Keep a vector fallback until each approved asset is integrated and verified.
- Use transparent PNG/atlas textures for characters and buildings; use tileable or repeatable source artwork for suitable terrain; keep card illustrations, UI icons and effects in separate logical groups.
- Define pivot/foot point, rendered world size, frame bounds, animation names, faction-skin keys and expected atlas dimensions before importing a production batch.
- Character root/pivot sits at the ground-contact point. Health bars, status effects, class marks, team rings and hit feedback remain renderer-owned overlays.
- Never bake health bars, text, card costs, damage numbers, UI frames or transient combat effects into character artwork.
- Animation is presentation only. BattleManager remains authoritative for movement, attack timing, hit confirmation, damage, death and status effects.

## 7. First sprite prototype status

The repository currently contains cocos/assets/resources/art/characters/squire/squire.png, a transparent 278×320 static image. It is loaded through the unit-squire key as an ImageAsset → SpriteFrame → Sprite path and displayed at a 50×58 world size. The catalog currently resolves it for friendly Squire units only. It is **not** a rigged asset, does not yet provide blue/red skins and has not been approved as final character art.

This prototype proves only that a resource-backed sprite can coexist with the vector fallback. It does not prove a production character pipeline. See ASSET_INVENTORY.md for the complete current-state audit.

## 8. Approval gate before bulk production

Approve the first proof only when:
- The two Squire faction variants are pixel-aligned and have identical geometry, equipment and silhouette.
- Both palette variants use the same skeleton, attachments, animation clips, scale and pivot.
- The five required character states read clearly at battlefield size.
- Attack presentation is synchronized with simulation timing; animation never applies damage.
- Tower and terrain samples belong to the same painted world and do not obscure units, projectiles or lane overlays.
- The card illustration remains legible at live hand size.
- Assets import in Cocos Creator 3.8.8 and the WeChat Mini Game preview without missing resources, alpha artifacts or unacceptable performance.
- All work is original and avoids protected characters, names, logos, sounds, UI layouts and distinctive trade dress.

Bulk production must wait for this review. The vector renderer remains the functional fallback until each replacement is verified.
