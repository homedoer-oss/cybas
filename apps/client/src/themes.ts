export type ThemeId =
  | "orbital_tungsten"
  | "mars_foundry"
  | "emerald_protocol"
  | "void_amethyst"
  | "cyber_classic";

export interface ThemeConcept {
  id: ThemeId;
  nameUk: string;
  descUk: string;
  swatches: [string, string, string, string];
}

export const THEME_CONCEPTS: readonly ThemeConcept[] = [
  {
    id: "orbital_tungsten",
    nameUk: "Орбітальний вольфрам",
    descUk: "Графітовий титан, вольфрамове золото та холодний кобальт",
    swatches: ["#0b0e14", "#171d28", "#eab308", "#2dd4bf"],
  },
  {
    id: "mars_foundry",
    nameUk: "Марсіанська кузня",
    descUk: "Вулканічний базальт, розплавлена мідь і полум'яний акцент",
    swatches: ["#12090c", "#231318", "#fb923c", "#fb7185"],
  },
  {
    id: "emerald_protocol",
    nameUk: "Смарагдовий протокол",
    descUk: "Тактичний стелс, смарагд і фосфорний лайм",
    swatches: ["#07100c", "#11221a", "#10b981", "#a3e635"],
  },
  {
    id: "void_amethyst",
    nameUk: "Квантовий розлом",
    descUk: "Космічний обсидіан, електричний аметист і сонячний рожевий",
    swatches: ["#0c0816", "#1a1330", "#c084fc", "#f472b6"],
  },
  {
    id: "cyber_classic",
    nameUk: "Класичний неон",
    descUk: "Темно-синій космос, бірюза та смарагд",
    swatches: ["#080d1a", "#16223d", "#22d3ee", "#34d399"],
  },
];

const STORAGE_KEY = "cb_theme";
const DEFAULT_THEME: ThemeId = "orbital_tungsten";

export function getSavedTheme(): ThemeId {
  try {
    const raw = localStorage.getItem(STORAGE_KEY) as ThemeId | null;
    if (raw && THEME_CONCEPTS.some((t) => t.id === raw)) return raw;
  } catch {
    // Ignore storage restriction
  }
  return DEFAULT_THEME;
}

export function applyTheme(id: ThemeId): void {
  if (typeof document !== "undefined") {
    document.documentElement.dataset.theme = id;
  }
  try {
    localStorage.setItem(STORAGE_KEY, id);
  } catch {
    // Ignore storage restriction
  }
}
