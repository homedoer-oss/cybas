import { useEffect, useState } from "react";
import {
  REFERRAL_INVITEE_CORES,
  REFERRAL_INVITEE_GEMS,
  REFERRAL_INVITER_CORES,
  REFERRAL_INVITER_GEMS,
} from "@cyber-bastion/shared";
import { HydratedPlayerState, ReferralsOverview, fetchReferrals } from "../api";
import { useI18n } from "../i18n";
import { copyTextToClipboard, hapticNotify, shareLink } from "../tma";
import { CyberIcon } from "./CyberIcon";

interface FriendsTabProps {
  token: string;
  state: HydratedPlayerState;
  onError: (msg: string) => void;
}

export function FriendsTab({ token, state, onError }: FriendsTabProps) {
  const { t } = useI18n();
  const [overview, setOverview] = useState<ReferralsOverview | null>(null);
  const [copiedRef, setCopiedRef] = useState(false);

  const referralUrl = `https://t.me/cyber_bastion_bot/game?startapp=ref_${state.user.id}`;

  useEffect(() => {
    let active = true;
    fetchReferrals(token)
      .then((res) => {
        if (active) setOverview(res.referrals);
      })
      .catch((err) => {
        if (active) onError(err instanceof Error ? err.message : t("friendsLoadErr"));
      });
    return () => {
      active = false;
    };
  }, [token, state.user.referralCount]);

  const refCount = overview?.referralCount ?? state.user.referralCount ?? 0;
  const earnedCores = overview?.totalEarnedCores ?? refCount * REFERRAL_INVITER_CORES;
  const earnedGems = overview?.totalEarnedGems ?? refCount * REFERRAL_INVITER_GEMS;
  const friends = overview?.referrals ?? [];

  return (
    <section className="tab-content">
      <div className="card">
        <div className="card-title inline-icon-label" style={{ gap: 6 }}>
          <CyberIcon name="friends" size={16} />
          <span>{t("topReferralTitle")}</span>
        </div>
        <div className="card-sub" style={{ marginTop: 4 }}>
          {t("topReferralSub")}
        </div>
        <div className="card-sub" style={{ marginTop: 4 }}>
          {t("topReferralStats", {
            count: refCount,
            invCores: REFERRAL_INVITER_CORES,
            invGems: REFERRAL_INVITER_GEMS,
            friendCores: REFERRAL_INVITEE_CORES,
            friendGems: REFERRAL_INVITEE_GEMS,
          })}
        </div>

        <div className="row-gap" style={{ marginTop: 10 }}>
          <input
            type="text"
            className="input"
            readOnly
            value={referralUrl}
            aria-label={t("topReferralTitle")}
            onClick={(e) => e.currentTarget.select()}
          />
          <button
            type="button"
            className={`btn btn-sm nowrap inline-icon-label ${copiedRef ? "btn-accent" : "btn-ghost"}`}
            onClick={async () => {
              const ok = await copyTextToClipboard(referralUrl);
              if (ok) {
                setCopiedRef(true);
                hapticNotify("success");
                window.setTimeout(() => setCopiedRef(false), 2500);
              }
            }}
          >
            {copiedRef && <CyberIcon name="check" size={13} />}
            <span>{copiedRef ? t("topCopied") : t("topCopyLink")}</span>
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm nowrap"
            onClick={() => shareLink(referralUrl, t("topInviteShareText"))}
          >
            {t("topInvite")}
          </button>
        </div>
      </div>

      <div className="card">
        <div className="card-title">{t("friendsStatsTitle")}</div>
        <div className="friends-stats-grid">
          <div className="unit3d-stat">
            <span>{t("friendsInvitedLabel")}</span>
            <strong className="inline-icon-label" style={{ gap: 4 }}>
              <CyberIcon name="friends" size={14} />
              <span>{refCount}</span>
            </strong>
          </div>
          <div className="unit3d-stat">
            <span>{t("friendsEarnedCores")}</span>
            <strong className="inline-icon-label" style={{ gap: 4 }}>
              <span>{earnedCores}</span>
              <CyberIcon name="core" size={14} />
            </strong>
          </div>
          <div className="unit3d-stat">
            <span>{t("friendsEarnedGems")}</span>
            <strong className="inline-icon-label" style={{ gap: 4 }}>
              <span>{earnedGems}</span>
              <CyberIcon name="gem" size={14} />
            </strong>
          </div>
        </div>
      </div>

      <div className="card">
        <div className="row-between">
          <div className="card-title">{t("friendsListTitle")}</div>
          <span className="tag">{friends.length}</span>
        </div>
        {friends.length === 0 ? (
          <div className="card-sub" style={{ marginTop: 8 }}>
            {t("friendsListEmpty")}
          </div>
        ) : (
          <div className="leaderboard-list" style={{ marginTop: 6 }}>
            {friends.map((f, idx) => (
              <div key={f.id} className="row-between lb-row">
                <span className="inline-icon-label" style={{ gap: 6 }}>
                  <span className="card-sub">#{idx + 1}</span>
                  <span>{f.nickname}</span>
                </span>
                <strong className="inline-icon-label" style={{ gap: 4 }}>
                  <CyberIcon name="trophy" size={12} />
                  <span>{f.mmr} MMR</span>
                </strong>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
