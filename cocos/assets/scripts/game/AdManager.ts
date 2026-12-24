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
  private adGeneration = 0;
  private adQuarantined = false;
  private requestSequence = 0;
  private activeRequestId = 0;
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
    const nextApi = options.wxApi ?? null;
    const nextAdUnitId = options.adUnitId || this.adUnitId;
    this.storage = options.storage ?? null;

    // The WeChat rewarded-video API is a singleton. Repeated scene/configuration
    // setup with the same API and placement must preserve the existing instance,
    // its one-time event listeners, and any quarantine after a native failure.
    if (nextApi === this.wxApi && nextAdUnitId === this.adUnitId) return;

    // A genuinely different runtime/placement invalidates the prior generation.
    this.wxApi = nextApi;
    this.adUnitId = nextAdUnitId;
    this.adGeneration++;
    this.ad = null;
    this.adQuarantined = false;
    this.activeRequestId = ++this.requestSequence;
    this.busy = false;
    this.pendingClose = null;
  }

  async showRewarded(placement: RewardedPlacement): Promise<RewardedResult> {
    void placement; // Placement is retained for analytics at the UI/controller layer.
    if (this.busy) return { status: 'busy' };
    const requestId = ++this.requestSequence;
    this.activeRequestId = requestId;
    this.busy = true;
    let ad: RewardedVideoAd | null = null;
    let adGeneration = 0;
    let timeoutId: ReturnType<typeof setTimeout> | undefined;

    try {
      ad = this.getAd();
      if (!ad) return this.resolveUnavailable();
      adGeneration = this.adGeneration;
      const currentAd = ad;

      const closeResult = new Promise<{ status: 'completed' | 'skipped' | 'error' }>((resolve) => {
        this.pendingClose = (result) => {
          if (this.activeRequestId === requestId) resolve(result);
        };
      });
      const timeoutResult = new Promise<{ status: 'completed' | 'skipped' | 'error' }>((resolve) => {
        timeoutId = setTimeout(() => resolve({ status: 'error' }), AD_CLOSE_TIMEOUT_MS);
      });
      const adFlow = (async () => {
        await currentAd.load();
        // A reset/reconfiguration during load must not display an ad after the
        // caller has already left the reward flow.
        if (this.activeRequestId !== requestId || this.ad !== currentAd
          || this.adGeneration !== adGeneration || this.adQuarantined) {
          return { status: 'error' as const };
        }
        await currentAd.show();
        return closeResult;
      })();

      // An error event can release a request even if load() itself never settles.
      const result = await Promise.race([adFlow, closeResult, timeoutResult]);
      if (result.status === 'error') {
        // RewardedVideoAd close/error events contain no request ID. Quarantine
        // this instance so a late callback cannot complete a subsequent reward.
        this.quarantineAd(ad, adGeneration);
        return this.resolveUnavailable();
      }
      if (result.status === 'completed') return { status: 'completed', source: 'ad' };
      return { status: 'skipped' };
    } catch {
      if (ad) this.quarantineAd(ad, adGeneration);
      return this.resolveUnavailable();
    } finally {
      if (timeoutId !== undefined) clearTimeout(timeoutId);
      // A reconfiguration/reset may have superseded this asynchronous request.
      if (this.activeRequestId === requestId) {
        this.pendingClose = null;
        this.busy = false;
        this.activeRequestId = 0;
      }
    }
  }

  private getAd(): RewardedVideoAd | null {
    if (this.adQuarantined) return null;
    if (this.ad) return this.ad;
    const api = this.wxApi;
    if (!api || typeof api.createRewardedVideoAd !== 'function'
      || !this.adUnitId || this.adUnitId.startsWith('YOUR_')) {
      return null;
    }

    let ad: RewardedVideoAd | null = null;
    let generation = 0;
    try {
      ad = api.createRewardedVideoAd({ adUnitId: this.adUnitId });
      generation = ++this.adGeneration;
      this.ad = ad;
      ad.onClose((result) => {
        if (this.ad !== ad || this.adGeneration !== generation || this.adQuarantined) return;
        // Strict completion check: closing/skipping early must not grant a reward.
        this.pendingClose?.({ status: result?.isEnded === true ? 'completed' : 'skipped' });
      });
      ad.onError(() => {
        if (this.ad !== ad || this.adGeneration !== generation) return;
        this.quarantineAd(ad!, generation);
        this.pendingClose?.({ status: 'error' });
      });
      return ad;
    } catch {
      if (ad) this.quarantineAd(ad, generation);
      return null;
    }
  }

  private quarantineAd(ad: RewardedVideoAd, generation: number): void {
    if (this.ad !== ad || this.adGeneration !== generation) return;
    this.adQuarantined = true;
    this.ad = null;
    this.adGeneration++;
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
    // Resolve the caller before invalidating its request token so it can leave
    // the ad overlay flow immediately instead of waiting for the 60s timeout.
    this.pendingClose?.({ status: 'error' });
    if (this.busy && this.ad) this.quarantineAd(this.ad, this.adGeneration);
    this.activeRequestId = ++this.requestSequence;
    this.pendingClose = null;
    this.busy = false;
  }
}
