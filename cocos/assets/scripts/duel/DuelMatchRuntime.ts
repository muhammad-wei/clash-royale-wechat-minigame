import { stepDuelBattle, tryDeployCard } from './DuelBattle';
import {
  DUEL_FIXED_STEP_SECONDS,
  getOpponentSide,
  type DeployCardResult,
  type DuelBattleState,
  type DuelLane,
  type DuelSide,
} from './DuelTypes';
import {
  createDuelAIScheduler,
  updateDuelAIScheduler,
  type DuelAISchedulerOptions,
  type DuelAISchedulerState,
} from './DuelAIScheduler';

export interface DuelMatchRuntimeOptions {
  /** The local human's simulation seat. Defaults to north. */
  playerSide?: DuelSide;
  /** AI seat. Defaults to the side opposite playerSide; set null for no AI. */
  aiSide?: DuelSide | null;
  aiSchedulerOptions?: DuelAISchedulerOptions;
  /** Maximum fixed simulation steps processed by one render-frame call. */
  maxCatchUpTicks?: number;
  /** Wall-clock delta admitted from a single frame. Excess is discarded. */
  maxFrameDeltaSeconds?: number;
  /** Maximum retained simulation backlog. Defaults to maxFrameDeltaSeconds. */
  maxAccumulatorSeconds?: number;
}

export interface DuelRuntimeFrameResult {
  ticksAdvanced: number;
  /** Clamped to [0, 1]; it reaches 1 while fixed-step work remains behind. */
  interpolationAlpha: number;
  /** Wall-clock time intentionally ignored due to pause/end/frame/backlog cap. */
  droppedSeconds: number;
  paused: boolean;
  phase: DuelBattleState['phase'];
}

export type DuelRuntimeDeployResult =
  | DeployCardResult
  | { ok: false; reason: 'runtime-paused' };

const DEFAULT_MAX_CATCH_UP_TICKS = 5;
const DEFAULT_MAX_FRAME_DELTA_SECONDS = 0.25;
const STEP_EPSILON = 1e-9;

/**
 * Owns the boundary between render frames and the deterministic duel domain.
 *
 * The runtime is engine-independent: a Cocos component may call advanceFrame
 * from update(), submit player card intents, and render the returned battle
 * state, but it must not mutate simulation entities directly.
 */
export class DuelMatchRuntime {
  private currentBattle: DuelBattleState;
  readonly playerSide: DuelSide;
  readonly aiSide: DuelSide | null;
  readonly maxCatchUpTicks: number;
  readonly maxFrameDeltaSeconds: number;
  readonly maxAccumulatorSeconds: number;

  private readonly aiSchedulerOptions: DuelAISchedulerOptions;
  private accumulatorSeconds = 0;
  private paused = false;
  private aiScheduler: DuelAISchedulerState | null = null;
  private totalPlayerDeployments = 0;
  private totalAIDeployments = 0;

  constructor(battle: DuelBattleState, options: DuelMatchRuntimeOptions = {}) {
    this.currentBattle = battle;
    this.playerSide = options.playerSide ?? 'north';
    this.aiSide = options.aiSide === undefined
      ? getOpponentSide(this.playerSide)
      : options.aiSide;
    if (this.aiSide === this.playerSide) {
      throw new Error('AI side must be different from the player side.');
    }

    const maxCatchUpTicks = options.maxCatchUpTicks ?? DEFAULT_MAX_CATCH_UP_TICKS;
    if (!Number.isInteger(maxCatchUpTicks) || maxCatchUpTicks < 1) {
      throw new Error('maxCatchUpTicks must be a positive integer.');
    }
    this.maxCatchUpTicks = maxCatchUpTicks;

    const maxFrameDeltaSeconds = options.maxFrameDeltaSeconds
      ?? DEFAULT_MAX_FRAME_DELTA_SECONDS;
    if (!Number.isFinite(maxFrameDeltaSeconds)
      || maxFrameDeltaSeconds < DUEL_FIXED_STEP_SECONDS) {
      throw new Error('maxFrameDeltaSeconds must be finite and at least one fixed step.');
    }
    this.maxFrameDeltaSeconds = maxFrameDeltaSeconds;

    const maxAccumulatorSeconds = options.maxAccumulatorSeconds ?? maxFrameDeltaSeconds;
    if (!Number.isFinite(maxAccumulatorSeconds)
      || maxAccumulatorSeconds < DUEL_FIXED_STEP_SECONDS) {
      throw new Error('maxAccumulatorSeconds must be finite and at least one fixed step.');
    }
    this.maxAccumulatorSeconds = maxAccumulatorSeconds;
    this.aiSchedulerOptions = { ...(options.aiSchedulerOptions ?? {}) };

    this.reset(battle);
  }

  get battle(): DuelBattleState {
    return this.currentBattle;
  }

  get isPaused(): boolean {
    return this.paused;
  }

  /** Successful local-player deployments in this match session. */
  get playerDeploymentCount(): number {
    return this.totalPlayerDeployments;
  }

  /** Successful AI deployments applied by this runtime in this match session. */
  get aiDeploymentCount(): number {
    return this.totalAIDeployments;
  }

  get pendingSimulationSeconds(): number {
    return this.accumulatorSeconds;
  }

  get interpolationAlpha(): number {
    return Math.max(0, Math.min(1, this.accumulatorSeconds / DUEL_FIXED_STEP_SECONDS));
  }

  /**
   * Changes pause state and clears the partial frame accumulator on either
   * transition. Paused wall-clock time can never become catch-up simulation.
   */
  setPaused(paused: boolean): void {
    if (this.paused === paused) return;
    this.paused = paused;
    this.accumulatorSeconds = 0;
  }

  /**
   * Deploys for the configured human seat through the domain's only validated
   * deployment entry point. The UI supplies card/lane intent, never entity data.
   */
  deployPlayerCard(
    cardId: string,
    lane: DuelLane,
    deploymentDepth?: number,
  ): DuelRuntimeDeployResult {
    if (this.paused) return { ok: false, reason: 'runtime-paused' };
    const result = tryDeployCard(this.battle, {
      type: 'deploy-card',
      side: this.playerSide,
      cardId,
      lane,
      deploymentDepth,
    });
    if (result.ok) this.totalPlayerDeployments++;
    return result;
  }

  /**
   * Converts render-frame time into bounded authoritative fixed ticks.
   *
   * Large single-frame gaps are capped (for example after mobile suspension),
   * while ordinary catch-up work is retained in a bounded accumulator and
   * drained over subsequent frames, at most maxCatchUpTicks per call.
   */
  advanceFrame(frameDeltaSeconds: number): DuelRuntimeFrameResult {
    if (!Number.isFinite(frameDeltaSeconds) || frameDeltaSeconds < 0) {
      throw new RangeError('frameDeltaSeconds must be a finite non-negative number.');
    }

    if (this.paused || this.battle.phase !== 'playing') {
      const droppedSeconds = frameDeltaSeconds;
      if (this.battle.phase !== 'playing') this.accumulatorSeconds = 0;
      return {
        ticksAdvanced: 0,
        interpolationAlpha: this.interpolationAlpha,
        droppedSeconds,
        paused: this.paused,
        phase: this.battle.phase,
      };
    }

    const acceptedSeconds = Math.min(frameDeltaSeconds, this.maxFrameDeltaSeconds);
    let droppedSeconds = frameDeltaSeconds - acceptedSeconds;
    this.accumulatorSeconds += acceptedSeconds;
    if (this.accumulatorSeconds > this.maxAccumulatorSeconds) {
      droppedSeconds += this.accumulatorSeconds - this.maxAccumulatorSeconds;
      this.accumulatorSeconds = this.maxAccumulatorSeconds;
    }

    let ticksAdvanced = 0;
    while (
      this.accumulatorSeconds + STEP_EPSILON >= DUEL_FIXED_STEP_SECONDS
      && ticksAdvanced < this.maxCatchUpTicks
      && this.battle.phase === 'playing'
    ) {
      if (this.aiScheduler) {
        const aiUpdate = updateDuelAIScheduler(this.battle, this.aiScheduler);
        if (aiUpdate.deployment?.ok) this.totalAIDeployments++;
      }
      stepDuelBattle(this.battle);
      this.accumulatorSeconds = Math.max(
        0,
        this.accumulatorSeconds - DUEL_FIXED_STEP_SECONDS,
      );
      ticksAdvanced++;
    }

    if (this.battle.phase !== 'playing') {
      droppedSeconds += this.accumulatorSeconds;
      this.accumulatorSeconds = 0;
    }

    return {
      ticksAdvanced,
      interpolationAlpha: this.interpolationAlpha,
      droppedSeconds,
      paused: this.paused,
      phase: this.battle.phase,
    };
  }

  /**
   * Starts a fresh runtime session around a newly-created battle state.
   * Existing state objects are not modified or reused by this operation.
   */
  reset(battle: DuelBattleState): void {
    this.currentBattle = battle;
    this.accumulatorSeconds = 0;
    this.paused = false;
    this.totalPlayerDeployments = 0;
    this.totalAIDeployments = 0;
    this.aiScheduler = this.aiSide
      ? createDuelAIScheduler(this.aiSide, this.aiSchedulerOptions, battle.tick)
      : null;
  }
}
