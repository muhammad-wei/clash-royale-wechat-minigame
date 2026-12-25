import type { BattlePhase } from './BattleTypes';

/** Minimal port so lifecycle pause ownership can be tested without Cocos. */
export interface LifecyclePausableBattle {
  phase: BattlePhase;
  pause(): boolean;
  resume(): boolean;
}

/**
 * Owns only pauses initiated because the app entered the background.
 * Foreground restoration never resumes gameplay automatically.
 */
export class AppLifecyclePause {
  private ownsPause = false;

  get awaitingUserResume(): boolean {
    return this.ownsPause;
  }

  onHide(battle: LifecyclePausableBattle): boolean {
    if (this.ownsPause) return false;
    if (battle.phase !== 'battle' && battle.phase !== 'tutorial') return false;
    this.ownsPause = battle.pause();
    return this.ownsPause;
  }

  onShow(battle: LifecyclePausableBattle): boolean {
    // A rewarded-ad callback or another owner may have resumed the battle
    // while the app was hidden. Do not leave a stale lifecycle overlay behind.
    if (this.ownsPause && battle.phase !== 'paused') this.ownsPause = false;
    return this.ownsPause;
  }

  resume(battle: LifecyclePausableBattle): boolean {
    if (!this.ownsPause) return false;
    const resumed = battle.resume();
    if (resumed || battle.phase !== 'paused') this.ownsPause = false;
    return resumed;
  }
}
