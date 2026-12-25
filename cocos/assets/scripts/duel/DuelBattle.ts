import {
  CARD_BY_ID,
  STARTER_DECK_IDS,
  type CardDefinition,
} from '../game/DeckAndCardData';
import type { LaneId } from '../game/BattleTypes';
import {
  DUEL_FIXED_STEP_SECONDS,
  DUEL_HAND_SIZE,
  DUEL_MAX_DURATION_SECONDS,
  DUEL_MAX_ENERGY,
  getOpponentSide,
  getSideDirection,
  getSpawnPosition,
  type CreateDuelOptions,
  type DeployCardCommand,
  type DeployCardResult,
  type DeployFailureReason,
  type DuelBattleState,
  type DuelParticipantState,
  type DuelSide,
  type DuelTower,
  type DuelUnit,
} from './DuelTypes';

const DEFAULT_STARTING_ENERGY = 5;
const DEFAULT_ENERGY_REGEN = 0.62;
const DEFAULT_DEPLOYMENT_DEPTH = 0.32;
const MIN_DEPLOYMENT_DEPTH = 0.2;
const MAX_DEPLOYMENT_DEPTH = 0.45;
const SPELL_RADIUS_CAP = 0.2;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function hashString(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index++) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function nextRandom(state: { value: number }): number {
  let value = state.value >>> 0;
  value ^= value << 13;
  value ^= value >>> 17;
  value ^= value << 5;
  state.value = value >>> 0 || 0x6d2b79f5;
  return state.value / 0x100000000;
}

function deterministicShuffle<T>(items: readonly T[], seed: string): T[] {
  const result = [...items];
  const randomState = { value: hashString(seed) || 0x6d2b79f5 };
  for (let index = result.length - 1; index > 0; index--) {
    const target = Math.floor(nextRandom(randomState) * (index + 1));
    [result[index], result[target]] = [result[target], result[index]];
  }
  return result;
}

function validateDeck(deck: readonly string[], label: string): string[] {
  if (deck.length < DUEL_HAND_SIZE) {
    throw new Error(label + ' needs at least ' + DUEL_HAND_SIZE + ' cards.');
  }
  for (const cardId of deck) {
    if (!CARD_BY_ID.has(cardId)) {
      throw new Error(label + ' contains unknown card "' + cardId + '".');
    }
  }
  return [...deck];
}

function createParticipant(
  side: DuelSide,
  deck: readonly string[],
  seed: string,
  startingEnergy: number,
  energyRegenPerSecond: number,
): DuelParticipantState {
  const drawPile = deterministicShuffle(deck, seed + '|' + side + '|opening');
  const hand = drawPile.splice(0, DUEL_HAND_SIZE);
  return {
    side,
    energy: clamp(startingEnergy, 0, DUEL_MAX_ENERGY),
    maxEnergy: DUEL_MAX_ENERGY,
    energyRegenPerSecond,
    drawPile,
    hand,
    discardPile: [],
  };
}

function makeTower(
  side: DuelSide,
  lane: LaneId | null,
  kind: 'lane' | 'keep',
): DuelTower {
  const position = side === 'north'
    ? (kind === 'keep' ? 0.045 : 0.13)
    : (kind === 'keep' ? 0.955 : 0.87);
  const isKeep = kind === 'keep';
  const label = lane ?? 'center';
  const hp = isKeep ? 3000 : 1600;
  return {
    id: side + ':' + kind + ':' + label,
    side,
    lane,
    kind,
    position,
    hp,
    maxHp: hp,
    attackDamage: isKeep ? 82 : 58,
    attackInterval: isKeep ? 1.1 : 1.25,
    attackCooldown: 0,
    attackRange: isKeep ? 0.27 : 0.24,
    alive: true,
  };
}

function makeTowers(): DuelTower[] {
  return (['north', 'south'] as const).flatMap((side) => [
    makeTower(side, 'left', 'lane'),
    makeTower(side, 'right', 'lane'),
    makeTower(side, null, 'keep'),
  ]);
}

function findTower(
  state: DuelBattleState,
  side: DuelSide,
  kind: 'lane' | 'keep',
  lane?: LaneId,
): DuelTower | undefined {
  return state.towers.find((tower) =>
    tower.side === side
    && tower.kind === kind
    && (kind === 'keep' || tower.lane === lane),
  );
}

function findTargetTower(
  state: DuelBattleState,
  attackingSide: DuelSide,
  lane: LaneId,
): DuelTower | undefined {
  const defendingSide = getOpponentSide(attackingSide);
  const laneTower = findTower(state, defendingSide, 'lane', lane);
  if (laneTower?.alive) return laneTower;
  const keep = findTower(state, defendingSide, 'keep');
  return keep?.alive ? keep : undefined;
}

function drawNextCard(
  participant: DuelParticipantState,
  seed: string,
  tick: number,
): string | undefined {
  if (participant.drawPile.length === 0 && participant.discardPile.length > 0) {
    participant.drawPile = deterministicShuffle(
      participant.discardPile,
      seed + '|' + participant.side + '|reshuffle|' + tick,
    );
    participant.discardPile = [];
  }
  return participant.drawPile.shift();
}

export function createDuelBattle(options: CreateDuelOptions): DuelBattleState {
  const seed = String(options.seed || 'clash-kingdom-default-seed');
  const northDeck = validateDeck(options.northDeck ?? STARTER_DECK_IDS, 'North deck');
  const southDeck = validateDeck(options.southDeck ?? STARTER_DECK_IDS, 'South deck');
  const startingEnergy = Number.isFinite(options.startingEnergy)
    ? options.startingEnergy!
    : DEFAULT_STARTING_ENERGY;
  const requestedRegen = Number.isFinite(options.energyRegenPerSecond)
    ? options.energyRegenPerSecond!
    : DEFAULT_ENERGY_REGEN;
  const duration = Number.isFinite(options.maxDurationSeconds)
    ? clamp(options.maxDurationSeconds!, 60, 300)
    : DUEL_MAX_DURATION_SECONDS;
  const energyRegenPerSecond = clamp(requestedRegen, 0, 2);

  return {
    seed,
    maxDurationSeconds: duration,
    phase: 'playing',
    elapsedSeconds: 0,
    tick: 0,
    participants: {
      north: createParticipant('north', northDeck, seed, startingEnergy, energyRegenPerSecond),
      south: createParticipant('south', southDeck, seed, startingEnergy, energyRegenPerSecond),
    },
    towers: makeTowers(),
    units: [],
    nextEntityId: 1,
    winner: null,
  };
}

export function getCardDeploymentFailure(
  state: DuelBattleState,
  command: DeployCardCommand,
): DeployFailureReason | null {
  if (state.phase !== 'playing') return 'battle-ended';
  const card = CARD_BY_ID.get(command.cardId);
  if (!card) return 'unknown-card';

  const participant = state.participants[command.side];
  if (!participant.hand.includes(command.cardId)) return 'card-not-in-hand';
  if (participant.energy + 1e-9 < card.cost) return 'insufficient-energy';

  const depth = command.deploymentDepth ?? DEFAULT_DEPLOYMENT_DEPTH;
  if (!Number.isFinite(depth) || depth < MIN_DEPLOYMENT_DEPTH || depth > MAX_DEPLOYMENT_DEPTH) {
    return 'invalid-deployment-depth';
  }

  if (card.kind === 'spell') {
    if (!card.effect || card.effect.kind !== 'lane-damage') return 'unsupported-card';
    const targetSide = getOpponentSide(command.side);
    if (!state.units.some((unit) => unit.side === targetSide && unit.lane === command.lane)) {
      return 'no-spell-target';
    }
    return null;
  }

  return card.stats ? null : 'unsupported-card';
}

/**
 * The sole card-deployment entry point for both human and AI commands.
 * A rejected command is guaranteed not to mutate battle state.
 */
export function tryDeployCard(
  state: DuelBattleState,
  command: DeployCardCommand,
): DeployCardResult {
  const failure = getCardDeploymentFailure(state, command);
  if (failure) return { ok: false, reason: failure };

  const card = CARD_BY_ID.get(command.cardId)!;
  const participant = state.participants[command.side];
  const handIndex = participant.hand.indexOf(command.cardId);
  const depth = command.deploymentDepth ?? DEFAULT_DEPLOYMENT_DEPTH;
  let unitsCreated = 0;

  if (card.kind === 'spell' && card.effect?.kind === 'lane-damage') {
    const targetSide = getOpponentSide(command.side);
    const targets = state.units
      .filter((unit) => unit.side === targetSide && unit.lane === command.lane);
    targets.sort((a, b) => {
      const threatOrder = command.side === 'north'
        ? a.position - b.position
        : b.position - a.position;
      return threatOrder || a.id - b.id;
    });
    const center = targets[0]?.position;
    if (center === undefined) return { ok: false, reason: 'no-spell-target' };

    const radius = Math.min(card.effect.splashRadius, SPELL_RADIUS_CAP);
    for (const target of targets) {
      if (Math.abs(target.position - center) > radius) continue;
      target.hp = Math.max(0, target.hp - card.effect.damage);
    }
    state.units = state.units.filter((unit) => unit.hp > 0);
  } else if (card.stats) {
    const count = card.unitCount ?? 1;
    for (let index = 0; index < count; index++) {
      const stats = card.stats;
      const unit: DuelUnit = {
        id: state.nextEntityId++,
        cardId: card.id,
        side: command.side,
        lane: command.lane,
        role: stats.role,
        position: getSpawnPosition(command.side, depth),
        hp: stats.hp / count,
        maxHp: stats.hp / count,
        damage: stats.damage / count,
        attackInterval: stats.attackInterval,
        attackCooldown: 0,
        attackRange: stats.attackRange,
        moveSpeed: stats.moveSpeed,
        towerDamageMultiplier: stats.towerDamageMultiplier ?? 1,
        isBuilding: card.kind === 'building' || stats.role === 'building',
      };
      state.units.push(unit);
      unitsCreated++;
    }
  } else {
    return { ok: false, reason: 'unsupported-card' };
  }

  participant.energy = Math.max(0, participant.energy - card.cost);
  participant.hand.splice(handIndex, 1);
  participant.discardPile.push(card.id);
  const replacement = drawNextCard(participant, state.seed, state.tick);
  if (replacement) participant.hand.push(replacement);

  return { ok: true, cardId: card.id, unitsCreated };
}

function damageUnit(unit: DuelUnit, amount: number): void {
  unit.hp = Math.max(0, unit.hp - amount);
}

function damageTower(tower: DuelTower, amount: number): void {
  tower.hp = Math.max(0, tower.hp - amount);
  if (tower.hp <= 0) tower.alive = false;
}

function tickUnit(state: DuelBattleState, unit: DuelUnit, dt: number): void {
  unit.attackCooldown = Math.max(0, unit.attackCooldown - dt);
  const opposingSide = getOpponentSide(unit.side);
  const unitTarget = state.units
    .filter((candidate) =>
      candidate.hp > 0
      && candidate.side === opposingSide
      && candidate.lane === unit.lane
      && Math.abs(candidate.position - unit.position) <= unit.attackRange,
    )
    .sort((a, b) =>
      Math.abs(a.position - unit.position) - Math.abs(b.position - unit.position)
      || a.id - b.id,
    )[0];

  if (unitTarget) {
    if (unit.attackCooldown <= 0) {
      damageUnit(unitTarget, unit.damage);
      unit.attackCooldown = unit.attackInterval;
    }
    return;
  }

  const targetTower = findTargetTower(state, unit.side, unit.lane);
  if (targetTower && Math.abs(targetTower.position - unit.position) <= unit.attackRange + 0.01) {
    if (unit.attackCooldown <= 0) {
      damageTower(targetTower, unit.damage * unit.towerDamageMultiplier);
      unit.attackCooldown = unit.attackInterval;
    }
    return;
  }

  if (!unit.isBuilding) {
    unit.position = clamp(
      unit.position + getSideDirection(unit.side) * unit.moveSpeed * dt,
      0,
      1,
    );
  }
}

function tickTower(state: DuelBattleState, tower: DuelTower, dt: number): void {
  if (!tower.alive) return;
  tower.attackCooldown = Math.max(0, tower.attackCooldown - dt);
  if (tower.attackCooldown > 0) return;

  const candidates = state.units.filter((unit) => {
    if (unit.hp <= 0 || unit.side === tower.side) return false;
    if (tower.kind === 'lane') return unit.lane === tower.lane;

    const laneTower = findTower(state, tower.side, 'lane', unit.lane);
    return !laneTower?.alive;
  }).filter((unit) => Math.abs(unit.position - tower.position) <= tower.attackRange);

  candidates.sort((a, b) =>
    Math.abs(a.position - tower.position) - Math.abs(b.position - tower.position)
    || a.id - b.id,
  );
  const target = candidates[0];
  if (!target) return;

  damageUnit(target, tower.attackDamage);
  tower.attackCooldown = tower.attackInterval;
}

function structureScore(state: DuelBattleState, side: DuelSide): number {
  return state.towers
    .filter((tower) => tower.side === side)
    .reduce((score, tower) => score + tower.hp / tower.maxHp, 0);
}

function resolveMatch(state: DuelBattleState): void {
  const northKeep = findTower(state, 'north', 'keep');
  const southKeep = findTower(state, 'south', 'keep');

  if (!northKeep?.alive || !southKeep?.alive) {
    state.phase = 'ended';
    state.winner = northKeep?.alive
      ? 'north'
      : southKeep?.alive
        ? 'south'
        : 'draw';
    return;
  }

  if (state.elapsedSeconds < state.maxDurationSeconds) return;
  state.phase = 'ended';
  const northScore = structureScore(state, 'north');
  const southScore = structureScore(state, 'south');
  state.winner = Math.abs(northScore - southScore) < 1e-9
    ? 'draw'
    : northScore > southScore ? 'north' : 'south';
}

/**
 * Advances exactly one deterministic 60 Hz simulation tick.
 * Presentation, input, audio and AI scheduling remain outside this module.
 */
export function stepDuelBattle(state: DuelBattleState): DuelBattleState {
  if (state.phase !== 'playing') return state;

  const dt = DUEL_FIXED_STEP_SECONDS;
  state.tick++;
  state.elapsedSeconds = state.tick * dt;

  for (const side of ['north', 'south'] as const) {
    const participant = state.participants[side];
    participant.energy = Math.min(
      participant.maxEnergy,
      participant.energy + participant.energyRegenPerSecond * dt,
    );
  }

  const activeUnits = [...state.units].sort((a, b) => a.id - b.id);
  for (const unit of activeUnits) {
    if (unit.hp > 0) tickUnit(state, unit, dt);
  }

  const activeTowers = [...state.towers].sort((a, b) => a.id.localeCompare(b.id));
  for (const tower of activeTowers) tickTower(state, tower, dt);

  state.units = state.units.filter((unit) => unit.hp > 0);
  resolveMatch(state);
  return state;
}

/** Run a duration using the same fixed-tick path as the real-time scene adapter. */
export function stepDuelBattleSeconds(
  state: DuelBattleState,
  seconds: number,
): DuelBattleState {
  if (!Number.isFinite(seconds) || seconds <= 0) return state;
  const steps = Math.floor(seconds / DUEL_FIXED_STEP_SECONDS + 1e-9);
  for (let index = 0; index < steps && state.phase === 'playing'; index++) {
    stepDuelBattle(state);
  }
  return state;
}

export function getDuelTower(
  state: DuelBattleState,
  side: DuelSide,
  kind: 'lane' | 'keep',
  lane?: LaneId,
): DuelTower | undefined {
  return findTower(state, side, kind, lane);
}

export function getDuelCard(cardId: string): CardDefinition | undefined {
  return CARD_BY_ID.get(cardId);
}
