import { stepDuelBattle } from './DuelBattle';
import {
  DUEL_FIXED_STEP_SECONDS,
  type DuelBattleState,
  type DuelSide,
} from './DuelTypes';
import {
  chooseDuelAICommand,
  type DuelAIOptions,
  type DuelAIDecision,
} from './DuelAI';
import { tryDeployCard, type DeployCardResult } from './DuelBattle';

export interface DuelAISchedulerOptions extends DuelAIOptions {
  /** Delay before the first decision. Defaults to 0.5 seconds. */
  initialDelaySeconds?: number;
  /** Time between decisions, including decisions that choose to wait. Defaults to 0.5 seconds. */
  decisionIntervalSeconds?: number;
}

export interface DuelAISchedulerState {
  readonly side: DuelSide;
  readonly intervalTicks: number;
  readonly reserveEnergy: number;
  /** Simulation tick at which the next decision becomes eligible. */
  nextDecisionTick: number;
}

export interface DuelAISchedulerUpdate {
  due: boolean;
  decision: DuelAIDecision | null;
  deployment: DeployCardResult | null;
}

const DEFAULT_INITIAL_DELAY_SECONDS = 0.5;
const DEFAULT_DECISION_INTERVAL_SECONDS = 0.5;

function secondsToTicks(seconds: number, label: string, allowZero: boolean): number {
  if (!Number.isFinite(seconds) || seconds < 0 || (!allowZero && seconds === 0)) {
    throw new Error(label + ' must be a finite ' + (allowZero ? 'non-negative' : 'positive') + ' number.');
  }
  const ticks = Math.ceil(seconds / DUEL_FIXED_STEP_SECONDS - 1e-9);
  if (allowZero && seconds === 0) return 0;
  return Math.max(1, ticks);
}

/**
 * Creates deterministic AI timing state for one participant.
 *
 * The scheduler is deliberately independent of render frames. Its caller must
 * update it once immediately before each authoritative fixed simulation tick.
 */
export function createDuelAIScheduler(
  side: DuelSide,
  options: DuelAISchedulerOptions = {},
  startingTick = 0,
): DuelAISchedulerState {
  if (!Number.isInteger(startingTick) || startingTick < 0) {
    throw new Error('startingTick must be a non-negative integer.');
  }

  const initialDelaySeconds = options.initialDelaySeconds ?? DEFAULT_INITIAL_DELAY_SECONDS;
  const decisionIntervalSeconds = options.decisionIntervalSeconds ?? DEFAULT_DECISION_INTERVAL_SECONDS;
  const initialDelayTicks = secondsToTicks(initialDelaySeconds, 'initialDelaySeconds', true);
  const intervalTicks = secondsToTicks(decisionIntervalSeconds, 'decisionIntervalSeconds', false);
  const reserveEnergy = options.reserveEnergy ?? 0.8;

  if (!Number.isFinite(reserveEnergy) || reserveEnergy < 0) {
    throw new Error('reserveEnergy must be a finite non-negative number.');
  }

  return {
    side,
    intervalTicks,
    reserveEnergy,
    nextDecisionTick: startingTick + initialDelayTicks,
  };
}

/**
 * Evaluates the AI at most once per scheduled simulation tick and applies any
 * returned command through the same validated deployment path as human input.
 * Call exactly once before stepDuelBattle for each fixed simulation tick.
 */
export function updateDuelAIScheduler(
  state: DuelBattleState,
  scheduler: DuelAISchedulerState,
): DuelAISchedulerUpdate {
  if (state.phase !== 'playing') {
    return { due: false, decision: null, deployment: null };
  }

  const nextSimulationTick = state.tick + 1;
  if (nextSimulationTick < scheduler.nextDecisionTick) {
    return { due: false, decision: null, deployment: null };
  }

  const decision = chooseDuelAICommand(state, scheduler.side, {
    reserveEnergy: scheduler.reserveEnergy,
  });
  scheduler.nextDecisionTick = nextSimulationTick + scheduler.intervalTicks;

  const deployment = decision.command
    ? tryDeployCard(state, decision.command)
    : null;

  return { due: true, decision, deployment };
}

/** Convenience entry point that guarantees AI evaluation happens before the fixed tick. */
export function stepDuelBattleWithAI(
  state: DuelBattleState,
  scheduler: DuelAISchedulerState,
): { battle: DuelBattleState; ai: DuelAISchedulerUpdate } {
  const ai = updateDuelAIScheduler(state, scheduler);
  return { battle: stepDuelBattle(state), ai };
}
