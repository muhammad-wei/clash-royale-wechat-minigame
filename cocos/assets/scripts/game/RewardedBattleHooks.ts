/**
 * Binds rewarded placements to battle effects.
 *
 * Cocos UI buttons should call these methods directly from the user's tap.
 * No reward is applied until AdManager confirms a completed view or issues the
 * configured daily technical-failure pass.
 */

import { AdManager, type RewardedResult } from './AdManager';
import { BattleManager } from './BattleManager';

export class RewardedBattleHooks {
  private chestClaimInFlight = false;

  constructor(private readonly ads = AdManager.instance) {}

  async offerLastStand(battle: BattleManager): Promise<RewardedResult> {
    // BattleManager already pauses automatically when King HP falls below 15%.
    const outcome = await this.ads.showRewarded('last-stand-revive');
    if (outcome.status === 'completed') {
      if (!battle.applyLastStandRevive()) battle.resume();
    } else if (outcome.status !== 'busy') {
      battle.resume();
    }
    return outcome;
  }

  async offerOverdrive(battle: BattleManager): Promise<RewardedResult> {
    if (!battle.canRequestOverdrive || battle.phase !== 'battle' || !battle.pause()) {
      return { status: 'unavailable', offerShareFallback: true };
    }
    const outcome = await this.ads.showRewarded('overdrive-elixir');
    if (outcome.status === 'completed') {
      if (!battle.activateOverdrive()) battle.resume();
    } else if (outcome.status !== 'busy') {
      battle.resume();
    }
    return outcome;
  }

  async offerEmergencyMythic(battle: BattleManager): Promise<RewardedResult> {
    if (!battle.canRequestEmergencyMythicDrop || battle.phase !== 'battle' || !battle.pause()) {
      return { status: 'unavailable', offerShareFallback: true };
    }
    const outcome = await this.ads.showRewarded('emergency-mythic-drop');
    if (outcome.status === 'completed') {
      if (!battle.activateEmergencyMythicDrop()) battle.resume();
    } else if (outcome.status !== 'busy') {
      battle.resume();
    }
    return outcome;
  }

  async claimPostMatchChest(battle: BattleManager): Promise<{
    outcome: RewardedResult;
    chest: ReturnType<BattleManager['claimResultChest']>;
  }> {
    if (!battle.canClaimResultChest) {
      return {
        outcome: { status: 'unavailable', offerShareFallback: true },
        chest: null,
      };
    }
    if (this.chestClaimInFlight) {
      return { outcome: { status: 'busy' }, chest: null };
    }

    this.chestClaimInFlight = true;
    try {
      const outcome = await this.ads.showRewarded('post-match-chest');
      if (outcome.status === 'busy') return { outcome, chest: null };
      if (outcome.status === 'completed') {
        battle.authorizeTripledResultChest();
      }
      return { outcome, chest: battle.claimResultChest() };
    } finally {
      this.chestClaimInFlight = false;
    }
  }

  /** Use only after an explicit user tap on a "challenge a friend" control. */
  shareChallenge(challengeId: string, title: string, imageUrl?: string): boolean {
    return this.ads.requestChallengeShare({ challengeId, title, imageUrl });
  }
}
