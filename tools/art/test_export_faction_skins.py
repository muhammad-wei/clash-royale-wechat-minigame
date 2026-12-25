import unittest

from PIL import Image

from export_faction_skins import recolor_faction_regions


class FactionSkinTests(unittest.TestCase):
    def test_player_and_enemy_variants_keep_identical_geometry_and_alpha(self):
        source = Image.new("RGBA", (3, 1))
        source.putdata([
            (130, 130, 130, 255),
            (150, 100, 70, 180),
            (20, 30, 40, 0),
        ])
        mask = Image.new("RGBA", (3, 1))
        mask.putdata([
            (255, 0, 0, 255),   # faction cloth
            (0, 255, 0, 255),   # painted armor
            (0, 0, 255, 255),   # transparent source pixel remains untouched
        ])

        player = recolor_faction_regions(source, mask, "player")
        enemy = recolor_faction_regions(source, mask, "enemy")

        self.assertEqual(player.size, source.size)
        self.assertEqual(enemy.size, source.size)
        self.assertEqual(player.getchannel("A").tobytes(), source.getchannel("A").tobytes())
        self.assertEqual(enemy.getchannel("A").tobytes(), source.getchannel("A").tobytes())
        self.assertNotEqual(player.getpixel((0, 0))[:3], enemy.getpixel((0, 0))[:3])
        self.assertNotEqual(player.getpixel((1, 0))[:3], enemy.getpixel((1, 0))[:3])
        self.assertEqual(player.getpixel((2, 0)), source.getpixel((2, 0)))
        self.assertEqual(enemy.getpixel((2, 0)), source.getpixel((2, 0)))

    def test_unmasked_materials_are_preserved(self):
        source = Image.new("RGBA", (1, 1), (92, 81, 70, 255))
        mask = Image.new("RGBA", (1, 1), (0, 0, 0, 255))
        generated = recolor_faction_regions(source, mask, "enemy")
        self.assertEqual(generated.getpixel((0, 0)), source.getpixel((0, 0)))

    def test_overlapping_material_masks_are_rejected(self):
        source = Image.new("RGBA", (1, 1), (120, 120, 120, 255))
        mask = Image.new("RGBA", (1, 1), (200, 200, 0, 255))
        with self.assertRaises(ValueError):
            recolor_faction_regions(source, mask, "enemy")

    def test_source_and_mask_dimensions_must_match(self):
        source = Image.new("RGBA", (2, 2), (120, 120, 120, 255))
        mask = Image.new("RGBA", (1, 1), (255, 0, 0, 255))
        with self.assertRaises(ValueError):
            recolor_faction_regions(source, mask, "enemy")


if __name__ == "__main__":
    unittest.main()
