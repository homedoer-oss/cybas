import { useEffect, useState } from "react";
import { QuestId, formatBigNum, fromString } from "@cyber-bastion/shared";
import {
  DailyCheckinOverview,
  HydratedPlayerState,
  QuestProgressView,
  claimDailyCheckin,
  claimQuest,
  fetchDailyCheckin,
  fetchQuests,
} from "../api";
import { isAdsgramAvailable } from "../adsgram";
import { useI18n } from "../i18n";
import { playCollectSfx } from "../sound";
import { hapticNotify } from "../tma";
import { CyberIcon } from "./CyberIcon";
import { RewardAdButton } from "./RewardAdButton";

interface MissionsTabProps {
  token: string;
  onStateChange: (next: HydratedPlayerState) => void;
  onError: (msg: string) => void;
}

export function MissionsTab({ token, onStateChange, onError }: MissionsTabProps) {
  const { t, questTitle } = useI18n();
  const [daily, setDaily] = useState<DailyCheckinOverview | null>(null);
  const [quests, setQuests] = useState<QuestProgressView[]>([]);
  const [busy, setBusy] = useState(false);

  async function refreshMissions() {
    try {
      const [qRes, dRes] = await Promise.all([fetchQuests(token), fetchDailyCheckin(token)]);
      setQuests(qRes.quests);
      setDaily(dRes.daily);
    } catch (err) {
      onError(err instanceof Error ? err.message : t("clanErrLoad"));
    }
  }

  useEffect(() => {
    void refreshMissions();
  }, [token]);

  async function handleClaimDaily() {
    if (busy || !daily?.canClaim) return;
    setBusy(true);
    try {
      const res = await claimDailyCheckin(token);
      setDaily(res.daily);
      onStateChange(res.state);
      playCollectSfx();
      hapticNotify("success");
    } catch (err) {
      onError(err instanceof Error ? err.message : t("clanErrClaim"));
    } finally {
      setBusy(false);
    }
  }

  async function handleClaimQuest(questId: QuestId) {
    if (busy) return;
    setBusy(true);
    try {
      const res = await claimQuest(token, questId);
      setQuests(res.quests);
      onStateChange(res.state);
      playCollectSfx();
      hapticNotify("success");
    } catch (err) {
      onError(err instanceof Error ? err.message : t("clanErrClaim"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="tab-content">
      {daily && (
        <div className="card">
          <div className="row-between">
            <div className="card-title inline-icon-label" style={{ gap: 6 }}>
              <CyberIcon name="gift" size={15} />
              <span>{t("dailyCheckinTitle")}</span>
            </div>
            <span className="tag">{t("dailyStreakTag", { days: daily.streak })}</span>
          </div>
          <div className="daily-grid">
            {daily.days.map((d) => {
              const isCurrent = d.day === daily.nextDayIndex;
              const isClaimedCell =
                d.day < daily.nextDayIndex || (isCurrent && daily.claimedToday);
              return (
                <div
                  key={d.day}
                  className={`daily-cell ${d.day === 7 ? "day-7" : ""} ${
                    isCurrent && daily.canClaim ? "active" : ""
                  } ${isClaimedCell ? "claimed" : ""}`}
                >
                  <span className="card-sub">{t("dailyDayLabel", { day: d.day })}</span>
                  <div className="daily-rewards">
                    {fromString(d.creditsStr).m > 0 && (
                      <span>+{formatBigNum(fromString(d.creditsStr))}</span>
                    )}
                    {d.cores > 0 && (
                      <span className="inline-icon-label" style={{ gap: 2 }}>
                        +{d.cores}
                        <CyberIcon name="core" size={11} />
                      </span>
                    )}
                    {d.gems > 0 && (
                      <span className="inline-icon-label" style={{ gap: 2 }}>
                        +{d.gems}
                        <CyberIcon name="gem" size={11} />
                      </span>
                    )}
                    {d.energy > 0 && (
                      <span className="inline-icon-label" style={{ gap: 2 }}>
                        +{d.energy}
                        <CyberIcon name="energy" size={11} />
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          <button
            type="button"
            className={`btn btn-sm ${daily.canClaim ? "btn-primary" : "btn-ghost"}`}
            style={{ width: "100%", marginTop: 8 }}
            disabled={busy || !daily.canClaim}
            onClick={() => void handleClaimDaily()}
          >
            {daily.canClaim ? (
              t("dailyClaimBtn", { day: daily.nextDayIndex })
            ) : (
              <>
                <CyberIcon name="check" size={13} />
                <span>{t("dailyClaimedBtn")}</span>
              </>
            )}
          </button>
        </div>
      )}

      <div className="card">
        <div className="card-title inline-icon-label" style={{ gap: 6 }}>
          <CyberIcon name="missions" size={15} />
          <span>{t("clanDailyQuests")}</span>
        </div>
        <div className="modules-list" style={{ marginTop: 8 }}>
          {quests.map((q) => {
            const pct = Math.min(100, Math.round((q.progress / q.target) * 100));
            const ready = q.progress >= q.target && !q.claimed;
            return (
              <div key={q.id} className="quest-row">
                <div className="row-between">
                  <div>
                    <div className="module-name">{questTitle(q.id)}</div>
                    <div className="card-sub inline-icon-label" style={{ gap: 6, flexWrap: "wrap" }}>
                      <span>
                        {t("clanProgressReward", {
                          progress: q.progress,
                          target: q.target,
                          credits: formatBigNum(
                            fromString(q.rewardCreditsStr || String(q.rewardCredits))
                          ),
                          minutes: q.rewardMinutes,
                        })}
                      </span>
                      {q.rewardCores > 0 && (
                        <span className="inline-icon-label" style={{ gap: 2 }}>
                          +{q.rewardCores}
                          <CyberIcon name="core" size={12} />
                        </span>
                      )}
                      {q.rewardGems > 0 && (
                        <span className="inline-icon-label" style={{ gap: 2 }}>
                          +{q.rewardGems}
                          <CyberIcon name="gem" size={12} />
                        </span>
                      )}
                      {q.rewardEnergy > 0 && (
                        <span className="inline-icon-label" style={{ gap: 2 }}>
                          +{q.rewardEnergy}
                          <CyberIcon name="energy" size={12} />
                        </span>
                      )}
                    </div>
                  </div>
                  {q.id === "watch_ads_3" && !q.claimed && q.progress < q.target && isAdsgramAvailable() ? (
                    <RewardAdButton
                      token={token}
                      kind="quest"
                      className="btn btn-sm btn-accent"
                      onStateChange={onStateChange}
                      onError={onError}
                      onCredited={() => void refreshMissions()}
                    />
                  ) : (
                    <button
                      className={`btn btn-sm ${ready ? "btn-primary" : "btn-ghost"}`}
                      disabled={busy || !ready}
                      onClick={() => void handleClaimQuest(q.id)}
                    >
                      {q.claimed ? (
                        <>
                          <CyberIcon name="check" size={12} />
                          <span>{t("clanClaimed")}</span>
                        </>
                      ) : ready ? (
                        t("clanClaim")
                      ) : (
                        `${q.progress}/${q.target}`
                      )}
                    </button>
                  )}
                </div>
                <div className="progress-track" style={{ margin: "6px 0 2px" }}>
                  <div className="progress-fill" style={{ width: `${pct}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
