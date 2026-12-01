import { useEffect, useState } from "react";
import {
  ModuleId,
  TutorialStepDef,
  add,
  floorWhole,
  formatBigNum,
  fromString,
  minBn,
  mul,
  toApproxNumber,
  toString,
} from "@cyber-bastion/shared";
import {
  HydratedPlayerState,
  authenticateTelegram,
  collectCredits,
  fetchClans,
  fetchDailyCheckin,
  fetchPlayerState,
  fetchQuests,
} from "./api";
import { ClanQuestsTab } from "./components/ClanQuestsTab";
import { FriendsTab } from "./components/FriendsTab";
import { MissionsTab } from "./components/MissionsTab";
import { SettingsModal } from "./components/SettingsModal";
import { SquadArena } from "./components/SquadArena";
import { ShopLeaderboardTab } from "./components/ShopLeaderboardTab";
import { TopHud } from "./components/TopHud";
import { CyberIcon } from "./components/CyberIcon";
import { GameLoader } from "./components/GameLoader";
import { TutorialBanner } from "./components/TutorialBanner";
import { TutorialGuideModal } from "./components/TutorialGuideModal";
import { TycoonBase } from "./components/TycoonBase";
import { WalletModal } from "./components/WalletModal";
import { useI18n } from "./i18n";
import { playCollectSfx } from "./sound";
import { ThemeId, applyTheme, getSavedTheme } from "./themes";
import { getInitData, getStartParam, hapticImpact, initTma } from "./tma";

type TabKey = "base" | "arena" | "missions" | "clan" | "friends" | "shop";

export function App() {
  const { t } = useI18n();
  const [token, setToken] = useState<string | null>(null);
  const [state, setState] = useState<HydratedPlayerState | null>(null);
  const [tab, setTab] = useState<TabKey>("base");
  const [duelCodeFromLink, setDuelCodeFromLink] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [liveTickSec, setLiveTickSec] = useState(0);
  const [showWelcome, setShowWelcome] = useState(false);
  const [readyQuestsCount, setReadyQuestsCount] = useState(0);
  const [readyClanQuestsCount, setReadyClanQuestsCount] = useState(0);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [walletOpen, setWalletOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [baseFocusRequest, setBaseFocusRequest] = useState<{
    subTab: "map" | "inventory";
    moduleId?: ModuleId;
    key: number;
  } | null>(null);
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
      const shouldShowWelcome =
        auth.state.tycoon.offlineElapsedSec >= 60 &&
        fromString(auth.state.tycoon.pendingStr).m > 0;
      setShowWelcome(shouldShowWelcome);
      if (auth.startParam?.startsWith("duel_")) {
        setDuelCodeFromLink(auth.startParam.slice(5));
        setTab("arena");
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t("authFailed"));
    }
  }

  async function refreshState() {
    if (!token) return;
    try {
      const res = await fetchPlayerState(token);
      setState(res.state);
    } catch {
      // Ignore transient refresh errors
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
    if (!errorMsg || !token || !state) return;
    const id = window.setTimeout(() => setErrorMsg(null), 3500);
    return () => window.clearTimeout(id);
  }, [errorMsg, token, state]);

  useEffect(() => {
    if (!token) return;
    Promise.all([fetchQuests(token), fetchDailyCheckin(token), fetchClans(token)])
      .then(([qRes, dRes, cRes]) => {
        const questsReady = qRes.quests.filter((q) => !q.claimed && q.progress >= q.target).length;
        const dailyReady = dRes.daily.canClaim ? 1 : 0;
        setReadyQuestsCount(questsReady + dailyReady);
        const clanReady = cRes.myClan
          ? (cRes.clanQuests ?? []).filter((q) => !q.claimed && q.progress >= q.target).length
          : 0;
        setReadyClanQuestsCount(clanReady);
      })
      .catch(() => {});
  }, [token, state?.tycoon.lastCollectedAt, state?.user.cores, state?.user.hardGems, state?.user.clanId, tab]);

  if (!token || !state) {
    return (
      <GameLoader
        errorMsg={errorMsg}
        onRetry={() => {
          setErrorMsg(null);
          void login();
        }}
      />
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
          onRefreshState={refreshState}
          onError={setErrorMsg}
          onClose={() => setWalletOpen(false)}
        />
      )}

      {settingsOpen && (
        <SettingsModal
          token={token}
          currentNickname={state.user.nickname}
          notifyOffline={state.user.notifyOffline ?? true}
          theme={theme}
          onSelectTheme={(id) => {
            applyTheme(id);
            setTheme(id);
          }}
          onStateChange={setState}
          onOpenGuide={() => setGuideOpen(true)}
          onError={setErrorMsg}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {guideOpen && (
        <TutorialGuideModal
          token={token}
          tutorial={state.tutorial}
          onStateChange={setState}
          onNavigateStep={(step: TutorialStepDef) => {
            setTab(step.targetTab);
            if (step.targetTab === "base") {
              setBaseFocusRequest({
                subTab: step.targetSubTab ?? "map",
                moduleId: step.focusModuleId,
                key: Date.now(),
              });
            }
          }}
          onError={setErrorMsg}
          onClose={() => setGuideOpen(false)}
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
                    setShowWelcome(false);
                  }
                }}
              >
                {t("collectCredits")}
              </button>
              <button className="btn btn-ghost" onClick={() => setShowWelcome(false)}>
                {t("later")}
              </button>
            </div>
          </div>
        </div>
      )}

      {state.tutorial && (
        <TutorialBanner
          token={token}
          tutorial={state.tutorial}
          onStateChange={setState}
          onNavigateStep={(step: TutorialStepDef) => {
            setTab(step.targetTab);
            if (step.targetTab === "base") {
              setBaseFocusRequest({
                subTab: step.targetSubTab ?? "map",
                moduleId: step.focusModuleId,
                key: Date.now(),
              });
            }
          }}
          onOpenGuide={() => setGuideOpen(true)}
          onError={setErrorMsg}
        />
      )}

      <div className="app-body">
        {tab === "base" && (
          <TycoonBase
            token={token}
            state={state}
            focusRequest={baseFocusRequest}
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
            onRefreshState={refreshState}
            onError={setErrorMsg}
          />
        )}
        {tab === "missions" && (
          <MissionsTab
            token={token}
            onStateChange={setState}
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
        {tab === "friends" && (
          <FriendsTab
            token={token}
            state={state}
            onError={setErrorMsg}
          />
        )}
        {tab === "shop" && (
          <ShopLeaderboardTab
            token={token}
            state={state}
            onStateChange={setState}
            onRefreshState={refreshState}
            onError={setErrorMsg}
          />
        )}
      </div>

      <nav className="bottom-nav">
        <button className={tab === "base" ? "active" : ""} onClick={() => setTab("base")}>
          <CyberIcon name="base" size={18} />
          <span>{t("navBase")}</span>
          {storageNearlyFull && tab !== "base" && <span className="nav-dot" />}
        </button>
        <button className={tab === "arena" ? "active" : ""} onClick={() => setTab("arena")}>
          <CyberIcon name="arena" size={18} />
          <span>{t("navArena")}</span>
        </button>
        <button className={tab === "missions" ? "active" : ""} onClick={() => setTab("missions")}>
          <CyberIcon name="missions" size={18} />
          <span>{t("navMissions")}</span>
          {readyQuestsCount > 0 && <span className="nav-badge">{readyQuestsCount}</span>}
        </button>
        <button className={tab === "clan" ? "active" : ""} onClick={() => setTab("clan")}>
          <CyberIcon name="clan" size={18} />
          <span>{t("navClan")}</span>
          {readyClanQuestsCount > 0 && <span className="nav-badge">{readyClanQuestsCount}</span>}
        </button>
        <button className={tab === "friends" ? "active" : ""} onClick={() => setTab("friends")}>
          <CyberIcon name="friends" size={18} />
          <span>{t("navFriends")}</span>
        </button>
        <button className={tab === "shop" ? "active" : ""} onClick={() => setTab("shop")}>
          <CyberIcon name="top" size={18} />
          <span>{t("navTop")}</span>
        </button>
      </nav>
      <div className="phone-safe-bottom" aria-hidden="true" />
    </main>
  );
}
