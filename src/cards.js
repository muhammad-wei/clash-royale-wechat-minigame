/**
 * cards.js
 * Card catalog + unit stat templates.
 *
 * Speed in px/sec, range in px, dmg per hit, atkRate in seconds per hit.
 */

export const UNIT_DEFS = {
  knight: {
    name: 'Knight', type: 'melee', cost: 3, rarity: 'common',
    hp: 900, dmg: 110, range: 26, speed: 200, atkRate: 1.2, radius: 15,
  },
  archer: {
    name: 'Archer', type: 'ranged', cost: 3, rarity: 'common',
    hp: 520, dmg: 62, range: 150, speed: 160, atkRate: 1.1, radius: 12,
  },
  giant: {
    name: 'Giant', type: 'melee', cost: 5, rarity: 'rare',
    hp: 2600, dmg: 140, range: 26, speed: 110, atkRate: 1.5, radius: 20,
  },
  musketeer: {
    name: 'Musketeer', type: 'ranged', cost: 4, rarity: 'rare',
    hp: 640, dmg: 86, range: 200, speed: 150, atkRate: 1.25, radius: 12,
  },
  cannon: {
    name: 'Cannon', type: 'building', cost: 3, rarity: 'common',
    hp: 900, dmg: 72, range: 170, speed: 0, atkRate: 1.0, radius: 16,
  },
  minion: {
    name: 'Minion Horde', type: 'ranged', cost: 4, rarity: 'common',
    hp: 300, dmg: 40, range: 130, speed: 190, atkRate: 0.9, radius: 11,
  },
};

export const CARD_DEFS = [
  { id: 'knight', name: 'Knight', cost: 3, rarity: 'common', type: 'unit', unitDef: 'knight' },
  { id: 'archer', name: 'Archer', cost: 3, rarity: 'common', type: 'unit', unitDef: 'archer' },
  { id: 'giant', name: 'Giant', cost: 5, rarity: 'rare', type: 'unit', unitDef: 'giant' },
  { id: 'musketeer', name: 'Musketeer', cost: 4, rarity: 'rare', type: 'unit', unitDef: 'musketeer' },
  { id: 'cannon', name: 'Cannon', cost: 3, rarity: 'common', type: 'building', unitDef: 'cannon' },
  { id: 'minion', name: 'Minions', cost: 4, rarity: 'common', type: 'unit', unitDef: 'minion' },
];

export function cardFor(id) {
  return CARD_DEFS.find((c) => c.id === id);
}

// Default 8-card decks (with duplicates for multi copies)
export const DEFAULT_PLAYER_DECK = [
  'knight', 'knight', 'archer', 'archer', 'giant', 'musketeer', 'cannon', 'minion',
];
export const DEFAULT_AI_DECK = [
  'knight', 'archer', 'giant', 'giant', 'musketeer', 'cannon', 'minion', 'minion',
];
