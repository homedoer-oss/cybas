import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import {
  ModuleState,
  UNIT_CONFIGS,
  UnitId,
  getModuleConfig,
  getNormalizedPvpUnitStats,
  getUnitModBonus,
  isUnitBuildingBuilt,
} from "@cyber-bastion/shared";
import { HydratedPlayerState, equipUnitMod } from "../api";
import { useI18n } from "../i18n";
import { CyberIcon, StarStrip } from "./CyberIcon";
import { playUpgradeSfx } from "../sound";
import { hapticImpact, hapticSelect } from "../tma";
import { LoadedUnitModel, loadUnitModel } from "../three/loadUnitModel";
import { EquipmentSlotId, UNIT_3D_CATALOG, UnitLoadout } from "../three/unitCatalog";
import { ItemArtIcon } from "./ItemArtIcon";

export interface Unit3DModalProps {
  token: string;
  unitId: UnitId;
  level: number;
  stars: number;
  unlocked: boolean;
  equipped: Record<string, string>;
  ownedMods: string[];
  modules: ModuleState[];
  inventory: Array<{ itemId: string; quantity: number }>;
  playerCores: number;
  onStateChange: (next: HydratedPlayerState) => void;
  onError: (msg: string) => void;
  onClose: () => void;
}

const DEFAULT_CAMERA_POS = new THREE.Vector3(0, 1.55, 3.65);
const DEFAULT_TARGET = new THREE.Vector3(0, 1.0, 0);

export function Unit3DModal({
  token,
  unitId,
  level,
  stars,
  unlocked,
  equipped,
  ownedMods,
  modules,
  inventory,
  playerCores,
  onStateChange,
  onError,
  onClose,
}: Unit3DModalProps) {
  const { t, unitName, unitRole, moduleName, slotLabel, modName } = useI18n();
  const cfg = UNIT_CONFIGS[unitId];
  const catalog = UNIT_3D_CATALOG[unitId];

  function formatModBonusText(itemId: string): string {
    const b = getUnitModBonus(itemId);
    const parts: string[] = [];
    if (b.hpBonusPct) parts.push(`+${Math.round(b.hpBonusPct * 100)}% HP`);
    if (b.atkBonusPct) parts.push(`+${Math.round(b.atkBonusPct * 100)}% ATK`);
    return parts.length > 0 ? parts.join(" • ") : t("basic");
  }

  const serverLoadout: UnitLoadout = {
    offhand: equipped.offhand ?? catalog.defaultLoadout.offhand,
    weapon: equipped.weapon ?? catalog.defaultLoadout.weapon,
    chassis: equipped.chassis ?? catalog.defaultLoadout.chassis,
  };

  const [previewLoadout, setPreviewLoadout] = useState<UnitLoadout>(serverLoadout);
  const [activeSlot, setActiveSlot] = useState<EquipmentSlotId>(catalog.slots[0].id);
  const [autoRotate, setAutoRotate] = useState(true);
  const [modelLoading, setModelLoading] = useState(true);
  const [modelSource, setModelSource] = useState<"glb" | "procedural">("procedural");
  const [busy, setBusy] = useState(false);

  const stats = getNormalizedPvpUnitStats(unitId, level, stars, previewLoadout);

  const hostRef = useRef<HTMLDivElement | null>(null);
  const unitModelRef = useRef<LoadedUnitModel | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const autoRotateRef = useRef(autoRotate);
  autoRotateRef.current = autoRotate;

  useEffect(() => {
    setPreviewLoadout({
      offhand: equipped.offhand ?? catalog.defaultLoadout.offhand,
      weapon: equipped.weapon ?? catalog.defaultLoadout.weapon,
      chassis: equipped.chassis ?? catalog.defaultLoadout.chassis,
    });
  }, [unitId, equipped.offhand, equipped.weapon, equipped.chassis]);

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
    controls.minDistance = 2.1;
    controls.maxDistance = 5.4;
    controls.minPolarAngle = 0.25;
    controls.maxPolarAngle = Math.PI * 0.52;
    controls.autoRotate = autoRotateRef.current;
    controls.autoRotateSpeed = 2.0;
    controls.update();
    controlsRef.current = controls;

    const hemi = new THREE.HemisphereLight(0x93c5fd, 0x0f172a, 1.1);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.8);
    keyLight.position.set(2.8, 5.2, 3.2);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(512, 512);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x22d3ee, 1.35);
    rimLight.position.set(-3.2, 2.8, -2.5);
    scene.add(rimLight);

    const fillLight = new THREE.PointLight(0x818cf8, 0.9, 10);
    fillLight.position.set(2.2, 1.2, -2.2);
    scene.add(fillLight);

    const pedestalGroup = new THREE.Group();
    const baseDisc = new THREE.Mesh(
      new THREE.CylinderGeometry(1.05, 1.18, 0.12, 6),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.75, roughness: 0.35 })
    );
    baseDisc.position.y = -0.06;
    baseDisc.receiveShadow = true;
    pedestalGroup.add(baseDisc);

    const glowRingOuter = new THREE.Mesh(
      new THREE.TorusGeometry(1.02, 0.018, 8, 48),
      new THREE.MeshStandardMaterial({
        color: 0x22d3ee,
        emissive: 0x22d3ee,
        emissiveIntensity: 1.5,
      })
    );
    glowRingOuter.rotation.x = Math.PI / 2;
    glowRingOuter.position.y = 0.01;
    pedestalGroup.add(glowRingOuter);

    const glowRingInner = new THREE.Mesh(
      new THREE.TorusGeometry(0.68, 0.01, 8, 36),
      new THREE.MeshStandardMaterial({
        color: 0x34d399,
        emissive: 0x34d399,
        emissiveIntensity: 1.2,
      })
    );
    glowRingInner.rotation.x = Math.PI / 2;
    glowRingInner.position.y = 0.012;
    pedestalGroup.add(glowRingInner);

    scene.add(pedestalGroup);

    setModelLoading(true);
    void loadUnitModel(unitId).then(async (loaded) => {
      if (disposed) {
        loaded.dispose();
        return;
      }
      unitModelRef.current = loaded;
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
      unitModelRef.current?.update(elapsed);
      glowRingInner.rotation.z = elapsed * 0.5;
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      controls.dispose();
      unitModelRef.current?.dispose();
      unitModelRef.current = null;
      controlsRef.current = null;
      cameraRef.current = null;
      renderer.dispose();
      if (renderer.domElement.parentNode === host) {
        host.removeChild(renderer.domElement);
      }
    };
  }, [unitId]);

  useEffect(() => {
    if (unitModelRef.current) {
      void unitModelRef.current.applyLoadout(previewLoadout);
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
  const previewBonus = getUnitModBonus(previewItemId);
  const invQty = inventory.find((i) => i.itemId === previewItemId)?.quantity ?? 0;
  const reqBuildingCfg = getModuleConfig(cfg.requiredModuleId);
  const buildingBuilt = isUnitBuildingBuilt(modules, unitId);
  const isOwned =
    previewBonus.costCores === 0 ||
    previewItemId === catalog.defaultLoadout[currentSlotConfig.id] ||
    ownedMods.includes(previewItemId);
  const isEquipped = previewItemId === equippedItemId;
  const canAfford = isOwned || invQty > 0 || playerCores >= previewBonus.costCores;

  async function handleApplyMod() {
    if (busy || !unlocked || isEquipped) return;
    setBusy(true);
    try {
      const res = await equipUnitMod(token, unitId, currentSlotConfig.id, previewItemId);
      onStateChange(res.state);
      playUpgradeSfx();
      hapticImpact("medium");
    } catch (err) {
      onError(err instanceof Error ? err.message : t("mod3dInstallError"));
    } finally {
      setBusy(false);
    }
  }

  const localizedUnitName = unitName(unitId);

  return (
    <div
      className="modal-backdrop unit3d-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={t("mapView3dTitle", { name: localizedUnitName })}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="card unit3d-modal">
        <div className="row-between unit3d-header">
          <div>
            <div className="module-name">
              {localizedUnitName} <span className="tag">{unitRole(cfg.role)}</span>
              {unlocked && <span className="tag">Lv.{level}</span>}
            </div>
            <div className="card-sub inline-icon-label">
              <StarStrip stars={stars} />
              {!unlocked && <span>{t("mod3dNotHired")}</span>}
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
            <span>HP</span>
            <strong>{stats.maxHp}</strong>
          </div>
          <div className="unit3d-stat">
            <span>ATK</span>
            <strong>{stats.atk}</strong>
          </div>
          <div className="unit3d-stat">
            <span>{t("mod3dRange")}</span>
            <strong>{stats.range}</strong>
          </div>
          <div className="unit3d-stat">
            <span>{t("mod3dAtkCd")}</span>
            <strong>
              {(stats.attackCooldownMs / 1000).toFixed(1)}
              {t("unitSec")}
            </strong>
          </div>
        </div>

        <div className="unit3d-mod-section">
          <div className="row-between" style={{ marginBottom: 8 }}>
            <span className="card-title">{t("mod3dUnitModTitle")}</span>
            <span className="card-sub">{formatModBonusText(previewItemId)}</span>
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
              const b = getUnitModBonus(item.id);
              const itemOwned =
                b.costCores === 0 ||
                item.id === catalog.defaultLoadout[currentSlotConfig.id] ||
                ownedMods.includes(item.id);
              const itemInvQty = inventory.find((i) => i.itemId === item.id)?.quantity ?? 0;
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
                  <span className="unit3d-item-thumb">
                    <ItemArtIcon
                      itemId={item.id}
                      alt={modName(item.id, item.nameUk)}
                      className="unit3d-item-img"
                      fallback={
                        <span
                          className="unit3d-swatch"
                          style={{
                            background: `#${item.accentColor.toString(16).padStart(6, "0")}`,
                            boxShadow: `0 0 8px #${item.accentColor.toString(16).padStart(6, "0")}`,
                          }}
                        />
                      }
                    />
                  </span>
                  <span className="unit3d-item-name">{modName(item.id, item.nameUk)}</span>
                  <span className="unit3d-item-tag inline-icon-label" style={{ gap: 2 }}>
                    {isItemEquipped ? (
                      <>
                        <span>{t("mod3dEquippedTag")}</span>
                        <CyberIcon name="check" size={11} />
                      </>
                    ) : itemOwned ? (
                      t("mod3dOwnedTag")
                    ) : itemInvQty > 0 ? (
                      t("mod3dStorageTag", { qty: itemInvQty })
                    ) : (
                      <>
                        <span>{b.costCores}</span>
                        <CyberIcon name="core" size={11} />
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
              disabled={busy || !unlocked || isEquipped || !canAfford}
              onClick={handleApplyMod}
            >
              {!unlocked
                ? buildingBuilt
                  ? t("mod3dHireUnitFirst")
                  : t("mod3dNeedBuilding", { name: moduleName(reqBuildingCfg.id) })
                : isEquipped
                ? t("mod3dInstalledOnUnit")
                : isOwned
                ? t("mod3dInstallBtn", { bonus: formatModBonusText(previewItemId) })
                : invQty > 0
                ? t("mod3dEquipFromStorage", { bonus: formatModBonusText(previewItemId) })
                : t("mod3dBuyAndEquip", {
                    cores: previewBonus.costCores,
                    bonus: formatModBonusText(previewItemId),
                  })}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
