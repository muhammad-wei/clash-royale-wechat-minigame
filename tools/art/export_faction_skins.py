#!/usr/bin/env python3
"""Create a palette-only enemy skin from the canonical Squire image.

The source character PNG remains the player/base skin. The RGB mask identifies
only the material regions allowed to change:
  R = faction cloth/tabard
  G = painted armor/enamel
  B = faction trim/insignia

Neutral iron, skin, leather, wood, weapon geometry and alpha are preserved.
"""
from __future__ import annotations

import argparse
from pathlib import Path
from typing import Final

from PIL import Image

PALETTES: Final[dict[str, dict[str, str]]] = {
    "player": {
        "cloth": "#1D777A",
        "armor": "#4B89A5",
        "trim": "#B5D8D5",
    },
    "enemy": {
        "cloth": "#A64B3E",
        "armor": "#765149",
        "trim": "#D59A67",
    },
}


def _hex_rgb(value: str) -> tuple[int, int, int]:
    value = value.strip().removeprefix("#")
    if len(value) != 6:
        raise ValueError(f"Expected #RRGGBB colour, got {value!r}")
    try:
        return tuple(int(value[index:index + 2], 16) for index in (0, 2, 4))  # type: ignore[return-value]
    except ValueError as exc:
        raise ValueError(f"Invalid hexadecimal colour {value!r}") from exc


def recolor_faction_regions(
    source: Image.Image,
    mask: Image.Image,
    faction: str,
) -> Image.Image:
    """Return a geometry/alpha-identical palette variant of source."""
    if faction not in PALETTES:
        raise ValueError(f"Unknown faction {faction!r}; expected one of {sorted(PALETTES)}")
    if source.size != mask.size:
        raise ValueError(f"Source/mask dimensions differ: {source.size} != {mask.size}")

    src = source.convert("RGBA")
    mask_rgba = mask.convert("RGBA")
    source_pixels = list(src.getdata())
    mask_pixels = list(mask_rgba.getdata())
    palette = PALETTES[faction]
    targets = (
        _hex_rgb(palette["cloth"]),
        _hex_rgb(palette["armor"]),
        _hex_rgb(palette["trim"]),
    )

    output: list[tuple[int, int, int, int]] = []
    for (red, green, blue, alpha), (cloth, armor, trim, mask_alpha) in zip(source_pixels, mask_pixels):
        if alpha == 0 or mask_alpha == 0:
            output.append((red, green, blue, alpha))
            continue

        weights = (
            cloth * mask_alpha // 255,
            armor * mask_alpha // 255,
            trim * mask_alpha // 255,
        )
        if sum(weights) > 255:
            raise ValueError("RGB mask channels overlap above 255; paint each material region into one channel only")

        # Preserve source value/shading while applying the faction's material hue.
        luminance = 0.2126 * red + 0.7152 * green + 0.0722 * blue
        shade = max(0.48, min(1.55, luminance / 144.0))
        result = [red, green, blue]
        for weight, target in zip(weights, targets):
            if weight == 0:
                continue
            mix = weight / 255.0
            tinted = tuple(max(0, min(255, round(channel * shade))) for channel in target)
            for channel in range(3):
                result[channel] = round(result[channel] * (1.0 - mix) + tinted[channel] * mix)
        output.append((result[0], result[1], result[2], alpha))

    result_image = Image.new("RGBA", src.size)
    result_image.putdata(output)
    return result_image


def export_enemy_skin(source_path: Path, mask_path: Path, output_path: Path, force: bool = False) -> None:
    if not source_path.is_file():
        raise FileNotFoundError(f"Canonical Squire image not found: {source_path}")
    if not mask_path.is_file():
        raise FileNotFoundError(
            f"Faction mask not found: {mask_path}. Create the RGB mask described in tools/art/README.md."
        )
    if output_path.exists() and not force:
        raise FileExistsError(f"Refusing to overwrite {output_path}; pass --force after reviewing the existing file.")

    with Image.open(source_path) as source, Image.open(mask_path) as mask:
        if source.format != "PNG":
            raise ValueError(f"Canonical source must be PNG, got {source.format!r}")
        generated = recolor_faction_regions(source, mask, "enemy")
        if generated.size != source.size:
            raise AssertionError("Internal error: generated skin dimensions changed")
        source_alpha = source.convert("RGBA").getchannel("A")
        if generated.getchannel("A").tobytes() != source_alpha.tobytes():
            raise AssertionError("Internal error: generated skin alpha changed")

    output_path.parent.mkdir(parents=True, exist_ok=True)
    generated.save(output_path, format="PNG", optimize=True)
    print(f"Enemy skin exported: {output_path}")
    print(f"Dimensions: {generated.width}x{generated.height}")
    print(f"Bytes: {output_path.stat().st_size}")
    print("Geometry and alpha: inherited from the canonical source image")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--source",
        type=Path,
        default=Path("cocos/assets/resources/art/characters/squire/squire.png"),
        help="Canonical player/base Squire PNG",
    )
    parser.add_argument(
        "--mask",
        type=Path,
        default=Path("art-source/characters/squire/squire-color-mask.png"),
        help="RGB material mask (R=cloth, G=painted armor, B=faction trim)",
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=Path("cocos/assets/resources/art/characters/squire/skins/squire-enemy.png"),
        help="Generated enemy palette PNG",
    )
    parser.add_argument("--force", action="store_true", help="Allow overwriting the output file")
    args = parser.parse_args()
    export_enemy_skin(args.source, args.mask, args.output, args.force)


if __name__ == "__main__":
    main()
