/** Shared, engine-independent battle contracts for Cocos Creator. */

export type LaneId = 'left' | 'right';
export type BattlePhase = 'idle' | 'tutorial' | 'intermission' | 'battle' | 'paused' | 'result';
export type BattleResultKind = 'victory' | 'defeat' | 'draw';
export type EnemyKind = 'scout' | 'raider' | 'brute' | 'elite' | 'siege';

export type TowerHealthStatus = 'stable' | 'warning' | 'critical' | 'destroyed';

export interface BattleChallengeSeed {
  provinceId: string;
  daySeed: string;
}

const CHALLENGE_PROVINCES = new Set(['east-china', 'south-china', 'north-china']);

function isValidChallengeDay(daySeed: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(daySeed)) return false;
  const date = new Date(daySeed + 'T00:00:00.000Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === daySeed;
}

/** Create a deterministic, share-safe ID for one province/day seed. */
export function createBattleChallengeId(provinceId: string, daySeed: string): string | null {
  if (!CHALLENGE_PROVINCES.has(provinceId) || !isValidChallengeDay(daySeed)) return null;
  return provinceId + '|' + daySeed;
}

/** Parse a launch query without accepting arbitrary province IDs or malformed dates. */
export function parseBattleChallengeId(value: unknown): BattleChallengeSeed | null {
  if (typeof value !== 'string' || value.length > 96) return null;
  let decoded = value;
  try {
    decoded = decodeURIComponent(value);
  } catch {
    return null;
  }
  const parts = decoded.split('|');
  if (parts.length !== 2 || !createBattleChallengeId(parts[0], parts[1])) return null;
  return { provinceId: parts[0], daySeed: parts[1] };
}

/** Prefer the current entry query, then fall back to the original launch query. */
export function resolveBattleChallengeSeed(
  enterQuery: unknown,
  launchQuery: unknown,
): BattleChallengeSeed | null {
  const fromQuery = (query: unknown): BattleChallengeSeed | null => {
    if (!query || typeof query !== 'object' || Array.isArray(query)) return null;
    return parseBattleChallengeId((query as Record<string, unknown>).challengeId);
  };
  return fromQuery(enterQuery) ?? fromQuery(launchQuery);
}

/** Pause button hitbox with a small touch margin around the rendered control. */
export function isPauseControlHit(x: number, y: number): boolean {
  return Number.isFinite(x) && Number.isFinite(y)
    && x >= 242 && x <= 348 && y >= 387 && y <= 455;
}

export type LastStandTouchAction = 'revive' | 'continue' | null;

/** Only the two visible Last Stand buttons are actionable. */
export function getLastStandTouchAction(x: number, y: number): LastStandTouchAction {
  if (!Number.isFinite(x) || !Number.isFinite(y) || y < -53 || y > 25) return null;
  if (x >= -278 && x <= -7) return 'revive';
  if (x >= 7 && x <= 278) return 'continue';
  return null;
}

/** Map a touch to one of the three visible province buttons, otherwise null. */
export function getProvincePickerSelection(x: number, y: number): 0 | 1 | 2 | null {
  if (!Number.isFinite(x) || !Number.isFinite(y) || y < -3 || y > 105) return null;
  if (x >= -280 && x <= -100) return 0;
  if (x >= -90 && x <= 90) return 1;
  if (x >= 100 && x <= 280) return 2;
  return null;
}

export type ResultTouchAction = 'claim-base' | 'claim-triple' | 'restart' | null;

/** Hit-test the result buttons only; empty gaps and decorative panel areas are inert. */
export function getResultTouchAction(x: number, y: number): ResultTouchAction {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  if (y >= -73 && y <= 1) {
    if (x >= -283 && x <= -7) return 'claim-base';
    if (x >= 7 && x <= 283) return 'claim-triple';
    return null;
  }
  if (x >= -153 && x <= 153 && y >= -163 && y <= -93) return 'restart';
  return null;
}
export type EnemyVisualMark = 'scout' | 'raider' | 'brute' | 'elite' | 'siege';

/** Stable visual identity key for the five enemy classes; null is used for friendly units. */
export function getEnemyVisualMark(kind?: EnemyKind): EnemyVisualMark | null {
  return kind ?? null;
}

/** Returns 0..1 during the final 22% of a valid attack cooldown; 0 means no tell. */
export function getAttackWindupProgress(attackCooldown: number, attackInterval: number): number {
  if (!Number.isFinite(attackCooldown) || !Number.isFinite(attackInterval)
    || attackCooldown <= 0 || attackInterval <= 0) return 0;
  const windupWindow = attackInterval * 0.22;
  if (attackCooldown > windupWindow) return 0;
  return Math.max(0, Math.min(1, 1 - attackCooldown / windupWindow));
}

/** Remaining intensity (1..0) of the visual follow-through immediately after a strike. */
export function getAttackRecoveryProgress(attackCooldown: number, attackInterval: number): number {
  if (!Number.isFinite(attackCooldown) || !Number.isFinite(attackInterval)
    || attackCooldown <= 0 || attackInterval <= 0) return 0;
  const recoveryWindow = attackInterval * 0.18;
  const recoveryStart = attackInterval - recoveryWindow;
  if (attackCooldown <= recoveryStart) return 0;
  if (attackCooldown >= attackInterval) return 1;
  return Math.max(0, Math.min(1, (attackCooldown - recoveryStart) / recoveryWindow));
}


/** Shared tower HUD thresholds. HP values are clamped; invalid or zero HP is destroyed. */
export function getTowerHealthStatus(hp: number, maxHp: number, alive: boolean): TowerHealthStatus {
  if (!alive || !Number.isFinite(hp) || !Number.isFinite(maxHp) || maxHp <= 0 || hp <= 0) {
    return 'destroyed';
  }
  const ratio = Math.max(0, Math.min(1, hp / maxHp));
  if (ratio <= 0.3) return 'critical';
  if (ratio <= 0.55) return 'warning';
  return 'stable';
}

export interface BridgeDefinition {
  id: 'bridge-left' | 'bridge-right';
  lane: LaneId;
  normalizedProgress: 0.5;
  prefabKey: string;
}

export const TWO_BRIDGE_LAYOUT: readonly BridgeDefinition[] = [
  { id: 'bridge-left', lane: 'left', normalizedProgress: 0.5, prefabKey: 'bridge-left' },
  { id: 'bridge-right', lane: 'right', normalizedProgress: 0.5, prefabKey: 'bridge-right' },
] as const;

export interface BattleTower {
  id: 'princess-left' | 'princess-right' | 'king';
  lane: LaneId | 'center';
  hp: number;
  maxHp: number;
  attackDamage: number;
  attackInterval: number;
  attackCooldown: number;
  attackRange: number;
  alive: boolean;
}

export interface CombatHitEffect {
  kind: 'slow';
  durationSeconds: number;
  speedMultiplier: number;
}

export interface CombatUnit {
  id: number;
  cardId?: string;
  side: 'player' | 'enemy';
  lane: LaneId;
  role: 'melee' | 'ranged' | 'building' | 'support';
  enemyKind?: EnemyKind;
  onHitEffect?: CombatHitEffect;
  slowRemainingSeconds?: number;
  slowFactor?: number;
  hp: number;
  maxHp: number;
  damage: number;
  attackInterval: number;
  attackCooldown: number;
  attackRange: number;
  moveSpeed: number;
  progress: number;
  splashRadius?: number;
  towerDamageMultiplier?: number;
  /** Optional healing support values; healing uses attackCooldown as its cadence. */
  healAmount?: number;
  healInterval?: number;
  isBuilding: boolean;
  isDead: boolean;
}

export type LaneThreatStatus = 'safe' | 'warning' | 'critical';

export interface LaneThreatSummary {
  status: LaneThreatStatus;
  enemyCount: number;
  furthestProgress: number | null;
}

/**
 * Summarizes pressure on one route using living enemy positions only.
 * Progress runs from the enemy spawn edge (0) toward player defenses (1).
 */
export function getLaneThreatSummary(
  enemies: readonly Pick<CombatUnit, 'lane' | 'progress' | 'isDead'>[],
  lane: LaneId,
): LaneThreatSummary {
  const positions = enemies
    .filter((enemy) => enemy.lane === lane && !enemy.isDead && Number.isFinite(enemy.progress))
    .map((enemy) => Math.max(0, Math.min(1, enemy.progress)));
  const furthestProgress = positions.length > 0 ? Math.max(...positions) : null;
  const midPressureCount = positions.filter((progress) => progress >= 0.45).length;
  const status: LaneThreatStatus = furthestProgress !== null
    && (furthestProgress >= 0.82 || midPressureCount >= 4)
    ? 'critical'
    : furthestProgress !== null && (furthestProgress >= 0.55 || midPressureCount >= 2)
      ? 'warning'
      : 'safe';

  return { status, enemyCount: positions.length, furthestProgress };
}

export interface EnemySpawn {
  id: string;
  wave: number;
  kind: EnemyKind;
  lane: LaneId;
  hp: number;
  damage: number;
  attackInterval: number;
  moveSpeed: number;
  attackRange: number;
  ghostFaction: string;
  elite: boolean;
  waveSize: number;
  memberIndex: number;
}

export interface BattleChest {
  gold: number;
  cardShards: number;
  multiplier: 1 | 3;
}

export interface BattleResult {
  kind: BattleResultKind;
  elapsedSeconds: number;
  towersRemaining: number;
  chest: BattleChest;
}

export type BattleEvent =
  | { type: 'tutorial-completed'; starterChest: BattleChest }
  | { type: 'province-selection-required' }
  | { type: 'siege-started'; provinceId: string; ghostFaction: string }
  | { type: 'wave-spawned'; wave: number; count: number; elite: boolean; ghostFaction: string }
  | { type: 'last-stand-offer'; kingHpRatio: number }
  | { type: 'overdrive-expired' }
  | { type: 'tower-damaged'; towerId: BattleTower['id']; hp: number; maxHp: number }
  | { type: 'projectile-launched'; projectileId: number; lane: LaneId; attackerSide: 'player' | 'enemy'; attackerUnitId?: number; attackerCardId?: string; attackerEnemyKind?: EnemyKind; fromProgress: number; toProgress: number; targetKind: 'unit' | 'tower'; targetUnitId?: number; targetTowerId?: BattleTower['id']; attackerTowerId?: BattleTower['id']; travelSeconds: number }
  | { type: 'combat-hit'; lane: LaneId; attackerSide: 'player' | 'enemy'; attackStyle: 'melee' | 'spell' | 'impact'; fromProgress: number; toProgress: number; targetKind: 'unit' | 'tower'; targetUnitId?: number; targetTowerId?: BattleTower['id']; damage: number }
  | { type: 'unit-died'; unitId: number; side: 'player' | 'enemy'; lane: LaneId; progress: number; cardId?: string }
  | { type: 'unit-slowed'; unitId: number; lane: LaneId; durationSeconds: number; speedMultiplier: number }
  | { type: 'unit-healed'; healerUnitId: number; targetUnitId: number; lane: LaneId; amount: number; hp: number; maxHp: number; progress: number }
  | { type: 'unit-deployed'; cardId: string; lane: LaneId }
  | { type: 'tactical-slot-unlocked'; cardId: string }
  | { type: 'stage-changed'; stage: 'warmup' | 'choke-point' }
  | { type: 'match-ended'; result: BattleResult };

export type BattleEventListener = (event: BattleEvent) => void;
