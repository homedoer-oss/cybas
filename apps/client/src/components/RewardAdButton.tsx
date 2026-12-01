import { useEffect, useState } from "react";
import { AdRewardKind } from "@cyber-bastion/shared";
import { AdViewsStatus, HydratedPlayerState, fetchAdStatus } from "../api";
import { isAdsgramAvailable, showRewardAd, waitForAdReward } from "../adsgram";
import { useI18n } from "../i18n";
import { playCollectSfx } from "../sound";
import { hapticNotify } from "../tma";
import { CyberIcon } from "./CyberIcon";

interface RewardAdButtonProps {
  token: string;
  kind: AdRewardKind;
  /** Extra condition from the parent (e.g. energy already full). */
  disabled?: boolean;
  className?: string;
  onStateChange: (next: HydratedPlayerState) => void;
  onError: (msg: string) => void;
  /** Called after the server confirmed the reward (e.g. to refresh quests). */
  onCredited?: () => void;
}

export function RewardAdButton({
  token,
  kind,
  disabled,
  className = "btn btn-ghost btn-sm",
  onStateChange,
  onError,
  onCredited,
}: RewardAdButtonProps) {
  const { t } = useI18n();
  const [ads, setAds] = useState<AdViewsStatus | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    fetchAdStatus(token)
      .then((res) => active && setAds(res.ads))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [token]);

  if (!isAdsgramAvailable()) return null;

  const status = ads?.[kind];
  const left = status ? Math.max(0, status.limit - status.used) : 0;
  const limitReached = status !== undefined && left <= 0;

  async function handleClick() {
    if (busy || !status) return;
    setBusy(true);
    try {
      const outcome = await showRewardAd(kind);
      if (outcome === "unavailable") {
        onError(t("adUnavailable"));
        return;
      }
      if (outcome === "skipped") {
        onError(t("adSkipped"));
        return;
      }
      const res = await waitForAdReward(token, kind, status.used);
      setAds(res.ads);
      onStateChange(res.state);
      if (res.credited) {
        playCollectSfx();
        hapticNotify("success");
        onCredited?.();
      } else {
        onError(t("adPending"));
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : t("adUnavailable"));
    } finally {
      setBusy(false);
    }
  }

  const label =
    kind === "energy"
      ? t("adWatchEnergy", { left, limit: status?.limit ?? 0 })
      : t("adWatchQuest");

  return (
    <button
      className={className}
      disabled={busy || disabled || !status || limitReached}
      title={limitReached ? t("adLimitReached") : undefined}
      onClick={handleClick}
    >
      <CyberIcon name={kind === "energy" ? "energy" : "gift"} size={14} />
      <span>{limitReached ? t("adLimitReached") : label}</span>
    </button>
  );
}
