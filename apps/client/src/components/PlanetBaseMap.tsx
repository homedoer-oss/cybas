import { useEffect, useRef, useState } from "react";
import {
  ModuleId,
  TYCOON_MODULES,
  add,
  bn,
  canUnlockModule,
  formatBigNum,
  getModuleConfig,
  getModuleLevelUpgradeCost,
  getModuleMultiUpgradeCost,
  getModuleRatePerSec,
  getModuleStarBreakthroughCost,
  gte,
} from "@cyber-bastion/shared";
import type { HydratedPlayerState } from "../api";
import type { BigNum, ModuleState } from "@cyber-bastion/shared";
import { useI18n } from "../i18n";
import { CyberIcon, StarStrip } from "./CyberIcon";

export type BuyMult = 1 | 10 | "MAX";

function computeMaxAffordableLevels(mod: ModuleState, available: BigNum): number {
  if (!mod.unlocked) return 1;
  let count = 0;
  let total = bn(0);
  for (let i = 0; i < 50; i++) {
    const nextCost = getModuleLevelUpgradeCost({ ...mod, level: mod.level + i });
    const sum = add(total, nextCost);
    if (!gte(available, sum)) break;
    total = sum;
    count += 1;
  }
  return Math.max(1, count);
}

interface PlanetBaseMapProps {
  state: HydratedPlayerState;
  availableCredits: BigNum;
  livePending: BigNum;
  selectedModuleId: ModuleId;
  buyMult: BuyMult;
  collectPulseKey: number;
  lastCollectedLabel: string | null;
  busy: boolean;
  onSelectModule: (id: ModuleId) => void;
  onChangeBuyMult: (mult: BuyMult) => void;
  onOpenModule3D: (id: ModuleId) => void;
  onUpgradeModule: (id: ModuleId, action: "level" | "star", count: number) => void;
  onCollect: () => void;
}

const WORLD_W = 1000;
const WORLD_H = 620;
const MIN_ZOOM = 0.65;
const MAX_ZOOM = 1.45;
const DEFAULT_ZOOM = 0.85;

const PLOT_POSITIONS: Record<ModuleId, { xPct: number; yPct: number; accent: string }> = {
  energy_core: { xPct: 50, yPct: 48, accent: "#22d3ee" },
  ore_quarry: { xPct: 19, yPct: 22, accent: "#f97316" },
  alloy_smelter: { xPct: 35, yPct: 34, accent: "#f59e0b" },
  arsenal_workshop: { xPct: 81, yPct: 22, accent: "#fb7185" },
  assembly_line: { xPct: 65, yPct: 34, accent: "#34d399" },
  silicon_mine: { xPct: 19, yPct: 74, accent: "#38bdf8" },
  chip_lab: { xPct: 35, yPct: 63, accent: "#60a5fa" },
  shield_foundry: { xPct: 81, yPct: 74, accent: "#2dd4bf" },
  drone_dock: { xPct: 65, yPct: 63, accent: "#a78bfa" },
  quantum_reactor: { xPct: 50, yPct: 84, accent: "#e879f9" },
};

const CORE_LINKS: ModuleId[] = [
  "alloy_smelter",
  "assembly_line",
  "chip_lab",
  "drone_dock",
  "quantum_reactor",
];

const SUPPLY_LINKS: Array<{ from: ModuleId; to: ModuleId }> = [
  { from: "ore_quarry", to: "alloy_smelter" },
  { from: "arsenal_workshop", to: "assembly_line" },
  { from: "silicon_mine", to: "chip_lab" },
  { from: "shield_foundry", to: "drone_dock" },
];

function pt(id: ModuleId): { x: number; y: number } {
  const p = PLOT_POSITIONS[id];
  return { x: (p.xPct / 100) * WORLD_W, y: (p.yPct / 100) * WORLD_H };
}

export function PlanetBaseMap({
  state,
  availableCredits,
  livePending,
  selectedModuleId,
  buyMult,
  collectPulseKey,
  lastCollectedLabel,
  busy,
  onSelectModule,
  onChangeBuyMult,
  onOpenModule3D,
  onUpgradeModule,
  onCollect,
}: PlanetBaseMapProps) {
  const { t, moduleName } = useI18n();
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const [cam, setCam] = useState({ x: -245, y: -145, zoom: DEFAULT_ZOOM });
  const camRef = useRef(cam);
  camRef.current = cam;

  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const dragRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    moved: boolean;
    pinchDist: number | null;
    pinchZoom: number;
  }>({
    active: false,
    startX: 0,
    startY: 0,
    originX: 0,
    originY: 0,
    moved: false,
    pinchDist: null,
    pinchZoom: DEFAULT_ZOOM,
  });

  function clampCamera(x: number, y: number, zoom: number) {
    const vp = viewportRef.current;
    const vw = vp?.clientWidth || 368;
    const vh = vp?.clientHeight || 248;
    const z = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
    const scaledW = WORLD_W * z;
    const scaledH = WORLD_H * z;
    const slack = 32;
    const minX = Math.min((vw - scaledW) / 2, vw - scaledW - slack);
    const maxX = Math.max((vw - scaledW) / 2, slack);
    const minY = Math.min((vh - scaledH) / 2, vh - scaledH - slack);
    const maxY = Math.max((vh - scaledH) / 2, slack);
    return {
      x: Math.min(maxX, Math.max(minX, x)),
      y: Math.min(maxY, Math.max(minY, y)),
      zoom: z,
    };
  }

  function focusOnModule(moduleId: ModuleId, targetZoom?: number) {
    const vp = viewportRef.current;
    const vw = vp?.clientWidth || 368;
    const vh = vp?.clientHeight || 248;
    const z = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, targetZoom ?? camRef.current.zoom));
    const pos = pt(moduleId);
    setCam(clampCamera(vw / 2 - pos.x * z, vh / 2 - pos.y * z, z));
  }

  useEffect(() => {
    focusOnModule("energy_core", DEFAULT_ZOOM);
  }, []);

  function applyZoom(nextZoom: number, pivotX?: number, pivotY?: number) {
    const vp = viewportRef.current;
    const vw = vp?.clientWidth || 368;
    const vh = vp?.clientHeight || 248;
    const px = pivotX ?? vw / 2;
    const py = pivotY ?? vh / 2;
    const prev = camRef.current;
    const z = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Number(nextZoom.toFixed(2))));
    const worldX = (px - prev.x) / prev.zoom;
    const worldY = (py - prev.y) / prev.zoom;
    setCam(clampCamera(px - worldX * z, py - worldY * z, z));
  }

  const selectedCfg = TYCOON_MODULES.find((m) => m.id === selectedModuleId) ?? TYCOON_MODULES[0];
  const selectedMod = state.tycoon.modules.find((m) => m.id === selectedModuleId) ?? {
    id: selectedCfg.id,
    level: 0,
    stars: 1,
    unlocked: false,
  };
  const selectedRate = getModuleRatePerSec(selectedMod);
  const coreGate = canUnlockModule(state.tycoon.modules, selectedCfg.id);
  const lockedByCore = !selectedMod.unlocked && coreGate.currentCoreLevel < coreGate.requiredCoreLevel;
  const lockedByModule =
    !selectedMod.unlocked && !lockedByCore && !coreGate.requiredModuleBuilt && Boolean(coreGate.requiredModuleId);
  const reqModCfg = coreGate.requiredModuleId ? getModuleConfig(coreGate.requiredModuleId) : null;
  const feedsCfg = selectedCfg.feedsModuleId ? getModuleConfig(selectedCfg.feedsModuleId) : null;

  const effectiveCount = !selectedMod.unlocked
    ? 1
    : buyMult === "MAX"
    ? computeMaxAffordableLevels(selectedMod, availableCredits)
    : buyMult;
  const levelCost = selectedMod.unlocked
    ? getModuleMultiUpgradeCost(selectedMod, effectiveCount)
    : getModuleLevelUpgradeCost(selectedMod);
  const canLevel = !lockedByCore && !lockedByModule && gte(availableCredits, levelCost);
  const starReq = getModuleStarBreakthroughCost(selectedMod);
  const canStar =
    selectedMod.unlocked &&
    selectedMod.level >= starReq.requiredLevel &&
    state.user.cores >= starReq.cores &&
    gte(availableCredits, starReq.credits);

  const pendingPositive = livePending.m > 0;

  return (
    <div className="planet-card">
      <div
        ref={viewportRef}
        className="planet-viewport planet-viewport-free"
        onWheel={(e) => {
          e.preventDefault();
          const rect = viewportRef.current?.getBoundingClientRect();
          const px = rect ? e.clientX - rect.left : undefined;
          const py = rect ? e.clientY - rect.top : undefined;
          const delta = e.deltaY < 0 ? 0.12 : -0.12;
          applyZoom(camRef.current.zoom + delta, px, py);
        }}
        onPointerDown={(e) => {
          pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          if (pointersRef.current.size === 1) {
            dragRef.current = {
              active: true,
              startX: e.clientX,
              startY: e.clientY,
              originX: camRef.current.x,
              originY: camRef.current.y,
              moved: false,
              pinchDist: null,
              pinchZoom: camRef.current.zoom,
            };
          } else if (pointersRef.current.size === 2) {
            const pts = Array.from(pointersRef.current.values());
            dragRef.current.pinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
            dragRef.current.pinchZoom = camRef.current.zoom;
            dragRef.current.moved = true;
          }
        }}
        onPointerMove={(e) => {
          if (!pointersRef.current.has(e.pointerId)) return;
          pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          if (pointersRef.current.size === 2 && dragRef.current.pinchDist) {
            const pts = Array.from(pointersRef.current.values());
            const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
            const ratio = dist / Math.max(10, dragRef.current.pinchDist);
            const rect = viewportRef.current?.getBoundingClientRect();
            const midX = rect ? (pts[0].x + pts[1].x) / 2 - rect.left : undefined;
            const midY = rect ? (pts[0].y + pts[1].y) / 2 - rect.top : undefined;
            applyZoom(dragRef.current.pinchZoom * ratio, midX, midY);
            return;
          }
          if (!dragRef.current.active) return;
          const dx = e.clientX - dragRef.current.startX;
          const dy = e.clientY - dragRef.current.startY;
          if (Math.hypot(dx, dy) > 6) dragRef.current.moved = true;
          setCam(clampCamera(dragRef.current.originX + dx, dragRef.current.originY + dy, camRef.current.zoom));
        }}
        onPointerUp={(e) => {
          pointersRef.current.delete(e.pointerId);
          if (pointersRef.current.size < 2) dragRef.current.pinchDist = null;
          if (pointersRef.current.size === 0) dragRef.current.active = false;
        }}
        onPointerCancel={(e) => {
          pointersRef.current.delete(e.pointerId);
          if (pointersRef.current.size === 0) {
            dragRef.current.active = false;
            dragRef.current.pinchDist = null;
          }
        }}
      >
        <div
          className="planet-world-free"
          style={{
            width: `${WORLD_W}px`,
            height: `${WORLD_H}px`,
            transform: `translate3d(${cam.x}px, ${cam.y}px, 0) scale(${cam.zoom})`,
          }}
        >
          <img
            className="planet-bg"
            src="/assets/planet_surface.webp"
            alt={t("mapPlanetAlt")}
            draggable={false}
          />

          <svg
            className="planet-conduits"
            viewBox={`0 0 ${WORLD_W} ${WORLD_H}`}
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            {SUPPLY_LINKS.map((link) => {
              const a = pt(link.from);
              const b = pt(link.to);
              const fromMod = state.tycoon.modules.find((m) => m.id === link.from);
              const color = PLOT_POSITIONS[link.from].accent;
              return (
                <g key={`${link.from}-${link.to}`}>
                  <line
                    x1={a.x}
                    y1={a.y}
                    x2={b.x}
                    y2={b.y}
                    stroke={color}
                    strokeOpacity={fromMod?.unlocked ? "0.35" : "0.18"}
                    strokeWidth="3.5"
                    strokeDasharray={fromMod?.unlocked ? undefined : "6 8"}
                  />
                  {fromMod?.unlocked && (
                    <line
                      className="conduit-flow"
                      x1={a.x}
                      y1={a.y}
                      x2={b.x}
                      y2={b.y}
                      stroke={color}
                      strokeWidth="2.5"
                      strokeDasharray="10 14"
                    />
                  )}
                </g>
              );
            })}

            {CORE_LINKS.map((id) => {
              const mod = state.tycoon.modules.find((m) => m.id === id);
              if (!mod?.unlocked) return null;
              const a = pt(id);
              const center = pt("energy_core");
              const color = PLOT_POSITIONS[id].accent;
              return (
                <g key={id}>
                  <line
                    x1={a.x}
                    y1={a.y}
                    x2={center.x}
                    y2={center.y}
                    stroke={color}
                    strokeOpacity="0.3"
                    strokeWidth="4"
                  />
                  <line
                    className="conduit-flow"
                    x1={a.x}
                    y1={a.y}
                    x2={center.x}
                    y2={center.y}
                    stroke={color}
                    strokeWidth="2.5"
                    strokeDasharray="10 14"
                  />
                </g>
              );
            })}
          </svg>

          {TYCOON_MODULES.map((cfg) => {
            const mod = state.tycoon.modules.find((m) => m.id === cfg.id) ?? {
              id: cfg.id,
              level: 0,
              stars: 1,
              unlocked: false,
            };
            const gate = canUnlockModule(state.tycoon.modules, cfg.id);
            const coreBlocked = !mod.unlocked && gate.currentCoreLevel < gate.requiredCoreLevel;
            const modBlocked = !mod.unlocked && !coreBlocked && !gate.requiredModuleBuilt;
            const pos = PLOT_POSITIONS[cfg.id];
            const isSelected = selectedModuleId === cfg.id;

            return (
              <button
                key={cfg.id}
                type="button"
                onClick={() => {
                  if (dragRef.current.moved) return;
                  onOpenModule3D(cfg.id);
                }}
                className={`planet-plot ${mod.unlocked ? "unlocked" : "locked"} ${
                  cfg.isAuxiliary ? "is-aux" : ""
                } ${isSelected ? "selected" : ""}`}
                style={{
                  left: `${pos.xPct}%`,
                  top: `${pos.yPct}%`,
                  ["--plot-accent" as string]: pos.accent,
                }}
                aria-label={`${moduleName(cfg.id)} (3D)`}
              >
                <img
                  className="plot-building-img"
                  src={`/assets/modules/${cfg.id}.webp`}
                  alt={moduleName(cfg.id)}
                  draggable={false}
                />
                <span className="plot-badge inline-icon-label" style={{ gap: 3 }}>
                  {mod.unlocked ? (
                    `Lv.${mod.level}`
                  ) : coreBlocked ? (
                    <>
                      <CyberIcon name="lock" size={10} />
                      <span>{t("mapBadgeCoreReq", { level: cfg.requiredCoreLevel })}</span>
                    </>
                  ) : modBlocked && cfg.requiredModuleId ? (
                    <>
                      <CyberIcon name="construct" size={10} />
                      <span>{moduleName(cfg.requiredModuleId)}</span>
                    </>
                  ) : (
                    <>
                      <CyberIcon name="lock" size={10} />
                      <span>{t("mapBadgeReady")}</span>
                    </>
                  )}
                </span>
              </button>
            );
          })}
        </div>

        <div className="planet-sector-label">{t("mapSectorLabel")}</div>

        {pendingPositive && (
          <button
            type="button"
            className="planet-harvest-pill"
            disabled={busy}
            onClick={onCollect}
          >
            <CyberIcon name="energy" size={13} />
            <span>+{formatBigNum(livePending)}</span>
          </button>
        )}

        <div className="planet-pan-controls">
          <button
            type="button"
            className="planet-pan-btn"
            onClick={() => applyZoom(cam.zoom - 0.15)}
            aria-label={t("mapZoomOut")}
          >
            <CyberIcon name="minus" size={14} />
          </button>
          <span className="planet-zoom-label">{Math.round(cam.zoom * 100)}%</span>
          <button
            type="button"
            className="planet-pan-btn"
            onClick={() => applyZoom(cam.zoom + 0.15)}
            aria-label={t("mapZoomIn")}
          >
            <CyberIcon name="plus" size={14} />
          </button>
          <button
            type="button"
            className="planet-pan-btn"
            onClick={() => focusOnModule("energy_core", DEFAULT_ZOOM)}
            aria-label={t("mapCenterBase")}
          >
            <CyberIcon name="crosshair" size={14} />
          </button>
        </div>

        {collectPulseKey > 0 && lastCollectedLabel && (
          <div key={collectPulseKey} className="planet-float-gain">
            +{lastCollectedLabel}
          </div>
        )}
      </div>

      {/* Selected Building Inspector Bar */}
      <div className="planet-inspector">
        <div className="row-between inspector-top">
          <div className="module-info">
            <button
              type="button"
              className="unit-icon-btn"
              title={t("mapView3dTitle", { name: moduleName(selectedCfg.id) })}
              onClick={() => onOpenModule3D(selectedCfg.id)}
            >
              <img
                className="module-icon"
                src={`/assets/modules/${selectedCfg.id}.webp`}
                alt={moduleName(selectedCfg.id)}
              />
              <span className="unit-3d-badge">3D</span>
            </button>
            <div className="min-w-0">
              <div className="module-name">
                <span className="truncate">{moduleName(selectedCfg.id)}</span>
                {selectedMod.unlocked && <span className="tag">Lv.{selectedMod.level}</span>}
              </div>
              <div className="card-sub inline-icon-label" style={{ gap: 4 }}>
                {selectedMod.unlocked ? (
                  <>
                    <StarStrip stars={selectedMod.stars} size={11} />
                    <span>
                      • +{formatBigNum(selectedRate)}/{t("unitSec")}
                      {feedsCfg ? ` • ${t("mapFeeds", { name: moduleName(feedsCfg.id) })}` : ""}
                    </span>
                  </>
                ) : lockedByCore ? (
                  <>
                    <CyberIcon name="lock" size={11} />
                    <span>
                      {t("mapNeedCore", {
                        req: coreGate.requiredCoreLevel,
                        cur: coreGate.currentCoreLevel,
                      })}
                    </span>
                  </>
                ) : lockedByModule && reqModCfg ? (
                  <>
                    <CyberIcon name="construct" size={11} />
                    <span>{t("mapBuildFirst", { name: moduleName(reqModCfg.id) })}</span>
                  </>
                ) : (
                  <span>{t("mapReadyToBuild")}</span>
                )}
              </div>
            </div>
          </div>
          {lockedByCore ? (
            <button
              type="button"
              className="btn btn-ghost btn-sm nowrap"
              onClick={() => {
                onSelectModule("energy_core");
                focusOnModule("energy_core");
              }}
            >
              {t("mapToCore")}
            </button>
          ) : lockedByModule && reqModCfg ? (
            <button
              type="button"
              className="btn btn-ghost btn-sm nowrap"
              onClick={() => {
                onSelectModule(reqModCfg.id);
                focusOnModule(reqModCfg.id);
              }}
            >
              {t("mapToBuilding")}
            </button>
          ) : (
            <button
              className="btn btn-accent btn-sm nowrap"
              disabled={busy || !canLevel}
              onClick={() => onUpgradeModule(selectedCfg.id, "level", effectiveCount)}
            >
              {selectedMod.unlocked
                ? effectiveCount > 1
                  ? `+${effectiveCount} Lv`
                  : t("mapUpgrade")
                : t("mapBuild")}{" "}
              • {formatBigNum(levelCost)}
            </button>
          )}
        </div>
        <div className="row-between inspector-bottom">
          <div className="row-gap">
            {([1, 10, "MAX"] as const).map((m) => (
              <button
                key={String(m)}
                type="button"
                className={`chip chip-xs ${buyMult === m ? "active" : ""}`}
                onClick={() => onChangeBuyMult(m)}
              >
                {m === "MAX" ? "MAX" : `x${m}`}
              </button>
            ))}
          </div>
          {selectedMod.unlocked && (
            <button
              className="btn btn-cores btn-xs nowrap"
              disabled={busy || !canStar}
              onClick={() => onUpgradeModule(selectedCfg.id, "star", 1)}
              title={t("mapBreakthroughTitle", { level: starReq.requiredLevel })}
            >
              <CyberIcon name="star" size={12} />
              <span>{t("mapBreakthrough")} • {starReq.cores}</span>
              <CyberIcon name="core" size={12} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
