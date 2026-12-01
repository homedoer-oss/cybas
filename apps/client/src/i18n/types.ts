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

export type LangId = "en" | "uk" | "es" | "pt" | "ru" | "id";

export interface LanguageOption {
  id: LangId;
  nativeName: string;
  flag: string;
}

export const LANGUAGES: readonly LanguageOption[] = [
  { id: "en", nativeName: "English", flag: "EN" },
  { id: "uk", nativeName: "Українська", flag: "UA" },
  { id: "es", nativeName: "Español", flag: "ES" },
  { id: "pt", nativeName: "Português", flag: "PT" },
  { id: "ru", nativeName: "Русский", flag: "RU" },
  { id: "id", nativeName: "Bahasa Indonesia", flag: "ID" },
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
    navMissions: string;
    navClan: string;
    navFriends: string;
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
    arenaSearchingSub: string;
    arenaSkipPlayback: string;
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
    adWatchEnergy: string;
    adWatchQuest: string;
    adUnavailable: string;
    adSkipped: string;
    adPending: string;
    adLimitReached: string;
    adEnergyGranted: string;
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
    topCopyLink: string;
    topCopied: string;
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

    // Tutorial & How to Play
    settingsGuideTitle: string;
    settingsGuideSub: string;
    settingsGuideOpenBtn: string;
    tutStepBadge: string;
    tutGuideBtn: string;
    tutSkipBtn: string;
    tutShowBannerBtn: string;
    tutGoBtn: string;
    tutClaimBtn: string;
    tutClaimedTag: string;
    tutReadyToClaim: string;
    tutAllDoneTitle: string;
    tutAllDoneSub: string;
    tutModalTitle: string;
    tutModalSubtitle: string;
    tutChecklistTitle: string;
    tutBasicsTitle: string;
    tutCardBaseTitle: string;
    tutCardBaseDesc: string;
    tutCardStorageTitle: string;
    tutCardStorageDesc: string;
    tutCardArenaTitle: string;
    tutCardArenaDesc: string;
    tutCardSocialTitle: string;
    tutCardSocialDesc: string;
    tutStepUpgradeCoreTitle: string;
    tutStepUpgradeCoreHint: string;
    tutStepUnlockQuarryTitle: string;
    tutStepUnlockQuarryHint: string;
    tutStepEquipItemTitle: string;
    tutStepEquipItemHint: string;
    tutStepUpgradeUnitTitle: string;
    tutStepUpgradeUnitHint: string;
    tutStepPlayMatchTitle: string;
    tutStepPlayMatchHint: string;
    openInTelegramDesc: string;
    openInTelegramBtn: string;
    authRetryBtn: string;
    invSalvageBtn: string;
    invSalvageTitle: string;
    arenaSquadPower: string;
    topReferralStats: string;
    dailyCheckinTitle: string;
    dailyStreakTag: string;
    dailyClaimBtn: string;
    dailyClaimedBtn: string;
    dailyDayLabel: string;
    arenaHistoryTitle: string;
    arenaHistoryEmpty: string;
    arenaHistoryWin: string;
    arenaHistoryLoss: string;
    arenaHistoryDraw: string;
    clanMembersTitle: string;
    clanOwnerTag: string;
    settingsNotifyTitle: string;
    settingsNotifySub: string;
    settingsNotifyOn: string;
    settingsNotifyOff: string;
    clanQuestsTitle: string;
    clanQuestsSub: string;
    clanQuestsNeedClan: string;
    friendsStatsTitle: string;
    friendsInvitedLabel: string;
    friendsEarnedCores: string;
    friendsEarnedGems: string;
    friendsListTitle: string;
    friendsListEmpty: string;
    friendsLoadErr: string;
    loaderTagline: string;
    loaderStepInit: string;
    loaderStepAuth: string;
    loaderStepSync: string;
    loaderSecureLabel: string;
  };
  modules: Record<ModuleId, string>;
  units: Record<UnitId, string>;
  roles: Record<UnitConfig["role"], string>;
  themes: Record<ThemeId, { name: string; desc: string }>;
  quests: Record<QuestId, string>;
  clanQuests: Record<ClanQuestId, string>;
  starProducts: Record<string, { title: string; desc: string }>;
  cbbItems: Record<CbbUpgradeId, { title: string; desc: string }>;
  chips: Record<TacticalChipId, { name: string; desc: string }>;
  synergies: Record<SynergyBonus["id"], { name: string; desc: string }>;
  inventoryItems: Record<string, string>;
  slotLabels: Record<string, string>;
  modNames: Record<string, string>;
}

export type UiKey = keyof Translations["ui"];
