import { CARD_BY_ID } from '../game/DeckAndCardData';
import { getDuelTower } from './DuelBattle';
import {
  getOpponentSide,
  type DeployCardCommand,
  type DuelBattleState,
  type DuelSide,
  type DuelLane,
} from './DuelTypes';

export interface DuelAIOptions {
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

function getLaneThreat(state: DuelBattleState, side: DuelSide, lane: DuelLane): number {
  const enemySide = getOpponentSide(side);
  const laneTower = getDuelTower(state, side, 'lane', lane);
  const ownKeep = getDuelTower(state, side, 'keep');
  const defendedStructure = laneTower?.alive ? laneTower : ownKeep;
  const laneDistance = (unitPosition: number) =>
    Math.abs(unitPosition - (defendedStructure?.position ?? 0.5));

  return state.units
    .filter((unit) => unit.side === enemySide && unit.lane === lane)
    .reduce((total, unit) => {
      const urgency = 1 / Math.max(0.06, laneDistance(unit.position));
      const durability = Math.min(1.5, unit.hp / Math.max(1, unit.maxHp));
      return total + urgency * durability * (unit.damage / Math.max(0.1, unit.attackInterval));
    }, 0);
}

function getOwnLanePressure(state: DuelBattleState, side: DuelSide, lane: DuelLane): number {
  const enemySide = getOpponentSide(side);
  return state.units
    .filter((unit) => unit.side === side && unit.lane === lane)
    .reduce((total, unit) => {
      const laneTower = getDuelTower(state, enemySide, 'lane', lane);
      const keep = getDuelTower(state, enemySide, 'keep');
      const target = laneTower?.alive ? laneTower : keep;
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
  const lanes: DuelLane[] = ['left', 'right'];
  const threats = new Map<DuelLane, number>(
    lanes.map((lane) => [lane, getLaneThreat(state, side, lane)]),
  );
  const pressures = new Map<DuelLane, number>(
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
        if (!card.effect) continue;
        const enemies = state.units
          .filter((unit) => unit.side !== side && unit.lane === lane)
          .sort((a, b) => side === 'north'
            ? a.position - b.position
            : b.position - a.position,
          );
        const center = enemies[0]?.position;
        if (center === undefined) continue;
        const affectedCount = enemies.filter((unit) =>
          Math.abs(unit.position - center) <= card.effect!.splashRadius,
        ).length;
        if (affectedCount === 0) continue;
        candidates.push({
          command: { type: 'deploy-card', side, cardId, lane },
          score: card.effect.damage * affectedCount / card.cost,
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
    || (a.command.cardId < b.command.cardId ? -1 : a.command.cardId > b.command.cardId ? 1 : 0)
    || (a.command.lane < b.command.lane ? -1 : a.command.lane > b.command.lane ? 1 : 0),
  );
  const best = candidates[0];
  if (!best || best.score <= 0) return { command: null, reason: 'wait', score: 0 };
  return { command: best.command, reason: best.reason, score: best.score };
}
