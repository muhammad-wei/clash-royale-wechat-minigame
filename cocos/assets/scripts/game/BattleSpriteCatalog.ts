import type { CombatUnit } from './BattleTypes';

export interface BattleSpriteDefinition {
  key: string;
  resourcePath: string;
  width: number;
  height: number;
}

const UNIT_SPRITES: Readonly<Record<string, BattleSpriteDefinition>> = Object.freeze({
  'unit-squire': Object.freeze({
    key: 'unit-squire',
    resourcePath: 'art/characters/squire/squire',
    width: 50,
    height: 58,
  }),
});

export const BATTLE_SPRITE_DEFINITIONS = UNIT_SPRITES;

/** Returns a sprite only when a matching approved prototype exists; otherwise the renderer uses vectors. */
export function getBattleUnitSpriteDefinition(
  unit: Pick<CombatUnit, 'cardId' | 'side' | 'isBuilding'>,
): BattleSpriteDefinition | null {
  if (unit.side !== 'player' || unit.isBuilding) return null;
  if (unit.cardId === 'squire') return UNIT_SPRITES['unit-squire'];
  return null;
}
