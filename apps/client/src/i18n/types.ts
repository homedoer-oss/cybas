import type {
  CbbUpgradeId,
  ModuleId,
  QuestId,
  SynergyBonus,
  TacticalChipId,
  UnitConfig,
  UnitId,
} from "@cyber-bastion/shared";
import type { ThemeId } from "../themes";

export type LangId = "en" | "uk" | "es" | "pt" | "ru" | "id";

export interface LanguageOption {
  id: LangId;
  nativeName: string;
  flag: string;
}

export const LANGUAGES: readonly LanguageOption[] = [
  { id: "en", nativeName: "English", flag: "🇬🇧" },
  { id: "uk", nativeName: "Українська", flag: "🇺🇦" },
  { id: "es", nativeName: "Español", flag: "🇪🇸" },
  { id: "pt", nativeName: "Português", flag: "🇧🇷" },
  { id: "ru", nativeName: "Русский", flag: "🇷🇺" },
  { id: "id", nativeName: "Bahasa Indonesia", flag: "🇮🇩" },
];

export const DEFAULT_LANG: LangId = "en";

export interface Translations {
  ui: {
    // App & Nav
    initializing: string;
    errorPrefix: string;
    authFailed: string;
    welcomeTitle: string;
    welcomeEarned: string;
    collectCredits: string;
    later: string;
    navBase: string;
    navArena: string;
    navClan: string;
    navTop: string;
    close: string;
    save: string;
    cancel: string;
    basic: string;
    unitSec: string;
    unitMin: string;
    unitHour: string;
    unitDay: string;
    loading3dViewer: string;
    loading3d: string;
    actionFailed: string;

    // HUD
    hudEnergyTitle: string;
    hudWalletTitle: string;
    hudSettingsTitle: string;
    hudSettingsAria: string;
    hudBaseCredits: string;

    // Settings
    settingsTitle: string;
    settingsSubtitle: string;
    settingsLanguageTitle: string;
    settingsLanguageSub: string;
    settingsNicknameTitle: string;
    settingsNicknameSub: string;
    settingsNicknamePlaceholder: string;
    settingsNicknameUpdated: string;
    nickErrForbiddenLink: string;
    nickErrTooShort: string;
    nickErrTooLong: string;
    nickErrInvalidChars: string;
    nickErrInvalid: string;
    settingsSoundTitle: string;
    settingsSoundSub: string;
    settingsSoundOn: string;
    settingsSoundOff: string;
    settingsThemesTitle: string;
    settingsThemeActive: string;

    // Wallet
    walletTitle: string;
    walletSubtitle: string;
    walletCredits: string;
    walletCores: string;
    walletGems: string;
    walletCbbToken: string;
    walletTonWallet: string;
    walletConnected: string;
    walletOffline: string;
    walletCopy: string;
    walletDisconnect: string;
    walletConnectDemo: string;
    walletPastePlaceholder: string;
    walletErrInvalidTon: string;
    walletErrConnectFirst: string;
    walletErrMinWithdraw: string;
    walletErrWithdrawLocked: string;
    walletErrNotEnoughCbb: string;
    walletErrInvalidTonPrefix: string;
    walletErrWithdrawGeneric: string;
    walletWithdrawTitle: string;
    walletUnlocked: string;
    walletLockedSeasons: string;
    walletWithdrawLockedDesc: string;
    walletAvailable: string;
    walletAmountPlaceholder: string;
    walletWithdrawBtn: string;
    walletLastRequest: string;
    walletQuickTopUp: string;
    walletTopUpViaBot: string;

    // Base & Map
    baseSeasonLabel: string;
    baseSubtabMap: string;
    baseSubtabInventory: string;
    baseStorageTitle: string;
    baseCollect: string;
    baseExpandStorageTitle: string;
    baseExpandStorageBtn: string;
    baseOverdriveTitle: string;
    baseReactorPulse: string;
    basePerTap: string;
    mapPlanetAlt: string;
    mapSectorLabel: string;
    mapZoomOut: string;
    mapZoomIn: string;
    mapCenterBase: string;
    mapBadgeCoreReq: string;
    mapBadgeReady: string;
    mapView3dTitle: string;
    mapFeeds: string;
    mapNeedCore: string;
    mapBuildFirst: string;
    mapReadyToBuild: string;
    mapToCore: string;
    mapToBuilding: string;
    mapUpgrade: string;
    mapBuild: string;
    mapBreakthroughTitle: string;
    mapBreakthrough: string;

    // Inventory
    invTitle: string;
    invSubtitle: string;
    invHidePool: string;
    invShowPool: string;
    invCatAll: string;
    invCatShield: string;
    invCatWeapon: string;
    invCatArmor: string;
    invCatCoils: string;
    invCatAmmo: string;
    invCatLabelShield: string;
    invCatLabelWeapon: string;
    invCatLabelArmor: string;
    invCatLabelCoils: string;
    invCatLabelAmmo: string;
    invEmptyTitle: string;
    invEmptySub: string;
    invHireFirst: string;
    invAlreadyEquipped: string;
    invEquipOn: string;
    invEquipArrow: string;
    invCatalogTitle: string;

    // 3D Modals
    mod3dIncomeBonus: string;
    mod3dLocked: string;
    mod3dNotHired: string;
    mod3dAutoRotate: string;
    mod3dResetCamera: string;
    mod3dHint: string;
    mod3dPrototype: string;
    mod3dIncomePerSec: string;
    mod3dMultiplier: string;
    mod3dTier: string;
    mod3dBreakthrough: string;
    mod3dNeedCore: string;
    mod3dBuildFirst: string;
    mod3dModuleModTitle: string;
    mod3dUnitModTitle: string;
    mod3dEquippedTag: string;
    mod3dOwnedTag: string;
    mod3dStorageTag: string;
    mod3dUnlockModuleFirst: string;
    mod3dInstalledOnModule: string;
    mod3dInstallBtn: string;
    mod3dBuyModuleModBtn: string;
    mod3dHireUnitFirst: string;
    mod3dNeedBuilding: string;
    mod3dInstalledOnUnit: string;
    mod3dEquipFromStorage: string;
    mod3dBuyAndEquip: string;
    mod3dInstallError: string;
    mod3dRange: string;
    mod3dAtkCd: string;

    // Arena
    arenaOpponent: string;
    arenaMaxUnitsError: string;
    arenaRound: string;
    arenaYou: string;
    arenaCombat: string;
    arenaFinal: string;
    arenaEnemyGhostTitle: string;
    arenaPlaced: string;
    arenaOpponentReady: string;
    arenaWaitingOpponent: string;
    arenaReadyDone: string;
    arenaToBattle: string;
    arenaSpeed: string;
    arenaSquadStats: string;
    arenaVictory: string;
    arenaDraw: string;
    arenaDefeat: string;
    arenaRewardsLine: string;
    arenaLootDrop: string;
    arenaReturnBase: string;
    arenaTitle: string;
    arenaSubtitle: string;
    arenaSearching: string;
    arenaFightAiNow: string;
    arenaRankedBtn: string;
    arenaAiBtn: string;
    arenaDuelTitle: string;
    arenaCreateDuel: string;
    arenaDuelCodeTag: string;
    arenaDuelShareText: string;
    arenaDuelPlaceholder: string;
    arenaJoinDuel: string;
    arenaInvalidDuelCode: string;
    arenaDronesHeader: string;
    arenaClickFor3d: string;
    arenaStarsTitle: string;
    arenaOpen3dAria: string;
    arenaBuildingLocked: string;
    arenaHire: string;
    arenaMatchmakingFailed: string;
    arenaBotMatchFailed: string;

    // Clan & Quests
    clanDailyQuests: string;
    clanProgressReward: string;
    clanClaimed: string;
    clanClaim: string;
    clanSyndicateTitle: string;
    clanSyndicateSub: string;
    clanMembersMmr: string;
    clanLeave: string;
    clanNamePlaceholder: string;
    clanTagPlaceholder: string;
    clanCreate: string;
    clanJoin: string;
    clanErrLoad: string;
    clanErrClaim: string;
    clanErrCreate: string;
    clanErrForbiddenLink: string;
    clanErrInvalidChars: string;
    clanErrLeave: string;
    clanErrJoin: string;

    // Shop & Leaderboard
    topTitle: string;
    topDailySub: string;
    topWeeklySub: string;
    topMmrSub: string;
    topModeAria: string;
    topTabDaily: string;
    topTabWeekly: string;
    topTabMmr: string;
    topYesterdayResult: string;
    topLastWeekResult: string;
    topRewardLabel: string;
    topPointsInfo: string;
    topYourRank: string;
    topPts: string;
    topLoadingTourney: string;
    topEmptyTourney: string;
    topLoadingRanking: string;
    topErrClaim: string;
    topReferralTitle: string;
    topReferralSub: string;
    topInvite: string;
    topInviteShareText: string;
    topStarsShopTitle: string;
    topShopUnavailable: string;
    topSeasonTitle: string;
    topSeasonDesc: string;
    topBalance: string;
    topSeasonEstimate: string;
    topAfterSeason1: string;
    topAfterSeason3: string;
    topCbbShop: string;
    topTonWithdraw: string;
    topCbbUpgradesTitle: string;
    topPersistsSeasons: string;
    topUnlocksAfterS1: string;
    topLockedS2: string;
    topErrBuyUnavailable: string;
    topErrCbbLocked: string;
    topErrMaxLevel: string;
    topTierTop: string;
  };
  modules: Record<ModuleId, string>;
  units: Record<UnitId, string>;
  roles: Record<UnitConfig["role"], string>;
  themes: Record<ThemeId, { name: string; desc: string }>;
  quests: Record<QuestId, string>;
  starProducts: Record<string, { title: string; desc: string }>;
  cbbItems: Record<CbbUpgradeId, { title: string; desc: string }>;
  chips: Record<TacticalChipId, { name: string; desc: string }>;
  synergies: Record<SynergyBonus["id"], { name: string; desc: string }>;
  inventoryItems: Record<string, string>;
  slotLabels: Record<string, string>;
  modNames: Record<string, string>;
}

export type UiKey = keyof Translations["ui"];
