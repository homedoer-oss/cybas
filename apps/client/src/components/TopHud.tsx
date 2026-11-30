import { useEffect, useState } from "react";
import { formatBigNum, fromString } from "@cyber-bastion/shared";
import type { HydratedPlayerState } from "../api";
import { useI18n } from "../i18n";
import { CyberIcon } from "./CyberIcon";

interface TopHudProps {
  state: HydratedPlayerState;
  liveCreditsStr: string;
  walletConnected: boolean;
  onOpenWallet: () => void;
  onOpenSettings: () => void;
}

function formatMMSS(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, "0")}`;
}

export function TopHud({
  state,
  liveCreditsStr,
  walletConnected,
  onOpenWallet,
  onOpenSettings,
}: TopHudProps) {
  const { t } = useI18n();
  const [tick, setTick] = useState(0);

  useEffect(() => {
    setTick(0);
    const id = window.setInterval(() => setTick((t) => t + 1), 1000);
    return () => window.clearInterval(id);
  }, [state.tycoon.serverNowSec, state.user.nextEnergyInSec, state.tycoon.boostUntil]);

  const rate = formatBigNum(fromString(state.tycoon.ratePerSecStr));
  const credits = formatBigNum(fromString(liveCreditsStr));

  const overdriveLeft = Math.max(0, state.tycoon.boostUntil - (state.tycoon.serverNowSec + tick));
  const boostActive = overdriveLeft > 0;
  const energyTimerLeft =
    state.user.energy < state.user.maxEnergy
      ? Math.max(0, state.user.nextEnergyInSec - tick)
      : 0;

  return (
    <header className="top-hud">
      <div className="hud-row">
        <div className="hud-badge hud-player">
          <span className="hud-dot" />
          <div>
            <div className="hud-name">{state.user.nickname}</div>
            <div className="hud-sub">
              <CyberIcon name="top" size={13} />
              <span>{state.user.mmr} MMR</span>
            </div>
          </div>
        </div>
        <div className="hud-stats">
          <div className="hud-pill" title={t("hudEnergyTitle")}>
            <CyberIcon name="energy" size={14} />
            <strong>
              {state.user.energy}/{state.user.maxEnergy}
            </strong>
            {energyTimerLeft > 0 && (
              <span className="hud-timer">{formatMMSS(energyTimerLeft)}</span>
            )}
          </div>
          <div className="hud-pill hud-cores">
            <CyberIcon name="core" size={14} />
            <strong>{state.user.cores}</strong>
          </div>
          <div className="hud-pill">
            <CyberIcon name="gem" size={14} />
            <strong>{state.user.hardGems}</strong>
          </div>
          <button
            type="button"
            className={`hud-pill hud-sound-btn ${walletConnected ? "hud-wallet-on" : ""}`}
            onClick={onOpenWallet}
            title={t("hudWalletTitle")}
            aria-label={t("hudWalletTitle")}
          >
            <CyberIcon name="wallet" size={16} />
          </button>
          <button
            type="button"
            className="hud-pill hud-sound-btn"
            onClick={onOpenSettings}
            title={t("hudSettingsTitle")}
            aria-label={t("hudSettingsAria")}
          >
            <CyberIcon name="settings" size={16} />
          </button>
        </div>
      </div>
      <div className="hud-credits-bar">
        <div className="credits-main">
          <span className="credits-label">
            {t("hudBaseCredits")}{" "}
            {boostActive && (
              <span className="tag">x2 OVERDRIVE {formatMMSS(overdriveLeft)}</span>
            )}
          </span>
          <strong className="credits-value">{credits}</strong>
        </div>
        <span className="credits-rate">
          +{rate}/{t("unitSec")}
        </span>
      </div>
    </header>
  );
}
