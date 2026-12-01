import { useEffect, useState } from "react";
import {
  CBB_SHOP_ITEMS,
  COMPETITION_POINTS,
  CbbUpgradeId,
  CompetitionPeriod,
  STAR_SHOP_PRODUCTS,
  getCbbItemCost,
} from "@cyber-bastion/shared";
import {
  CompetitionOverview,
  HydratedPlayerState,
  LeaderboardEntry,
  SeasonOverview,
  buyCbbItem,
  claimCompetition,
  createStarInvoice,
  fetchCompetition,
  fetchLeaderboard,
  fetchSeasonOverview,
} from "../api";
import { useI18n } from "../i18n";
import { playCollectSfx, playUpgradeSfx } from "../sound";
import { hapticNotify, hapticSelect, openTelegramInvoice } from "../tma";
import { CyberIcon, RankBadge } from "./CyberIcon";

interface ShopLeaderboardTabProps {
  token: string;
  state: HydratedPlayerState;
  onStateChange: (next: HydratedPlayerState) => void;
  onRefreshState: () => Promise<void>;
  onError: (msg: string) => void;
}

type BoardMode = CompetitionPeriod | "mmr";

export function ShopLeaderboardTab({
  token,
  state,
  onStateChange,
  onRefreshState,
  onError,
}: ShopLeaderboardTabProps) {
  const { lang, t, starProductTitle, starProductDesc, cbbItemTitle, cbbItemDesc, formatCountdown } =
    useI18n();
  const [boardMode, setBoardMode] = useState<BoardMode>("daily");
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [competition, setCompetition] = useState<CompetitionOverview | null>(null);
  const [season, setSeason] = useState<SeasonOverview | null>(null);
  const [loadingBoard, setLoadingBoard] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const [buyingCbbId, setBuyingCbbId] = useState<CbbUpgradeId | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let active = true;
    fetchSeasonOverview(token)
      .then((res) => {
        if (active) setSeason(res.season);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [token, state.user.cbbBalance, state.user.completedSeasons]);

  useEffect(() => {
    let active = true;
    setLoadingBoard(true);
    if (boardMode === "mmr") {
      fetchLeaderboard(token)
        .then((res) => {
          if (active) setEntries(res.entries);
        })
        .catch(() => {})
        .finally(() => {
          if (active) setLoadingBoard(false);
        });
    } else {
      fetchCompetition(token, boardMode)
        .then((res) => {
          if (active) {
            setCompetition(res.competition);
            setTick(0);
          }
        })
        .catch(() => {})
        .finally(() => {
          if (active) setLoadingBoard(false);
        });
    }
    return () => {
      active = false;
    };
  }, [token, boardMode]);

  useEffect(() => {
    if (boardMode === "mmr" || !competition) return;
    const id = window.setInterval(() => setTick((t) => t + 1), 1000);
    return () => window.clearInterval(id);
  }, [boardMode, competition?.periodKey]);

  async function handleClaimReward(period: CompetitionPeriod) {
    if (claiming) return;
    setClaiming(true);
    try {
      const res = await claimCompetition(token, period);
      setCompetition(res.competition);
      onStateChange(res.state);
      playCollectSfx();
      hapticNotify("success");
    } catch (err) {
      onError(err instanceof Error ? err.message : t("topErrClaim"));
      hapticNotify("error");
    } finally {
      setClaiming(false);
    }
  }

  async function handleBuyCbb(itemId: CbbUpgradeId) {
    if (buyingCbbId) return;
    setBuyingCbbId(itemId);
    try {
      const res = await buyCbbItem(token, itemId);
      setSeason(res.season);
      onStateChange(res.state);
      playUpgradeSfx();
      hapticNotify("success");
    } catch (err) {
      const msg = err instanceof Error ? err.message : t("topErrBuyUnavailable");
      if (msg === "CBB_SHOP_LOCKED") {
        onError(t("topErrCbbLocked"));
      } else if (msg === "NOT_ENOUGH_CBB") {
        onError(t("walletErrNotEnoughCbb"));
      } else if (msg === "MAX_LEVEL_REACHED") {
        onError(t("topErrMaxLevel"));
      } else {
        onError(msg);
      }
      hapticNotify("error");
    } finally {
      setBuyingCbbId(null);
    }
  }

  const timeLeftSec =
    competition && boardMode !== "mmr"
      ? Math.max(0, competition.endsAtSec - (competition.serverNowSec + tick))
      : 0;
  const seasonLeftSec = season
    ? Math.max(0, season.endsAtSec - (season.serverNowSec + tick))
    : 0;

  return (
    <section className="tab-content">
      <div className="card">
        <div className="row-between" style={{ marginBottom: 8 }}>
          <div>
            <div className="card-title">{t("topTitle")}</div>
            <div className="card-sub">
              {boardMode === "daily" && t("topDailySub")}
              {boardMode === "weekly" && t("topWeeklySub")}
              {boardMode === "mmr" && t("topMmrSub")}
            </div>
          </div>
          {boardMode !== "mmr" && competition && (
            <span className="tag">
              <CyberIcon name="timer" size={13} />
              {formatCountdown(timeLeftSec, "comp")}
            </span>
          )}
        </div>

        <div className="comp-tabs" role="tablist" aria-label={t("topModeAria")}>
          <button
            type="button"
            role="tab"
            aria-selected={boardMode === "daily"}
            className={`comp-tab ${boardMode === "daily" ? "active" : ""}`}
            onClick={() => {
              setBoardMode("daily");
              hapticSelect();
            }}
          >
            <CyberIcon name="flame" size={14} />
            <span>{t("topTabDaily")}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={boardMode === "weekly"}
            className={`comp-tab ${boardMode === "weekly" ? "active" : ""}`}
            onClick={() => {
              setBoardMode("weekly");
              hapticSelect();
            }}
          >
            <CyberIcon name="top" size={14} />
            <span>{t("topTabWeekly")}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={boardMode === "mmr"}
            className={`comp-tab ${boardMode === "mmr" ? "active" : ""}`}
            onClick={() => {
              setBoardMode("mmr");
              hapticSelect();
            }}
          >
            <CyberIcon name="arena" size={14} />
            <span>{t("topTabMmr")}</span>
          </button>
        </div>

        {boardMode !== "mmr" ? (
          <>
            {competition?.previousReward && (
              <div className="comp-reward-banner">
                <div>
                  <div className="module-name inline-icon-label">
                    <span>{boardMode === "daily" ? t("topYesterdayResult") : t("topLastWeekResult")}:</span>
                    <RankBadge rank={competition.previousReward.rank} />
                  </div>
                  <div className="card-sub inline-icon-label" style={{ gap: 6 }}>
                    <span>{t("topRewardLabel")}</span>
                    <span className="inline-icon-label" style={{ gap: 2 }}>
                      +{competition.previousReward.cores}
                      <CyberIcon name="core" size={12} />
                    </span>
                    <span className="inline-icon-label" style={{ gap: 2 }}>
                      +{competition.previousReward.gems}
                      <CyberIcon name="gem" size={12} />
                    </span>
                    {competition.previousReward.energy > 0 && (
                      <span className="inline-icon-label" style={{ gap: 2 }}>
                        +{competition.previousReward.energy}
                        <CyberIcon name="energy" size={12} />
                      </span>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  className={`btn btn-sm ${
                    competition.previousReward.claimed ? "btn-ghost" : "btn-primary"
                  }`}
                  disabled={claiming || competition.previousReward.claimed}
                  onClick={() => void handleClaimReward(boardMode)}
                >
                  {competition.previousReward.claimed ? (
                    <>
                      <CyberIcon name="check" size={12} />
                      <span>{t("clanClaimed")}</span>
                    </>
                  ) : claiming ? (
                    "..."
                  ) : (
                    t("clanClaim")
                  )}
                </button>
              </div>
            )}

            <div className="card-sub" style={{ marginTop: 8 }}>
              {t("topPointsInfo", {
                win: COMPETITION_POINTS.pvpWin,
                match: COMPETITION_POINTS.pvpMatch,
                upgrade: COMPETITION_POINTS.upgrade,
                collect: COMPETITION_POINTS.collect,
              })}
            </div>

            {competition && (
              <>
                <div className="comp-tiers">
                  {competition.tiers.slice(0, 4).map((tier) => (
                    <div key={`${tier.minRank}-${tier.maxRank}`} className="comp-tier-pill">
                      <strong>
                        {tier.minRank <= 3 ? (
                          <RankBadge rank={tier.minRank} />
                        ) : (
                          t("topTierTop", { max: tier.maxRank })
                        )}
                      </strong>
                      <span>
                        <span className="inline-icon-label" style={{ gap: 2 }}>
                          {tier.cores}
                          <CyberIcon name="core" size={11} />
                        </span>
                        <span className="inline-icon-label" style={{ gap: 2 }}>
                          {tier.gems}
                          <CyberIcon name="gem" size={11} />
                        </span>
                        {tier.energy > 0 && (
                          <span className="inline-icon-label" style={{ gap: 2 }}>
                            {tier.energy}
                            <CyberIcon name="energy" size={11} />
                          </span>
                        )}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="comp-my-bar row-between">
                  <span className="inline-icon-label">
                    <span>{t("topYourRank")}</span>
                    <strong>{competition.myRank ? <RankBadge rank={competition.myRank} /> : "—"}</strong>
                  </span>
                  <span className="inline-icon-label">
                    <strong>{competition.myScore}</strong> {t("topPts")}
                    {competition.myWins > 0 && (
                      <span className="inline-icon-label" style={{ gap: 2 }}>
                        • {competition.myWins}
                        <CyberIcon name="arena" size={12} />
                      </span>
                    )}
                  </span>
                </div>
              </>
            )}

            {loadingBoard && !competition ? (
              <div className="card-sub" style={{ marginTop: 8 }}>
                {t("topLoadingTourney")}
              </div>
            ) : competition && competition.entries.length > 0 ? (
              <div className="leaderboard-list" style={{ marginTop: 6 }}>
                {competition.entries.slice(0, 20).map((e) => (
                  <div
                    key={e.userId}
                    className={`row-between lb-row ${e.isMe ? "lb-me" : ""}`}
                  >
                    <span>
                      <RankBadge rank={e.rank} />
                      <span>{e.nickname}</span>
                      {e.wins > 0 && (
                        <span className="card-sub inline-icon-label" style={{ gap: 2 }}>
                          ({e.wins}
                          <CyberIcon name="arena" size={11} />)
                        </span>
                      )}
                    </span>
                    <strong>
                      {e.score} {t("topPts")}
                    </strong>
                  </div>
                ))}
              </div>
            ) : (
              <div className="card-sub" style={{ marginTop: 10 }}>
                {t("topEmptyTourney")}
              </div>
            )}
          </>
        ) : loadingBoard && entries.length === 0 ? (
          <div className="card-sub" style={{ marginTop: 8 }}>
            {t("topLoadingRanking")}
          </div>
        ) : (
          <div className="leaderboard-list" style={{ marginTop: 6 }}>
            {entries.slice(0, 20).map((e, idx) => (
              <div
                key={e.id}
                className={`row-between lb-row ${e.id === state.user.id ? "lb-me" : ""}`}
              >
                <span>
                  <RankBadge rank={idx + 1} />
                  <span>{e.nickname}</span>
                </span>
                <strong>{e.mmr} MMR</strong>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="card">
        <div className="card-title inline-icon-label">
          <span>{t("topStarsShopTitle")}</span>
          <CyberIcon name="star" size={14} />
        </div>
        <div className="modules-list" style={{ marginTop: 8 }}>
          {STAR_SHOP_PRODUCTS.map((p) => (
            <div key={p.id} className="row-between shop-row">
              <div>
                <div className="module-name">{starProductTitle(p.id, p.titleEn)}</div>
                <div className="card-sub">{starProductDesc(p.id, p.descriptionUk)}</div>
              </div>
              <button
                className="btn btn-accent btn-sm"
                onClick={async () => {
                  try {
                    const res = await createStarInvoice(token, p.id, lang);
                    openTelegramInvoice(res.invoiceUrl, (status) => {
                      if (status === "paid") void onRefreshState();
                    });
                  } catch (err) {
                    onError(err instanceof Error ? err.message : t("topShopUnavailable"));
                  }
                }}
              >
                {p.starsAmount} <CyberIcon name="star" size={13} />
              </button>
            </div>
          ))}
        </div>
      </div>

      {season && (
        <div className="card">
          <div className="row-between">
            <div>
              <div className="card-title">
                {t("topSeasonTitle", {
                  num: season.seasonNumber,
                  weeks: season.durationWeeks,
                })}
              </div>
              <div className="card-sub">
                {t("topSeasonDesc", {
                  conv: Math.round(season.conversionRatio * 100),
                  burn: Math.round((1 - season.conversionRatio) * 100),
                })}
              </div>
            </div>
            <span className="tag">
              <CyberIcon name="timer" size={13} />
              {formatCountdown(seasonLeftSec, "comp")}
            </span>
          </div>

          <div className="comp-my-bar row-between">
            <span className="inline-icon-label">
              {t("topBalance")} <strong>{season.cbbBalance} CBB</strong>
              <CyberIcon name="cbb" size={14} />
            </span>
            <span>
              {t("topSeasonEstimate")}{" "}
              <strong>+{season.estimatedConversion.convertedCbb} CBB</strong>
            </span>
          </div>

          <div className="comp-tiers">
            <div className="comp-tier-pill">
              <strong>{t("topAfterSeason1")}</strong>
              <span className="inline-icon-label">
                <CyberIcon name={season.cbbShopUnlocked ? "unlock" : "lock"} size={13} />
                {t("topCbbShop")}
              </span>
            </div>
            <div className="comp-tier-pill">
              <strong>{t("topAfterSeason3")}</strong>
              <span className="inline-icon-label">
                <CyberIcon name={season.tonWithdrawUnlocked ? "unlock" : "lock"} size={13} />
                {season.tonWithdrawUnlocked
                  ? t("topTonWithdraw")
                  : `TON (${season.completedSeasons}/3)`}
              </span>
            </div>
          </div>

          <div style={{ marginTop: 10 }}>
            <div className="row-between" style={{ marginBottom: 6 }}>
              <span className="module-name">{t("topCbbUpgradesTitle")}</span>
              <span className="card-sub">
                {season.cbbShopUnlocked ? t("topPersistsSeasons") : t("topUnlocksAfterS1")}
              </span>
            </div>
            <div className="modules-list">
              {CBB_SHOP_ITEMS.map((item) => {
                const lvl = season.cbbUpgrades[item.id] ?? 0;
                const maxed = item.permanent && lvl >= item.maxLevel;
                const cost = getCbbItemCost(item.id, lvl);
                return (
                  <div key={item.id} className="row-between shop-row">
                    <div>
                      <div className="module-name">
                        {cbbItemTitle(item.id)}{" "}
                        {item.permanent && (
                          <span className="tag">
                            Lv.{lvl}/{item.maxLevel}
                          </span>
                        )}
                      </div>
                      <div className="card-sub">{cbbItemDesc(item.id)}</div>
                    </div>
                    <button
                      type="button"
                      className={`btn btn-sm ${
                        season.cbbShopUnlocked && !maxed ? "btn-primary" : "btn-ghost"
                      }`}
                      disabled={
                        !season.cbbShopUnlocked ||
                        maxed ||
                        buyingCbbId === item.id ||
                        season.cbbBalance < cost
                      }
                      onClick={() => void handleBuyCbb(item.id)}
                    >
                      {!season.cbbShopUnlocked ? (
                        <>
                          <CyberIcon name="lock" size={12} />
                          <span>{t("topLockedS2")}</span>
                        </>
                      ) : maxed ? (
                        "MAX"
                      ) : buyingCbbId === item.id ? (
                        "..."
                      ) : (
                        `${cost} CBB`
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
