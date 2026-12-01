import { ADSGRAM_BLOCK_ENERGY, ADSGRAM_BLOCK_QUEST, AdRewardKind } from "@cyber-bastion/shared";
import {
  AdViewsStatus,
  HydratedPlayerState,
  claimClientAdReward,
  fetchAdStatus,
  fetchPlayerState,
} from "./api";

// Minimal typing for the AdsGram SDK (https://docs.adsgram.ai/publisher/reference).
interface ShowPromiseResult {
  done: boolean;
  description: string;
  state: "load" | "render" | "playing" | "destroy";
  error: boolean;
}
interface AdController {
  show: () => Promise<ShowPromiseResult>;
  destroy: () => void;
}
declare global {
  interface Window {
    Adsgram?: { init: (params: { blockId: string; debug?: boolean }) => AdController };
  }
}

const BLOCK_IDS: Record<AdRewardKind, string> = {
  energy: ADSGRAM_BLOCK_ENERGY,
  quest: ADSGRAM_BLOCK_QUEST,
};

const controllers: Partial<Record<AdRewardKind, AdController>> = {};

export function isAdsgramAvailable(): boolean {
  return typeof window !== "undefined" && Boolean(window.Adsgram);
}

export type RewardAdOutcome = "rewarded" | "skipped" | "unavailable";

/**
 * Shows a rewarded AdsGram ad. The actual reward is granted server-side by AdsGram's
 * Reward URL callback; the client only reports whether the user watched to the end.
 */
export async function showRewardAd(kind: AdRewardKind): Promise<RewardAdOutcome> {
  if (!window.Adsgram) return "unavailable";
  let ctrl = controllers[kind];
  if (!ctrl) {
    ctrl = window.Adsgram.init({ blockId: BLOCK_IDS[kind] });
    controllers[kind] = ctrl;
  }
  try {
    const res = await ctrl.show();
    return res.done ? "rewarded" : "skipped";
  } catch (err) {
    const res = err as Partial<ShowPromiseResult> | undefined;
    // error=false means the user closed the ad before the end; otherwise no fill / SDK error.
    return res && res.error === false ? "skipped" : "unavailable";
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Checks whether AdsGram's server-to-server Reward URL already credited the view;
 * if the S2S callback has not arrived after ~2s (e.g., delayed or block URL differs),
 * falls back to the authenticated client claim endpoint (guarded by server cooldown + daily caps).
 */
export async function waitForAdReward(
  token: string,
  kind: AdRewardKind,
  usedBefore: number
): Promise<{ state: HydratedPlayerState; ads: AdViewsStatus; credited: boolean }> {
  let ads: AdViewsStatus | null = null;
  for (let i = 0; i < 2; i++) {
    await sleep(i === 0 ? 700 : 1100);
    ads = (await fetchAdStatus(token)).ads;
    if (ads[kind].used > usedBefore) {
      const { state } = await fetchPlayerState(token);
      return { state, ads, credited: true };
    }
  }

  try {
    const claimed = await claimClientAdReward(token, kind);
    return {
      state: claimed.state,
      ads: claimed.ads,
      credited: claimed.ok || claimed.ads[kind].used > usedBefore,
    };
  } catch {
    const [{ state }, finalAdsRes] = await Promise.all([
      fetchPlayerState(token),
      fetchAdStatus(token),
    ]);
    return {
      state,
      ads: finalAdsRes.ads,
      credited: finalAdsRes.ads[kind].used > usedBefore,
    };
  }
}
