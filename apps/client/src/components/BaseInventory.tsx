import { Suspense, lazy, useMemo, useState } from "react";
import {
  INVENTORY_ITEMS,
  InventoryCategory,
  UnitId,
  getUnitModBonus,
} from "@cyber-bastion/shared";
import type { HydratedPlayerState } from "../api";
import { useI18n, type UiKey } from "../i18n";
import { hapticSelect } from "../tma";
import { ItemArtIcon } from "./ItemArtIcon";
import { CyberIcon, type CyberIconName } from "./CyberIcon";

const Item3DModal = lazy(() =>
  import("./Item3DModal").then((m) => ({ default: m.Item3DModal }))
);

interface BaseInventoryProps {
  state: HydratedPlayerState;
  busy: boolean;
  onEquipItem: (itemId: string, unitId: UnitId) => void;
  onSalvageItem: (itemId: string) => void;
}

const CATEGORIES: Array<{ id: InventoryCategory | "all"; labelKey: UiKey; icon?: CyberIconName }> = [
  { id: "all", labelKey: "invCatAll" },
  { id: "shield", labelKey: "invCatShield", icon: "shield" },
  { id: "weapon", labelKey: "invCatWeapon", icon: "weapon" },
  { id: "armor", labelKey: "invCatArmor", icon: "armor" },
  { id: "coils", labelKey: "invCatCoils", icon: "coil" },
  { id: "ammo", labelKey: "invCatAmmo", icon: "ammo" },
];

const CATEGORY_ICON: Record<InventoryCategory, CyberIconName> = {
  shield: "shield",
  weapon: "weapon",
  armor: "armor",
  coils: "coil",
  ammo: "ammo",
};

const CATEGORY_LABEL_KEY: Record<InventoryCategory, UiKey> = {
  shield: "invCatLabelShield",
  weapon: "invCatLabelWeapon",
  armor: "invCatLabelArmor",
  coils: "invCatLabelCoils",
  ammo: "invCatLabelAmmo",
};

export function BaseInventory({ state, busy, onEquipItem, onSalvageItem }: BaseInventoryProps) {
  const { t, moduleName, unitName, inventoryItemName } = useI18n();
  const [filter, setFilter] = useState<InventoryCategory | "all">("all");
  const [showDropPool, setShowDropPool] = useState(false);
  const [inspectItemId, setInspectItemId] = useState<string | null>(null);

  function formatBonusSummary(itemId: string): string {
    const b = getUnitModBonus(itemId);
    const parts: string[] = [];
    if (b.hpBonusPct) parts.push(`+${Math.round(b.hpBonusPct * 100)}% HP`);
    if (b.atkBonusPct) parts.push(`+${Math.round(b.atkBonusPct * 100)}% ATK`);
    return parts.join(" • ") || t("basic");
  }

  const qtyMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const row of state.inventory ?? []) {
      if (row.quantity > 0) map.set(row.itemId, row.quantity);
    }
    return map;
  }, [state.inventory]);

  const totalItems = useMemo(() => {
    let sum = 0;
    for (const q of qtyMap.values()) sum += q;
    return sum;
  }, [qtyMap]);

  const ownedDefs = useMemo(
    () =>
      INVENTORY_ITEMS.filter(
        (item) => (qtyMap.get(item.id) ?? 0) > 0 && (filter === "all" || item.category === filter)
      ),
    [qtyMap, filter]
  );

  const dropPoolDefs = useMemo(
    () => INVENTORY_ITEMS.filter((item) => filter === "all" || item.category === filter),
    [filter]
  );

  return (
    <div className="inventory-panel">
      <div className="card compact-card">
        <div className="row-between">
          <div>
            <div className="card-title inline-icon-label">
              <CyberIcon name="storage" size={15} />
              <span>{t("invTitle", { count: totalItems })}</span>
            </div>
            <div className="card-sub">{t("invSubtitle")}</div>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-xs nowrap"
            onClick={() => setShowDropPool((v) => !v)}
          >
            {showDropPool ? t("invHidePool") : t("invShowPool")}
          </button>
        </div>

        <div className="inventory-filters">
          {CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              className={`chip chip-xs ${filter === cat.id ? "active" : ""}`}
              onClick={() => setFilter(cat.id)}
            >
              {cat.icon && <CyberIcon name={cat.icon} size={13} />}
              <span>{t(cat.labelKey)}</span>
            </button>
          ))}
        </div>
      </div>

      {ownedDefs.length === 0 ? (
        <div className="card compact-card inventory-empty">
          <div className="card-title">{t("invEmptyTitle")}</div>
          <div className="card-sub">{t("invEmptySub")}</div>
        </div>
      ) : (
        <div className="inventory-list">
          {ownedDefs.map((item) => {
            const qty = qtyMap.get(item.id) ?? 0;
            const itemName = inventoryItemName(item.id, item.nameUk);
            return (
              <div key={item.id} className="card compact-card inventory-item-card">
                <div className="row-between">
                  <div className="inventory-item-head min-w-0">
                    <button
                      type="button"
                      className="inventory-icon inventory-icon-btn"
                      title={t("mapView3dTitle", { name: itemName })}
                      aria-label={t("arenaOpen3dAria", { name: itemName })}
                      onClick={() => {
                        hapticSelect();
                        setInspectItemId(item.id);
                      }}
                    >
                      <ItemArtIcon
                        itemId={item.id}
                        alt={itemName}
                        className="inventory-icon-img"
                        fallback={<CyberIcon name={CATEGORY_ICON[item.category]} size={18} />}
                      />
                      <span className="inventory-3d-badge">3D</span>
                    </button>
                    <div className="min-w-0">
                      <div className="module-name">
                        <span className="truncate">{itemName}</span>
                        <span className="tag">×{qty}</span>
                      </div>
                      <div className="card-sub">
                        {t(CATEGORY_LABEL_KEY[item.category])} • {formatBonusSummary(item.id)} •{" "}
                        {moduleName(item.sourceModuleId)}
                      </div>
                    </div>
                  </div>
                  <div className="inventory-head-actions">
                    <button
                      type="button"
                      className="btn btn-ghost btn-xs nowrap inline-icon-label"
                      disabled={busy || qty < 1}
                      title={t("invSalvageTitle")}
                      onClick={() => {
                        hapticSelect();
                        onSalvageItem(item.id);
                      }}
                    >
                      <span>{t("invSalvageBtn")}</span>
                      <CyberIcon name="core" size={11} />
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-xs nowrap"
                      title={t("mapView3dTitle", { name: itemName })}
                      onClick={() => {
                        hapticSelect();
                        setInspectItemId(item.id);
                      }}
                    >
                      3D
                    </button>
                  </div>
                </div>

                <div className="inventory-equip-row">
                  {item.compatibleUnits.map((uid) => {
                    const u = state.units.find((x) => x.unitId === uid);
                    const uName = unitName(uid);
                    const alreadyEquipped = u?.equipped?.[item.slot] === item.id;
                    const unlocked = Boolean(u?.unlocked);
                    return (
                      <button
                        key={uid}
                        type="button"
                        className={`chip chip-xs ${alreadyEquipped ? "active" : ""}`}
                        disabled={busy || !unlocked || alreadyEquipped}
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
                          t("invEquipArrow", { name: uName })
                        ) : (
                          <>
                            <CyberIcon name="lock" size={11} />
                            <span>{uName}</span>
                          </>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {showDropPool && (
        <div className="card compact-card">
          <div className="card-title inline-icon-label" style={{ marginBottom: 6 }}>
            <CyberIcon name="gift" size={15} />
            <span>{t("invCatalogTitle")}</span>
          </div>
          <div className="inventory-catalog-grid">
            {dropPoolDefs.map((item) => {
              const built = state.tycoon.modules.some(
                (m) => m.id === item.sourceModuleId && m.unlocked
              );
              const catItemName = inventoryItemName(item.id, item.nameUk);
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`inventory-catalog-pill inventory-catalog-btn ${built ? "" : "is-locked"}`}
                  title={t("mapView3dTitle", { name: catItemName })}
                  onClick={() => {
                    hapticSelect();
                    setInspectItemId(item.id);
                  }}
                >
                  <span className="inventory-catalog-head">
                    <span className="inventory-catalog-icon">
                      <ItemArtIcon
                        itemId={item.id}
                        alt={catItemName}
                        className="inventory-icon-img"
                        fallback={<CyberIcon name={CATEGORY_ICON[item.category]} size={16} />}
                      />
                    </span>
                    <strong>{catItemName}</strong>
                    <span className="inventory-catalog-3d">3D</span>
                  </span>
                  <span className="card-sub inline-icon-label" style={{ gap: 4 }}>
                    <span>
                      {formatBonusSummary(item.id)} • {moduleName(item.sourceModuleId)}
                    </span>
                    <CyberIcon name={built ? "check" : "lock"} size={11} />
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {inspectItemId && (() => {
        const inspected = INVENTORY_ITEMS.find((x) => x.id === inspectItemId);
        if (!inspected) return null;
        return (
          <Suspense
            fallback={
              <div className="modal-backdrop">
                <div className="card modal-card">{t("loading3dViewer")}</div>
              </div>
            }
          >
            <Item3DModal
              item={inspected}
              quantity={qtyMap.get(inspected.id) ?? 0}
              state={state}
              busy={busy}
              onEquipItem={onEquipItem}
              onSalvageItem={onSalvageItem}
              onClose={() => setInspectItemId(null)}
            />
          </Suspense>
        );
      })()}
    </div>
  );
}
