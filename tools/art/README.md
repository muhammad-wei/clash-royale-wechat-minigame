# Squire faction-skin authoring

This folder contains a deterministic palette exporter for the existing canonical Squire image.

## Rule

Do not generate a second enemy character image. The current player Squire PNG is the canonical geometry. The enemy texture is a pixel-preserving palette transformation of that exact source. Dimensions and alpha must remain identical.

## Material-mask authoring

Create a PNG at exactly the same pixel dimensions as the canonical image:
- Source: `cocos/assets/resources/art/characters/squire/squire.png` (currently 278×320).
- Mask: `art-source/characters/squire/squire-color-mask.png`.

Use a transparent or black background. Paint only the regions allowed to change:
- **Red channel (#FF0000):** faction cloth/tabard.
- **Green channel (#00FF00):** painted armor/enamel.
- **Blue channel (#0000FF):** faction trim/insignia.
- **Black/transparent:** neutral iron, skin, leather, wood, weapon, shadows and all other unchanged regions.

Keep the material masks mutually exclusive. Soft anti-aliased edges are fine, but do not paint two material channels over the same pixels. The exporter rejects channel overlap above 255. Do not recolor the whole character.

A mask can be authored as a separate layer in Krita or another raster editor. The alpha channel of an RGBA mask is respected. Keep the original source PNG and mask as editable source assets; the generated runtime skin is reproducible output.

## Generate the enemy skin

From the repository root, using a Python environment with Pillow available:

```bash
python3 tools/art/export_faction_skins.py
```

The output is:

```text
cocos/assets/resources/art/characters/squire/skins/squire-enemy.png
```

To choose explicit paths:

```bash
python3 tools/art/export_faction_skins.py \
  --source cocos/assets/resources/art/characters/squire/squire.png \
  --mask art-source/characters/squire/squire-color-mask.png \
  --output cocos/assets/resources/art/characters/squire/skins/squire-enemy.png
```

The script refuses to overwrite an existing output unless `--force` is supplied. It preserves the source alpha and dimensions, and keeps all unmasked pixels unchanged.

Run the focused unit tests with:

```bash
python3 -m unittest discover -s tools/art -p 'test_*.py' -v
```

The Python tool requires Pillow. No model download or network connection is needed. This is a local art-processing step; it does not invoke Qwen or modify the original Squire PNG.

## Runtime behavior

- Player Squire still loads from the existing `art/characters/squire/squire` resource.
- Enemy Squire resolves to `art/characters/squire/skins/squire-enemy`.
- Both use the same logical key, runtime size, character pose function and vector overlays.
- Until the generated enemy image is imported by Cocos, or if loading fails, that unit uses the existing vector fallback.


## TapTap canonical Squire concept generation

Use `generate_taptap_squire.py` on DGX Spark with the existing `~/Projects/spotdiff/.venv/bin/python` environment. The canonical prompt is `tools/art/prompts/taptap_squire_canonical_v001.txt`. The script uses the locally cached `Qwen/Qwen-Image-2512` model and the Lightning LoRA at `~/Models/Qwen-Image-2512/Qwen-Image-2512-Lightning-4steps-V1.0-bf16.safetensors`. It verifies SHA256 `de0d236e54ecf2c43b32447d13478c6eae0d361b1fed48c69675b084fa240d87`, required model shards, CUDA/BF16 and Python imports. It is offline and does not install or upgrade packages.

```bash
PY="$HOME/Projects/spotdiff/.venv/bin/python"
"$PY" tools/art/generate_taptap_squire.py --check-only
"$PY" tools/art/generate_taptap_squire.py
```

Defaults: 1056x1584, seed 20261225, official Lightning scheduler, 4 inference steps and true CFG 1.0. Output PNG and metadata go to `art-source/taptap/characters/squire/concept/`. The script refuses overwrite by default. Use a new seed/output filename for each iteration. Generated files are concept candidates only, not transparent layered runtime sprites, masks or a rig. Keep generated PNGs local until visual approval; model weights and caches never belong in Git. Do not write into the legacy Cocos Squire resource folder.
