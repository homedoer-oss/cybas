import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import {
  BigNum,
  ModuleId,
  ModuleState,
  bn,
  canUnlockModule,
  formatBigNum,
  getModuleConfig,
  getModuleLevelUpgradeCost,
  getModuleModBonus,
  getModuleRatePerSec,
  getModuleStarBreakthroughCost,
  gte,
} from "@cyber-bastion/shared";
import { HydratedPlayerState, equipModuleMod } from "../api";
import { useI18n } from "../i18n";
import { CyberIcon, StarStrip } from "./CyberIcon";
import { playUpgradeSfx } from "../sound";
import { hapticImpact, hapticSelect } from "../tma";
import { LoadedModuleModel, loadModuleModel } from "../three/loadModuleModel";
import { MODULE_3D_CATALOG, ModuleLoadout, ModuleSlotId } from "../three/moduleCatalog";

export interface Module3DModalProps {
  token: string;
  moduleState: ModuleState;
  allModules: ModuleState[];
  playerCores: number;
  availableCredits: BigNum;
  onStateChange: (next: HydratedPlayerState) => void;
  onError: (msg: string) => void;
  onUpgradeModule?: (action: "level" | "star") => void;
  onClose: () => void;
}

const DEFAULT_CAMERA_POS = new THREE.Vector3(2.3, 2.0, 2.9);
const DEFAULT_TARGET = new THREE.Vector3(0, 0.85, 0);

export function Module3DModal({
  token,
  moduleState,
  allModules,
  playerCores,
  availableCredits,
  onStateChange,
  onError,
  onUpgradeModule,
  onClose,
}: Module3DModalProps) {
  const { t, moduleName, slotLabel, modName } = useI18n();

  function formatModuleBonusText(itemId: string): string {
    const b = getModuleModBonus(itemId);
    return b.incomeBonusPct
      ? t("mod3dIncomeBonus", { pct: Math.round(b.incomeBonusPct * 100) })
      : t("basic");
  }
  const moduleId: ModuleId = moduleState.id;
  const cfg = getModuleConfig(moduleId);
  const catalog = MODULE_3D_CATALOG[moduleId];
  const equipped = moduleState.equipped ?? {};
  const ownedMods = moduleState.ownedMods ?? [];

  const serverLoadout: ModuleLoadout = {
    core: equipped.core ?? catalog.defaultLoadout.core,
    addon: equipped.addon ?? catalog.defaultLoadout.addon,
    finish: equipped.finish ?? catalog.defaultLoadout.finish,
  };

  const [previewLoadout, setPreviewLoadout] = useState<ModuleLoadout>(serverLoadout);
  const [activeSlot, setActiveSlot] = useState<ModuleSlotId>(catalog.slots[0].id);
  const [autoRotate, setAutoRotate] = useState(true);
  const [modelLoading, setModelLoading] = useState(true);
  const [modelSource, setModelSource] = useState<"glb" | "procedural">("procedural");
  const [busy, setBusy] = useState(false);

  const previewRate = getModuleRatePerSec({ ...moduleState, equipped: previewLoadout });
  const starReq = getModuleStarBreakthroughCost(moduleState);
  const starMult = 2 ** Math.max(0, moduleState.stars - 1);
  const levelCost = getModuleLevelUpgradeCost(moduleState);
  const coreGate = canUnlockModule(allModules, moduleId);
  const lockedByCore = !moduleState.unlocked && coreGate.currentCoreLevel < coreGate.requiredCoreLevel;
  const lockedByModule =
    !moduleState.unlocked && !lockedByCore && !coreGate.requiredModuleBuilt && Boolean(coreGate.requiredModuleId);
  const reqModCfg = coreGate.requiredModuleId ? getModuleConfig(coreGate.requiredModuleId) : null;
  const canLevel = !lockedByCore && !lockedByModule && gte(availableCredits, levelCost);
  const canStar =
    moduleState.unlocked &&
    moduleState.level >= starReq.requiredLevel &&
    playerCores >= starReq.cores &&
    gte(availableCredits, starReq.credits);

  const hostRef = useRef<HTMLDivElement | null>(null);
  const modelRef = useRef<LoadedModuleModel | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const autoRotateRef = useRef(autoRotate);
  autoRotateRef.current = autoRotate;

  useEffect(() => {
    setPreviewLoadout({
      core: equipped.core ?? catalog.defaultLoadout.core,
      addon: equipped.addon ?? catalog.defaultLoadout.addon,
      finish: equipped.finish ?? catalog.defaultLoadout.finish,
    });
  }, [moduleId, equipped.core, equipped.addon, equipped.finish]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let disposed = false;
    let rafId = 0;

    const scene = new THREE.Scene();

    const width = host.clientWidth || 320;
    const height = host.clientHeight || 270;

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 40);
    camera.position.copy(DEFAULT_CAMERA_POS);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: "high-performance",
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    host.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(DEFAULT_TARGET);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.enablePan = false;
    controls.minDistance = 2.2;
    controls.maxDistance = 5.8;
    controls.minPolarAngle = 0.25;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.autoRotate = autoRotateRef.current;
    controls.autoRotateSpeed = 1.6;
    controls.update();
    controlsRef.current = controls;

    const hemi = new THREE.HemisphereLight(0x93c5fd, 0x0f172a, 1.15);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.8);
    keyLight.position.set(3.2, 5.5, 3.0);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(512, 512);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x22d3ee, 1.3);
    rimLight.position.set(-3.4, 2.8, -2.6);
    scene.add(rimLight);

    const fillLight = new THREE.PointLight(0x34d399, 0.85, 10);
    fillLight.position.set(2.4, 1.4, -2.2);
    scene.add(fillLight);

    const pedestalGroup = new THREE.Group();
    const baseDisc = new THREE.Mesh(
      new THREE.CylinderGeometry(1.22, 1.35, 0.14, 6),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.75, roughness: 0.35 })
    );
    baseDisc.position.y = -0.07;
    baseDisc.receiveShadow = true;
    pedestalGroup.add(baseDisc);

    const glowRingOuter = new THREE.Mesh(
      new THREE.TorusGeometry(1.18, 0.02, 8, 48),
      new THREE.MeshStandardMaterial({
        color: 0x22d3ee,
        emissive: 0x22d3ee,
        emissiveIntensity: 1.4,
      })
    );
    glowRingOuter.rotation.x = Math.PI / 2;
    glowRingOuter.position.y = 0.01;
    pedestalGroup.add(glowRingOuter);

    scene.add(pedestalGroup);

    setModelLoading(true);
    void loadModuleModel(moduleId).then(async (loaded) => {
      if (disposed) {
        loaded.dispose();
        return;
      }
      modelRef.current = loaded;
      setModelSource(loaded.source);
      await loaded.applyLoadout(previewLoadout);
      if (disposed) {
        loaded.dispose();
        return;
      }
      scene.add(loaded.root);
      setModelLoading(false);
    });

    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const w = Math.max(1, Math.floor(entry.contentRect.width));
      const h = Math.max(1, Math.floor(entry.contentRect.height));
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(host);

    const clock = new THREE.Clock();
    const animate = () => {
      rafId = window.requestAnimationFrame(animate);
      const elapsed = clock.getElapsedTime();
      controls.autoRotate = autoRotateRef.current;
      controls.update();
      modelRef.current?.update(elapsed);
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      controls.dispose();
      modelRef.current?.dispose();
      modelRef.current = null;
      controlsRef.current = null;
      cameraRef.current = null;
      renderer.dispose();
      if (renderer.domElement.parentNode === host) {
        host.removeChild(renderer.domElement);
      }
    };
  }, [moduleId]);

  useEffect(() => {
    if (modelRef.current) {
      void modelRef.current.applyLoadout(previewLoadout);
    }
  }, [previewLoadout]);

  function resetCamera() {
    if (!cameraRef.current || !controlsRef.current) return;
    cameraRef.current.position.copy(DEFAULT_CAMERA_POS);
    controlsRef.current.target.copy(DEFAULT_TARGET);
    controlsRef.current.update();
    hapticSelect();
  }

  const currentSlotConfig = catalog.slots.find((s) => s.id === activeSlot) ?? catalog.slots[0];
  const previewItemId = previewLoadout[currentSlotConfig.id];
  const equippedItemId = serverLoadout[currentSlotConfig.id];
  const previewBonus = getModuleModBonus(previewItemId);
  const isOwned =
    (previewBonus.costCores === 0 && previewBonus.costCredits === 0) ||
    previewItemId === catalog.defaultLoadout[currentSlotConfig.id] ||
    ownedMods.includes(previewItemId);
  const isEquipped = previewItemId === equippedItemId;
  const canAfford =
    isOwned ||
    (playerCores >= previewBonus.costCores && gte(availableCredits, bn(previewBonus.costCredits)));

  async function handleApplyMod() {
    if (busy || !moduleState.unlocked || isEquipped) return;
    setBusy(true);
    try {
      const res = await equipModuleMod(token, moduleId, currentSlotConfig.id, previewItemId);
      onStateChange(res.state);
      playUpgradeSfx();
      hapticImpact("medium");
    } catch (err) {
      onError(err instanceof Error ? err.message : t("mod3dInstallError"));
    } finally {
      setBusy(false);
    }
  }

  const localizedModuleName = moduleName(moduleId);

  return (
    <div
      className="modal-backdrop unit3d-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={t("mapView3dTitle", { name: localizedModuleName })}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="card unit3d-modal">
        <div className="row-between unit3d-header">
          <div>
            <div className="module-name">
              {localizedModuleName} <span className="tag">T{cfg.tier}</span>
              {moduleState.unlocked && <span className="tag">Lv.{moduleState.level}</span>}
            </div>
            <div className="card-sub inline-icon-label">
              <StarStrip stars={moduleState.stars} />
              {!moduleState.unlocked && <span>{t("mod3dLocked")}</span>}
            </div>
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

        <div className="unit3d-viewport">
          <div ref={hostRef} className="unit3d-canvas-host" />
          {modelLoading && <div className="unit3d-loading">{t("loading3d")}</div>}

          <div className="unit3d-controls">
            <button
              type="button"
              className={`unit3d-ctrl-btn ${autoRotate ? "active" : ""}`}
              title={t("mod3dAutoRotate")}
              onClick={() => {
                setAutoRotate((v) => !v);
                hapticSelect();
              }}
            >
              <CyberIcon name="rotate" size={15} />
            </button>
            <button
              type="button"
              className="unit3d-ctrl-btn"
              title={t("mod3dResetCamera")}
              onClick={resetCamera}
            >
              <CyberIcon name="crosshair" size={15} />
            </button>
          </div>

          <div className="unit3d-hint inline-icon-label" style={{ gap: 4 }}>
            <span>
              {t("mod3dHint", {
                source: modelSource === "glb" ? "GLB" : t("mod3dPrototype"),
                cores: playerCores,
              })}
            </span>
            <CyberIcon name="core" size={12} />
          </div>
        </div>

        <div className="unit3d-stats">
          <div className="unit3d-stat">
            <span>{t("mod3dIncomePerSec")}</span>
            <strong>{moduleState.unlocked ? `+${formatBigNum(previewRate)}` : "—"}</strong>
          </div>
          <div className="unit3d-stat">
            <span>{t("mod3dMultiplier")}</span>
            <strong>x{starMult}</strong>
          </div>
          <div className="unit3d-stat">
            <span>{t("mod3dTier")}</span>
            <strong>T{cfg.tier}</strong>
          </div>
          <div className="unit3d-stat">
            <span>{t("mod3dBreakthrough")}</span>
            <strong>Lv.{starReq.requiredLevel}</strong>
          </div>
        </div>

        {onUpgradeModule && (
          <div className="row-gap" style={{ marginBottom: 10 }}>
            <button
              type="button"
              className="btn btn-accent btn-sm"
              style={{ flex: 1 }}
              disabled={busy || !canLevel}
              onClick={() => onUpgradeModule("level")}
            >
              {moduleState.unlocked ? (
                `${t("mapUpgrade")} • ${formatBigNum(levelCost)}`
              ) : lockedByCore ? (
                <>
                  <CyberIcon name="lock" size={13} />
                  <span>{t("mod3dNeedCore", { level: coreGate.requiredCoreLevel })}</span>
                </>
              ) : lockedByModule && reqModCfg ? (
                <>
                  <CyberIcon name="construct" size={13} />
                  <span>{t("mod3dBuildFirst", { name: moduleName(reqModCfg.id) })}</span>
                </>
              ) : (
                `${t("mapBuild")} • ${formatBigNum(levelCost)}`
              )}
            </button>
            {moduleState.unlocked && (
              <button
                type="button"
                className="btn btn-cores btn-sm"
                disabled={busy || !canStar}
                onClick={() => onUpgradeModule("star")}
              >
                <span>{t("mapBreakthrough")} ({starReq.cores}</span>
                <CyberIcon name="core" size={12} />
                <span>)</span>
              </button>
            )}
          </div>
        )}

        <div className="unit3d-mod-section">
          <div className="row-between" style={{ marginBottom: 8 }}>
            <span className="card-title">{t("mod3dModuleModTitle")}</span>
            <span className="card-sub">{formatModuleBonusText(previewItemId)}</span>
          </div>

          <div className="unit3d-slot-tabs">
            {catalog.slots.map((slot) => (
              <button
                key={slot.id}
                type="button"
                className={`chip ${activeSlot === slot.id ? "active" : ""}`}
                onClick={() => {
                  setActiveSlot(slot.id);
                  hapticSelect();
                }}
              >
                {slotLabel(slot.id, slot.labelUk)}
              </button>
            ))}
          </div>

          <div className="unit3d-items-grid">
            {currentSlotConfig.items.map((item) => {
              const isSelected = previewItemId === item.id;
              const isItemEquipped = equippedItemId === item.id;
              const b = getModuleModBonus(item.id);
              const itemOwned =
                (b.costCores === 0 && b.costCredits === 0) ||
                item.id === catalog.defaultLoadout[currentSlotConfig.id] ||
                ownedMods.includes(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`unit3d-item-btn ${isSelected ? "selected" : ""}`}
                  onClick={() => {
                    setPreviewLoadout((prev) => ({ ...prev, [currentSlotConfig.id]: item.id }));
                    hapticSelect();
                  }}
                >
                  <span
                    className="unit3d-swatch"
                    style={{
                      background: `#${item.accentColor.toString(16).padStart(6, "0")}`,
                      boxShadow: `0 0 8px #${item.accentColor.toString(16).padStart(6, "0")}`,
                    }}
                  />
                  <span className="unit3d-item-name">{modName(item.id, item.nameUk)}</span>
                  <span className="unit3d-item-tag inline-icon-label" style={{ gap: 2 }}>
                    {isItemEquipped ? (
                      <>
                        <span>{t("mod3dEquippedTag")}</span>
                        <CyberIcon name="check" size={11} />
                      </>
                    ) : itemOwned ? (
                      t("mod3dOwnedTag")
                    ) : (
                      <>
                        <span>{b.costCores}</span>
                        <CyberIcon name="core" size={11} />
                        <span>+ {formatBigNum(bn(b.costCredits))}</span>
                      </>
                    )}
                  </span>
                </button>
              );
            })}
          </div>

          <div style={{ marginTop: 10 }}>
            <button
              type="button"
              className={`btn ${isEquipped ? "btn-ghost" : "btn-primary"}`}
              style={{ width: "100%" }}
              disabled={busy || !moduleState.unlocked || isEquipped || !canAfford}
              onClick={handleApplyMod}
            >
              {!moduleState.unlocked
                ? t("mod3dUnlockModuleFirst")
                : isEquipped
                ? t("mod3dInstalledOnModule")
                : isOwned
                ? t("mod3dInstallBtn", { bonus: formatModuleBonusText(previewItemId) })
                : t("mod3dBuyModuleModBtn", {
                    cores: previewBonus.costCores,
                    credits: formatBigNum(bn(previewBonus.costCredits)),
                    bonus: formatModuleBonusText(previewItemId),
                  })}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
