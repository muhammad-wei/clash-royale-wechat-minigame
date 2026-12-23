/**
 * Data-driven starter card catalogue.
 *
 * Art/prefab references are logical keys. Create matching Cocos Prefabs under
 * assets/prefabs/units and assets/prefabs/effects, then map these keys in your
 * scene/controller. No Supercell assets, names, or artwork are used.
 */

import type { LaneId } from './BattleTypes';

export type CardKind = 'unit' | 'building' | 'spell';
export type CardRarity = 'common' | 'rare' | 'epic' | 'mythic';
export type UnitRole = 'melee' | 'ranged' | 'building' | 'support';

export interface UnitCardStats {
  hp: number;
  damage: number;
  attackInterval: number;
  attackRange: number;
  moveSpeed: number;
  role: UnitRole;
  splashRadius?: number;
  towerDamageMultiplier?: number;
}

export interface SpellEffect {
  kind: 'lane-damage';
  damage: number;
  splashRadius: number;
}

export interface CardDefinition {
  id: string;
  name: string;
  cost: number;
  kind: CardKind;
  rarity: CardRarity;
  description: string;
  prefabKey: string;
  stats?: UnitCardStats;
  effect?: SpellEffect;
  unlockAt: 'starter' | 'progression' | 'mythic-event';
}

/** JSON-Schema-like contract for data validation and external balancing tools. */
export const CARD_DATA_JSON_SCHEMA = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  title: 'Lane Strategy Card',
  type: 'object',
  additionalProperties: false,
  required: ['id', 'name', 'cost', 'kind', 'rarity', 'description', 'prefabKey', 'unlockAt'],
  properties: {
    id: { type: 'string', pattern: '^[a-z0-9-]+
} as const;

/**
 * Twelve starter/catalogue cards. Numbers are initial tuning values, not final
 * balance. Validate in playtests using win-rate, pick-rate and lane usage.
 */
export const CARD_DATA: readonly CardDefinition[] = [
  {
    id: 'squire',
    name: 'Squire',
    cost: 3,
    kind: 'unit',
    rarity: 'common',
    description: 'Reliable close-range defender.',
    prefabKey: 'unit-squire',
    unlockAt: 'starter',
    stats: { hp: 920, damage: 105, attackInterval: 1.15, attackRange: 0.075, moveSpeed: 0.22, role: 'melee' },
  },
  {
    id: 'shieldbearer',
    name: 'Shieldbearer',
    cost: 4,
    kind: 'unit',
    rarity: 'common',
    description: 'Durable frontline unit that buys time.',
    prefabKey: 'unit-shieldbearer',
    unlockAt: 'starter',
    stats: { hp: 1480, damage: 78, attackInterval: 1.45, attackRange: 0.08, moveSpeed: 0.15, role: 'melee' },
  },
  {
    id: 'ranger',
    name: 'Ranger',
    cost: 3,
    kind: 'unit',
    rarity: 'common',
    description: 'Low-cost ranged support.',
    prefabKey: 'unit-ranger',
    unlockAt: 'starter',
    stats: { hp: 480, damage: 58, attackInterval: 1.05, attackRange: 0.2, moveSpeed: 0.18, role: 'ranged' },
  },
  {
    id: 'longbow',
    name: 'Longbow Adept',
    cost: 4,
    kind: 'unit',
    rarity: 'rare',
    description: 'Long range, slower firing support.',
    prefabKey: 'unit-longbow',
    unlockAt: 'starter',
    stats: { hp: 620, damage: 92, attackInterval: 1.55, attackRange: 0.29, moveSpeed: 0.15, role: 'ranged' },
  },
  {
    id: 'spear-trio',
    name: 'Spear Trio',
    cost: 3,
    kind: 'unit',
    rarity: 'common',
    description: 'Three light fighters represented by one squad token.',
    prefabKey: 'unit-spear-trio',
    unlockAt: 'starter',
    stats: { hp: 660, damage: 88, attackInterval: 1.2, attackRange: 0.07, moveSpeed: 0.24, role: 'melee' },
  },
  {
    id: 'bombardier',
    name: 'Bombardier',
    cost: 4,
    kind: 'unit',
    rarity: 'rare',
    description: 'Area damage against clustered waves.',
    prefabKey: 'unit-bombardier',
    unlockAt: 'starter',
    stats: { hp: 590, damage: 82, attackInterval: 1.5, attackRange: 0.23, moveSpeed: 0.13, role: 'ranged', splashRadius: 0.12 },
  },
  {
    id: 'bridge-runner',
    name: 'Bridge Runner',
    cost: 3,
    kind: 'unit',
    rarity: 'rare',
    description: 'Fast interceptor that reaches the bridge quickly.',
    prefabKey: 'unit-bridge-runner',
    unlockAt: 'starter',
    stats: { hp: 540, damage: 76, attackInterval: 0.9, attackRange: 0.065, moveSpeed: 0.32, role: 'melee' },
  },
  {
    id: 'field-medic',
    name: 'Field Medic',
    cost: 4,
    kind: 'unit',
    rarity: 'epic',
    description: 'Support unit; prototype tuning uses modest direct damage.',
    prefabKey: 'unit-field-medic',
    unlockAt: 'progression',
    stats: { hp: 680, damage: 38, attackInterval: 1.25, attackRange: 0.18, moveSpeed: 0.14, role: 'support' },
  },
  {
    id: 'ballista',
    name: 'Ballista',
    cost: 4,
    kind: 'building',
    rarity: 'rare',
    description: 'Stationary long-range defensive structure.',
    prefabKey: 'building-ballista',
    unlockAt: 'starter',
    stats: { hp: 900, damage: 145, attackInterval: 1.8, attackRange: 0.34, moveSpeed: 0, role: 'building', towerDamageMultiplier: 1.25 },
  },
  {
    id: 'frost-turret',
    name: 'Frost Turret',
    cost: 5,
    kind: 'building',
    rarity: 'epic',
    description: 'Stationary lane control structure.',
    prefabKey: 'building-frost-turret',
    unlockAt: 'progression',
    stats: { hp: 760, damage: 92, attackInterval: 1.2, attackRange: 0.27, moveSpeed: 0, role: 'building' },
  },
  {
    id: 'tempest-titan',
    name: 'Tempest Titan',
    cost: 8,
    kind: 'unit',
    rarity: 'mythic',
    description: 'Expensive emergency frontline unit.',
    prefabKey: 'unit-tempest-titan',
    unlockAt: 'mythic-event',
    stats: { hp: 2450, damage: 225, attackInterval: 1.9, attackRange: 0.09, moveSpeed: 0.12, role: 'melee', towerDamageMultiplier: 1.35 },
  },
  {
    id: 'meteor-fall',
    name: 'Meteor Fall',
    cost: 7,
    kind: 'spell',
    rarity: 'mythic',
    description: 'Heavy damage to enemies in the selected lane.',
    prefabKey: 'effect-meteor-fall',
    unlockAt: 'mythic-event',
    effect: { kind: 'lane-damage', damage: 540, splashRadius: 0.4 },
  },
] as const;

export const CARD_BY_ID: ReadonlyMap<string, CardDefinition> = new Map(
  CARD_DATA.map((card) => [card.id, card] as const),
);

/** Eight-card baseline deck; the other four cards are progression/event rewards. */
export const STARTER_DECK_IDS: readonly string[] = [
  'squire',
  'shieldbearer',
  'ranger',
  'longbow',
  'spear-trio',
  'bombardier',
  'bridge-runner',
  'ballista',
];

export const MYTHIC_HAND_IDS: readonly string[] = [
  'tempest-titan',
  'meteor-fall',
  'tempest-titan',
  'meteor-fall',
];

export function getCard(cardId: string): CardDefinition | undefined {
  return CARD_BY_ID.get(cardId);
}

export function isLaneId(value: string): value is LaneId {
  return value === 'left' || value === 'right';
}
 },
    name: { type: 'string', minLength: 1 },
    cost: { type: 'integer', minimum: 1, maximum: 10 },
    kind: { enum: ['unit', 'building', 'spell'] },
    rarity: { enum: ['common', 'rare', 'epic', 'mythic'] },
    description: { type: 'string' },
    prefabKey: { type: 'string' },
    unlockAt: { enum: ['starter', 'progression', 'mythic-event'] },
    stats: {
      type: 'object',
      additionalProperties: false,
      required: ['hp', 'damage', 'attackInterval', 'attackRange', 'moveSpeed', 'role'],
      properties: {
        hp: { type: 'number', exclusiveMinimum: 0 },
        damage: { type: 'number', minimum: 0 },
        attackInterval: { type: 'number', exclusiveMinimum: 0 },
        attackRange: { type: 'number', minimum: 0 },
        moveSpeed: { type: 'number', minimum: 0 },
        role: { enum: ['melee', 'ranged', 'building', 'support'] },
        splashRadius: { type: 'number', minimum: 0 },
        towerDamageMultiplier: { type: 'number', exclusiveMinimum: 0 },
      },
    },
    effect: {
      type: 'object',
      additionalProperties: false,
      required: ['kind', 'damage', 'splashRadius'],
      properties: {
        kind: { const: 'lane-damage' },
        damage: { type: 'number', minimum: 0 },
        splashRadius: { type: 'number', minimum: 0 },
      },
    },
  },
  allOf: [
    {
      if: { properties: { kind: { enum: ['unit', 'building'] } } },
      then: { required: ['stats'] },
    },
    {
      if: { properties: { kind: { const: 'spell' } } },
      then: { required: ['effect'] },
    },
  ],
} as const;

/**
 * Twelve starter/catalogue cards. Numbers are initial tuning values, not final
 * balance. Validate in playtests using win-rate, pick-rate and lane usage.
 */
export const CARD_DATA: readonly CardDefinition[] = [
  {
    id: 'squire',
    name: 'Squire',
    cost: 3,
    kind: 'unit',
    rarity: 'common',
    description: 'Reliable close-range defender.',
    prefabKey: 'unit-squire',
    unlockAt: 'starter',
    stats: { hp: 920, damage: 105, attackInterval: 1.15, attackRange: 0.075, moveSpeed: 0.22, role: 'melee' },
  },
  {
    id: 'shieldbearer',
    name: 'Shieldbearer',
    cost: 4,
    kind: 'unit',
    rarity: 'common',
    description: 'Durable frontline unit that buys time.',
    prefabKey: 'unit-shieldbearer',
    unlockAt: 'starter',
    stats: { hp: 1480, damage: 78, attackInterval: 1.45, attackRange: 0.08, moveSpeed: 0.15, role: 'melee' },
  },
  {
    id: 'ranger',
    name: 'Ranger',
    cost: 3,
    kind: 'unit',
    rarity: 'common',
    description: 'Low-cost ranged support.',
    prefabKey: 'unit-ranger',
    unlockAt: 'starter',
    stats: { hp: 480, damage: 58, attackInterval: 1.05, attackRange: 0.2, moveSpeed: 0.18, role: 'ranged' },
  },
  {
    id: 'longbow',
    name: 'Longbow Adept',
    cost: 4,
    kind: 'unit',
    rarity: 'rare',
    description: 'Long range, slower firing support.',
    prefabKey: 'unit-longbow',
    unlockAt: 'starter',
    stats: { hp: 620, damage: 92, attackInterval: 1.55, attackRange: 0.29, moveSpeed: 0.15, role: 'ranged' },
  },
  {
    id: 'spear-trio',
    name: 'Spear Trio',
    cost: 3,
    kind: 'unit',
    rarity: 'common',
    description: 'Three light fighters represented by one squad token.',
    prefabKey: 'unit-spear-trio',
    unlockAt: 'starter',
    stats: { hp: 660, damage: 88, attackInterval: 1.2, attackRange: 0.07, moveSpeed: 0.24, role: 'melee' },
  },
  {
    id: 'bombardier',
    name: 'Bombardier',
    cost: 4,
    kind: 'unit',
    rarity: 'rare',
    description: 'Area damage against clustered waves.',
    prefabKey: 'unit-bombardier',
    unlockAt: 'starter',
    stats: { hp: 590, damage: 82, attackInterval: 1.5, attackRange: 0.23, moveSpeed: 0.13, role: 'ranged', splashRadius: 0.12 },
  },
  {
    id: 'bridge-runner',
    name: 'Bridge Runner',
    cost: 3,
    kind: 'unit',
    rarity: 'rare',
    description: 'Fast interceptor that reaches the bridge quickly.',
    prefabKey: 'unit-bridge-runner',
    unlockAt: 'starter',
    stats: { hp: 540, damage: 76, attackInterval: 0.9, attackRange: 0.065, moveSpeed: 0.32, role: 'melee' },
  },
  {
    id: 'field-medic',
    name: 'Field Medic',
    cost: 4,
    kind: 'unit',
    rarity: 'epic',
    description: 'Support unit; prototype tuning uses modest direct damage.',
    prefabKey: 'unit-field-medic',
    unlockAt: 'progression',
    stats: { hp: 680, damage: 38, attackInterval: 1.25, attackRange: 0.18, moveSpeed: 0.14, role: 'support' },
  },
  {
    id: 'ballista',
    name: 'Ballista',
    cost: 4,
    kind: 'building',
    rarity: 'rare',
    description: 'Stationary long-range defensive structure.',
    prefabKey: 'building-ballista',
    unlockAt: 'starter',
    stats: { hp: 900, damage: 145, attackInterval: 1.8, attackRange: 0.34, moveSpeed: 0, role: 'building', towerDamageMultiplier: 1.25 },
  },
  {
    id: 'frost-turret',
    name: 'Frost Turret',
    cost: 5,
    kind: 'building',
    rarity: 'epic',
    description: 'Stationary lane control structure.',
    prefabKey: 'building-frost-turret',
    unlockAt: 'progression',
    stats: { hp: 760, damage: 92, attackInterval: 1.2, attackRange: 0.27, moveSpeed: 0, role: 'building' },
  },
  {
    id: 'tempest-titan',
    name: 'Tempest Titan',
    cost: 8,
    kind: 'unit',
    rarity: 'mythic',
    description: 'Expensive emergency frontline unit.',
    prefabKey: 'unit-tempest-titan',
    unlockAt: 'mythic-event',
    stats: { hp: 2450, damage: 225, attackInterval: 1.9, attackRange: 0.09, moveSpeed: 0.12, role: 'melee', towerDamageMultiplier: 1.35 },
  },
  {
    id: 'meteor-fall',
    name: 'Meteor Fall',
    cost: 7,
    kind: 'spell',
    rarity: 'mythic',
    description: 'Heavy damage to enemies in the selected lane.',
    prefabKey: 'effect-meteor-fall',
    unlockAt: 'mythic-event',
    effect: { kind: 'lane-damage', damage: 540, splashRadius: 0.4 },
  },
] as const;

export const CARD_BY_ID: ReadonlyMap<string, CardDefinition> = new Map(
  CARD_DATA.map((card) => [card.id, card] as const),
);

/** Eight-card baseline deck; the other four cards are progression/event rewards. */
export const STARTER_DECK_IDS: readonly string[] = [
  'squire',
  'shieldbearer',
  'ranger',
  'longbow',
  'spear-trio',
  'bombardier',
  'bridge-runner',
  'ballista',
];

export const MYTHIC_HAND_IDS: readonly string[] = [
  'tempest-titan',
  'meteor-fall',
  'tempest-titan',
  'meteor-fall',
];

export function getCard(cardId: string): CardDefinition | undefined {
  return CARD_BY_ID.get(cardId);
}

export function isLaneId(value: string): value is LaneId {
  return value === 'left' || value === 'right';
}
