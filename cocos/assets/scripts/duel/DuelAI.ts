import { CARD_BY_ID } from '../game/DeckAndCardData';
import type { LaneId } from '../game/BattleTypes';
import { getDuelTower } from './DuelBattle';
import {
  getOpponentSide,
  type DeployCardCommand,
  type DuelBattleState,
  type DuelSide,
} from './DuelTypes';

export interface DuelAIOptions {
  /** Minimum time between decisions. */
  decisionIntervalSeconds?: number;
  /** Energy reserve that the AI should try to preserve. */
  reserveEnergy?: number;
}

export interface DuelAIDecision {
  command: DeployCardCommand | null;
  reason: 'defend' | 'pressure' | 'wait';
  score: number;
}

interface Candidate {
  command: DeployCardCommand;
  score: number;
  reason: 'defend' | 'pressure';
}

function getLaneThreat(state: DuelBattleState, side: DuelSide, lane: LaneId): number {
  const enemySide = getOpponentSide(side);
  const ownLaneTower = getDuelTower(state, side, 'lane', lane);
  const ownKeep = getDuelTower(state, side, 'keep');
  const laneDistance = (unitPosition: number) =>
    Math.abs(unitPosition - (ownLaneTower?.position ?? ownKeep?.position ?? 0.5));

  return state.units
    .filter((unit) => unit.side === enemySide && unit.lane === lane)
    .reduce((total, unit) => {
      const urgency = 1 / Math.max(0.06, laneDistance(unit.position));
      const durability = Math.min(1.5, unit.hp / Math.max(1, unit.maxHp));
      return total + urgency * durability * (unit.damage / Math.max(0.1, unit.attackInterval));
    }, 0);
}

function getOwnLanePressure(state: DuelBattleState, side: DuelSide, lane: LaneId): number {
  const enemySide = getOpponentSide(side);
  return state.units
    .filter((unit) => unit.side === side && unit.lane === lane)
    .reduce((total, unit) => {
      const target = getDuelTower(state, enemySide, 'lane', lane);
      const distance = Math.abs((target?.position ?? 0.5) - unit.position);
      return total + (unit.hp / Math.max(1, unit.maxHp))
        * (unit.damage / Math.max(0.1, unit.attackInterval))
        / Math.max(0.08, distance);
    }, 0);
}

/**
 * Deterministic tactical baseline. It uses only public simulation state and
 * the same card catalogue/command contract as the human seat.
 */
export function chooseDuelAICommand(
  state: DuelBattleState,
  side: DuelSide,
  options: DuelAIOptions = {},
): DuelAIDecision {
  if (state.phase !== 'playing') return { command: null, reason: 'wait', score: 0 };

  const participant = state.participants[side];
  const reserve = Math.max(0, options.reserveEnergy ?? 0.8);
  const lanes: LaneId[] = ['left', 'right'];
  const threats = new Map<LaneId, number>(
    lanes.map((lane) => [lane, getLaneThreat(state, side, lane)]),
  );
  const pressures = new Map<LaneId, number>(
    lanes.map((lane) => [lane, getOwnLanePressure(state, side, lane)]),
  );

  const candidates: Candidate[] = [];
  for (const cardId of participant.hand) {
    const card = CARD_BY_ID.get(cardId);
    if (!card || card.cost > participant.energy + 1e-9) continue;

    for (const lane of lanes) {
      const threat = threats.get(lane) ?? 0;
      const pressure = pressures.get(lane) ?? 0;
      if (card.kind === 'spell') {
        const targetCount = state.units.filter((unit) =>
          unit.side !== side && unit.lane === lane,
        ).length;
        if (targetCount === 0 || !card.effect) continue;
        candidates.push({
          command: { type: 'deploy-card', side, cardId, lane },
          score: card.effect.damage * Math.min(targetCount, 3) / card.cost,
          reason: 'defend',
        });
        continue;
      }

      if (!card.stats) continue;
      const isDefensive = threat > 0.2;
      const roleMultiplier = isDefensive
        ? (card.stats.hp / card.cost) * 0.012 + card.stats.damage / card.cost * 0.01
        : (card.stats.damage / card.cost) * 0.018 + card.stats.moveSpeed * 0.5;
      const laneScore = isDefensive
        ? threat * roleMultiplier
        : (1 + pressure * 0.12) * roleMultiplier;
      const affordability = participant.energy - card.cost >= reserve ? 1 : 0.72;
      candidates.push({
        command: { type: 'deploy-card', side, cardId, lane },
        score: laneScore * affordability,
        reason: isDefensive ? 'defend' : 'pressure',
      });
    }
  }

  candidates.sort((a, b) =>
    b.score - a.score
    || a.command.cardId.localeCompare(b.command.cardId)
    || a.command.lane.localeCompare(b.command.lane),
  );
  const best = candidates[0];
  if (!best || best.score <= 0) return { command: null, reason: 'wait', score: 0 };
  return { command: best.command, reason: best.reason, score: best.score };
}
