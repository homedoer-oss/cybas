import { useState } from "react";
import {
  TUTORIAL_STEPS,
  TutorialState,
  TutorialStepDef,
  TutorialStepId,
  bn,
  formatBigNum,
} from "@cyber-bastion/shared";
import { HydratedPlayerState, claimTutorialStep, setTutorialDismissed } from "../api";
import { useI18n } from "../i18n";
import { playCollectSfx } from "../sound";
import { hapticImpact, hapticSelect } from "../tma";
import { CyberIcon } from "./CyberIcon";
import { TUTORIAL_STEP_KEYS } from "./TutorialBanner";

interface TutorialGuideModalProps {
  token: string;
  tutorial?: TutorialState;
  onStateChange: (next: HydratedPlayerState) => void;
  onNavigateStep: (step: TutorialStepDef) => void;
  onError: (msg: string) => void;
  onClose: () => void;
}

export function TutorialGuideModal({
  token,
  tutorial,
  onStateChange,
  onNavigateStep,
  onError,
  onClose,
}: TutorialGuideModalProps) {
  const { t } = useI18n();
  const [busyId, setBusyId] = useState<TutorialStepId | "restore" | null>(null);

  const steps = tutorial?.steps ?? TUTORIAL_STEPS.map((s) => ({
    id: s.id,
    completed: false,
    claimed: false,
  }));
  const claimedCount = tutorial?.claimedCount ?? 0;
  const totalCount = tutorial?.totalCount ?? TUTORIAL_STEPS.length;

  async function handleClaim(stepId: TutorialStepId) {
    setBusyId(stepId);
    try {
      const res = await claimTutorialStep(token, stepId);
      onStateChange(res.state);
      playCollectSfx();
      hapticImpact("medium");
    } catch (err) {
      onError(err instanceof Error ? err.message : t("actionFailed"));
    } finally {
      setBusyId(null);
    }
  }

  async function handleRestoreBanner() {
    setBusyId("restore");
    try {
      const res = await setTutorialDismissed(token, false);
      onStateChange(res.state);
      hapticSelect();
      onClose();
    } catch (err) {
      onError(err instanceof Error ? err.message : t("actionFailed"));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div
      className="modal-backdrop unit3d-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={t("tutModalTitle")}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="card unit3d-modal tutorial-modal">
        <div className="row-between">
          <div className="min-w-0">
            <div className="card-title inline-icon-label">
              <CyberIcon name="guide" size={16} />
              <span>{t("tutModalTitle")}</span>
            </div>
            <div className="card-sub">{t("tutModalSubtitle")}</div>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-sm unit3d-close"
            onClick={onClose}
            aria-label={t("close")}
          >
            <CyberIcon name="close" size={16} />
          </button>
        </div>

        <div className="unit3d-mod-section">
          <div className="row-between" style={{ marginBottom: 8 }}>
            <span className="card-title">
              {t("tutChecklistTitle", { done: claimedCount, total: totalCount })}
            </span>
            {tutorial?.dismissed && !tutorial.allClaimed && (
              <button
                type="button"
                className="btn btn-ghost btn-xs"
                disabled={busyId === "restore"}
                onClick={() => void handleRestoreBanner()}
              >
                {t("tutShowBannerBtn")}
              </button>
            )}
          </div>

          {tutorial?.allClaimed ? (
            <div className="tut-done-banner">
              <CyberIcon name="trophy" size={18} />
              <div>
                <div className="module-name">{t("tutAllDoneTitle")}</div>
                <div className="card-sub">{t("tutAllDoneSub")}</div>
              </div>
            </div>
          ) : null}

          <div className="tut-checklist">
            {TUTORIAL_STEPS.map((def) => {
              const prog = steps.find((s) => s.id === def.id);
              const completed = Boolean(prog?.completed);
              const claimed = Boolean(prog?.claimed);
              const keys = TUTORIAL_STEP_KEYS[def.id];
              return (
                <div
                  key={def.id}
                  className={`tut-step-row ${claimed ? "is-claimed" : completed ? "is-ready" : ""}`}
                >
                  <div className="tut-step-num">
                    {claimed ? <CyberIcon name="check" size={13} /> : def.order}
                  </div>
                  <div className="min-w-0" style={{ flex: 1 }}>
                    <div className="module-name">{t(keys.titleKey)}</div>
                    <div className="card-sub">{t(keys.hintKey)}</div>
                    <div className="tutorial-rewards" style={{ marginTop: 4 }}>
                      <span className="tutorial-reward-chip">
                        +{formatBigNum(bn(def.rewardCredits))} cr
                      </span>
                      {def.rewardCores > 0 && (
                        <span className="tutorial-reward-chip">
                          +{def.rewardCores}
                          <CyberIcon name="core" size={11} />
                        </span>
                      )}
                      {def.rewardGems > 0 && (
                        <span className="tutorial-reward-chip">
                          +{def.rewardGems}
                          <CyberIcon name="gem" size={11} />
                        </span>
                      )}
                      {def.rewardEnergy > 0 && (
                        <span className="tutorial-reward-chip">
                          +{def.rewardEnergy}
                          <CyberIcon name="energy" size={11} />
                        </span>
                      )}
                    </div>
                  </div>
                  {claimed ? (
                    <span className="tag">
                      <CyberIcon name="check" size={11} />
                      <span>{t("tutClaimedTag")}</span>
                    </span>
                  ) : completed ? (
                    <button
                      type="button"
                      className="btn btn-primary btn-xs nowrap"
                      disabled={busyId === def.id}
                      onClick={() => void handleClaim(def.id)}
                    >
                      {t("tutClaimBtn")}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-accent btn-xs nowrap"
                      onClick={() => {
                        onNavigateStep(def);
                        onClose();
                      }}
                    >
                      <span>{t("tutGoBtn")}</span>
                      <CyberIcon name="arrowRight" size={12} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div className="unit3d-mod-section">
          <div className="card-title" style={{ marginBottom: 8 }}>
            {t("tutBasicsTitle")}
          </div>
          <div className="tut-guide-grid">
            <div className="tut-guide-card">
              <div className="module-name inline-icon-label">
                <CyberIcon name="map" size={15} />
                <span>{t("tutCardBaseTitle")}</span>
              </div>
              <div className="card-sub">{t("tutCardBaseDesc")}</div>
            </div>
            <div className="tut-guide-card">
              <div className="module-name inline-icon-label">
                <CyberIcon name="storage" size={15} />
                <span>{t("tutCardStorageTitle")}</span>
              </div>
              <div className="card-sub">{t("tutCardStorageDesc")}</div>
            </div>
            <div className="tut-guide-card">
              <div className="module-name inline-icon-label">
                <CyberIcon name="arena" size={15} />
                <span>{t("tutCardArenaTitle")}</span>
              </div>
              <div className="card-sub">{t("tutCardArenaDesc")}</div>
            </div>
            <div className="tut-guide-card">
              <div className="module-name inline-icon-label">
                <CyberIcon name="trophy" size={15} />
                <span>{t("tutCardSocialTitle")}</span>
              </div>
              <div className="card-sub">{t("tutCardSocialDesc")}</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
