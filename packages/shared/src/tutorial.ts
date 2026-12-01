export const TUTORIAL_STEP_IDS = [
  "upgrade_core",
  "unlock_quarry",
  "equip_item",
  "upgrade_unit",
  "play_match",
] as const;

export type TutorialStepId = (typeof TUTORIAL_STEP_IDS)[number];

export interface TutorialStepDef {
  id: TutorialStepId;
  order: number;
  rewardCredits: number;
  rewardCores: number;
  rewardGems: number;
  rewardEnergy: number;
  targetTab: "base" | "arena";
  targetSubTab?: "map" | "inventory";
  focusModuleId?: "energy_core" | "ore_quarry";
}

export const TUTORIAL_STEPS: readonly TutorialStepDef[] = [
  {
    id: "upgrade_core",
    order: 1,
    rewardCredits: 150,
    rewardCores: 2,
    rewardGems: 5,
    rewardEnergy: 0,
    targetTab: "base",
    targetSubTab: "map",
    focusModuleId: "energy_core",
  },
  {
    id: "unlock_quarry",
    order: 2,
    rewardCredits: 250,
    rewardCores: 3,
    rewardGems: 5,
    rewardEnergy: 0,
    targetTab: "base",
    targetSubTab: "map",
    focusModuleId: "ore_quarry",
  },
  {
    id: "equip_item",
    order: 3,
    rewardCredits: 350,
    rewardCores: 3,
    rewardGems: 8,
    rewardEnergy: 0,
    targetTab: "base",
    targetSubTab: "inventory",
  },
  {
    id: "upgrade_unit",
    order: 4,
    rewardCredits: 500,
    rewardCores: 4,
    rewardGems: 10,
    rewardEnergy: 0,
    targetTab: "arena",
  },
  {
    id: "play_match",
    order: 5,
    rewardCredits: 1000,
    rewardCores: 8,
    rewardGems: 20,
    rewardEnergy: 2,
    targetTab: "arena",
  },
];

export interface TutorialStepProgress {
  id: TutorialStepId;
  completed: boolean;
  claimed: boolean;
}

export interface TutorialState {
  dismissed: boolean;
  completedCount: number;
  claimedCount: number;
  totalCount: number;
  allClaimed: boolean;
  activeStepId: TutorialStepId | null;
  steps: TutorialStepProgress[];
}

export function getTutorialStepDef(stepId: TutorialStepId): TutorialStepDef {
  const found = TUTORIAL_STEPS.find((s) => s.id === stepId);
  if (!found) {
    throw new Error(`Unknown tutorial step: ${stepId}`);
  }
  return found;
}
