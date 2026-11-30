import { useEffect, useState } from "react";
import {
  MIN_TON_WITHDRAW_CBB,
  STAR_SHOP_PRODUCTS,
  TON_WITHDRAW_MIN_COMPLETED_SEASONS,
  formatBigNum,
  fromString,
} from "@cyber-bastion/shared";
import {
  HydratedPlayerState,
  SeasonOverview,
  createStarInvoice,
  fetchSeasonOverview,
  withdrawCbbToTon,
} from "../api";
import { useI18n } from "../i18n";
import { CyberIcon } from "./CyberIcon";
import { hapticImpact, hapticNotify, hapticSelect, openTelegramInvoice } from "../tma";

interface WalletModalProps {
  token: string;
  state: HydratedPlayerState;
  liveCreditsStr: string;
  walletAddress: string | null;
  onWalletChange: (addr: string | null) => void;
  onStateChange: (next: HydratedPlayerState) => void;
  onRefreshState: () => Promise<void>;
  onError: (msg: string) => void;
  onClose: () => void;
}

function shortAddr(addr: string): string {
  if (addr.length <= 14) return addr;
  return `${addr.slice(0, 6)}…${addr.slice(-6)}`;
}

export function WalletModal({
  token,
  state,
  liveCreditsStr,
  walletAddress,
  onWalletChange,
  onStateChange,
  onRefreshState,
  onError,
  onClose,
}: WalletModalProps) {
  const { t, starProductTitle, starProductDesc } = useI18n();
  const [customAddr, setCustomAddr] = useState("");
  const [busyProduct, setBusyProduct] = useState<string | null>(null);
  const [season, setSeason] = useState<SeasonOverview | null>(null);
  const [withdrawAmount, setWithdrawAmount] = useState(String(MIN_TON_WITHDRAW_CBB));
  const [withdrawing, setWithdrawing] = useState(false);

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
  }, [token]);

  const completedSeasons = season?.completedSeasons ?? state.user.completedSeasons;
  const cbbBalance = season?.cbbBalance ?? state.user.cbbBalance;
  const tonUnlocked = completedSeasons >= TON_WITHDRAW_MIN_COMPLETED_SEASONS;

  function connectDemoWallet() {
    const demo = "UQD_CyberBastion_TON_Demo_7x9K8mN2pQrStUvWxYz";
    onWalletChange(demo);
    hapticImpact("medium");
  }

  function connectCustomWallet() {
    const trimmed = customAddr.trim();
    if (trimmed.length < 22) {
      onError(t("walletErrInvalidTon"));
      return;
    }
    onWalletChange(trimmed);
    setCustomAddr("");
    hapticImpact("medium");
  }

  async function handleWithdraw() {
    if (!walletAddress) {
      onError(t("walletErrConnectFirst"));
      return;
    }
    const amt = Math.floor(Number(withdrawAmount));
    if (!Number.isFinite(amt) || amt < MIN_TON_WITHDRAW_CBB) {
      onError(t("walletErrMinWithdraw", { min: MIN_TON_WITHDRAW_CBB }));
      return;
    }
    setWithdrawing(true);
    try {
      const res = await withdrawCbbToTon(token, walletAddress, amt);
      setSeason(res.season);
      onStateChange(res.state);
      hapticNotify("success");
    } catch (err) {
      const msg = err instanceof Error ? err.message : t("walletErrWithdrawGeneric");
      if (msg === "TON_WITHDRAW_LOCKED") {
        onError(t("walletErrWithdrawLocked"));
      } else if (msg === "NOT_ENOUGH_CBB") {
        onError(t("walletErrNotEnoughCbb"));
      } else if (msg === "INVALID_TON_ADDRESS") {
        onError(t("walletErrInvalidTonPrefix"));
      } else {
        onError(msg);
      }
      hapticNotify("error");
    } finally {
      setWithdrawing(false);
    }
  }

  return (
    <div
      className="modal-backdrop unit3d-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={t("hudWalletTitle")}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="card unit3d-modal settings-modal">
        <div className="row-between">
          <div>
            <div className="card-title">{t("walletTitle")}</div>
            <div className="card-sub">{t("walletSubtitle")}</div>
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

        <div className="unit3d-stats">
          <div className="unit3d-stat">
            <span>{t("walletCredits")}</span>
            <strong>{formatBigNum(fromString(liveCreditsStr))}</strong>
          </div>
          <div className="unit3d-stat">
            <span>{t("walletCores")}</span>
            <strong className="inline-icon-label">
              {state.user.cores}
              <CyberIcon name="core" size={14} />
            </strong>
          </div>
          <div className="unit3d-stat">
            <span>{t("walletGems")}</span>
            <strong className="inline-icon-label">
              {state.user.hardGems}
              <CyberIcon name="gem" size={14} />
            </strong>
          </div>
          <div className="unit3d-stat">
            <span>{t("walletCbbToken")}</span>
            <strong className="inline-icon-label">
              {cbbBalance}
              <CyberIcon name="cbb" size={14} />
            </strong>
          </div>
        </div>

        <div className="unit3d-mod-section">
          <div className="row-between" style={{ marginBottom: 8 }}>
            <span className="card-title">{t("walletTonWallet")}</span>
            <span className="tag">{walletAddress ? t("walletConnected") : t("walletOffline")}</span>
          </div>

          {walletAddress ? (
            <div className="row-between">
              <span className="card-sub" title={walletAddress}>
                {shortAddr(walletAddress)}
              </span>
              <div className="row-gap">
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => {
                    void navigator.clipboard?.writeText(walletAddress);
                    hapticSelect();
                  }}
                >
                  {t("walletCopy")}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => {
                    onWalletChange(null);
                    hapticSelect();
                  }}
                >
                  {t("walletDisconnect")}
                </button>
              </div>
            </div>
          ) : (
            <div className="theme-list">
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={connectDemoWallet}
              >
                <CyberIcon name="wallet" size={15} />
                <span>{t("walletConnectDemo")}</span>
              </button>
              <div className="row-gap">
                <input
                  className="input"
                  placeholder={t("walletPastePlaceholder")}
                  value={customAddr}
                  onChange={(e) => setCustomAddr(e.target.value)}
                />
                <button
                  type="button"
                  className="btn btn-accent btn-sm nowrap"
                  onClick={connectCustomWallet}
                >
                  {t("save")}
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="unit3d-mod-section">
          <div className="row-between" style={{ marginBottom: 6 }}>
            <span className="card-title">{t("walletWithdrawTitle")}</span>
            <span className="tag">
              {tonUnlocked
                ? t("walletUnlocked")
                : t("walletLockedSeasons", {
                    done: completedSeasons,
                    req: TON_WITHDRAW_MIN_COMPLETED_SEASONS,
                  })}
            </span>
          </div>

          {!tonUnlocked ? (
            <div className="card-sub">
              {t("walletWithdrawLockedDesc", {
                done: completedSeasons,
                req: TON_WITHDRAW_MIN_COMPLETED_SEASONS,
              })}
            </div>
          ) : (
            <div className="theme-list">
              <div className="card-sub">
                {t("walletAvailable", { balance: cbbBalance, min: MIN_TON_WITHDRAW_CBB })}
              </div>
              <div className="row-gap">
                <input
                  className="input"
                  type="number"
                  min={MIN_TON_WITHDRAW_CBB}
                  value={withdrawAmount}
                  onChange={(e) => setWithdrawAmount(e.target.value)}
                  placeholder={t("walletAmountPlaceholder", { min: MIN_TON_WITHDRAW_CBB })}
                />
                <button
                  type="button"
                  className="btn btn-primary btn-sm nowrap"
                  disabled={withdrawing || !walletAddress || cbbBalance < MIN_TON_WITHDRAW_CBB}
                  onClick={() => void handleWithdraw()}
                >
                  {withdrawing ? "..." : t("walletWithdrawBtn")}
                </button>
              </div>
              {season && season.withdrawals.length > 0 && (
                <div className="card-sub" style={{ marginTop: 4 }}>
                  {t("walletLastRequest", {
                    amount: season.withdrawals[0].cbbAmount,
                    addr: shortAddr(season.withdrawals[0].tonAddress),
                    status: season.withdrawals[0].status,
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="unit3d-mod-section">
          <div className="card-title" style={{ marginBottom: 6 }}>
            {t("walletQuickTopUp")}
          </div>
          <div className="theme-list">
            {STAR_SHOP_PRODUCTS.slice(0, 3).map((p) => (
              <div key={p.id} className="row-between">
                <div className="min-w-0">
                  <div className="module-name">
                    <span className="truncate">{starProductTitle(p.id, p.titleEn)}</span>
                  </div>
                  <div className="card-sub truncate">
                    {starProductDesc(p.id, p.descriptionUk)}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-accent btn-sm nowrap"
                  disabled={busyProduct === p.id}
                  onClick={async () => {
                    setBusyProduct(p.id);
                    try {
                      const res = await createStarInvoice(token, p.id);
                      openTelegramInvoice(res.invoiceUrl, (status) => {
                        if (status === "paid") void onRefreshState();
                      });
                    } catch (err) {
                      onError(err instanceof Error ? err.message : t("walletTopUpViaBot"));
                    } finally {
                      setBusyProduct(null);
                    }
                  }}
                >
                  {p.starsAmount} ★
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
