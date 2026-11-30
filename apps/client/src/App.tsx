import { useEffect, useState } from "react";
import {
  add,
  floorWhole,
  formatBigNum,
  fromString,
  minBn,
  mul,
  toApproxNumber,
  toString,
} from "@cyber-bastion/shared";
import { HydratedPlayerState, authenticateTelegram, collectCredits, fetchQuests } from "./api";
import { ClanQuestsTab } from "./components/ClanQuestsTab";
import { SettingsModal } from "./components/SettingsModal";
import { SquadArena } from "./components/SquadArena";
import { ShopLeaderboardTab } from "./components/ShopLeaderboardTab";
import { TopHud } from "./components/TopHud";
import { CyberIcon } from "./components/CyberIcon";
import { TycoonBase } from "./components/TycoonBase";
import { WalletModal } from "./components/WalletModal";
import { useI18n } from "./i18n";
import { playCollectSfx } from "./sound";
import { ThemeId, applyTheme, getSavedTheme } from "./themes";
import { getInitData, getStartParam, hapticImpact, initTma } from "./tma";

type TabKey = "base" | "arena" | "clan" | "shop";

export function App() {
  const { t } = useI18n();
  const [token, setToken] = useState<string | null>(null);
  const [state, setState] = useState<HydratedPlayerState | null>(null);
  const [tab, setTab] = useState<TabKey>("base");
  const [duelCodeFromLink, setDuelCodeFromLink] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [liveTickSec, setLiveTickSec] = useState(0);
  const [welcomeDismissed, setWelcomeDismissed] = useState(false);
  const [readyQuestsCount, setReadyQuestsCount] = useState(0);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [walletOpen, setWalletOpen] = useState(false);
  const [walletAddress, setWalletAddress] = useState<string | null>(() => {
    try {
      return localStorage.getItem("cb_wallet_addr");
    } catch {
      return null;
    }
  });
  const [theme, setTheme] = useState<ThemeId>(() => {
    const saved = getSavedTheme();
    applyTheme(saved);
    return saved;
  });

  async function login() {
    try {
      const auth = await authenticateTelegram(getInitData(), getStartParam());
      setToken(auth.token);
      setState(auth.state);
      if (auth.startParam?.startsWith("duel_")) {
        setDuelCodeFromLink(auth.startParam.slice(5));
        setTab("arena");
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t("authFailed"));
    }
  }

  useEffect(() => {
    initTma();
    void login();
  }, []);

  useEffect(() => {
    setLiveTickSec(0);
    const id = window.setInterval(() => setLiveTickSec((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [state?.tycoon.lastCollectedAt]);

  useEffect(() => {
    if (!errorMsg) return;
    const id = window.setTimeout(() => setErrorMsg(null), 3500);
    return () => window.clearTimeout(id);
  }, [errorMsg]);

  useEffect(() => {
    if (!token) return;
    fetchQuests(token)
      .then((res) => {
        setReadyQuestsCount(
          res.quests.filter((q) => !q.claimed && q.progress >= q.target).length
        );
      })
      .catch(() => {});
  }, [token, state?.tycoon.lastCollectedAt, tab]);

  if (!token || !state) {
    return (
      <main className="app-shell loading-screen">
        <div className="loader-card">
          <h1>CYBER BASTION</h1>
          <p>{errorMsg ? t("errorPrefix", { msg: errorMsg }) : t("initializing")}</p>
        </div>
      </main>
    );
  }

  const livePending = minBn(
    add(
      fromString(state.tycoon.pendingStr),
      floorWhole(mul(fromString(state.tycoon.ratePerSecStr), liveTickSec))
    ),
    fromString(state.tycoon.storageCapStr)
  );
  const liveCreditsStr = toString(add(fromString(state.tycoon.creditsStr), livePending));
  const showWelcome =
    !welcomeDismissed &&
    state.tycoon.offlineElapsedSec >= 60 &&
    fromString(state.tycoon.pendingStr).m > 0;

  const storageCapNum = toApproxNumber(fromString(state.tycoon.storageCapStr));
  const storageNearlyFull =
    storageCapNum > 0 && toApproxNumber(livePending) / storageCapNum >= 0.85;

  return (
    <main className="app-shell">
      <div className="tg-safe-top" aria-hidden="true" />
      <TopHud
        state={state}
        liveCreditsStr={liveCreditsStr}
        walletConnected={Boolean(walletAddress)}
        onOpenWallet={() => setWalletOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
      />
      {errorMsg && <div className="toast-error">{errorMsg}</div>}

      {walletOpen && (
        <WalletModal
          token={token}
          state={state}
          liveCreditsStr={liveCreditsStr}
          walletAddress={walletAddress}
          onWalletChange={(addr) => {
            setWalletAddress(addr);
            try {
              if (addr) localStorage.setItem("cb_wallet_addr", addr);
              else localStorage.removeItem("cb_wallet_addr");
            } catch {
              // Ignore storage restriction
            }
          }}
          onStateChange={setState}
          onRefreshState={login}
          onError={setErrorMsg}
          onClose={() => setWalletOpen(false)}
        />
      )}

      {settingsOpen && (
        <SettingsModal
          token={token}
          currentNickname={state.user.nickname}
          theme={theme}
          onSelectTheme={(id) => {
            applyTheme(id);
            setTheme(id);
          }}
          onStateChange={setState}
          onError={setErrorMsg}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {showWelcome && (
        <div className="modal-backdrop">
          <div className="card modal-card">
            <h3>{t("welcomeTitle")}</h3>
            <p className="card-sub">
              {t("welcomeEarned", { minutes: Math.floor(state.tycoon.offlineElapsedSec / 60) })}
            </p>
            <div className="credits-value" style={{ margin: "10px 0" }}>
              +{formatBigNum(fromString(state.tycoon.pendingStr))}
            </div>
            <div className="row-gap" style={{ justifyContent: "center" }}>
              <button
                className="btn btn-primary"
                onClick={async () => {
                  try {
                    const res = await collectCredits(token);
                    setState(res.state);
                    playCollectSfx();
                    hapticImpact("medium");
                  } catch {
                    // Ignore transient error
                  } finally {
                    setWelcomeDismissed(true);
                  }
                }}
              >
                {t("collectCredits")}
              </button>
              <button className="btn btn-ghost" onClick={() => setWelcomeDismissed(true)}>
                {t("later")}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="app-body">
        {tab === "base" && (
          <TycoonBase
            token={token}
            state={state}
            onStateChange={setState}
            onOpenSeason={() => setTab("shop")}
            onError={setErrorMsg}
          />
        )}
        {tab === "arena" && (
          <SquadArena
            token={token}
            state={state}
            initialDuelCode={duelCodeFromLink}
            onStateChange={setState}
            onRefreshState={login}
            onError={setErrorMsg}
          />
        )}
        {tab === "clan" && (
          <ClanQuestsTab
            token={token}
            state={state}
            onStateChange={setState}
            onError={setErrorMsg}
          />
        )}
        {tab === "shop" && (
          <ShopLeaderboardTab
            token={token}
            state={state}
            onStateChange={setState}
            onRefreshState={login}
            onError={setErrorMsg}
          />
        )}
      </div>

      <nav className="bottom-nav">
        <button className={tab === "base" ? "active" : ""} onClick={() => setTab("base")}>
          <CyberIcon name="base" size={19} />
          <span>{t("navBase")}</span>
          {storageNearlyFull && tab !== "base" && <span className="nav-dot" />}
        </button>
        <button className={tab === "arena" ? "active" : ""} onClick={() => setTab("arena")}>
          <CyberIcon name="arena" size={19} />
          <span>{t("navArena")}</span>
        </button>
        <button className={tab === "clan" ? "active" : ""} onClick={() => setTab("clan")}>
          <CyberIcon name="clan" size={19} />
          <span>{t("navClan")}</span>
          {readyQuestsCount > 0 && <span className="nav-badge">{readyQuestsCount}</span>}
        </button>
        <button className={tab === "shop" ? "active" : ""} onClick={() => setTab("shop")}>
          <CyberIcon name="top" size={19} />
          <span>{t("navTop")}</span>
        </button>
      </nav>
      <div className="phone-safe-bottom" aria-hidden="true" />
    </main>
  );
}
