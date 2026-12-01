import { useState } from "react";
import {
  TUTORIAL_STEPS,
  TutorialState,
  TutorialStepDef,
  TutorialStepId,
  formatBigNum,
  bn,
} from "@cyber-bastion/shared";
import { HydratedPlayerState, claimTutorialStep, setTutorialDismissed } from "../api";
import { useI18n, type UiKey } from "../i18n";
import { playCollectSfx } from "../sound";
import { hapticImpact, hapticSelect } from "../tma";
import { CyberIcon } from "./CyberIcon";

export const TUTORIAL_STEP_KEYS: Record<
  TutorialStepId,
  { titleKey: UiKey; hintKey: UiKey }
> = {
  upgrade_core: {
    titleKey: "tutStepUpgradeCoreTitle",
    hintKey: "tutStepUpgradeCoreHint",
  },
  unlock_quarry: {
    titleKey: "tutStepUnlockQuarryTitle",
    hintKey: "tutStepUnlockQuarryHint",
  },
  equip_item: {
    titleKey: "tutStepEquipItemTitle",
    hintKey: "tutStepEquipItemHint",
  },
  upgrade_unit: {
    titleKey: "tutStepUpgradeUnitTitle",
    hintKey: "tutStepUpgradeUnitHint",
  },
  play_match: {
    titleKey: "tutStepPlayMatchTitle",
    hintKey: "tutStepPlayMatchHint",
  },
};

interface TutorialBannerProps {
  token: string;
  tutorial: TutorialState;
  onStateChange: (next: HydratedPlayerState) => void;
  onNavigateStep: (step: TutorialStepDef) => void;
  onOpenGuide: () => void;
  onError: (msg: string) => void;
}

export function TutorialBanner({
  token,
  tutorial,
  onStateChange,
  onNavigateStep,
  onOpenGuide,
  onError,
}: TutorialBannerProps) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);

  if (tutorial.dismissed || tutorial.allClaimed || !tutorial.activeStepId) {
    return null;
  }

  const activeDef = TUTORIAL_STEPS.find((s) => s.id === tutorial.activeStepId);
  const activeProg = tutorial.steps.find((s) => s.id === tutorial.activeStepId);
  if (!activeDef || !activeProg) return null;

  const keys = TUTORIAL_STEP_KEYS[activeDef.id];
  const canClaim = activeProg.completed && !activeProg.claimed;

  async function handleClaim(stepId: TutorialStepId) {
    if (!canClaim || busy) return;
    setBusy(true);
    try {
      const res = await claimTutorialStep(token, stepId);
      onStateChange(res.state);
      playCollectSfx();
      hapticImpact("medium");
    } catch (err) {
      onError(err instanceof Error ? err.message : t("actionFailed"));
    } finally {
      setBusy(false);
    }
  }

  async function handleDismiss() {
    if (busy) return;
    setBusy(true);
    try {
      const res = await setTutorialDismissed(token, true);
      onStateChange(res.state);
      hapticSelect();
    } catch (err) {
      onError(err instanceof Error ? err.message : t("actionFailed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={`tutorial-banner ${canClaim ? "is-ready" : ""}`}>
      <div className="tutorial-top">
        <div className="tutorial-badge-group">
          <span className="tutorial-pill">
            <CyberIcon name="guide" size={13} />
            <span>
              {t("tutStepBadge", { step: activeDef.order, total: tutorial.totalCount })}
            </span>
          </span>
          <div className="tutorial-segments" aria-hidden="true">
            {tutorial.steps.map((s) => (
              <span
                key={s.id}
                className={`tutorial-seg ${
                  s.claimed ? "claimed" : s.completed ? "ready" : s.id === activeDef.id ? "active" : ""
                }`}
              />
            ))}
          </div>
        </div>
        <div className="tutorial-top-actions">
          <button
            type="button"
            className="tutorial-link-btn"
            onClick={() => {
              hapticSelect();
              onOpenGuide();
            }}
          >
            {t("tutGuideBtn")}
          </button>
          <button
            type="button"
            className="tutorial-close-btn"
            disabled={busy}
            title={t("tutSkipBtn")}
            aria-label={t("tutSkipBtn")}
            onClick={() => void handleDismiss()}
          >
            <CyberIcon name="close" size={13} />
          </button>
        </div>
      </div>

      <div className="tutorial-body">
        <div className="min-w-0" style={{ flex: 1 }}>
          <div className="tutorial-title">{t(keys.titleKey)}</div>
          <div className="tutorial-hint">
            {canClaim ? t("tutReadyToClaim") : t(keys.hintKey)}
          </div>
          <div className="tutorial-rewards">
            <span className="tutorial-reward-chip">+{formatBigNum(bn(activeDef.rewardCredits))} cr</span>
            {activeDef.rewardCores > 0 && (
              <span className="tutorial-reward-chip">
                +{activeDef.rewardCores}
                <CyberIcon name="core" size={11} />
              </span>
            )}
            {activeDef.rewardGems > 0 && (
              <span className="tutorial-reward-chip">
                +{activeDef.rewardGems}
                <CyberIcon name="gem" size={11} />
              </span>
            )}
            {activeDef.rewardEnergy > 0 && (
              <span className="tutorial-reward-chip">
                +{activeDef.rewardEnergy}
                <CyberIcon name="energy" size={11} />
              </span>
            )}
          </div>
        </div>

        {canClaim ? (
          <button
            type="button"
            className="btn btn-primary btn-sm nowrap"
            disabled={busy}
            onClick={() => void handleClaim(activeDef.id)}
          >
            <CyberIcon name="check" size={13} />
            <span>{t("tutClaimBtn")}</span>
          </button>
        ) : (
          <button
            type="button"
            className="btn btn-accent btn-sm nowrap"
            onClick={() => {
              hapticSelect();
              onNavigateStep(activeDef);
            }}
          >
            <span>{t("tutGoBtn")}</span>
            <CyberIcon name="arrowRight" size={13} />
          </button>
        )}
      </div>
    </div>
  );
}
