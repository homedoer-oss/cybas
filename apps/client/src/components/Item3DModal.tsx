import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import {
  InventoryCategory,
  InventoryItemDef,
  UnitId,
  getUnitModBonus,
} from "@cyber-bastion/shared";
import type { HydratedPlayerState } from "../api";
import { useI18n, type UiKey } from "../i18n";
import { CyberIcon } from "./CyberIcon";
import { hapticSelect } from "../tma";
import { LoadedItemModel, loadItemModel } from "../three/loadItemModel";

export interface Item3DModalProps {
  item: InventoryItemDef;
  quantity: number;
  state: HydratedPlayerState;
  busy: boolean;
  onEquipItem: (itemId: string, unitId: UnitId) => void;
  onSalvageItem?: (itemId: string) => void;
  onClose: () => void;
}

const DEFAULT_CAMERA_POS = new THREE.Vector3(1.85, 1.45, 2.55);
const DEFAULT_TARGET = new THREE.Vector3(0, 0.9, 0);

const CATEGORY_LABEL_KEY: Record<InventoryCategory, UiKey> = {
  shield: "invCatLabelShield",
  weapon: "invCatLabelWeapon",
  armor: "invCatLabelArmor",
  coils: "invCatLabelCoils",
  ammo: "invCatLabelAmmo",
};

const SLOT_FALLBACK_UK: Record<InventoryItemDef["slot"], string> = {
  weapon: "Зброя",
  offhand: "Модуль",
  chassis: "Броня",
};

export function Item3DModal({
  item,
  quantity,
  state,
  busy,
  onEquipItem,
  onSalvageItem,
  onClose,
}: Item3DModalProps) {
  const { t, moduleName, unitName, slotLabel, inventoryItemName } = useI18n();
  const [autoRotate, setAutoRotate] = useState(true);
  const [modelLoading, setModelLoading] = useState(true);
  const [modelSource, setModelSource] = useState<"glb" | "procedural">("procedural");

  const hostRef = useRef<HTMLDivElement | null>(null);
  const modelRef = useRef<LoadedItemModel | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const autoRotateRef = useRef(autoRotate);
  autoRotateRef.current = autoRotate;

  const itemName = inventoryItemName(item.id, item.nameUk);
  const bonus = getUnitModBonus(item.id);
  const bonusParts: string[] = [];
  if (bonus.hpBonusPct) bonusParts.push(`+${Math.round(bonus.hpBonusPct * 100)}% HP`);
  if (bonus.atkBonusPct) bonusParts.push(`+${Math.round(bonus.atkBonusPct * 100)}% ATK`);
  const bonusText = bonusParts.join(" • ") || t("basic");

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
    controls.minDistance = 1.6;
    controls.maxDistance = 4.8;
    controls.minPolarAngle = 0.2;
    controls.maxPolarAngle = Math.PI * 0.62;
    controls.autoRotate = autoRotateRef.current;
    controls.autoRotateSpeed = 2.4;
    controls.update();
    controlsRef.current = controls;

    const hemi = new THREE.HemisphereLight(0x93c5fd, 0x0f172a, 1.15);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.85);
    keyLight.position.set(2.8, 5.2, 3.2);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(512, 512);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x22d3ee, 1.4);
    rimLight.position.set(-3.2, 2.8, -2.5);
    scene.add(rimLight);

    const fillLight = new THREE.PointLight(0x818cf8, 0.95, 10);
    fillLight.position.set(2.2, 1.2, -2.2);
    scene.add(fillLight);

    // Pedestal matching Unit3DModal / Module3DModal
    const pedestalGroup = new THREE.Group();
    const baseDisc = new THREE.Mesh(
      new THREE.CylinderGeometry(0.92, 1.05, 0.12, 6),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.75, roughness: 0.35 })
    );
    baseDisc.position.y = -0.06;
    baseDisc.receiveShadow = true;
    pedestalGroup.add(baseDisc);

    const glowRingOuter = new THREE.Mesh(
      new THREE.TorusGeometry(0.9, 0.018, 8, 48),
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
      new THREE.TorusGeometry(0.58, 0.01, 8, 36),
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
    void loadItemModel(item.id).then((loaded) => {
      if (disposed) {
        loaded.dispose();
        return;
      }
      modelRef.current = loaded;
      setModelSource(loaded.source);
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
      glowRingInner.rotation.z = elapsed * 0.5;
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
  }, [item.id]);

  function resetCamera() {
    if (!cameraRef.current || !controlsRef.current) return;
    cameraRef.current.position.copy(DEFAULT_CAMERA_POS);
    controlsRef.current.target.copy(DEFAULT_TARGET);
    controlsRef.current.update();
    hapticSelect();
  }

  return (
    <div
      className="modal-backdrop unit3d-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={t("mapView3dTitle", { name: itemName })}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="card unit3d-modal">
        <div className="row-between unit3d-header">
          <div>
            <div className="module-name">
              {itemName} <span className="tag">{t(CATEGORY_LABEL_KEY[item.category])}</span>
              {quantity > 0 && <span className="tag">×{quantity}</span>}
            </div>
            <div className="card-sub">
              {bonusText} • {moduleName(item.sourceModuleId)}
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

          <div className="unit3d-hint">
            {modelSource === "glb" ? "GLB" : t("mod3dPrototype")}
          </div>
        </div>

        <div className="unit3d-stats">
          <div className="unit3d-stat">
            <span>HP</span>
            <strong>{bonus.hpBonusPct ? `+${Math.round(bonus.hpBonusPct * 100)}%` : "—"}</strong>
          </div>
          <div className="unit3d-stat">
            <span>ATK</span>
            <strong>{bonus.atkBonusPct ? `+${Math.round(bonus.atkBonusPct * 100)}%` : "—"}</strong>
          </div>
          <div className="unit3d-stat">
            <span>SLOT</span>
            <strong>{slotLabel(item.slot, SLOT_FALLBACK_UK[item.slot])}</strong>
          </div>
        </div>

        <div className="unit3d-mod-section">
          <div className="inventory-equip-row">
            {item.compatibleUnits.map((uid) => {
              const u = state.units.find((x) => x.unitId === uid);
              const uName = unitName(uid);
              const alreadyEquipped = u?.equipped?.[item.slot] === item.id;
              const unlocked = Boolean(u?.unlocked);
              const canEquip = !busy && unlocked && !alreadyEquipped && quantity > 0;
              return (
                <button
                  key={uid}
                  type="button"
                  className={`chip chip-xs ${alreadyEquipped ? "active" : ""}`}
                  disabled={!canEquip}
                  title={
                    !unlocked
                      ? t("invHireFirst", { name: uName })
                      : alreadyEquipped
                      ? t("invAlreadyEquipped")
                      : t("invEquipOn", { name: uName })
                  }
                  onClick={() => onEquipItem(item.id, uid)}
                >
                  {alreadyEquipped ? (
                    <>
                      <CyberIcon name="check" size={11} />
                      <span>{uName}</span>
                    </>
                  ) : unlocked ? (
                    quantity > 0 ? (
                      t("invEquipArrow", { name: uName })
                    ) : (
                      uName
                    )
                  ) : (
                    <>
                      <CyberIcon name="lock" size={11} />
                      <span>{uName}</span>
                    </>
                  )}
                </button>
              );
            })}
            {onSalvageItem && quantity > 0 && (
              <button
                type="button"
                className="chip chip-xs"
                disabled={busy}
                title={t("invSalvageTitle")}
                onClick={() => onSalvageItem(item.id)}
              >
                <span>{t("invSalvageBtn")}</span>
                <CyberIcon name="core" size={11} />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
