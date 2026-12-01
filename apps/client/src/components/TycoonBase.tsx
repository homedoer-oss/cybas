import { Suspense, lazy, useEffect, useRef, useState } from "react";
import { CyberIcon } from "./CyberIcon";
import {
  MAX_STORAGE_LEVEL,
  ModuleId,
  OVERDRIVE_GEM_COST,
  SEASON_CONVERSION_RATIO,
  add,
  bn,
  floorWhole,
  formatBigNum,
  fromString,
  getActiveSeasonInfo,
  getStorageUpgradeCost,
  gte,
  minBn,
  mul,
  toApproxNumber,
} from "@cyber-bastion/shared";
import {
  HydratedPlayerState,
  activateOverdrive,
  collectCredits,
  equipInventoryItem,
  salvageInventoryItem,
  tapReactor,
  upgradeModule,
  upgradeStorage,
} from "../api";
import { useI18n } from "../i18n";
import { playCollectSfx, playUpgradeSfx } from "../sound";
import { hapticImpact, hapticNotify, hapticSelect } from "../tma";
import { BaseInventory } from "./BaseInventory";
import { BuyMult, PlanetBaseMap } from "./PlanetBaseMap";

const Module3DModal = lazy(() =>
  import("./Module3DModal").then((m) => ({ default: m.Module3DModal }))
);

interface TycoonBaseProps {
  token: string;
  state: HydratedPlayerState;
  focusRequest?: { subTab: "map" | "inventory"; moduleId?: ModuleId; key: number } | null;
  onStateChange: (next: HydratedPlayerState) => void;
  onOpenSeason?: () => void;
  onError: (msg: string) => void;
}

export function TycoonBase({
  token,
  state,
  focusRequest,
  onStateChange,
  onOpenSeason,
  onError,
}: TycoonBaseProps) {
  const { t, formatCountdown } = useI18n();
  const [busy, setBusy] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [buyMult, setBuyMult] = useState<BuyMult>(1);
  const [inspectModuleId, setInspectModuleId] = useState<ModuleId | null>(null);
  const [selectedModuleId, setSelectedModuleId] = useState<ModuleId>("energy_core");
  const [baseSubTab, setBaseSubTab] = useState<"map" | "inventory">("map");

  useEffect(() => {
    if (!focusRequest) return;
    setBaseSubTab(focusRequest.subTab);
    if (focusRequest.moduleId) {
      setSelectedModuleId(focusRequest.moduleId);
    }
  }, [focusRequest]);
  const [collectPulseKey, setCollectPulseKey] = useState(0);
  const [lastCollectedLabel, setLastCollectedLabel] = useState<string | null>(null);
  const [tapFloats, setTapFloats] = useState<Array<{ id: number; text: string; x: number }>>([]);

  const pendingTapsRef = useRef(0);
  const flushTimerRef = useRef<number | null>(null);
  const floatIdRef = useRef(1);

  useEffect(() => {
    setElapsedSec(0);
    const id = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [state.tycoon.lastCollectedAt, state.tycoon.ratePerSecStr]);

  useEffect(() => {
    return () => {
      if (flushTimerRef.current !== null) {
        window.clearTimeout(flushTimerRef.current);
      }
    };
  }, []);

  const basePending = fromString(state.tycoon.pendingStr);
  const rate = fromString(state.tycoon.ratePerSecStr);
  const storageCap = fromString(state.tycoon.storageCapStr);
  const livePending = minBn(
    add(basePending, floorWhole(mul(rate, elapsedSec))),
    storageCap
  );
  const availableCredits = add(fromString(state.tycoon.creditsStr), livePending);

  const capNum = toApproxNumber(storageCap);
  const fillPct =
    capNum > 0 ? Math.min(100, Math.round((toApproxNumber(livePending) / capNum) * 100)) : 0;

  const perTapAmount = gte(mul(rate, 0.5), bn(5)) ? floorWhole(mul(rate, 0.5)) : bn(5);

  async function flushTaps() {
    const taps = pendingTapsRef.current;
    if (taps <= 0) return;
    pendingTapsRef.current = 0;
    try {
      const res = await tapReactor(token, taps);
      onStateChange(res.state);
    } catch {
      // Ignore transient tap sync error
    }
  }

  function handleReactorTap() {
    pendingTapsRef.current = Math.min(25, pendingTapsRef.current + 1);
    hapticImpact("light");

    const id = floatIdRef.current++;
    const x = 25 + Math.round(Math.random() * 50);
    setTapFloats((prev) => [...prev.slice(-6), { id, text: `+${formatBigNum(perTapAmount)}`, x }]);
    window.setTimeout(() => {
      setTapFloats((prev) => prev.filter((f) => f.id !== id));
    }, 650);

    if (pendingTapsRef.current >= 10) {
      if (flushTimerRef.current !== null) {
        window.clearTimeout(flushTimerRef.current);
        flushTimerRef.current = null;
      }
      void flushTaps();
      return;
    }

    if (flushTimerRef.current !== null) {
      window.clearTimeout(flushTimerRef.current);
    }
    flushTimerRef.current = window.setTimeout(() => {
      flushTimerRef.current = null;
      void flushTaps();
    }, 450);
  }

  async function runAction(fn: () => Promise<{ state: HydratedPlayerState }>, isCollect = false) {
    if (busy) return;
    setBusy(true);
    try {
      const gainedLabel = isCollect ? formatBigNum(livePending) : null;
      const res = await fn();
      onStateChange(res.state);
      if (isCollect) {
        if (gainedLabel && gainedLabel !== "0") {
          setLastCollectedLabel(gainedLabel);
          setCollectPulseKey((k) => k + 1);
        }
        playCollectSfx();
        hapticImpact("medium");
      } else {
        playUpgradeSfx();
        hapticSelect();
      }
    } catch (err) {
      hapticNotify("error");
      onError(err instanceof Error ? err.message : t("actionFailed"));
    } finally {
      setBusy(false);
    }
  }

  const storageCost = getStorageUpgradeCost(state.tycoon.storageLevel);
  const canUpgradeStorage =
    state.tycoon.storageLevel < MAX_STORAGE_LEVEL && gte(availableCredits, storageCost);
  const inventoryTotal = (state.inventory ?? []).reduce((acc, item) => acc + Math.max(0, item.quantity), 0);
  const liveNowSec = state.tycoon.serverNowSec + elapsedSec;
  const seasonInfo = getActiveSeasonInfo(liveNowSec);
  const convPct = Math.round(SEASON_CONVERSION_RATIO * 100);

  return (
    <section className="tab-content base-single-screen">
      <button
        type="button"
        className="base-season-bar"
        onClick={() => {
          hapticSelect();
          onOpenSeason?.();
        }}
      >
        <span className="base-season-left">
          <strong className="inline-icon-label">
            <CyberIcon name="top" size={14} />
            {t("baseSeasonLabel", { num: seasonInfo.seasonNumber })}
          </strong>
          <span className="base-season-meta">{convPct}% → CBB</span>
        </span>
        <span className="tag base-season-timer">
          <CyberIcon name="timer" size={13} />
          {formatCountdown(seasonInfo.remainingSec, "season")}
        </span>
      </button>

      <div className="base-subtabs">
        <button
          type="button"
          className={`base-subtab ${baseSubTab === "map" ? "active" : ""}`}
          onClick={() => {
            setBaseSubTab("map");
            hapticSelect();
          }}
        >
          <CyberIcon name="map" size={15} />
          <span>{t("baseSubtabMap")}</span>
        </button>
        <button
          type="button"
          className={`base-subtab ${baseSubTab === "inventory" ? "active" : ""}`}
          onClick={() => {
            setBaseSubTab("inventory");
            hapticSelect();
          }}
        >
          <CyberIcon name="storage" size={15} />
          <span>{t("baseSubtabInventory", { count: inventoryTotal })}</span>
        </button>
      </div>

      {baseSubTab === "inventory" ? (
        <BaseInventory
          state={state}
          busy={busy}
          onEquipItem={(itemId, unitId) =>
            void runAction(() => equipInventoryItem(token, itemId, unitId))
          }
          onSalvageItem={(itemId) =>
            void runAction(() => salvageInventoryItem(token, itemId))
          }
        />
      ) : (
        <>
          <PlanetBaseMap
            state={state}
            availableCredits={availableCredits}
            livePending={livePending}
            selectedModuleId={selectedModuleId}
            buyMult={buyMult}
            collectPulseKey={collectPulseKey}
            lastCollectedLabel={lastCollectedLabel}
            busy={busy}
            onSelectModule={(id) => {
              setSelectedModuleId(id);
              hapticSelect();
            }}
            onChangeBuyMult={(m) => {
              setBuyMult(m);
              hapticSelect();
            }}
            onOpenModule3D={(id) => {
              setSelectedModuleId(id);
              setInspectModuleId(id);
              hapticSelect();
            }}
            onUpgradeModule={(id, action, count) =>
              runAction(() => upgradeModule(token, id, action, count))
            }
            onCollect={() => runAction(() => collectCredits(token), true)}
          />

          <div className="card storage-card compact-card">
            <div className="row-between">
              <div className="min-w-0">
                <div className="card-title">
                  {t("baseStorageTitle", { hours: state.tycoon.storageHours })} •{" "}
                  <span className="storage-nums">
                    {formatBigNum(livePending)} / {formatBigNum(storageCap)}
                  </span>
                </div>
              </div>
              <button
                className="btn btn-primary btn-sm nowrap"
                disabled={busy}
                onClick={() => runAction(() => collectCredits(token), true)}
              >
                {t("baseCollect")}
              </button>
            </div>
            <div className="progress-track" style={{ margin: "6px 0" }}>
              <div className="progress-fill" style={{ width: `${fillPct}%` }} />
            </div>
            <div className="storage-actions-row">
              {state.tycoon.storageLevel < MAX_STORAGE_LEVEL && (
                <button
                  className="btn btn-ghost btn-xs-pad nowrap"
                  disabled={busy || !canUpgradeStorage}
                  onClick={() => runAction(() => upgradeStorage(token))}
                  title={t("baseExpandStorageTitle")}
                >
                  {t("baseExpandStorageBtn", { cost: formatBigNum(storageCost) })}
                </button>
              )}
              <button
                className="btn btn-accent btn-xs-pad nowrap"
                disabled={busy || state.user.hardGems < OVERDRIVE_GEM_COST}
                onClick={() => runAction(() => activateOverdrive(token))}
                title={t("baseOverdriveTitle")}
              >
                <CyberIcon name="energy" size={14} />
                <span>Overdrive x2 • {OVERDRIVE_GEM_COST}</span>
                <CyberIcon name="gem" size={13} />
              </button>
            </div>
          </div>

          <button type="button" className="reactor-tap-btn compact-tap-btn" onClick={handleReactorTap}>
            <span className="inline-icon-label">
              <CyberIcon name="reactor" size={16} />
              {t("baseReactorPulse")}
            </span>
            <strong>{t("basePerTap", { amount: formatBigNum(perTapAmount) })}</strong>
            {tapFloats.map((f) => (
              <span key={f.id} className="tap-float" style={{ left: `${f.x}%` }}>
                {f.text}
              </span>
            ))}
          </button>
        </>
      )}

      {inspectModuleId &&
        (() => {
          const inspected = state.tycoon.modules.find((m) => m.id === inspectModuleId) ?? {
            id: inspectModuleId,
            level: 0,
            stars: 1,
            unlocked: false,
          };
          return (
            <Suspense
              fallback={
                <div className="modal-backdrop">
                  <div className="card modal-card">{t("loading3dViewer")}</div>
                </div>
              }
            >
              <Module3DModal
                token={token}
                moduleState={inspected}
                allModules={state.tycoon.modules}
                playerCores={state.user.cores}
                availableCredits={availableCredits}
                onStateChange={onStateChange}
                onError={onError}
                onUpgradeModule={(action) => {
                  void runAction(() => upgradeModule(token, inspected.id, action, 1));
                }}
                onClose={() => setInspectModuleId(null)}
              />
            </Suspense>
          );
        })()}
    </section>
  );
}
