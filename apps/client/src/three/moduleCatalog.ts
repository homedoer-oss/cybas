import { ModuleId } from "@cyber-bastion/shared";

export type ModuleSlotId = "core" | "addon" | "finish";

export interface ModuleEquipmentItem {
  id: string;
  slot: ModuleSlotId;
  nameUk: string;
  tagUk?: string;
  primaryColor: number;
  accentColor: number;
  style: string;
  /** Optional external .glb attachment path for future 3D assets */
  glbUrl?: string;
}

export interface ModuleSlotConfig {
  id: ModuleSlotId;
  labelUk: string;
  /** Expected socket/empty node name inside procedural rigs and future .glb models */
  socketName: string;
  items: ModuleEquipmentItem[];
}

export interface Module3DConfig {
  moduleId: ModuleId;
  /** Set to "/assets/models/modules/<id>.glb" once external 3D models are generated */
  glbUrl?: string;
  /** Target height in world units for auto-scaling external .glb models */
  targetHeight: number;
  slots: ModuleSlotConfig[];
  defaultLoadout: Record<ModuleSlotId, string>;
}

const FINISH_PRESETS: Record<string, ModuleEquipmentItem> = {
  bastion_steel: {
    id: "bastion_steel",
    slot: "finish",
    nameUk: "Бастіон",
    tagUk: "Стандарт",
    primaryColor: 0x1e293b,
    accentColor: 0x22d3ee,
    style: "standard",
  },
  industrial_amber: {
    id: "industrial_amber",
    slot: "finish",
    nameUk: "Пром-бурштин",
    tagUk: "Індустр",
    primaryColor: 0x27272a,
    accentColor: 0xfbbf24,
    style: "industrial",
  },
  emerald_tech: {
    id: "emerald_tech",
    slot: "finish",
    nameUk: "Біо-тех",
    tagUk: "Еко",
    primaryColor: 0x132a27,
    accentColor: 0x34d399,
    style: "ecotech",
  },
  quantum_violet: {
    id: "quantum_violet",
    slot: "finish",
    nameUk: "Квант",
    tagUk: "Еліт",
    primaryColor: 0x1e1b4b,
    accentColor: 0xc084fc,
    style: "quantum",
  },
  titanium_white: {
    id: "titanium_white",
    slot: "finish",
    nameUk: "Титан",
    tagUk: "Люкс",
    primaryColor: 0xcbd5e1,
    accentColor: 0x38bdf8,
    style: "titanium",
  },
};

/**
 * Base modules that have a Meshy-generated, optimized .glb in public/assets/models/modules/<id>.glb.
 * Modules not listed here use the procedural 3D building.
 */
const MESHY_MODULE_MODELS: ReadonlySet<ModuleId> = new Set<ModuleId>([
  "energy_core",
  "alloy_smelter",
  "assembly_line",
  "chip_lab",
  "drone_dock",
  "quantum_reactor",
  "ore_quarry",
  "arsenal_workshop",
  "silicon_mine",
  "shield_foundry",
]);

const MODULE_3D_CATALOG_BASE: Record<ModuleId, Module3DConfig> = {
  energy_core: {
    moduleId: "energy_core",
    targetHeight: 2.0,
    defaultLoadout: {
      core: "plasma_sphere",
      addon: "coolant_fins",
      finish: "bastion_steel",
    },
    slots: [
      {
        id: "core",
        labelUk: "Ядро",
        socketName: "socket_core",
        items: [
          {
            id: "plasma_sphere",
            slot: "core",
            nameUk: "Плазмосфера",
            tagUk: "Базове",
            primaryColor: 0x0f172a,
            accentColor: 0x22d3ee,
            style: "core_sphere",
          },
          {
            id: "fusion_torus",
            slot: "core",
            nameUk: "Термояд-тор",
            tagUk: "Потужне",
            primaryColor: 0x1e293b,
            accentColor: 0x34d399,
            style: "core_torus",
          },
          {
            id: "crystal_rod",
            slot: "core",
            nameUk: "Кристал-стрижень",
            tagUk: "Імпульс",
            primaryColor: 0x1e1b4b,
            accentColor: 0xfbbf24,
            style: "core_crystal",
          },
        ],
      },
      {
        id: "addon",
        labelUk: "Надбудова",
        socketName: "socket_addon",
        items: [
          {
            id: "coolant_fins",
            slot: "addon",
            nameUk: "Радіатори",
            primaryColor: 0x334155,
            accentColor: 0x22d3ee,
            style: "addon_fins",
          },
          {
            id: "relay_spire",
            slot: "addon",
            nameUk: "Ретранслятор",
            primaryColor: 0x1e293b,
            accentColor: 0x38bdf8,
            style: "addon_spire",
          },
          {
            id: "shield_dome",
            slot: "addon",
            nameUk: "Енергокупол",
            primaryColor: 0x0f2937,
            accentColor: 0x34d399,
            style: "addon_dome",
          },
        ],
      },
      {
        id: "finish",
        labelUk: "Корпус",
        socketName: "socket_finish",
        items: [
          FINISH_PRESETS.bastion_steel,
          FINISH_PRESETS.industrial_amber,
          FINISH_PRESETS.titanium_white,
        ],
      },
    ],
  },

  alloy_smelter: {
    moduleId: "alloy_smelter",
    targetHeight: 1.95,
    defaultLoadout: {
      core: "magma_crucible",
      addon: "twin_stacks",
      finish: "industrial_amber",
    },
    slots: [
      {
        id: "core",
        labelUk: "Піч",
        socketName: "socket_core",
        items: [
          {
            id: "magma_crucible",
            slot: "core",
            nameUk: "Магма-тигель",
            tagUk: "Базова",
            primaryColor: 0x27272a,
            accentColor: 0xf97316,
            style: "smelter_vat",
          },
          {
            id: "arc_furnace",
            slot: "core",
            nameUk: "Дугова піч",
            tagUk: "Вольт",
            primaryColor: 0x1e293b,
            accentColor: 0x22d3ee,
            style: "core_torus",
          },
          {
            id: "plasma_hearth",
            slot: "core",
            nameUk: "Плазма-горн",
            tagUk: "Титан",
            primaryColor: 0x18181b,
            accentColor: 0xfbbf24,
            style: "core_sphere",
          },
        ],
      },
      {
        id: "addon",
        labelUk: "Надбудова",
        socketName: "socket_addon",
        items: [
          {
            id: "twin_stacks",
            slot: "addon",
            nameUk: "Подвійні труби",
            primaryColor: 0x3f3f46,
            accentColor: 0xf97316,
            style: "addon_stacks",
          },
          {
            id: "gantry_crane",
            slot: "addon",
            nameUk: "Кран-балка",
            primaryColor: 0x27272a,
            accentColor: 0xfbbf24,
            style: "addon_arch",
          },
          {
            id: "vent_dome",
            slot: "addon",
            nameUk: "Фільтр-купол",
            primaryColor: 0x1e293b,
            accentColor: 0x34d399,
            style: "addon_dome",
          },
        ],
      },
      {
        id: "finish",
        labelUk: "Корпус",
        socketName: "socket_finish",
        items: [
          FINISH_PRESETS.industrial_amber,
          FINISH_PRESETS.bastion_steel,
          FINISH_PRESETS.titanium_white,
        ],
      },
    ],
  },

  assembly_line: {
    moduleId: "assembly_line",
    targetHeight: 1.85,
    defaultLoadout: {
      core: "robo_arm",
      addon: "scan_arch",
      finish: "bastion_steel",
    },
    slots: [
      {
        id: "core",
        labelUk: "Механізм",
        socketName: "socket_core",
        items: [
          {
            id: "robo_arm",
            slot: "core",
            nameUk: "Робо-рука",
            tagUk: "Базова",
            primaryColor: 0x334155,
            accentColor: 0x22d3ee,
            style: "robo_arm",
          },
          {
            id: "laser_welder",
            slot: "core",
            nameUk: "Лазер-зварка",
            tagUk: "Точна",
            primaryColor: 0x1e293b,
            accentColor: 0xfb7185,
            style: "laser_head",
          },
          {
            id: "mag_press",
            slot: "core",
            nameUk: "Магніт-прес",
            tagUk: "Швидкий",
            primaryColor: 0x27272a,
            accentColor: 0xfbbf24,
            style: "core_crystal",
          },
        ],
      },
      {
        id: "addon",
        labelUk: "Надбудова",
        socketName: "socket_addon",
        items: [
          {
            id: "scan_arch",
            slot: "addon",
            nameUk: "Портал-сканер",
            primaryColor: 0x1e293b,
            accentColor: 0x22d3ee,
            style: "addon_arch",
          },
          {
            id: "holo_screen",
            slot: "addon",
            nameUk: "Голо-монітор",
            primaryColor: 0x0f172a,
            accentColor: 0x34d399,
            style: "addon_holo",
          },
          {
            id: "cooling_fins",
            slot: "addon",
            nameUk: "Охолодження",
            primaryColor: 0x334155,
            accentColor: 0xfbbf24,
            style: "addon_fins",
          },
        ],
      },
      {
        id: "finish",
        labelUk: "Корпус",
        socketName: "socket_finish",
        items: [
          FINISH_PRESETS.bastion_steel,
          FINISH_PRESETS.industrial_amber,
          FINISH_PRESETS.emerald_tech,
        ],
      },
    ],
  },

  chip_lab: {
    moduleId: "chip_lab",
    targetHeight: 2.0,
    defaultLoadout: {
      core: "holo_cpu",
      addon: "sat_dish",
      finish: "emerald_tech",
    },
    slots: [
      {
        id: "core",
        labelUk: "Стенд",
        socketName: "socket_core",
        items: [
          {
            id: "holo_cpu",
            slot: "core",
            nameUk: "Голо-чіп",
            tagUk: "Базовий",
            primaryColor: 0x0f172a,
            accentColor: 0x34d399,
            style: "holo_cube",
          },
          {
            id: "nano_litho",
            slot: "core",
            nameUk: "Нано-літограф",
            tagUk: "Точний",
            primaryColor: 0x1e293b,
            accentColor: 0x22d3ee,
            style: "laser_head",
          },
          {
            id: "quantum_matrix",
            slot: "core",
            nameUk: "Квант-матриця",
            tagUk: "Еліт",
            primaryColor: 0x1e1b4b,
            accentColor: 0xc084fc,
            style: "core_crystal",
          },
        ],
      },
      {
        id: "addon",
        labelUk: "Надбудова",
        socketName: "socket_addon",
        items: [
          {
            id: "sat_dish",
            slot: "addon",
            nameUk: "Антена зв'язку",
            primaryColor: 0x334155,
            accentColor: 0x34d399,
            style: "addon_dish",
          },
          {
            id: "server_racks",
            slot: "addon",
            nameUk: "Голо-панель",
            primaryColor: 0x1e293b,
            accentColor: 0x22d3ee,
            style: "addon_holo",
          },
          {
            id: "emp_dome",
            slot: "addon",
            nameUk: "ЕМІ-екран",
            primaryColor: 0x132a27,
            accentColor: 0x34d399,
            style: "addon_dome",
          },
        ],
      },
      {
        id: "finish",
        labelUk: "Корпус",
        socketName: "socket_finish",
        items: [
          FINISH_PRESETS.emerald_tech,
          FINISH_PRESETS.titanium_white,
          FINISH_PRESETS.quantum_violet,
        ],
      },
    ],
  },

  drone_dock: {
    moduleId: "drone_dock",
    targetHeight: 1.9,
    defaultLoadout: {
      core: "scout_drone",
      addon: "radar_beacon",
      finish: "bastion_steel",
    },
    slots: [
      {
        id: "core",
        labelUk: "Дрон на доку",
        socketName: "socket_core",
        items: [
          {
            id: "scout_drone",
            slot: "core",
            nameUk: "Розвід-дрон",
            tagUk: "Легкий",
            primaryColor: 0x1e293b,
            accentColor: 0x22d3ee,
            style: "docked_drone_scout",
          },
          {
            id: "cargo_drone",
            slot: "core",
            nameUk: "Вантажний",
            tagUk: "Ресурс",
            primaryColor: 0x27272a,
            accentColor: 0xfbbf24,
            style: "docked_drone_cargo",
          },
          {
            id: "combat_drone",
            slot: "core",
            nameUk: "Бойовий дрон",
            tagUk: "Штурм",
            primaryColor: 0x1e1b4b,
            accentColor: 0xfb7185,
            style: "docked_drone_combat",
          },
        ],
      },
      {
        id: "addon",
        labelUk: "Надбудова",
        socketName: "socket_addon",
        items: [
          {
            id: "radar_beacon",
            slot: "addon",
            nameUk: "Маяк-радар",
            primaryColor: 0x334155,
            accentColor: 0x22d3ee,
            style: "addon_dish",
          },
          {
            id: "hangar_arch",
            slot: "addon",
            nameUk: "Ангарна арка",
            primaryColor: 0x1e293b,
            accentColor: 0x38bdf8,
            style: "addon_arch",
          },
          {
            id: "charge_pylons",
            slot: "addon",
            nameUk: "Заряд-пілони",
            primaryColor: 0x27272a,
            accentColor: 0x34d399,
            style: "addon_fins",
          },
        ],
      },
      {
        id: "finish",
        labelUk: "Корпус",
        socketName: "socket_finish",
        items: [
          FINISH_PRESETS.bastion_steel,
          FINISH_PRESETS.titanium_white,
          FINISH_PRESETS.industrial_amber,
        ],
      },
    ],
  },

  quantum_reactor: {
    moduleId: "quantum_reactor",
    targetHeight: 2.15,
    defaultLoadout: {
      core: "singularity_orb",
      addon: "gravity_rings",
      finish: "quantum_violet",
    },
    slots: [
      {
        id: "core",
        labelUk: "Сингулярність",
        socketName: "socket_core",
        items: [
          {
            id: "singularity_orb",
            slot: "core",
            nameUk: "Квантове ядро",
            tagUk: "Базове",
            primaryColor: 0x0f172a,
            accentColor: 0xc084fc,
            style: "core_sphere",
          },
          {
            id: "hyper_torus",
            slot: "core",
            nameUk: "Гіпер-тор",
            tagUk: "Резонанс",
            primaryColor: 0x1e1b4b,
            accentColor: 0x22d3ee,
            style: "core_torus",
          },
          {
            id: "dark_crystal",
            slot: "core",
            nameUk: "Темний кристал",
            tagUk: "Ультра",
            primaryColor: 0x18181b,
            accentColor: 0xfb7185,
            style: "core_crystal",
          },
        ],
      },
      {
        id: "addon",
        labelUk: "Стабілізатор",
        socketName: "socket_addon",
        items: [
          {
            id: "gravity_rings",
            slot: "addon",
            nameUk: "Граві-кільця",
            primaryColor: 0x1e1b4b,
            accentColor: 0xc084fc,
            style: "addon_rings",
          },
          {
            id: "beam_spire",
            slot: "addon",
            nameUk: "Променевий шпиль",
            primaryColor: 0x1e293b,
            accentColor: 0x22d3ee,
            style: "addon_spire",
          },
          {
            id: "containment_dome",
            slot: "addon",
            nameUk: "Стримувач",
            primaryColor: 0x18181b,
            accentColor: 0xfbbf24,
            style: "addon_dome",
          },
        ],
      },
      {
        id: "finish",
        labelUk: "Корпус",
        socketName: "socket_finish",
        items: [
          FINISH_PRESETS.quantum_violet,
          FINISH_PRESETS.bastion_steel,
          FINISH_PRESETS.titanium_white,
        ],
      },
    ],
  },

  ore_quarry: {
    moduleId: "ore_quarry",
    targetHeight: 1.85,
    defaultLoadout: {
      core: "robo_arm",
      addon: "twin_stacks",
      finish: "industrial_amber",
    },
    slots: [
      {
        id: "core",
        labelUk: "Бур",
        socketName: "socket_core",
        items: [
          {
            id: "robo_arm",
            slot: "core",
            nameUk: "Гідро-бур",
            tagUk: "Базовий",
            primaryColor: 0x27272a,
            accentColor: 0xf59e0b,
            style: "robo_arm",
          },
          {
            id: "laser_welder",
            slot: "core",
            nameUk: "Плазмо-різак",
            tagUk: "Форсаж",
            primaryColor: 0x1e293b,
            accentColor: 0xfb7185,
            style: "laser_head",
          },
          {
            id: "mag_press",
            slot: "core",
            nameUk: "Вібро-колун",
            tagUk: "Еліт",
            primaryColor: 0x18181b,
            accentColor: 0xfbbf24,
            style: "core_crystal",
          },
        ],
      },
      {
        id: "addon",
        labelUk: "Бункер",
        socketName: "socket_addon",
        items: [
          {
            id: "twin_stacks",
            slot: "addon",
            nameUk: "Витяжки руди",
            primaryColor: 0x3f3f46,
            accentColor: 0xf59e0b,
            style: "addon_stacks",
          },
          {
            id: "gantry_crane",
            slot: "addon",
            nameUk: "Кран-перевантаж",
            primaryColor: 0x27272a,
            accentColor: 0xfbbf24,
            style: "addon_arch",
          },
          {
            id: "cooling_fins",
            slot: "addon",
            nameUk: "Охолодження",
            primaryColor: 0x334155,
            accentColor: 0x34d399,
            style: "addon_fins",
          },
        ],
      },
      {
        id: "finish",
        labelUk: "Корпус",
        socketName: "socket_finish",
        items: [
          FINISH_PRESETS.industrial_amber,
          FINISH_PRESETS.bastion_steel,
          FINISH_PRESETS.titanium_white,
        ],
      },
    ],
  },

  arsenal_workshop: {
    moduleId: "arsenal_workshop",
    targetHeight: 1.9,
    defaultLoadout: {
      core: "laser_welder",
      addon: "scan_arch",
      finish: "bastion_steel",
    },
    slots: [
      {
        id: "core",
        labelUk: "Стенд",
        socketName: "socket_core",
        items: [
          {
            id: "laser_welder",
            slot: "core",
            nameUk: "Токар-лазер",
            tagUk: "Базовий",
            primaryColor: 0x1e293b,
            accentColor: 0xfb7185,
            style: "laser_head",
          },
          {
            id: "arc_furnace",
            slot: "core",
            nameUk: "Пресова матриця",
            tagUk: "Боєзапас",
            primaryColor: 0x27272a,
            accentColor: 0xf97316,
            style: "core_torus",
          },
          {
            id: "combat_drone",
            slot: "core",
            nameUk: "Дрон-випробувач",
            tagUk: "Еліт",
            primaryColor: 0x1e1b4b,
            accentColor: 0xfbbf24,
            style: "docked_drone_combat",
          },
        ],
      },
      {
        id: "addon",
        labelUk: "Захист",
        socketName: "socket_addon",
        items: [
          {
            id: "scan_arch",
            slot: "addon",
            nameUk: "Стенд калібру",
            primaryColor: 0x1e293b,
            accentColor: 0xfb7185,
            style: "addon_arch",
          },
          {
            id: "holo_screen",
            slot: "addon",
            nameUk: "Броне-монітор",
            primaryColor: 0x0f172a,
            accentColor: 0x22d3ee,
            style: "addon_holo",
          },
          {
            id: "vent_dome",
            slot: "addon",
            nameUk: "Броне-купол",
            primaryColor: 0x27272a,
            accentColor: 0xfbbf24,
            style: "addon_dome",
          },
        ],
      },
      {
        id: "finish",
        labelUk: "Корпус",
        socketName: "socket_finish",
        items: [
          FINISH_PRESETS.bastion_steel,
          FINISH_PRESETS.industrial_amber,
          FINISH_PRESETS.titanium_white,
        ],
      },
    ],
  },

  silicon_mine: {
    moduleId: "silicon_mine",
    targetHeight: 2.0,
    defaultLoadout: {
      core: "crystal_rod",
      addon: "sat_dish",
      finish: "bastion_steel",
    },
    slots: [
      {
        id: "core",
        labelUk: "Екстрактор",
        socketName: "socket_core",
        items: [
          {
            id: "crystal_rod",
            slot: "core",
            nameUk: "Кремнієвий шпиль",
            tagUk: "Базовий",
            primaryColor: 0x0f172a,
            accentColor: 0x38bdf8,
            style: "core_crystal",
          },
          {
            id: "nano_litho",
            slot: "core",
            nameUk: "Лазер-різець",
            tagUk: "Точний",
            primaryColor: 0x1e293b,
            accentColor: 0x22d3ee,
            style: "laser_head",
          },
          {
            id: "quantum_matrix",
            slot: "core",
            nameUk: "Квантовий бур",
            tagUk: "Еліт",
            primaryColor: 0x1e1b4b,
            accentColor: 0xc084fc,
            style: "holo_cube",
          },
        ],
      },
      {
        id: "addon",
        labelUk: "Сканер",
        socketName: "socket_addon",
        items: [
          {
            id: "sat_dish",
            slot: "addon",
            nameUk: "Гео-радар",
            primaryColor: 0x334155,
            accentColor: 0x38bdf8,
            style: "addon_dish",
          },
          {
            id: "relay_spire",
            slot: "addon",
            nameUk: "Релейна вежа",
            primaryColor: 0x1e293b,
            accentColor: 0x22d3ee,
            style: "addon_spire",
          },
          {
            id: "server_racks",
            slot: "addon",
            nameUk: "Телеметрія",
            primaryColor: 0x0f172a,
            accentColor: 0x34d399,
            style: "addon_holo",
          },
        ],
      },
      {
        id: "finish",
        labelUk: "Корпус",
        socketName: "socket_finish",
        items: [
          FINISH_PRESETS.bastion_steel,
          FINISH_PRESETS.emerald_tech,
          FINISH_PRESETS.titanium_white,
        ],
      },
    ],
  },

  shield_foundry: {
    moduleId: "shield_foundry",
    targetHeight: 2.0,
    defaultLoadout: {
      core: "plasma_sphere",
      addon: "shield_dome",
      finish: "emerald_tech",
    },
    slots: [
      {
        id: "core",
        labelUk: "Емітер",
        socketName: "socket_core",
        items: [
          {
            id: "plasma_sphere",
            slot: "core",
            nameUk: "Дефлектор-ядро",
            tagUk: "Базовий",
            primaryColor: 0x0f2937,
            accentColor: 0x2dd4bf,
            style: "core_sphere",
          },
          {
            id: "fusion_torus",
            slot: "core",
            nameUk: "Тор Егіди",
            tagUk: "Бар'єр",
            primaryColor: 0x1e293b,
            accentColor: 0x22d3ee,
            style: "core_torus",
          },
          {
            id: "hyper_torus",
            slot: "core",
            nameUk: "Мега-генератор",
            tagUk: "Еліт",
            primaryColor: 0x1e1b4b,
            accentColor: 0x34d399,
            style: "core_crystal",
          },
        ],
      },
      {
        id: "addon",
        labelUk: "Контур",
        socketName: "socket_addon",
        items: [
          {
            id: "shield_dome",
            slot: "addon",
            nameUk: "Силовий купол",
            primaryColor: 0x0f2937,
            accentColor: 0x2dd4bf,
            style: "addon_dome",
          },
          {
            id: "gravity_rings",
            slot: "addon",
            nameUk: "Кільця поля",
            primaryColor: 0x1e293b,
            accentColor: 0x22d3ee,
            style: "addon_rings",
          },
          {
            id: "emp_dome",
            slot: "addon",
            nameUk: "ЕМІ-стабілізатор",
            primaryColor: 0x132a27,
            accentColor: 0x34d399,
            style: "addon_spire",
          },
        ],
      },
      {
        id: "finish",
        labelUk: "Корпус",
        socketName: "socket_finish",
        items: [
          FINISH_PRESETS.emerald_tech,
          FINISH_PRESETS.bastion_steel,
          FINISH_PRESETS.quantum_violet,
        ],
      },
    ],
  },
};

export const MODULE_3D_CATALOG: Record<ModuleId, Module3DConfig> = Object.fromEntries(
  (Object.entries(MODULE_3D_CATALOG_BASE) as [ModuleId, Module3DConfig][]).map(([id, cfg]) => [
    id,
    MESHY_MODULE_MODELS.has(id) ? { ...cfg, glbUrl: cfg.glbUrl ?? `/assets/models/modules/${id}.glb` } : cfg,
  ]),
) as Record<ModuleId, Module3DConfig>;

const STORAGE_PREFIX = "cyber_bastion_module_loadout_v1_";

export type ModuleLoadout = Record<ModuleSlotId, string>;

export function loadSavedModuleLoadout(moduleId: ModuleId): ModuleLoadout {
  const cfg = MODULE_3D_CATALOG[moduleId];
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${moduleId}`);
    if (!raw) return { ...cfg.defaultLoadout };
    const parsed = JSON.parse(raw) as Partial<ModuleLoadout>;
    return {
      core: parsed.core ?? cfg.defaultLoadout.core,
      addon: parsed.addon ?? cfg.defaultLoadout.addon,
      finish: parsed.finish ?? cfg.defaultLoadout.finish,
    };
  } catch {
    return { ...cfg.defaultLoadout };
  }
}

export function saveModuleLoadout(moduleId: ModuleId, loadout: ModuleLoadout): void {
  try {
    window.localStorage.setItem(`${STORAGE_PREFIX}${moduleId}`, JSON.stringify(loadout));
  } catch {
    // Ignore storage quota or private mode errors
  }
}
