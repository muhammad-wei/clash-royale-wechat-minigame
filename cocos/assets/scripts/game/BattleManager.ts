/**
 * BattleManager — deterministic, offline-first two-lane defense simulation.
 *
 * Cocos integration:
 *   @property({ type: Node }) leftLaneRoot: Node = null!;
 *   @property({ type: Node }) rightLaneRoot: Node = null!;
 *   @property({ type: Prefab }) enemyPrefab: Prefab = null!;
 *
 * In update(dt), call battleManager.update(dt), then render its snapshot into
 * your Cocos Nodes/Sprites. Prefab references are intentionally scene-owned.
 */

import { CARD_BY_ID, MYTHIC_HAND_IDS, STARTER_DECK_IDS, type CardDefinition } from './DeckAndCardData';
import { WaveSpawner } from './WaveSpawner';
import { TWO_BRIDGE_LAYOUT } from './BattleTypes';
import type {
  BattleChest,
  BattleEvent,
  BattleEventListener,
  BattlePhase,
  BattleResult,
  BattleTower,
  CombatUnit,
  EnemySpawn,
  LaneId,
} from './BattleTypes';

export type CardDeploymentFailureReason =
  | 'inactive-battle'
  | 'unknown-card'
  | 'insufficient-energy'
  | 'card-not-available'
  | 'no-spell-target'
  | 'unsupported-card';

interface PendingProjectile {
  id: number;
  lane: LaneId;
  attackerSide: 'player' | 'enemy';
  attackerUnitId?: number;
  attackerCardId?: string;
  attackerEnemyKind?: CombatUnit['enemyKind'];
  attackerRole?: CombatUnit['role'];
  fromProgress: number;
  toProgress: number;
  targetKind: 'unit' | 'tower';
  targetUnitId?: number;
  targetTowerId?: BattleTower['id'];
  attackerTowerId?: BattleTower['id'];
  damage: number;
  splashRadius: number;
  onHitEffect?: CombatUnit['onHitEffect'];
  remainingSeconds: number;
  travelSeconds: number;
}

export interface BattleManagerOptions {
  /** Standard defense runs are 150 seconds; accepted range is 90–180 seconds. */
  runDurationSeconds?: number;
  energyRegenerationPerSecond?: number;
  /** Optional local persistence adapter, e.g. Cocos sys.localStorage. */
  storage?: {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
  };
}

const TUTORIAL_SECONDS = 45;
const STAGE_TWO_START_SECONDS = 60;
const DEFAULT_RUN_SECONDS = 150;
const ENERGY_CAP = 10;
const STARTING_ENERGY = 4;
const LAST_STAND_THRESHOLD = 0.15;
const FIXED_STEP_SECONDS = 1 / 60;
const MAX_FRAME_DELTA_SECONDS = 0.1;
const MAX_SIMULATION_STEPS = 6;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function localDayKey(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export class BattleManager {
  private readonly waveSpawner = new WaveSpawner();
  private readonly listeners = new Set<BattleEventListener>();
  private readonly storage?: {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
  };
  private readonly runDurationSeconds: number;
  private readonly baseEnergyRegen: number;

  phase: BattlePhase = 'idle';
  elapsedSeconds = 0;
  energy = STARTING_ENERGY;
  readonly energyCap = ENERGY_CAP;
  provinceId = 'unassigned';
  currentGhostFaction = '';
  currentStage: 'warmup' | 'choke-point' = 'warmup';

  readonly towers: BattleTower[] = [];
  readonly playerUnits: CombatUnit[] = [];
  readonly enemyUnits: CombatUnit[] = [];
  hand: string[] = [];
  tacticalSlotCardId: string | null = null;
  tacticalSlotUnlocked = false;
  tutorialCompleted = false;
  walletGold = 0;
  walletCardShards = 0;
  readonly bridges = TWO_BRIDGE_LAYOUT;

  private pausedFrom: 'tutorial' | 'battle' | null = null;
  private nextEntityId = 1;
  private nextProjectileId = 1;
  private pendingProjectiles: PendingProjectile[] = [];
  private accumulator = 0;
  private simulationTick = 0;
  private deckCursor = 4;
  private readonly deck = [...STARTER_DECK_IDS];
  private overdriveEndsAt = 0;
  private overdriveUsed = false;
  private lastStandOffered = false;
  private lastStandUsed = false;
  private mythicDropUsed = false;
  private resultChestClaimed = false;
  private tutorialChestClaimed = false;
  private postMatchTripleAuthorized = false;
  private lastResult: BattleResult | null = null;

  constructor(options: BattleManagerOptions = {}) {
    const requestedDuration = options.runDurationSeconds ?? DEFAULT_RUN_SECONDS;
    this.runDurationSeconds = clamp(Number.isFinite(requestedDuration) ? requestedDuration : DEFAULT_RUN_SECONDS, 91, 179);
    const requestedRegen = options.energyRegenerationPerSecond ?? 0.72;
    this.baseEnergyRegen = Number.isFinite(requestedRegen) ? Math.max(0.1, requestedRegen) : 0.72;
    this.storage = options.storage;
    this.walletGold = this.readStoredNumber('lane-strategy:wallet-gold');
    this.walletCardShards = this.readStoredNumber('lane-strategy:wallet-shards');
    this.tutorialCompleted = this.readStoredString('lane-strategy:tutorial-completed') === '1';
    this.tutorialChestClaimed = this.readStoredString('lane-strategy:tutorial-chest') === '1';
    const savedProvince = this.readStoredString('lane-strategy:province');
    if (savedProvince) this.provinceId = savedProvince;
    this.resetBattleState();
  }

  onEvent(listener: BattleEventListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(event: BattleEvent): void {
    for (const listener of this.listeners) listener(event);
  }

  /** Begin the one-time, 45-second guaranteed-clear tutorial skirmish. */
  startTutorial(): void {
    this.resetBattleState();
    this.phase = 'tutorial';
    this.elapsedSeconds = 0;
    this.waveSpawner.start('tutorial');
  }

  /**
   * Province/city choice is local to this device. The selected ID seeds a
   * deterministic rival faction; it does not create a real shared ranking.
   */
  selectProvince(provinceId: string): void {
    const cleanId = provinceId.trim().slice(0, 48);
    if (!cleanId) throw new Error('A province/city identifier is required.');
    this.provinceId = cleanId;
    this.safeWrite('lane-strategy:province', cleanId);
  }

  /** Start the full 150-second (configurable 90–180s) defensive run. */
  startDefenseRun(provinceId?: string, daySeed = localDayKey()): void {
    if (this.phase === 'tutorial' || this.phase === 'battle' || this.phase === 'paused') {
      throw new Error('Cannot start a new defense run while a tutorial or battle is active.');
    }
    if (!this.tutorialCompleted && !this.tutorialChestClaimed) {
      throw new Error('Complete the 45-second tutorial before starting Stage 2.');
    }
    if (provinceId) this.selectProvince(provinceId);
    if (this.provinceId === 'unassigned') {
      throw new Error('Select a province/city allegiance before Stage 2.');
    }

    this.resetBattleState();
    this.phase = 'battle';
    this.elapsedSeconds = 0;
    this.waveSpawner.start('siege', this.provinceId, daySeed, this.runDurationSeconds);
    this.currentGhostFaction = this.waveSpawner.ghostFactionLabel;
    this.emit({
      type: 'siege-started',
      provinceId: this.provinceId,
      ghostFaction: this.currentGhostFaction,
    });
    this.emit({ type: 'stage-changed', stage: 'warmup' });
  }

  private resetBattleState(): void {
    this.elapsedSeconds = 0;
    this.accumulator = 0;
    this.simulationTick = 0;
    this.energy = STARTING_ENERGY;
    this.currentStage = 'warmup';
    this.currentGhostFaction = '';
    this.playerUnits.length = 0;
    this.enemyUnits.length = 0;
    this.towers.length = 0;
    this.towers.push(
      this.makeTower('princess-left', 'left', 1600, 58),
      this.makeTower('princess-right', 'right', 1600, 58),
      this.makeTower('king', 'center', 3000, 82),
    );
    this.hand = this.deck.slice(0, 4);
    this.deckCursor = 4;
    this.pausedFrom = null;
    this.overdriveEndsAt = 0;
    this.overdriveUsed = false;
    this.lastStandOffered = false;
    this.lastStandUsed = false;
    this.mythicDropUsed = false;
    this.resultChestClaimed = false;
    this.postMatchTripleAuthorized = false;
    this.tacticalSlotUnlocked = false;
    this.tacticalSlotCardId = null;
    this.nextEntityId = 1;
    this.nextProjectileId = 1;
    this.pendingProjectiles.length = 0;
  }

  private makeTower(
    id: BattleTower['id'],
    lane: BattleTower['lane'],
    hp: number,
    attackDamage: number,
  ): BattleTower {
    return {
      id,
      lane,
      hp,
      maxHp: hp,
      attackDamage,
      attackInterval: id === 'king' ? 1.1 : 1.25,
      attackCooldown: 0,
      attackRange: 0.28,
      alive: true,
    };
  }

  update(deltaSeconds: number): void {
    if (this.phase !== 'tutorial' && this.phase !== 'battle') {
      this.accumulator = 0;
      return;
    }
    if (!Number.isFinite(deltaSeconds) || deltaSeconds <= 0) return;

    // Simulate in fixed 1/60-second steps so combat and seeded waves do not
    // drift with the renderer's frame rate. Drop excess background time.
    this.accumulator += Math.min(deltaSeconds, MAX_FRAME_DELTA_SECONDS);
    let steps = 0;
    while (
      this.accumulator + 1e-9 >= FIXED_STEP_SECONDS
      && steps < MAX_SIMULATION_STEPS
      && (this.phase === 'tutorial' || this.phase === 'battle')
    ) {
      this.accumulator = Math.max(0, this.accumulator - FIXED_STEP_SECONDS);
      this.simulateStep(FIXED_STEP_SECONDS);
      steps++;
    }

    if (steps >= MAX_SIMULATION_STEPS && this.accumulator >= FIXED_STEP_SECONDS) {
      this.accumulator = 0;
    }
    if (this.phase !== 'tutorial' && this.phase !== 'battle') {
      this.accumulator = 0;
    }
  }

  private simulateStep(dt: number): void {
    // Derive elapsed time from an integer tick counter rather than repeated
    // floating-point addition. This keeps exact 60s/90s objectives stable.
    this.simulationTick++;
    this.elapsedSeconds = this.simulationTick * FIXED_STEP_SECONDS;

    if (this.phase === 'tutorial') {
      this.waveSpawner.update(this.elapsedSeconds, (spawn) => this.addEnemy(spawn));
      this.tickEnergy(dt);
      this.tickFriendlyUnits(dt, true);
      this.tickEnemyUnits(dt, true);
      this.tickTowerAttacks(dt, true);
      this.tickProjectiles(dt);
      this.removeDeadUnits();

      if (this.elapsedSeconds >= TUTORIAL_SECONDS) {
        this.completeTutorial();
      }
      return;
    }

    if (this.currentStage === 'warmup' && this.elapsedSeconds >= STAGE_TWO_START_SECONDS) {
      this.currentStage = 'choke-point';
      this.emit({ type: 'stage-changed', stage: 'choke-point' });
    }
    if (this.elapsedSeconds >= 90 && !this.tacticalSlotUnlocked) {
      this.unlockTacticalSlotFromObjective();
    }

    this.waveSpawner.update(this.elapsedSeconds, (spawn) => this.addEnemy(spawn));
    this.tickEnergy(dt);
    this.tickFriendlyUnits(dt, false);
    this.tickEnemyUnits(dt, false);
    if (this.phase !== 'battle') return;
    this.tickTowerAttacks(dt, false);
    this.tickProjectiles(dt);
    this.removeDeadUnits();

    if (this.phase !== 'battle') return;
    if (this.elapsedSeconds >= this.runDurationSeconds) {
      this.finishRun(this.getTower('king').hp > 0 ? 'victory' : 'defeat');
    }
  }

  private completeTutorial(): void {
    if (this.phase !== 'tutorial') return;
    this.pendingProjectiles.length = 0;
    this.phase = 'intermission';
    this.tutorialCompleted = true;
    this.safeWrite('lane-strategy:tutorial-completed', '1');
    this.enemyUnits.length = 0;
    this.playerUnits.length = 0;

    const alreadyGranted = this.readStoredString('lane-strategy:tutorial-chest') === '1';
    let starterChest: BattleChest = { gold: 0, cardShards: 0, multiplier: 1 };
    if (!alreadyGranted && !this.tutorialChestClaimed) {
      starterChest = { gold: 100, cardShards: 10, multiplier: 1 };
      this.walletGold += starterChest.gold;
      this.walletCardShards += starterChest.cardShards;
      this.persistWallet();
      this.safeWrite('lane-strategy:tutorial-chest', '1');
      this.tutorialChestClaimed = true;
    } else {
      this.tutorialChestClaimed = true;
    }
    this.emit({ type: 'tutorial-completed', starterChest });
    this.emit({ type: 'province-selection-required' });
  }

  private readStoredString(key: string): string | null {
    try {
      return this.storage?.getItem(key) ?? null;
    } catch {
      return null;
    }
  }

  private readStoredNumber(key: string): number {
    const value = Number(this.readStoredString(key) ?? 0);
    return Number.isFinite(value) ? Math.max(0, value) : 0;
  }

  private safeWrite(key: string, value: string): void {
    try {
      this.storage?.setItem(key, value);
    } catch {
      // Local progression must never block a match.
    }
  }

  private persistWallet(): void {
    this.safeWrite('lane-strategy:wallet-gold', String(this.walletGold));
    this.safeWrite('lane-strategy:wallet-shards', String(this.walletCardShards));
  }

  private addEnemy(spawn: EnemySpawn): void {
    this.enemyUnits.push({
      id: this.nextEntityId++,
      side: 'enemy',
      lane: spawn.lane,
      role: spawn.kind === 'siege' ? 'ranged' : 'melee',
      enemyKind: spawn.kind,
      hp: spawn.hp,
      maxHp: spawn.hp,
      damage: spawn.damage,
      attackInterval: spawn.attackInterval,
      attackCooldown: 0,
      attackRange: spawn.attackRange,
      moveSpeed: spawn.moveSpeed,
      // During Stage 2, vanguards move slightly ahead while their paired support
      // starts behind them. Warm-up/tutorial spawn spacing stays unchanged.
      progress: spawn.wave >= 5 ? (spawn.memberIndex % 2 === 0 ? 0.045 : 0.02) : 0.03,
      isBuilding: false,
      isDead: false,
    });

    if (spawn.memberIndex === 0) {
      this.emit({
        type: 'wave-spawned',
        wave: spawn.wave,
        count: spawn.waveSize,
        elite: spawn.elite,
        ghostFaction: spawn.ghostFaction,
      });
    }
  }

  private tickEnergy(dt: number): void {
    const multiplier = this.elapsedSeconds < this.overdriveEndsAt ? 2 : 1;
    if (this.overdriveEndsAt > 0 && multiplier === 1) {
      this.overdriveEndsAt = 0;
      this.emit({ type: 'overdrive-expired' });
    }
    this.energy = Math.min(this.energyCap, this.energy + this.baseEnergyRegen * multiplier * dt);
  }

  /** Returns an actionable rejection reason without mutating battle state. */
  getCardDeploymentFailure(
    cardId: string,
    lane: LaneId,
    source: 'hand' | 'reserve' = 'hand',
  ): CardDeploymentFailureReason | null {
    if (this.phase !== 'battle' && this.phase !== 'tutorial') return 'inactive-battle';
    const card = CARD_BY_ID.get(cardId);
    if (!card) return 'unknown-card';

    const handIndex = source === 'hand' ? this.hand.indexOf(cardId) : -1;
    const isTacticalCard = source === 'reserve'
      && this.tacticalSlotUnlocked
      && this.tacticalSlotCardId === cardId;
    if (handIndex < 0 && !isTacticalCard) return 'card-not-available';
    if (this.energy + 1e-9 < card.cost) return 'insufficient-energy';

    if (card.kind === 'spell') {
      if (card.effect?.kind !== 'lane-damage') return 'unsupported-card';
      if (!this.enemyUnits.some((enemy) => !enemy.isDead && enemy.lane === lane)) {
        return 'no-spell-target';
      }
      return null;
    }
    return card.stats ? null : 'unsupported-card';
  }

  deployCard(cardId: string, lane: LaneId, source: 'hand' | 'reserve' = 'hand'): boolean {
    if (this.getCardDeploymentFailure(cardId, lane, source) !== null) return false;
    const card: CardDefinition = CARD_BY_ID.get(cardId)!;
    const handIndex = source === 'hand' ? this.hand.indexOf(cardId) : -1;
    const isTacticalCard = source === 'reserve'
      && this.tacticalSlotUnlocked
      && this.tacticalSlotCardId === cardId;

    if (card.kind === 'spell' && card.effect?.kind === 'lane-damage') {
      const laneTargets = this.enemyUnits
        .filter((enemy) => !enemy.isDead && enemy.lane === lane)
        .sort((a, b) => b.progress - a.progress);
      const impactCenter = laneTargets[0]?.progress;
      if (impactCenter === undefined) return false;
      this.emitCombatHit(lane, 'player', 'spell', impactCenter, impactCenter,
        'unit', card.effect.damage);
      for (const enemy of laneTargets) {
        if (Math.abs(enemy.progress - impactCenter) > card.effect.splashRadius) continue;
        // Spells use their authored damage without a unit-role matchup bonus.
        this.damageEnemy(enemy, card.effect.damage, 0, 'spell');
      }
    } else if (card.stats) {
      const unitCount = card.unitCount ?? 1;
      for (let index = 0; index < unitCount; index++) {
        const unit: CombatUnit = {
          id: this.nextEntityId++,
          cardId: card.id,
          side: 'player',
          lane,
          role: card.stats.role,
          hp: card.stats.hp / unitCount,
          maxHp: card.stats.hp / unitCount,
          damage: card.stats.damage / unitCount,
          attackInterval: card.stats.attackInterval,
          attackCooldown: 0,
          attackRange: card.stats.attackRange,
          moveSpeed: card.stats.moveSpeed,
          progress: card.stats.role === 'building' ? 0.83 : 0.88,
          splashRadius: card.stats.splashRadius,
          towerDamageMultiplier: card.stats.towerDamageMultiplier,
          healAmount: card.stats.healAmount,
          healInterval: card.stats.healInterval,
          onHitEffect: card.onHitEffect,
          isBuilding: card.kind === 'building',
          isDead: false,
        };
        this.playerUnits.push(unit);
      }
    } else {
      return false;
    }

    this.energy = Math.max(0, this.energy - card.cost);
    if (handIndex >= 0) {
      this.hand.splice(handIndex, 1);
      this.hand.push(this.drawNextCard());
    } else if (isTacticalCard) {
      this.tacticalSlotCardId = this.drawNextCard();
    }
    this.emit({ type: 'unit-deployed', cardId, lane });
    return true;
  }

  private drawNextCard(): string {
    const cardId = this.deck[this.deckCursor % this.deck.length];
    this.deckCursor++;
    return cardId;
  }

  private tickFriendlyUnits(dt: number, tutorial: boolean): void {
    for (const unit of this.playerUnits) {
      if (unit.isDead) continue;
      unit.attackCooldown = Math.max(0, unit.attackCooldown - dt);

      // A Field Medic commits its next support action to healing before attacking.
      // If an ally is injured but the cooldown is active, the medic holds position.
      const healingTarget = unit.role === 'support' && (unit.healAmount ?? 0) > 0
        ? this.findMostInjuredFriendly(unit) : undefined;
      if (healingTarget) {
        if (unit.attackCooldown <= 0) {
          unit.attackCooldown = unit.healInterval ?? unit.attackInterval;
          this.healFriendlyUnit(unit, healingTarget);
        }
        continue;
      }

      const target = this.findTargetForFriendlyUnit(unit);
      if (target) {
        if (unit.attackCooldown <= 0) {
          unit.attackCooldown = unit.attackInterval;
          const isRanged = unit.role === 'ranged' || unit.role === 'support' || unit.isBuilding;
          if (isRanged) {
            this.launchProjectile({
              lane: unit.lane,
              attackerSide: 'player',
              attackerUnitId: unit.id,
              attackerCardId: unit.cardId,
              attackerRole: unit.role,
              fromProgress: unit.progress,
              targetKind: 'unit',
              targetUnitId: target.id,
              toProgress: target.progress,
              damage: unit.damage,
              splashRadius: unit.splashRadius ?? 0,
              onHitEffect: unit.onHitEffect,
            });
          } else {
            const dealtDamage = this.damageEnemy(target, unit.damage, unit.splashRadius, unit.role);
            this.emitCombatHit(unit.lane, 'player', 'melee', unit.progress, target.progress,
              'unit', dealtDamage, undefined, target.id);
          }
        }
      } else if (!unit.isBuilding) {
        unit.progress = Math.max(0.02, unit.progress - unit.moveSpeed * dt);
      }
    }
    if (tutorial) this.removeDeadUnits();
  }

  private tickEnemyUnits(dt: number, tutorial: boolean): void {
    for (const enemy of this.enemyUnits) {
      if (this.phase !== (tutorial ? 'tutorial' : 'battle')) break;
      if (enemy.isDead) continue;
      const slowActive = (enemy.slowRemainingSeconds ?? 0) > 0;
      const speedMultiplier = slowActive ? (enemy.slowFactor ?? 1) : 1;
      if (slowActive) {
        enemy.slowRemainingSeconds = Math.max(0, (enemy.slowRemainingSeconds ?? 0) - dt);
        if (enemy.slowRemainingSeconds === 0) enemy.slowFactor = 1;
      }
      enemy.attackCooldown = Math.max(0, enemy.attackCooldown - dt * speedMultiplier);
      const defender = this.findTargetForEnemyUnit(enemy);
      if (defender) {
        if (enemy.attackCooldown <= 0) {
          enemy.attackCooldown = enemy.attackInterval;
          const isRanged = enemy.role === 'ranged' || enemy.role === 'support' || enemy.isBuilding;
          if (isRanged) {
            this.launchProjectile({
              lane: enemy.lane,
              attackerSide: 'enemy',
              attackerUnitId: enemy.id,
              attackerEnemyKind: enemy.enemyKind,
              fromProgress: enemy.progress,
              targetKind: 'unit',
              targetUnitId: defender.id,
              toProgress: defender.progress,
              damage: enemy.damage,
              splashRadius: 0,
            });
          } else {
            this.emitCombatHit(enemy.lane, 'enemy', 'melee', enemy.progress, defender.progress,
              'unit', enemy.damage, undefined, defender.id);
            defender.hp -= enemy.damage;
            if (defender.hp <= 0) this.markUnitDead(defender);
          }
        }
        continue;
      }

      enemy.progress = Math.min(1, enemy.progress + enemy.moveSpeed * speedMultiplier * dt);
      if (enemy.progress >= 0.97) {
        if (tutorial) {
          // Tutorial skirmish is scripted as a guaranteed clear.
          this.markUnitDead(enemy);
          continue;
        }
        const targetTower = this.getLaneTargetTower(enemy.lane);
        if (targetTower && enemy.attackCooldown <= 0) {
          enemy.attackCooldown = enemy.attackInterval;
          if (enemy.role === 'ranged') {
            this.launchProjectile({
              lane: enemy.lane,
              attackerSide: 'enemy',
              attackerUnitId: enemy.id,
              attackerEnemyKind: enemy.enemyKind,
              fromProgress: enemy.progress,
              toProgress: 1,
              targetKind: 'tower',
              targetTowerId: targetTower.id,
              damage: enemy.damage,
              splashRadius: 0,
            });
          } else {
            this.emitCombatHit(enemy.lane, 'enemy', 'melee', enemy.progress, 1,
              'tower', enemy.damage, targetTower.id);
            this.damageTower(targetTower, enemy.damage);
          }
        }
      }
    }
  }

  private tickTowerAttacks(dt: number, tutorial: boolean): void {
    for (const tower of this.towers) {
      if (!tower.alive) continue;
      tower.attackCooldown = Math.max(0, tower.attackCooldown - dt);
      if (tower.attackCooldown > 0) continue;

      const candidates = this.enemyUnits.filter((enemy) => {
        if (enemy.isDead) return false;
        if (tower.lane !== 'center' && enemy.lane !== tower.lane) return false;
        return enemy.progress >= 1 - tower.attackRange;
      });
      if (candidates.length === 0) continue;
      candidates.sort((a, b) =>
        this.getEnemyThreatPriority(b) - this.getEnemyThreatPriority(a)
        || b.progress - a.progress
        || a.id - b.id,
      );
      const target = candidates[0];
      tower.attackCooldown = tower.attackInterval;
      this.launchProjectile({
        lane: target.lane,
        attackerSide: 'player',
        fromProgress: 1,
        toProgress: target.progress,
        targetKind: 'unit',
        targetUnitId: target.id,
        attackerTowerId: tower.id,
        damage: tower.attackDamage,
        splashRadius: 0,
      });
    }
    if (tutorial) this.removeDeadUnits();
  }

  private emitCombatHit(
    lane: LaneId,
    attackerSide: 'player' | 'enemy',
    attackStyle: 'melee' | 'spell' | 'impact',
    fromProgress: number,
    toProgress: number,
    targetKind: 'unit' | 'tower',
    damage: number,
    targetTowerId?: BattleTower['id'],
    targetUnitId?: number,
  ): void {
    this.emit({
      type: 'combat-hit',
      lane,
      attackerSide,
      attackStyle,
      fromProgress,
      toProgress,
      targetKind,
      targetTowerId,
      targetUnitId,
      damage,
    });
  }

  private launchProjectile(projectile: Omit<PendingProjectile, 'id' | 'remainingSeconds' | 'travelSeconds'>): void {
    const distance = Math.abs(projectile.toProgress - projectile.fromProgress);
    const travelSeconds = clamp(0.12 + distance * 0.18, 0.12, 0.32);
    const pending: PendingProjectile = {
      ...projectile,
      id: this.nextProjectileId++,
      remainingSeconds: travelSeconds,
      travelSeconds,
    };
    this.pendingProjectiles.push(pending);
    this.emit({
      type: 'projectile-launched',
      projectileId: pending.id,
      lane: pending.lane,
      attackerSide: pending.attackerSide,
      attackerUnitId: pending.attackerUnitId,
      attackerCardId: pending.attackerCardId,
      attackerEnemyKind: pending.attackerEnemyKind,
      fromProgress: pending.fromProgress,
      toProgress: pending.toProgress,
      targetKind: pending.targetKind,
      targetUnitId: pending.targetUnitId,
      targetTowerId: pending.targetTowerId,
      attackerTowerId: pending.attackerTowerId,
      travelSeconds: pending.travelSeconds,
    });
  }

  private tickProjectiles(dt: number): void {
    if (this.pendingProjectiles.length === 0) return;
    const pending = this.pendingProjectiles;
    this.pendingProjectiles = [];
    for (let index = 0; index < pending.length; index++) {
      const projectile = pending[index];
      if (this.phase === 'paused') {
        this.pendingProjectiles.push(...pending.slice(index));
        break;
      }
      if (this.phase !== 'battle' && this.phase !== 'tutorial') break;
      projectile.remainingSeconds -= dt;
      if (projectile.remainingSeconds > 0) {
        this.pendingProjectiles.push(projectile);
        continue;
      }

      if (projectile.targetKind === 'tower' && projectile.targetTowerId) {
        const tower = this.towers.find((item) => item.id === projectile.targetTowerId);
        if (!tower?.alive) continue;
        this.emitCombatHit(projectile.lane, projectile.attackerSide, 'impact',
          projectile.fromProgress, projectile.toProgress, 'tower', projectile.damage, tower.id);
        this.damageTower(tower, projectile.damage);
        continue;
      }

      if (projectile.targetUnitId === undefined) continue;
      const targetUnits = projectile.attackerSide === 'player' ? this.enemyUnits : this.playerUnits;
      const target = targetUnits.find((unit) => unit.id === projectile.targetUnitId && !unit.isDead);
      if (!target) continue;

      if (projectile.attackerSide === 'player') {
        const dealtDamage = this.damageEnemy(
          target, projectile.damage, projectile.splashRadius, projectile.attackerRole,
        );
        this.emitCombatHit(projectile.lane, projectile.attackerSide, 'impact',
          projectile.fromProgress, target.progress, 'unit', dealtDamage, undefined, target.id);
        const slowEffect = projectile.onHitEffect;
        if (slowEffect?.kind === 'slow' && !target.isDead) {
          target.slowRemainingSeconds = Math.max(target.slowRemainingSeconds ?? 0, slowEffect.durationSeconds);
          target.slowFactor = Math.min(target.slowFactor ?? 1, slowEffect.speedMultiplier);
          this.emit({
            type: 'unit-slowed',
            unitId: target.id,
            lane: target.lane,
            durationSeconds: slowEffect.durationSeconds,
            speedMultiplier: slowEffect.speedMultiplier,
          });
        }
      } else {
        this.emitCombatHit(projectile.lane, projectile.attackerSide, 'impact',
          projectile.fromProgress, target.progress, 'unit', projectile.damage, undefined, target.id);
        target.hp -= projectile.damage;
        if (target.hp <= 0) this.markUnitDead(target);
      }
    }
  }

  /** Threat order is intentionally small and deterministic; siege units can reach towers. */
  private getEnemyThreatPriority(enemy: CombatUnit): number {
    switch (enemy.enemyKind) {
      case 'siege': return 5;
      case 'elite': return 4;
      case 'brute': return 3;
      case 'raider': return 2;
      case 'scout': return 1;
      default: return 0;
    }
  }

  /**
   * Ranged defenders and structures choose the most dangerous enemy in range.
   * Melee defenders stay intuitive and engage the nearest enemy.
   */
  private findTargetForFriendlyUnit(attacker: CombatUnit): CombatUnit | undefined {
    const candidates = this.enemyUnits.filter((enemy) =>
      !enemy.isDead
      && enemy.lane === attacker.lane
      && Math.abs(enemy.progress - attacker.progress) <= attacker.attackRange,
    );
    const usesThreatFocus = attacker.role === 'ranged'
      || attacker.role === 'support'
      || attacker.isBuilding;

    candidates.sort((a, b) => {
      if (usesThreatFocus) {
        const threatDifference = this.getEnemyThreatPriority(b) - this.getEnemyThreatPriority(a);
        if (threatDifference !== 0) return threatDifference;
      }
      const distanceDifference = Math.abs(a.progress - attacker.progress)
        - Math.abs(b.progress - attacker.progress);
      return distanceDifference || a.id - b.id;
    });
    return candidates[0];
  }

  private findMostInjuredFriendly(healer: CombatUnit): CombatUnit | undefined {
    const candidates = this.playerUnits.filter((unit) =>
      unit.id !== healer.id
      && !unit.isDead
      && unit.lane === healer.lane
      && unit.hp < unit.maxHp
      && Math.abs(unit.progress - healer.progress) <= healer.attackRange,
    );
    candidates.sort((a, b) => {
      const healthRatioDifference = a.hp / a.maxHp - b.hp / b.maxHp;
      if (Math.abs(healthRatioDifference) > 1e-9) return healthRatioDifference;
      const missingHpDifference = (b.maxHp - b.hp) - (a.maxHp - a.hp);
      return missingHpDifference || a.id - b.id;
    });
    return candidates[0];
  }

  private healFriendlyUnit(healer: CombatUnit, target: CombatUnit): void {
    if (healer.isDead || target.isDead || target.hp >= target.maxHp) return;
    const requested = Math.max(0, healer.healAmount ?? 0);
    const restored = Math.min(requested, target.maxHp - target.hp);
    if (restored <= 0) return;
    target.hp = Math.min(target.maxHp, target.hp + restored);
    this.emit({
      type: 'unit-healed',
      healerUnitId: healer.id,
      targetUnitId: target.id,
      lane: target.lane,
      amount: restored,
      hp: target.hp,
      maxHp: target.maxHp,
      progress: target.progress,
    });
  }

  /**
   * Standard enemies attack the nearest blocker, with a frontline tank preference.
   * Siege enemies instead prioritize defensive buildings when one is in range.
   */
  private findTargetForEnemyUnit(attacker: CombatUnit): CombatUnit | undefined {
    const candidates = this.playerUnits.filter((unit) =>
      !unit.isDead
      && unit.lane === attacker.lane
      && Math.abs(unit.progress - attacker.progress) <= attacker.attackRange,
    );

    candidates.sort((a, b) => {
      const priority = (unit: CombatUnit): number => {
        if (attacker.enemyKind === 'siege') {
          return unit.isBuilding || unit.role === 'building' ? 2 : 0;
        }
        if (unit.cardId === 'shieldbearer') return 2;
        if (unit.cardId === 'tempest-titan') return 1;
        return 0;
      };
      const priorityDifference = priority(b) - priority(a);
      if (priorityDifference !== 0) return priorityDifference;
      const distanceDifference = Math.abs(a.progress - attacker.progress)
        - Math.abs(b.progress - attacker.progress);
      return distanceDifference || a.id - b.id;
    });
    return candidates[0];
  }

  /**
   * Small, deterministic counter matrix:
   * - melee catches light scouts/raiders (+15%);
   * - ranged fire is effective against heavy brutes/elites (+20%);
   * - defensive structures punish siege units (+25%).
   * Spells and unmatched pairings use their printed base damage.
   */
  private getDamageMultiplier(
    attackerRole: CombatUnit['role'] | 'spell' | undefined,
    target: CombatUnit,
  ): number {
    if (attackerRole === 'melee'
      && (target.enemyKind === 'scout' || target.enemyKind === 'raider')) return 1.15;
    if ((attackerRole === 'ranged' || attackerRole === 'support')
      && (target.enemyKind === 'brute' || target.enemyKind === 'elite')) return 1.2;
    if (attackerRole === 'building' && target.enemyKind === 'siege') return 1.25;
    return 1;
  }

  private damageEnemy(
    target: CombatUnit,
    damage: number,
    splashRadius = 0,
    attackerRole?: CombatUnit['role'] | 'spell',
  ): number {
    const appliedDamage = Math.round(damage * this.getDamageMultiplier(attackerRole, target));
    target.hp -= appliedDamage;
    if (splashRadius > 0) {
      for (const nearby of this.enemyUnits) {
        if (nearby === target || nearby.isDead || nearby.lane !== target.lane) continue;
        if (Math.abs(nearby.progress - target.progress) <= splashRadius) {
          nearby.hp -= appliedDamage * 0.45;
          if (nearby.hp <= 0) this.markUnitDead(nearby);
        }
      }
    }
    if (target.hp <= 0) this.markUnitDead(target);
    return appliedDamage;
  }

  private getLaneTargetTower(lane: LaneId): BattleTower {
    const princess = this.towers.find((tower) => tower.id === (lane === 'left' ? 'princess-left' : 'princess-right'));
    if (princess?.alive) return princess;
    return this.getTower('king');
  }

  private getTower(id: BattleTower['id']): BattleTower {
    const tower = this.towers.find((item) => item.id === id);
    if (!tower) throw new Error(`Tower ${id} is missing from the battle state.`);
    return tower;
  }

  private damageTower(tower: BattleTower, damage: number): void {
    if (!tower.alive || this.phase !== 'battle') return;
    tower.hp = Math.max(0, tower.hp - damage);
    if (tower.hp <= 0) {
      tower.alive = false;
      if (tower.id === 'king') {
        this.finishRun('defeat');
        return;
      }
    }
    this.emit({ type: 'tower-damaged', towerId: tower.id, hp: tower.hp, maxHp: tower.maxHp });

    if (tower.id === 'king' && tower.hp > 0 && tower.hp / tower.maxHp <= LAST_STAND_THRESHOLD
      && !this.lastStandOffered && !this.lastStandUsed) {
      this.lastStandOffered = true;
      this.pause();
      this.emit({ type: 'last-stand-offer', kingHpRatio: tower.hp / tower.maxHp });
    }
  }

  private markUnitDead(unit: CombatUnit): void {
    if (unit.isDead) return;
    unit.isDead = true;
    this.emit({
      type: 'unit-died',
      unitId: unit.id,
      side: unit.side,
      lane: unit.lane,
      progress: unit.progress,
      cardId: unit.cardId,
    });
  }

  private removeDeadUnits(): void {
    for (let index = this.enemyUnits.length - 1; index >= 0; index--) {
      if (this.enemyUnits[index].isDead) this.enemyUnits.splice(index, 1);
    }
    for (let index = this.playerUnits.length - 1; index >= 0; index--) {
      if (this.playerUnits[index].isDead) this.playerUnits.splice(index, 1);
    }
  }

  pause(): boolean {
    if (this.phase !== 'battle' && this.phase !== 'tutorial') return false;
    this.accumulator = 0;
    this.pausedFrom = this.phase;
    this.phase = 'paused';
    return true;
  }

  resume(): boolean {
    if (this.phase !== 'paused' || !this.pausedFrom) return false;
    this.accumulator = 0;
    this.phase = this.pausedFrom;
    this.pausedFrom = null;
    return true;
  }

  get canRequestOverdrive(): boolean {
    return this.phase === 'battle' && !this.overdriveUsed;
  }

  get canRequestEmergencyMythicDrop(): boolean {
    return this.phase === 'battle' && !this.mythicDropUsed;
  }

  applyLastStandRevive(): boolean {
    if (this.phase !== 'paused' || this.pausedFrom !== 'battle'
      || !this.lastStandOffered || this.lastStandUsed) return false;
    this.enemyUnits.length = 0;
    const king = this.getTower('king');
    king.hp = Math.max(king.hp, king.maxHp * 0.5);
    king.alive = true;
    this.lastStandUsed = true;
    this.resume();
    return true;
  }

  activateOverdrive(): boolean {
    if (this.phase !== 'battle' && !(this.phase === 'paused' && this.pausedFrom === 'battle')) return false;
    if (this.overdriveUsed) return false;
    this.overdriveUsed = true;
    this.overdriveEndsAt = this.elapsedSeconds + 45;
    if (this.phase === 'paused') this.resume();
    return true;
  }

  activateEmergencyMythicDrop(): boolean {
    if (this.phase !== 'battle' && !(this.phase === 'paused' && this.pausedFrom === 'battle')) return false;
    if (this.mythicDropUsed) return false;
    this.mythicDropUsed = true;
    this.hand = [...MYTHIC_HAND_IDS];
    if (this.phase === 'paused') this.resume();
    return true;
  }

  /** A non-share-gated session slot; unlock it through a gameplay objective. */
  unlockTacticalSlotFromObjective(): boolean {
    // The bonus reserve slot unlocks after surviving 90 seconds of Stage 2.
    if (this.phase !== 'battle' || this.currentStage !== 'choke-point'
      || this.elapsedSeconds < 90 || this.tacticalSlotUnlocked) return false;
    this.tacticalSlotUnlocked = true;
    const cardId = this.drawNextCard();
    this.tacticalSlotCardId = cardId;
    this.emit({ type: 'tactical-slot-unlocked', cardId });
    return true;
  }

  private finishRun(kind: 'victory' | 'defeat' | 'draw'): void {
    if (this.phase === 'result') return;
    this.accumulator = 0;
    this.pendingProjectiles.length = 0;
    this.phase = 'result';
    const remainingTowers = this.towers.filter((tower) => tower.alive).length;
    const baseChest = kind === 'victory'
      ? { gold: 60, cardShards: 6, multiplier: 1 as const }
      : { gold: 20, cardShards: 2, multiplier: 1 as const };
    const result: BattleResult = {
      kind,
      elapsedSeconds: this.elapsedSeconds,
      towersRemaining: remainingTowers,
      chest: baseChest,
    };
    this.lastResult = result;
    this.emit({ type: 'match-ended', result });
  }

  get canClaimResultChest(): boolean {
    return this.phase === 'result' && !this.resultChestClaimed;
  }

  /** Called only by the reward adapter after a completed video or daily fallback pass. */
  authorizeTripledResultChest(): boolean {
    if (this.phase !== 'result' || this.resultChestClaimed || this.postMatchTripleAuthorized) return false;
    this.postMatchTripleAuthorized = true;
    return true;
  }

  /** Claim the base chest; a confirmed rewarded completion may authorize x3. */
  claimResultChest(): BattleChest | null {
    if (this.phase !== 'result' || this.resultChestClaimed) return null;
    this.resultChestClaimed = true;
    const multiplier: 1 | 3 = this.postMatchTripleAuthorized ? 3 : 1;
    const base = this.lastResult?.kind === 'victory'
      ? { gold: 60, cardShards: 6 }
      : this.lastResult?.kind === 'draw'
        ? { gold: 35, cardShards: 3 }
        : { gold: 20, cardShards: 2 };
    const chest: BattleChest = {
      gold: base.gold * multiplier,
      cardShards: base.cardShards * multiplier,
      multiplier,
    };
    this.walletGold += chest.gold;
    this.walletCardShards += chest.cardShards;
    this.persistWallet();
    return chest;
  }

  private getAlivePrincessCount(): number {
    return this.towers.filter((tower) => tower.id !== 'king' && tower.alive).length;
  }

  getSnapshot(): {
    phase: BattlePhase;
    elapsedSeconds: number;
    durationSeconds: number;
    stage: 'warmup' | 'choke-point';
    energy: number;
    energyCap: number;
    towers: readonly BattleTower[];
    playerUnits: readonly CombatUnit[];
    enemyUnits: readonly CombatUnit[];
    hand: readonly string[];
    ghostFaction: string;
    provinceId: string;
    bridges: typeof TWO_BRIDGE_LAYOUT;
    tutorialCompleted: boolean;
    tacticalSlotUnlocked: boolean;
    tacticalSlotCardId: string | null;
    alivePrincessTowers: number;
  } {
    return {
      phase: this.phase,
      elapsedSeconds: this.elapsedSeconds,
      durationSeconds: this.phase === 'tutorial' || this.phase === 'intermission'
        ? TUTORIAL_SECONDS : this.runDurationSeconds,
      stage: this.currentStage,
      energy: this.energy,
      energyCap: this.energyCap,
      towers: this.towers,
      playerUnits: this.playerUnits,
      enemyUnits: this.enemyUnits,
      hand: this.hand,
      ghostFaction: this.currentGhostFaction,
      provinceId: this.provinceId,
      bridges: this.bridges,
      tutorialCompleted: this.tutorialCompleted,
      tacticalSlotUnlocked: this.tacticalSlotUnlocked,
      tacticalSlotCardId: this.tacticalSlotCardId,
      alivePrincessTowers: this.getAlivePrincessCount(),
    };
  }
}
