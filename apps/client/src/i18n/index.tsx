import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import type {
  CbbUpgradeId,
  ClanQuestId,
  ModuleId,
  QuestId,
  SynergyBonus,
  TacticalChipId,
  UnitConfig,
  UnitId,
} from "@cyber-bastion/shared";
import type { ThemeId } from "../themes";
import { getTelegramLanguageCode } from "../tma";
import { en } from "./en";
import { es } from "./es";
import { id } from "./id";
import { pt } from "./pt";
import { ru } from "./ru";
import { DEFAULT_LANG, LANGUAGES, type LangId, type Translations, type UiKey } from "./types";
import { uk } from "./uk";

export { DEFAULT_LANG, LANGUAGES, type LangId, type LanguageOption, type UiKey } from "./types";

const DICTIONARIES: Record<LangId, Translations> = {
  en,
  uk,
  es,
  pt,
  ru,
  id,
};

const STORAGE_KEY = "cb_lang";

export function normalizeLangCode(raw?: string | null): LangId | null {
  if (!raw) return null;
  const code = raw.toLowerCase().trim().split(/[-_]/)[0];
  switch (code) {
    case "en":
      return "en";
    case "uk":
    case "ua":
      return "uk";
    case "es":
      return "es";
    case "pt":
      return "pt";
    case "ru":
      return "ru";
    case "id":
    case "in":
      return "id";
    default:
      return null;
  }
}

export function detectInitialLang(): LangId {
  try {
    const saved = normalizeLangCode(localStorage.getItem(STORAGE_KEY));
    if (saved) return saved;
  } catch {
    // Ignore storage restriction
  }

  const tgLang = normalizeLangCode(getTelegramLanguageCode());
  if (tgLang) return tgLang;

  if (typeof navigator !== "undefined") {
    const browserLang = normalizeLangCode(navigator.language);
    if (browserLang) return browserLang;
  }

  return DEFAULT_LANG;
}

function interpolate(template: string, params?: Record<string, string | number>): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (_, k: string) =>
    params[k] !== undefined ? String(params[k]) : `{${k}}`
  );
}

export interface I18nContextValue {
  lang: LangId;
  setLang: (next: LangId) => void;
  t: (key: UiKey, params?: Record<string, string | number>) => string;
  moduleName: (id: ModuleId) => string;
  unitName: (id: UnitId) => string;
  unitRole: (role: UnitConfig["role"]) => string;
  themeName: (id: ThemeId) => string;
  themeDesc: (id: ThemeId) => string;
  questTitle: (id: QuestId) => string;
  clanQuestTitle: (id: ClanQuestId) => string;
  starProductTitle: (id: string, fallback?: string) => string;
  starProductDesc: (id: string, fallback?: string) => string;
  cbbItemTitle: (id: CbbUpgradeId) => string;
  cbbItemDesc: (id: CbbUpgradeId) => string;
  chipName: (id: TacticalChipId) => string;
  chipDesc: (id: TacticalChipId) => string;
  synergyName: (id: SynergyBonus["id"]) => string;
  synergyDesc: (id: SynergyBonus["id"]) => string;
  inventoryItemName: (itemId: string, fallback?: string) => string;
  slotLabel: (slotId: string, fallback?: string) => string;
  modName: (itemId: string, fallback?: string) => string;
  formatCountdown: (totalSec: number, mode?: "season" | "comp") => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<LangId>(() => detectInitialLang());

  const setLang = useCallback((next: LangId) => {
    setLangState(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Ignore storage restriction
    }
  }, []);

  useEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.lang = lang;
    }
  }, [lang]);

  const value = useMemo<I18nContextValue>(() => {
    const dict = DICTIONARIES[lang] ?? DICTIONARIES[DEFAULT_LANG];
    const fallbackDict = DICTIONARIES[DEFAULT_LANG];

    const t = (key: UiKey, params?: Record<string, string | number>) => {
      const tpl = dict.ui[key] ?? fallbackDict.ui[key] ?? key;
      return interpolate(tpl, params);
    };

    return {
      lang,
      setLang,
      t,
      moduleName: (id) => dict.modules[id] ?? fallbackDict.modules[id] ?? id,
      unitName: (id) => dict.units[id] ?? fallbackDict.units[id] ?? id,
      unitRole: (role) => dict.roles[role] ?? fallbackDict.roles[role] ?? role,
      themeName: (id) => dict.themes[id]?.name ?? fallbackDict.themes[id]?.name ?? id,
      themeDesc: (id) => dict.themes[id]?.desc ?? fallbackDict.themes[id]?.desc ?? "",
      questTitle: (id) => dict.quests[id] ?? fallbackDict.quests[id] ?? id,
      clanQuestTitle: (id) => dict.clanQuests[id] ?? fallbackDict.clanQuests[id] ?? id,
      starProductTitle: (id, fb) =>
        dict.starProducts[id]?.title ?? fallbackDict.starProducts[id]?.title ?? fb ?? id,
      starProductDesc: (id, fb) =>
        dict.starProducts[id]?.desc ?? fallbackDict.starProducts[id]?.desc ?? fb ?? "",
      cbbItemTitle: (id) => dict.cbbItems[id]?.title ?? fallbackDict.cbbItems[id]?.title ?? id,
      cbbItemDesc: (id) => dict.cbbItems[id]?.desc ?? fallbackDict.cbbItems[id]?.desc ?? "",
      chipName: (id) => dict.chips[id]?.name ?? fallbackDict.chips[id]?.name ?? id,
      chipDesc: (id) => dict.chips[id]?.desc ?? fallbackDict.chips[id]?.desc ?? "",
      synergyName: (id) => dict.synergies[id]?.name ?? fallbackDict.synergies[id]?.name ?? id,
      synergyDesc: (id) => dict.synergies[id]?.desc ?? fallbackDict.synergies[id]?.desc ?? "",
      inventoryItemName: (itemId, fb) =>
        dict.inventoryItems[itemId] ?? fallbackDict.inventoryItems[itemId] ?? fb ?? itemId,
      slotLabel: (slotId, fb) =>
        dict.slotLabels[slotId] ?? fallbackDict.slotLabels[slotId] ?? fb ?? slotId,
      modName: (itemId, fb) =>
        dict.modNames[itemId] ?? fallbackDict.modNames[itemId] ?? fb ?? itemId,
      formatCountdown: (totalSec, mode = "comp") => {
        const s = Math.max(0, Math.floor(totalSec));
        const d = Math.floor(s / 86400);
        const h = Math.floor((s % 86400) / 3600);
        const m = Math.floor((s % 3600) / 60);
        const rem = s % 60;
        const uD = dict.ui.unitDay;
        const uH = dict.ui.unitHour;
        const uM = dict.ui.unitMin;
        const uS = dict.ui.unitSec;
        if (mode === "season") {
          if (d > 0) return `${d}${uD} ${String(h).padStart(2, "0")}${uH} ${String(m).padStart(2, "0")}${uM}`;
          return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
        }
        if (d > 0) return `${d}${uD} ${h}${uH} ${m}${uM}`;
        if (h > 0) return `${h}${uH} ${String(m).padStart(2, "0")}${uM}`;
        return `${m}${uM} ${String(rem).padStart(2, "0")}${uS}`;
      },
    };
  }, [lang, setLang]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error("useI18n must be used within I18nProvider");
  return ctx;
}
