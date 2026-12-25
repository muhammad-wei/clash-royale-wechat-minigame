import type { LaneId } from '../game/BattleTypes';

/**
 * Side identity is deliberately independent from player/enemy presentation.
 * A local match always has a north and south seat; input ownership and faction
 * palette are presentation/controller concerns.
 */
export type DuelSide = 'north' | 'south';
export type DuelPhase = 'playing' | 'ended';
export type DuelTowerKind = 'lane' | 'keep';

export interface DuelTower {
  id: string;
  side: DuelSide;
  lane: LaneId | null;
  kind: DuelTowerKind;
  position: number;
  hp: number;
  maxHp: number;
  attackDamage: number;
  attackInterval: number;
  attackCooldown: number;
  attackRange: number;
  alive: boolean;
}

export interface DuelUnit {
  id: number;
  cardId: string;
  side: DuelSide;
  lane: LaneId;
  role: 'melee' | 'ranged' | 'building' | 'support';
  position: number;
  hp: number;
  maxHp: number;
  damage: number;
  attackInterval: number;
  attackCooldown: number;
  attackRange: number;
  moveSpeed: number;
  towerDamageMultiplier: number;
  isBuilding: boolean;
}

export interface DuelParticipantState {
  side: DuelSide;
  energy: number;
  maxEnergy: number;
  energyRegenPerSecond: number;
  /** Cards not currently in hand or discard. Order is deterministic. */
  drawPile: string[];
  hand: string[];
  discardPile: string[];
}

export interface DuelProjectile {
  id: number;
  side: DuelSide;
  lane: LaneId;
  sourceKind: 'unit' | 'tower';
  sourceId: number | string;
  targetKind: 'unit' | 'tower';
  targetId: number | string;
  fromPosition: number;
  toPosition: number;
  damage: number;
  remainingSeconds: number;
  travelSeconds: number;
}

export interface DuelBattleState {
  readonly seed: string;
  phase: DuelPhase;
  maxDurationSeconds: number;
  elapsedSeconds: number;
  tick: number;
  participants: Record<DuelSide, DuelParticipantState>;
  towers: DuelTower[];
  units: DuelUnit[];
  projectiles: DuelProjectile[];
  nextEntityId: number;
  nextProjectileId: number;
  winner: DuelSide | 'draw' | null;
}

export interface CreateDuelOptions {
  seed: string;
  northDeck?: readonly string[];
  southDeck?: readonly string[];
  startingEnergy?: number;
  energyRegenPerSecond?: number;
  maxDurationSeconds?: number;
}

export interface DeployCardCommand {
  type: 'deploy-card';
  side: DuelSide;
  cardId: string;
  lane: LaneId;
  /** Relative distance from the deploying side's own edge, in [0.2, 0.45]. */
  deploymentDepth?: number;
}

export type DeployFailureReason =
  | 'battle-ended'
  | 'unknown-card'
  | 'card-not-in-hand'
  | 'insufficient-energy'
  | 'invalid-deployment-depth'
  | 'unsupported-card'
  | 'no-spell-target';

export type DeployCardResult =
  | { ok: true; cardId: string; unitsCreated: number }
  | { ok: false; reason: DeployFailureReason };

export const DUEL_FIXED_STEP_SECONDS = 1 / 60;
export const DUEL_HAND_SIZE = 4;
export const DUEL_DECK_SIZE = 8;
export const DUEL_MAX_ENERGY = 10;
export const DUEL_MAX_DURATION_SECONDS = 180;

export function getOpponentSide(side: DuelSide): DuelSide {
  return side === 'north' ? 'south' : 'north';
}

export function getSideDirection(side: DuelSide): 1 | -1 {
  return side === 'north' ? 1 : -1;
}

export function getSpawnPosition(side: DuelSide, deploymentDepth: number): number {
  return side === 'north' ? deploymentDepth : 1 - deploymentDepth;
}
