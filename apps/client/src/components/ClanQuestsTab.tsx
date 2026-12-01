import { useEffect, useState } from "react";
import { ClanQuestId, formatBigNum, fromString } from "@cyber-bastion/shared";
import {
  ClanInfo,
  ClanMemberInfo,
  ClanQuestProgressView,
  HydratedPlayerState,
  claimClanQuest,
  createClan,
  fetchClans,
  joinClan,
  leaveClan,
} from "../api";
import { useI18n } from "../i18n";
import { playCollectSfx, playUpgradeSfx } from "../sound";
import { hapticImpact, hapticNotify } from "../tma";
import { CyberIcon } from "./CyberIcon";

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
  const { t, clanQuestTitle } = useI18n();
  const [myClan, setMyClan] = useState<ClanInfo | null>(null);
  const [myClanMembers, setMyClanMembers] = useState<ClanMemberInfo[]>([]);
  const [clanQuests, setClanQuests] = useState<ClanQuestProgressView[]>([]);
  const [clans, setClans] = useState<ClanInfo[]>([]);
  const [clanName, setClanName] = useState("");
  const [clanTag, setClanTag] = useState("");
  const [busy, setBusy] = useState(false);

  async function refreshAll() {
    try {
      const cRes = await fetchClans(token);
      setMyClan(cRes.myClan);
      setMyClanMembers(cRes.myClanMembers ?? []);
      setClanQuests(cRes.clanQuests ?? []);
      setClans(cRes.clans);
    } catch (err) {
      onError(err instanceof Error ? err.message : t("clanErrLoad"));
    }
  }

  useEffect(() => {
    void refreshAll();
  }, [token, state.user.clanId]);

  async function handleClaimClanQuest(questId: ClanQuestId) {
    if (busy || !myClan) return;
    setBusy(true);
    try {
      const res = await claimClanQuest(token, questId);
      setClanQuests(res.clanQuests);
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
        <div className="row-between">
          <div>
            <div className="card-title">{t("clanSyndicateTitle")}</div>
            <div className="card-sub">{t("clanSyndicateSub")}</div>
          </div>
          {myClan && <span className="tag">[{myClan.tag}]</span>}
        </div>

        {myClan ? (
          <div style={{ marginTop: 10 }}>
            <div className="row-between">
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
                    setMyClanMembers([]);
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
            {myClanMembers.length > 0 && (
              <div className="clan-members-list">
                <div className="card-sub">
                  {t("clanMembersTitle", { count: myClanMembers.length })}
                </div>
                {myClanMembers.map((m) => (
                  <div
                    key={m.id}
                    className={`row-between lb-row ${m.id === state.user.id ? "lb-me" : ""}`}
                  >
                    <span className="inline-icon-label" style={{ gap: 6 }}>
                      <span>{m.nickname}</span>
                      {m.isOwner && <span className="tag">{t("clanOwnerTag")}</span>}
                    </span>
                    <strong className="inline-icon-label" style={{ gap: 4 }}>
                      <CyberIcon name="trophy" size={11} />
                      <span>{m.mmr}</span>
                    </strong>
                  </div>
                ))}
              </div>
            )}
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
                    <div className="clan-row-info min-w-0">
                      <div className="module-name">
                        <strong>[{c.tag}]</strong>
                        <span className="truncate">{c.name}</span>
                      </div>
                      <div className="card-sub inline-icon-label" style={{ gap: 4 }}>
                        <span>{c.member_count}/50 •</span>
                        <CyberIcon name="trophy" size={11} />
                        <span>{c.total_mmr}</span>
                      </div>
                    </div>
                    <button
                      className="btn btn-accent btn-sm nowrap"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          const res = await joinClan(token, c.id);
                          setMyClan(res.clan);
                          onStateChange(res.state);
                          playUpgradeSfx();
                          await refreshAll();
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

      <div className="card">
        <div className="card-title inline-icon-label" style={{ gap: 6 }}>
          <CyberIcon name="clan" size={15} />
          <span>{t("clanQuestsTitle")}</span>
        </div>
        <div className="card-sub" style={{ marginTop: 2 }}>
          {myClan ? t("clanQuestsSub") : t("clanQuestsNeedClan")}
        </div>
        <div className="modules-list" style={{ marginTop: 8 }}>
          {clanQuests.map((q) => {
            const pct = Math.min(100, Math.round((q.progress / q.target) * 100));
            const ready = Boolean(myClan) && q.progress >= q.target && !q.claimed;
            return (
              <div key={q.id} className="quest-row">
                <div className="row-between">
                  <div>
                    <div className="module-name">{clanQuestTitle(q.id)}</div>
                    <div className="card-sub inline-icon-label" style={{ gap: 6, flexWrap: "wrap" }}>
                      <span>
                        {t("clanProgressReward", {
                          progress: q.progress,
                          target: q.target,
                          credits: formatBigNum(fromString(q.rewardCreditsStr)),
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
                  <button
                    className={`btn btn-sm ${ready ? "btn-primary" : "btn-ghost"}`}
                    disabled={busy || !ready}
                    onClick={() => void handleClaimClanQuest(q.id)}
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
