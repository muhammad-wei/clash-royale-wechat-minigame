/**
 * AdManager singleton for WeChat Mini-game rewarded video.
 *
 * Insert your rewarded-video adUnitId in AD_UNIT_ID (or inject it with
 * configure). Never reward from the show() promise: reward only after the
 * onClose callback reports isEnded === true.
 *
 * The daily free pass is a client-side fallback for SDK/no-fill failures.
 * It is convenience UX, not tamper-proof currency; use server-side validation
 * only if you later introduce competitive or redeemable value.
 */

export type RewardedPlacement =
  | 'last-stand-revive'
  | 'overdrive-elixir'
  | 'emergency-mythic-drop'
  | 'post-match-chest';

export type RewardedResult =
  | { status: 'completed'; source: 'ad' | 'daily-free-pass' }
  | { status: 'skipped' }
  | { status: 'unavailable'; offerShareFallback: true }
  | { status: 'busy' };

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

interface RewardedCloseEvent {
  isEnded?: boolean;
  [key: string]: unknown;
}

interface RewardedVideoAd {
  load(): Promise<unknown>;
  show(): Promise<unknown>;
  onClose(callback: (result?: RewardedCloseEvent) => void): void;
  onError(callback: (error: unknown) => void): void;
}

interface ShareOptions {
  title: string;
  imageUrl?: string;
  query?: string;
}

interface WeChatMiniGameApi {
  createRewardedVideoAd?: (options: { adUnitId: string }) => RewardedVideoAd;
  shareAppMessage?: (options: ShareOptions) => void;
}

const AD_UNIT_ID = 'YOUR_REWARDED_VIDEO_AD_UNIT_ID'; // TODO: replace with your WeChat adUnitId.
const DAILY_PASS_STORAGE_KEY = 'lane-strategy:rewarded-fallback-day';
const AD_CLOSE_TIMEOUT_MS = 60_000;

function todayKey(date = new Date()): string {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');
}

export class AdManager {
  private static singleton: AdManager | null = null;

  static get instance(): AdManager {
    if (!this.singleton) this.singleton = new AdManager();
    return this.singleton;
  }

  private wxApi: WeChatMiniGameApi | null = null;
  private storage: KeyValueStorage | null = null;
  private adUnitId = AD_UNIT_ID;
  private ad: RewardedVideoAd | null = null;
  private busy = false;
  private pendingClose:
    | ((result: { status: 'completed' | 'skipped' | 'error' }) => void)
    | null = null;

  private constructor() {}

  configure(options: {
    wxApi?: WeChatMiniGameApi | null;
    storage?: KeyValueStorage | null;
    adUnitId?: string;
  }): void {
    this.wxApi = options.wxApi ?? null;
    this.storage = options.storage ?? null;
    if (options.adUnitId) this.adUnitId = options.adUnitId;
    this.ad = null;
    this.busy = false;
    this.pendingClose = null;
  }

  async showRewarded(placement: RewardedPlacement): Promise<RewardedResult> {
    void placement; // Placement is retained for analytics at the UI/controller layer.
    if (this.busy) return { status: 'busy' };
    this.busy = true;

    try {
      const ad = this.getAd();
      if (!ad) return this.resolveUnavailable();

      const closeResult = new Promise<{ status: 'completed' | 'skipped' | 'error' }>((resolve) => {
        this.pendingClose = resolve;
      });

      // Timeout includes both load() and show(); neither may hang the battle UI.
      let timeoutId: ReturnType<typeof setTimeout> | undefined;
      const timeoutResult = new Promise<{ status: 'completed' | 'skipped' | 'error' }>((resolve) => {
        timeoutId = setTimeout(() => resolve({ status: 'error' }), AD_CLOSE_TIMEOUT_MS);
      });
      const adFlow = (async () => {
        await ad.load();
        await ad.show();
        return closeResult;
      })();

      let result: { status: 'completed' | 'skipped' | 'error' };
      try {
        // Also race the event promise directly so an onError/no-fill callback
        // can release the battle even if load() itself never settles.
        result = await Promise.race([adFlow, closeResult, timeoutResult]);
      } finally {
        if (timeoutId !== undefined) clearTimeout(timeoutId);
      }

      if (result.status === 'completed') {
        return { status: 'completed', source: 'ad' };
      }
      if (result.status === 'skipped') return { status: 'skipped' };
      return this.resolveUnavailable();
    } catch {
      this.pendingClose = null;
      return this.resolveUnavailable();
    } finally {
      this.pendingClose = null;
      this.busy = false;
    }
  }

  private getAd(): RewardedVideoAd | null {
    if (this.ad) return this.ad;
    const api = this.wxApi;
    if (!api || typeof api.createRewardedVideoAd !== 'function'
      || !this.adUnitId || this.adUnitId.startsWith('YOUR_')) {
      return null;
    }

    try {
      const ad = api.createRewardedVideoAd({ adUnitId: this.adUnitId });
      ad.onClose((result) => {
        // Strict completion check: closing/skipping early must not grant a reward.
        this.pendingClose?.({ status: result?.isEnded === true ? 'completed' : 'skipped' });
      });
      ad.onError(() => {
        this.pendingClose?.({ status: 'error' });
      });
      this.ad = ad;
      return ad;
    } catch {
      return null;
    }
  }

  private resolveUnavailable(): RewardedResult {
    if (this.consumeDailyFreePass()) {
      return { status: 'completed', source: 'daily-free-pass' };
    }
    return { status: 'unavailable', offerShareFallback: true };
  }

  private consumeDailyFreePass(): boolean {
    if (!this.storage) return false;
    const today = todayKey();
    try {
      if (this.storage.getItem(DAILY_PASS_STORAGE_KEY) === today) return false;
      this.storage.setItem(DAILY_PASS_STORAGE_KEY, today);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Optional viral invite. Modern WeChat sharing cannot be relied on to return
   * a verified "completed to group" signal in newly submitted builds. This
   * method deliberately grants no reward and unlocks no feature.
   */
  requestChallengeShare(options: {
    title: string;
    imageUrl?: string;
    challengeId: string;
  }): boolean {
    const api = this.wxApi;
    if (!api || typeof api.shareAppMessage !== 'function') return false;

    try {
      api.shareAppMessage({
        title: options.title,
        imageUrl: options.imageUrl,
        query: `challengeId=${encodeURIComponent(options.challengeId)}`,
      });
      return true; // Means the share sheet was invoked, not that a group share completed.
    } catch {
      return false;
    }
  }

  /** Useful when the app returns from a backgrounded ad or page transition. */
  resetInFlightRequest(): void {
    this.pendingClose = null;
    this.busy = false;
  }
}
