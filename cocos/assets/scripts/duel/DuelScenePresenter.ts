import { CARD_BY_ID } from '../game/DeckAndCardData';
import type {
  DuelBattleState,
  DuelLane,
  DuelSide,
} from './DuelTypes';

export interface DuelSceneViewport {
  width: number;
  height: number;
}

export interface DuelSceneLayout {
  viewport: DuelSceneViewport;
  board: {
    left: number;
    right: number;
    bottom: number;
    top: number;
    width: number;
    height: number;
    centerY: number;
  };
  laneCenters: Record<DuelLane, number>;
  laneHitSplitX: number;
  bridgeProgress: number;
}

export interface DuelStructureView {
  id: string;
  kind: 'lane' | 'keep';
  lane: DuelLane | null;
  side: DuelSide;
  team: 'player' | 'opponent';
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  hpRatio: number;
  alive: boolean;
}

export interface DuelUnitView {
  id: number;
  cardId: string;
  cardName: string;
  role: 'melee' | 'ranged' | 'building' | 'support';
  lane: DuelLane;
  side: DuelSide;
  team: 'player' | 'opponent';
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  hpRatio: number;
  isBuilding: boolean;
}

export interface DuelProjectileView {
  id: number;
  lane: DuelLane;
  side: DuelSide;
  team: 'player' | 'opponent';
  x: number;
  y: number;
  progress: number;
  damage: number;
}

export interface DuelCardView {
  cardId: string;
  name: string;
  cost: number;
  kind: 'unit' | 'building' | 'spell';
  role: string;
  canAfford: boolean;
  selected: boolean;
}

export interface DuelBridgeView {
  lane: DuelLane;
  x: number;
  y: number;
}

export interface DuelDeploymentZoneView {
  lane: DuelLane;
  left: number;
  right: number;
  bottom: number;
  top: number;
}

export interface DuelSceneSnapshot {
  phase: DuelBattleState['phase'];
  winner: DuelBattleState['winner'];
  playerSide: DuelSide;
  opponentSide: DuelSide;
  elapsedSeconds: number;
  remainingSeconds: number;
  playerEnergy: number;
  playerMaxEnergy: number;
  playerEnergyRatio: number;
  hand: DuelCardView[];
  bridges: DuelBridgeView[];
  deploymentZones: DuelDeploymentZoneView[];
  structures: DuelStructureView[];
  units: DuelUnitView[];
  projectiles: DuelProjectileView[];
}

export interface DuelDeploymentTarget {
  lane: DuelLane;
  deploymentDepth: number;
}

const MAX_BOARD_WIDTH = 620;
const MAX_BOARD_HEIGHT = 900;
const BOARD_WIDTH_RATIO = 0.92;
const BOARD_HEIGHT_RATIO = 0.68;
const LANE_X_RATIO = 0.24;
const LANE_HIT_EPSILON = 1e-6;
const MIN_DEPLOYMENT_DEPTH = 0.2;
const MAX_DEPLOYMENT_DEPTH = 0.45;

function assertPositiveFinite(value: number, label: string): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(label + ' must be a finite positive number.');
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/** Creates a portrait-first board layout in Cocos UITransform design units. */
export function createDuelSceneLayout(viewport: DuelSceneViewport): DuelSceneLayout {
  assertPositiveFinite(viewport.width, 'viewport.width');
  assertPositiveFinite(viewport.height, 'viewport.height');

  const width = Math.min(MAX_BOARD_WIDTH, viewport.width * BOARD_WIDTH_RATIO);
  const height = Math.min(MAX_BOARD_HEIGHT, viewport.height * BOARD_HEIGHT_RATIO);
  const centerY = clamp(viewport.height * 0.04, 28, 54);
  const bottom = centerY - height / 2;
  const top = centerY + height / 2;
  const laneOffset = width * LANE_X_RATIO;

  return {
    viewport: { width: viewport.width, height: viewport.height },
    board: {
      left: -width / 2,
      right: width / 2,
      bottom,
      top,
      width,
      height,
      centerY,
    },
    laneCenters: {
      left: -laneOffset,
      right: laneOffset,
    },
    laneHitSplitX: 0,
    bridgeProgress: 0.5,
  };
}

function orientedProgress(progress: number, playerSide: DuelSide): number {
  return playerSide === 'north' ? progress : 1 - progress;
}

function progressToY(
  progress: number,
  layout: DuelSceneLayout,
  playerSide: DuelSide,
): number {
  return layout.board.bottom
    + orientedProgress(progress, playerSide) * layout.board.height;
}

function depthToProgress(side: DuelSide, depth: number): number {
  return side === 'north' ? depth : 1 - depth;
}

function healthRatio(hp: number, maxHp: number): number {
  return maxHp > 0 ? clamp(hp / maxHp, 0, 1) : 0;
}

function formationOffset(unitId: number): number {
  return ((unitId * 37) % 5 - 2) * 7;
}

/**
 * Projects authoritative simulation state into renderer-only Cocos design
 * coordinates. This function is pure: it never mutates the battle state.
 */
export function createDuelSceneSnapshot(
  state: DuelBattleState,
  layout: DuelSceneLayout,
  playerSide: DuelSide,
  selectedCardId: string | null = null,
): DuelSceneSnapshot {
  const opponentSide: DuelSide = playerSide === 'north' ? 'south' : 'north';
  const player = state.participants[playerSide];

  const hand: DuelCardView[] = player.hand.map((cardId) => {
    const card = CARD_BY_ID.get(cardId);
    return {
      cardId,
      name: card?.name ?? cardId,
      cost: card?.cost ?? 0,
      kind: card?.kind ?? 'unit',
      role: card?.stats?.role ?? (card?.kind === 'spell' ? 'spell' : 'unit'),
      canAfford: !!card && player.energy + 1e-9 >= card.cost,
      selected: selectedCardId === cardId,
    };
  });

  const bridges: DuelBridgeView[] = (['left', 'right'] as const).map((lane) => ({
    lane,
    x: layout.laneCenters[lane],
    y: progressToY(layout.bridgeProgress, layout, playerSide),
  }));

  const deploymentZones: DuelDeploymentZoneView[] = (['left', 'right'] as const).map((lane) => {
    const first = progressToY(depthToProgress(playerSide, MIN_DEPLOYMENT_DEPTH), layout, playerSide);
    const second = progressToY(depthToProgress(playerSide, MAX_DEPLOYMENT_DEPTH), layout, playerSide);
    return {
      lane,
      left: lane === 'left' ? layout.board.left : layout.laneHitSplitX,
      right: lane === 'left' ? layout.laneHitSplitX : layout.board.right,
      bottom: Math.min(first, second),
      top: Math.max(first, second),
    };
  });

  const structures: DuelStructureView[] = state.towers.map((tower) => ({
    id: tower.id,
    kind: tower.kind,
    lane: tower.lane,
    side: tower.side,
    team: tower.side === playerSide ? 'player' : 'opponent',
    x: tower.lane ? layout.laneCenters[tower.lane] : 0,
    y: progressToY(tower.position, layout, playerSide),
    hp: tower.hp,
    maxHp: tower.maxHp,
    hpRatio: healthRatio(tower.hp, tower.maxHp),
    alive: tower.alive && tower.hp > 0,
  }));

  const units: DuelUnitView[] = state.units
    .filter((unit) => unit.hp > 0)
    .sort((a, b) => a.id - b.id)
    .map((unit) => {
      const card = CARD_BY_ID.get(unit.cardId);
      return {
        id: unit.id,
        cardId: unit.cardId,
        cardName: card?.name ?? unit.cardId,
        role: unit.role,
        lane: unit.lane,
        side: unit.side,
        team: unit.side === playerSide ? 'player' : 'opponent',
        x: layout.laneCenters[unit.lane] + formationOffset(unit.id),
        y: progressToY(unit.position, layout, playerSide),
        hp: unit.hp,
        maxHp: unit.maxHp,
        hpRatio: healthRatio(unit.hp, unit.maxHp),
        isBuilding: unit.isBuilding,
      };
    });

  const projectiles: DuelProjectileView[] = state.projectiles.map((projectile) => {
    const progress = projectile.travelSeconds > 0
      ? clamp(1 - projectile.remainingSeconds / projectile.travelSeconds, 0, 1)
      : 1;
    const battlePosition = projectile.fromPosition
      + (projectile.toPosition - projectile.fromPosition) * progress;
    return {
      id: projectile.id,
      lane: projectile.lane,
      side: projectile.side,
      team: projectile.side === playerSide ? 'player' : 'opponent',
      x: layout.laneCenters[projectile.lane],
      y: progressToY(battlePosition, layout, playerSide),
      progress,
      damage: projectile.damage,
    };
  });

  return {
    phase: state.phase,
    winner: state.winner,
    playerSide,
    opponentSide,
    elapsedSeconds: state.elapsedSeconds,
    remainingSeconds: Math.max(0, Math.ceil(state.maxDurationSeconds - state.elapsedSeconds)),
    playerEnergy: player.energy,
    playerMaxEnergy: player.maxEnergy,
    playerEnergyRatio: healthRatio(player.energy, player.maxEnergy),
    hand,
    bridges,
    deploymentZones,
    structures,
    units,
    projectiles,
  };
}

/**
 * Converts a board-local touch point into a validated player deployment
 * intent. Points outside the player's legal deployment half return null.
 */
export function resolveDuelDeploymentTarget(
  layout: DuelSceneLayout,
  playerSide: DuelSide,
  x: number,
  y: number,
): DuelDeploymentTarget | null {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;

  const { board } = layout;
  if (x < board.left || x > board.right || y < board.bottom || y > board.top) {
    return null;
  }

  let lane: DuelLane;
  if (x < layout.laneHitSplitX - LANE_HIT_EPSILON) lane = 'left';
  else if (x > layout.laneHitSplitX + LANE_HIT_EPSILON) lane = 'right';
  else return null;

  // The layout is player-relative: the local player's territory is always
  // rendered at the bottom, regardless of whether its simulation seat is north
  // or south. Therefore screen progress from the bottom is already player depth.
  const deploymentDepth = (y - board.bottom) / board.height;

  if (deploymentDepth < MIN_DEPLOYMENT_DEPTH - 1e-9
    || deploymentDepth > MAX_DEPLOYMENT_DEPTH + 1e-9) {
    return null;
  }

  return {
    lane,
    deploymentDepth: Math.round(
      clamp(deploymentDepth, MIN_DEPLOYMENT_DEPTH, MAX_DEPLOYMENT_DEPTH) * 1_000_000,
    ) / 1_000_000,
  };
}
