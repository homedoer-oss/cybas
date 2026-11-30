import { useEffect, useState } from "react";
import { QuestId, formatBigNum, fromString } from "@cyber-bastion/shared";
import {
  ClanInfo,
  HydratedPlayerState,
  QuestProgressView,
  claimQuest,
  createClan,
  fetchClans,
  fetchQuests,
  joinClan,
  leaveClan,
} from "../api";
import { useI18n } from "../i18n";
import { playCollectSfx, playUpgradeSfx } from "../sound";
import { hapticImpact, hapticNotify } from "../tma";

interface ClanQuestsTabProps {
  token: string;
  state: HydratedPlayerState;
  onStateChange: (next: HydratedPlayerState) => void;
  onError: (msg: string) => void;
}

export function ClanQuestsTab({
  token,
  state,
  onStateChange,
  onError,
}: ClanQuestsTabProps) {
  const { t, questTitle } = useI18n();
  const [quests, setQuests] = useState<QuestProgressView[]>([]);
  const [myClan, setMyClan] = useState<ClanInfo | null>(null);
  const [clans, setClans] = useState<ClanInfo[]>([]);
  const [clanName, setClanName] = useState("");
  const [clanTag, setClanTag] = useState("");
  const [busy, setBusy] = useState(false);

  async function refreshAll() {
    try {
      const [qRes, cRes] = await Promise.all([fetchQuests(token), fetchClans(token)]);
      setQuests(qRes.quests);
      setMyClan(cRes.myClan);
      setClans(cRes.clans);
    } catch (err) {
      onError(err instanceof Error ? err.message : t("clanErrLoad"));
    }
  }

  useEffect(() => {
    void refreshAll();
  }, [token, state.user.clanId]);

  async function handleClaim(questId: QuestId) {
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

  async function handleCreateClan() {
    if (busy) return;
    setBusy(true);
    try {
      const res = await createClan(token, clanName, clanTag);
      setMyClan(res.clan);
      onStateChange(res.state);
      setClanName("");
      setClanTag("");
      playUpgradeSfx();
      hapticImpact("medium");
      await refreshAll();
    } catch (err) {
      const msg = err instanceof Error ? err.message : t("clanErrCreate");
      if (msg.includes("FORBIDDEN_LINK")) {
        onError(t("clanErrForbiddenLink"));
      } else if (msg === "INVALID_CLAN_NAME" || msg === "INVALID_CLAN_TAG") {
        onError(t("clanErrInvalidChars"));
      } else {
        onError(msg);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="tab-content">
      <div className="card">
        <div className="card-title">{t("clanDailyQuests")}</div>
        <div className="modules-list" style={{ marginTop: 8 }}>
          {quests.map((q) => {
            const pct = Math.min(100, Math.round((q.progress / q.target) * 100));
            const ready = q.progress >= q.target && !q.claimed;
            return (
              <div key={q.id} className="quest-row">
                <div className="row-between">
                  <div>
                    <div className="module-name">{questTitle(q.id)}</div>
                    <div className="card-sub">
                      {t("clanProgressReward", {
                        progress: q.progress,
                        target: q.target,
                        credits: formatBigNum(
                          fromString(q.rewardCreditsStr || String(q.rewardCredits))
                        ),
                        minutes: q.rewardMinutes,
                      })}
                      {q.rewardCores > 0 ? ` +${q.rewardCores}💠` : ""}
                      {q.rewardGems > 0 ? ` +${q.rewardGems}💎` : ""}
                      {q.rewardEnergy > 0 ? ` +${q.rewardEnergy}⚡` : ""}
                    </div>
                  </div>
                  <button
                    className={`btn btn-sm ${ready ? "btn-primary" : "btn-ghost"}`}
                    disabled={busy || !ready}
                    onClick={() => handleClaim(q.id)}
                  >
                    {q.claimed ? t("clanClaimed") : ready ? t("clanClaim") : `${q.progress}/${q.target}`}
                  </button>
                </div>
                <div className="progress-track" style={{ margin: "6px 0 2px" }}>
                  <div className="progress-fill" style={{ width: `${pct}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="card">
        <div className="row-between">
          <div>
            <div className="card-title">{t("clanSyndicateTitle")}</div>
            <div className="card-sub">{t("clanSyndicateSub")}</div>
          </div>
          {myClan && <span className="tag">[{myClan.tag}]</span>}
        </div>

        {myClan ? (
          <div style={{ marginTop: 10 }} className="row-between">
            <div>
              <div className="module-name">{myClan.name}</div>
              <div className="card-sub">
                {t("clanMembersMmr", {
                  count: myClan.member_count,
                  mmr: myClan.total_mmr,
                })}
              </div>
            </div>
            <button
              className="btn btn-ghost btn-sm"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  const res = await leaveClan(token);
                  onStateChange(res.state);
                  setMyClan(null);
                  await refreshAll();
                } catch (err) {
                  onError(err instanceof Error ? err.message : t("clanErrLeave"));
                } finally {
                  setBusy(false);
                }
              }}
            >
              {t("clanLeave")}
            </button>
          </div>
        ) : (
          <div style={{ marginTop: 10 }}>
            <div className="row-gap">
              <input
                className="input"
                placeholder={t("clanNamePlaceholder")}
                value={clanName}
                onChange={(e) => setClanName(e.target.value)}
              />
              <input
                className="input"
                style={{ maxWidth: 86 }}
                placeholder={t("clanTagPlaceholder")}
                maxLength={5}
                value={clanTag}
                onChange={(e) => setClanTag(e.target.value.toUpperCase())}
              />
              <button
                className="btn btn-primary btn-sm"
                disabled={busy || clanName.trim().length < 3 || clanTag.trim().length < 2}
                onClick={handleCreateClan}
              >
                {t("clanCreate")}
              </button>
            </div>
            {clans.length > 0 && (
              <div className="leaderboard-list" style={{ marginTop: 10 }}>
                {clans.map((c) => (
                  <div key={c.id} className="row-between lb-row">
                    <span>
                      <strong>[{c.tag}]</strong> {c.name} ({c.member_count}/50 • 🏆{c.total_mmr})
                    </span>
                    <button
                      className="btn btn-accent btn-sm"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          const res = await joinClan(token, c.id);
                          setMyClan(res.clan);
                          onStateChange(res.state);
                          playUpgradeSfx();
                        } catch (err) {
                          onError(err instanceof Error ? err.message : t("clanErrJoin"));
                        } finally {
                          setBusy(false);
                        }
                      }}
                    >
                      {t("clanJoin")}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
