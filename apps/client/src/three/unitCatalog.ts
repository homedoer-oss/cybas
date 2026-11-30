import { UnitId } from "@cyber-bastion/shared";

export type EquipmentSlotId = "offhand" | "weapon" | "chassis";

export interface EquipmentItem {
  id: string;
  slot: EquipmentSlotId;
  nameUk: string;
  tagUk?: string;
  primaryColor: number;
  accentColor: number;
  style: string;
  /** Optional external .glb attachment path for future 3D assets (e.g. "/assets/models/items/titan_shield.glb") */
  glbUrl?: string;
}

export interface EquipmentSlotConfig {
  id: EquipmentSlotId;
  labelUk: string;
  /** Expected socket/empty node name inside both procedural rigs and future .glb models */
  socketName: string;
  items: EquipmentItem[];
}

export interface Unit3DConfig {
  unitId: UnitId;
  /** Set to "/assets/models/units/<id>.glb" once external 3D models are generated */
  glbUrl?: string;
  /** Target height in world units for auto-scaling external .glb models */
  targetHeight: number;
  slots: EquipmentSlotConfig[];
  defaultLoadout: Record<EquipmentSlotId, string>;
}

const CHASSIS_PRESETS: Record<string, EquipmentItem> = {
  bastion_blue: {
    id: "bastion_blue",
    slot: "chassis",
    nameUk: "Бастіон",
    tagUk: "Стандарт",
    primaryColor: 0x1e293b,
    accentColor: 0x22d3ee,
    style: "standard",
  },
  obsidian_gold: {
    id: "obsidian_gold",
    slot: "chassis",
    nameUk: "Обсидіан",
    tagUk: "Еліт",
    primaryColor: 0x18181b,
    accentColor: 0xfbbf24,
    style: "elite",
  },
  arctic_white: {
    id: "arctic_white",
    slot: "chassis",
    nameUk: "Арктика",
    tagUk: "Титан",
    primaryColor: 0xdbeafe,
    accentColor: 0x34d399,
    style: "arctic",
  },
  violet_stealth: {
    id: "violet_stealth",
    slot: "chassis",
    nameUk: "Тінь",
    tagUk: "Стелс",
    primaryColor: 0x1e1b4b,
    accentColor: 0xc084fc,
    style: "stealth",
  },
  crimson_oni: {
    id: "crimson_oni",
    slot: "chassis",
    nameUk: "Кримсон",
    tagUk: "Штурм",
    primaryColor: 0x2a1218,
    accentColor: 0xfb7185,
    style: "crimson",
  },
  emerald_medic: {
    id: "emerald_medic",
    slot: "chassis",
    nameUk: "Медкор",
    tagUk: "Підтримка",
    primaryColor: 0x132a27,
    accentColor: 0x34d399,
    style: "medic",
  },
  tesla_cobalt: {
    id: "tesla_cobalt",
    slot: "chassis",
    nameUk: "Кобальт",
    tagUk: "Вольт",
    primaryColor: 0x172554,
    accentColor: 0x38bdf8,
    style: "cobalt",
  },
};

/**
 * Units that already have a Meshy-generated, optimized .glb in public/assets/models/units.
 * Units not listed here use the procedural 3D prototype.
 */
const MESHY_UNIT_MODELS: ReadonlySet<UnitId> = new Set<UnitId>([
  "shield_guard",
  "rail_sniper",
  "phantom_blade",
  "field_medic",
  "tesla_drone",
  "rocket_trooper",
  "cryo_titan",
  "plasma_reaper",
  "aegis_sentinel",
]);

/**
 * Equipment items that already have an external .glb in public/assets/models/items/<id>.glb.
 * Add item IDs here as you export 3D models to automatically enable them in both Unit3DModal and Item3DModal.
 */
const MESHY_ITEM_MODELS: ReadonlySet<string> = new Set<string>([
  "aegis_ring",
  "aegis_std",
  "ammo_pack",
  "arctic_white",
  "bastion_blue",
  "bastion_projector",
  "bio_drone",
  "blink_thrusters",
  "crimson_glaive",
  "crimson_oni",
  "cryo_core",
  "cryo_hammer",
  "cryo_lance",
  "cryo_repair",
  "cyber_katana",
  "dash_wings",
  "emerald_medic",
  "emp_spire",
  "frost_buckler",
  "glacier_maul",
  "holo_visor",
  "holo_wings",
  "ice_aegis",
  "kinetic_hammer",
  "mantis_blades",
  "med_pack",
  "mk1_railgun",
  "nanite_beam",
  "nanite_matrix",
  "nuke_launcher",
  "obsidian_gold",
  "orbital_beacon",
  "overcharge_ring",
  "phase_pack",
  "plasma_cannon",
  "plasma_core",
  "plasma_lance",
  "plasma_wall",
  "pulse_staff",
  "quantum_orb",
  "radar_pod",
  "reactor_halo",
  "reaper_halberd",
  "rocket_launcher",
  "salvo_pod",
  "sentinel_core",
  "shield_gen",
  "shock_baton",
  "std_ice_mace",
  "std_ice_shield",
  "std_pack",
  "stealth_fin",
  "stealth_shroud",
  "target_drone",
  "tesla_cobalt",
  "titan_tower",
  "twin_arc",
  "twin_scythes",
  "violet_stealth",
  "void_daggers",
  "vortex_thrusters",
]);

const UNIT_3D_CATALOG_BASE: Record<UnitId, Unit3DConfig> = {
  shield_guard: {
    unitId: "shield_guard",
    targetHeight: 2.1,
    defaultLoadout: {
      offhand: "aegis_std",
      weapon: "shock_baton",
      chassis: "bastion_blue",
    },
    slots: [
      {
        id: "offhand",
        labelUk: "Щит",
        socketName: "socket_offhand",
        items: [
          {
            id: "aegis_std",
            slot: "offhand",
            nameUk: "Егіда МК-1",
            tagUk: "Базовий",
            primaryColor: 0x1e3a5f,
            accentColor: 0x22d3ee,
            style: "hex_shield",
          },
          {
            id: "plasma_wall",
            slot: "offhand",
            nameUk: "Плазмобар'єр",
            tagUk: "Енерго",
            primaryColor: 0x0f2937,
            accentColor: 0x34d399,
            style: "plasma_shield",
          },
          {
            id: "titan_tower",
            slot: "offhand",
            nameUk: "Титанова вежа",
            tagUk: "Важкий",
            primaryColor: 0x27272a,
            accentColor: 0xfbbf24,
            style: "tower_shield",
          },
        ],
      },
      {
        id: "weapon",
        labelUk: "Зброя",
        socketName: "socket_weapon",
        items: [
          {
            id: "shock_baton",
            slot: "weapon",
            nameUk: "Шок-жезл",
            primaryColor: 0x334155,
            accentColor: 0x22d3ee,
            style: "baton",
          },
          {
            id: "plasma_lance",
            slot: "weapon",
            nameUk: "Плазмоспис",
            primaryColor: 0x1e293b,
            accentColor: 0x38bdf8,
            style: "lance",
          },
          {
            id: "kinetic_hammer",
            slot: "weapon",
            nameUk: "Кінет-молот",
            primaryColor: 0x27272a,
            accentColor: 0xfbbf24,
            style: "hammer",
          },
        ],
      },
      {
        id: "chassis",
        labelUk: "Броня",
        socketName: "socket_chassis",
        items: [
          CHASSIS_PRESETS.bastion_blue,
          CHASSIS_PRESETS.obsidian_gold,
          CHASSIS_PRESETS.arctic_white,
        ],
      },
    ],
  },

  rail_sniper: {
    unitId: "rail_sniper",
    targetHeight: 2.05,
    defaultLoadout: {
      weapon: "mk1_railgun",
      offhand: "holo_visor",
      chassis: "bastion_blue",
    },
    slots: [
      {
        id: "weapon",
        labelUk: "Гвинтівка",
        socketName: "socket_weapon",
        items: [
          {
            id: "mk1_railgun",
            slot: "weapon",
            nameUk: "Рейкотрон МК-1",
            primaryColor: 0x334155,
            accentColor: 0x22d3ee,
            style: "railgun",
          },
          {
            id: "cryo_lance",
            slot: "weapon",
            nameUk: "Кріо-спис",
            primaryColor: 0x1e3a5f,
            accentColor: 0x67e8f9,
            style: "cryo_rifle",
          },
          {
            id: "plasma_cannon",
            slot: "weapon",
            nameUk: "Плазма-ствол",
            primaryColor: 0x27272a,
            accentColor: 0xfb7185,
            style: "heavy_sniper",
          },
        ],
      },
      {
        id: "offhand",
        labelUk: "Модуль",
        socketName: "socket_offhand",
        items: [
          {
            id: "holo_visor",
            slot: "offhand",
            nameUk: "Сенсор-крило",
            primaryColor: 0x1e293b,
            accentColor: 0x22d3ee,
            style: "sensor_fin",
          },
          {
            id: "target_drone",
            slot: "offhand",
            nameUk: "Дрон-навідник",
            primaryColor: 0x334155,
            accentColor: 0xfbbf24,
            style: "spotter_pod",
          },
          {
            id: "stealth_fin",
            slot: "offhand",
            nameUk: "Термо-щиток",
            primaryColor: 0x1f2937,
            accentColor: 0x34d399,
            style: "shoulder_shield",
          },
        ],
      },
      {
        id: "chassis",
        labelUk: "Броня",
        socketName: "socket_chassis",
        items: [
          CHASSIS_PRESETS.bastion_blue,
          CHASSIS_PRESETS.crimson_oni,
          CHASSIS_PRESETS.arctic_white,
        ],
      },
    ],
  },

  phantom_blade: {
    unitId: "phantom_blade",
    targetHeight: 2.0,
    defaultLoadout: {
      weapon: "cyber_katana",
      offhand: "phase_pack",
      chassis: "violet_stealth",
    },
    slots: [
      {
        id: "weapon",
        labelUk: "Клинки",
        socketName: "socket_weapon",
        items: [
          {
            id: "cyber_katana",
            slot: "weapon",
            nameUk: "Кібер-катани",
            primaryColor: 0x1e293b,
            accentColor: 0xc084fc,
            style: "dual_katana",
          },
          {
            id: "mantis_blades",
            slot: "weapon",
            nameUk: "Леза Мантіс",
            primaryColor: 0x27272a,
            accentColor: 0xfb7185,
            style: "mantis",
          },
          {
            id: "void_daggers",
            slot: "weapon",
            nameUk: "Клинки Пустоти",
            primaryColor: 0x0f172a,
            accentColor: 0x22d3ee,
            style: "void_blades",
          },
        ],
      },
      {
        id: "offhand",
        labelUk: "Прискорювач",
        socketName: "socket_offhand",
        items: [
          {
            id: "phase_pack",
            slot: "offhand",
            nameUk: "Фазовий ранець",
            primaryColor: 0x1e1b4b,
            accentColor: 0xc084fc,
            style: "phase_pack",
          },
          {
            id: "holo_wings",
            slot: "offhand",
            nameUk: "Голо-крила",
            primaryColor: 0x1e293b,
            accentColor: 0x22d3ee,
            style: "holo_wings",
          },
          {
            id: "blink_thrusters",
            slot: "offhand",
            nameUk: "Блінк-турбіни",
            primaryColor: 0x27272a,
            accentColor: 0xfb7185,
            style: "thrusters",
          },
        ],
      },
      {
        id: "chassis",
        labelUk: "Броня",
        socketName: "socket_chassis",
        items: [
          CHASSIS_PRESETS.violet_stealth,
          CHASSIS_PRESETS.crimson_oni,
          CHASSIS_PRESETS.obsidian_gold,
        ],
      },
    ],
  },

  field_medic: {
    unitId: "field_medic",
    targetHeight: 1.95,
    defaultLoadout: {
      weapon: "nanite_beam",
      offhand: "med_pack",
      chassis: "emerald_medic",
    },
    slots: [
      {
        id: "weapon",
        labelUk: "Емітер",
        socketName: "socket_weapon",
        items: [
          {
            id: "nanite_beam",
            slot: "weapon",
            nameUk: "Наніт-промінь",
            primaryColor: 0x1e293b,
            accentColor: 0x34d399,
            style: "emitter",
          },
          {
            id: "cryo_repair",
            slot: "weapon",
            nameUk: "Кріо-ремонт",
            primaryColor: 0x1e3a5f,
            accentColor: 0x22d3ee,
            style: "repair_gun",
          },
          {
            id: "pulse_staff",
            slot: "weapon",
            nameUk: "Імпульс-посох",
            primaryColor: 0x27272a,
            accentColor: 0xfbbf24,
            style: "med_staff",
          },
        ],
      },
      {
        id: "offhand",
        labelUk: "Модуль",
        socketName: "socket_offhand",
        items: [
          {
            id: "med_pack",
            slot: "offhand",
            nameUk: "Мед-капсула",
            primaryColor: 0x132a27,
            accentColor: 0x34d399,
            style: "med_pack",
          },
          {
            id: "bio_drone",
            slot: "offhand",
            nameUk: "Біо-дрон",
            primaryColor: 0x1e293b,
            accentColor: 0x22d3ee,
            style: "spotter_pod",
          },
          {
            id: "shield_gen",
            slot: "offhand",
            nameUk: "Генератор щита",
            primaryColor: 0x27272a,
            accentColor: 0xfbbf24,
            style: "shield_emitter",
          },
        ],
      },
      {
        id: "chassis",
        labelUk: "Броня",
        socketName: "socket_chassis",
        items: [
          CHASSIS_PRESETS.emerald_medic,
          CHASSIS_PRESETS.arctic_white,
          CHASSIS_PRESETS.bastion_blue,
        ],
      },
    ],
  },

  tesla_drone: {
    unitId: "tesla_drone",
    targetHeight: 1.9,
    defaultLoadout: {
      weapon: "twin_arc",
      offhand: "plasma_core",
      chassis: "tesla_cobalt",
    },
    slots: [
      {
        id: "weapon",
        labelUk: "Котушки",
        socketName: "socket_weapon",
        items: [
          {
            id: "twin_arc",
            slot: "weapon",
            nameUk: "Подвійні дуги",
            primaryColor: 0x1e3a5f,
            accentColor: 0x38bdf8,
            style: "twin_coils",
          },
          {
            id: "overcharge_ring",
            slot: "weapon",
            nameUk: "Кільце розгону",
            primaryColor: 0x1e293b,
            accentColor: 0x22d3ee,
            style: "arc_ring",
          },
          {
            id: "emp_spire",
            slot: "weapon",
            nameUk: "ЕМІ-шпиль",
            primaryColor: 0x27272a,
            accentColor: 0xfbbf24,
            style: "emp_spire",
          },
        ],
      },
      {
        id: "offhand",
        labelUk: "Ядро",
        socketName: "socket_offhand",
        items: [
          {
            id: "plasma_core",
            slot: "offhand",
            nameUk: "Плазмоядро",
            primaryColor: 0x0f172a,
            accentColor: 0x38bdf8,
            style: "core_sphere",
          },
          {
            id: "quantum_orb",
            slot: "offhand",
            nameUk: "Квантова сфера",
            primaryColor: 0x1e1b4b,
            accentColor: 0xc084fc,
            style: "core_octa",
          },
          {
            id: "cryo_core",
            slot: "offhand",
            nameUk: "Кріо-кристал",
            primaryColor: 0x0f2937,
            accentColor: 0x34d399,
            style: "core_crystal",
          },
        ],
      },
      {
        id: "chassis",
        labelUk: "Корпус",
        socketName: "socket_chassis",
        items: [
          CHASSIS_PRESETS.tesla_cobalt,
          CHASSIS_PRESETS.obsidian_gold,
          CHASSIS_PRESETS.violet_stealth,
        ],
      },
    ],
  },

  rocket_trooper: {
    unitId: "rocket_trooper",
    targetHeight: 2.05,
    defaultLoadout: {
      weapon: "rocket_launcher",
      offhand: "std_pack",
      chassis: "bastion_blue",
    },
    slots: [
      {
        id: "weapon",
        labelUk: "Пускова",
        socketName: "socket_weapon",
        items: [
          {
            id: "rocket_launcher",
            slot: "weapon",
            nameUk: "Ракетниця МК-1",
            tagUk: "Базова",
            primaryColor: 0x334155,
            accentColor: 0xfb7185,
            style: "heavy_sniper",
          },
          {
            id: "salvo_pod",
            slot: "weapon",
            nameUk: "Залповий блок",
            tagUk: "AoE",
            primaryColor: 0x1e293b,
            accentColor: 0xfbbf24,
            style: "railgun",
          },
          {
            id: "nuke_launcher",
            slot: "weapon",
            nameUk: "Термо-базука",
            tagUk: "Еліт",
            primaryColor: 0x27272a,
            accentColor: 0xf97316,
            style: "hammer",
          },
        ],
      },
      {
        id: "offhand",
        labelUk: "Боєкомплект",
        socketName: "socket_offhand",
        items: [
          {
            id: "std_pack",
            slot: "offhand",
            nameUk: "Касета ракет",
            primaryColor: 0x1e293b,
            accentColor: 0xfb7185,
            style: "med_pack",
          },
          {
            id: "ammo_pack",
            slot: "offhand",
            nameUk: "Броне-ракети",
            primaryColor: 0x27272a,
            accentColor: 0xfbbf24,
            style: "thrusters",
          },
          {
            id: "radar_pod",
            slot: "offhand",
            nameUk: "Радар-навідник",
            primaryColor: 0x1e293b,
            accentColor: 0x22d3ee,
            style: "spotter_pod",
          },
        ],
      },
      {
        id: "chassis",
        labelUk: "Броня",
        socketName: "socket_chassis",
        items: [
          CHASSIS_PRESETS.bastion_blue,
          CHASSIS_PRESETS.crimson_oni,
          CHASSIS_PRESETS.obsidian_gold,
        ],
      },
    ],
  },

  cryo_titan: {
    unitId: "cryo_titan",
    targetHeight: 2.2,
    defaultLoadout: {
      offhand: "std_ice_shield",
      weapon: "std_ice_mace",
      chassis: "arctic_white",
    },
    slots: [
      {
        id: "offhand",
        labelUk: "Кріо-щит",
        socketName: "socket_offhand",
        items: [
          {
            id: "std_ice_shield",
            slot: "offhand",
            nameUk: "Кріо-плита",
            tagUk: "Базовий",
            primaryColor: 0x1e3a5f,
            accentColor: 0x67e8f9,
            style: "hex_shield",
          },
          {
            id: "frost_buckler",
            slot: "offhand",
            nameUk: "Льодовий бар'єр",
            tagUk: "Кріо",
            primaryColor: 0x0f2937,
            accentColor: 0x38bdf8,
            style: "plasma_shield",
          },
          {
            id: "ice_aegis",
            slot: "offhand",
            nameUk: "Глетчер-вежа",
            tagUk: "Еліт",
            primaryColor: 0x172554,
            accentColor: 0x22d3ee,
            style: "tower_shield",
          },
        ],
      },
      {
        id: "weapon",
        labelUk: "Зброя",
        socketName: "socket_weapon",
        items: [
          {
            id: "std_ice_mace",
            slot: "weapon",
            nameUk: "Кріо-булава",
            primaryColor: 0x1e3a5f,
            accentColor: 0x67e8f9,
            style: "baton",
          },
          {
            id: "cryo_hammer",
            slot: "weapon",
            nameUk: "Льодоруб",
            primaryColor: 0x172554,
            accentColor: 0x38bdf8,
            style: "lance",
          },
          {
            id: "glacier_maul",
            slot: "weapon",
            nameUk: "Молот Льодовика",
            primaryColor: 0x0f172a,
            accentColor: 0x22d3ee,
            style: "hammer",
          },
        ],
      },
      {
        id: "chassis",
        labelUk: "Броня",
        socketName: "socket_chassis",
        items: [
          CHASSIS_PRESETS.arctic_white,
          CHASSIS_PRESETS.bastion_blue,
          CHASSIS_PRESETS.obsidian_gold,
        ],
      },
    ],
  },

  plasma_reaper: {
    unitId: "plasma_reaper",
    targetHeight: 2.02,
    defaultLoadout: {
      weapon: "twin_scythes",
      offhand: "dash_wings",
      chassis: "violet_stealth",
    },
    slots: [
      {
        id: "weapon",
        labelUk: "Коси",
        socketName: "socket_weapon",
        items: [
          {
            id: "twin_scythes",
            slot: "weapon",
            nameUk: "Парні коси",
            tagUk: "Базові",
            primaryColor: 0x1e1b2e,
            accentColor: 0xf43f5e,
            style: "mantis",
          },
          {
            id: "reaper_halberd",
            slot: "weapon",
            nameUk: "Плазмо-алебарда",
            tagUk: "Крит",
            primaryColor: 0x27272a,
            accentColor: 0xfb7185,
            style: "lance",
          },
          {
            id: "crimson_glaive",
            slot: "weapon",
            nameUk: "Багряна глефа",
            tagUk: "Еліт",
            primaryColor: 0x18181b,
            accentColor: 0xf97316,
            style: "void_blades",
          },
        ],
      },
      {
        id: "offhand",
        labelUk: "Рушії",
        socketName: "socket_offhand",
        items: [
          {
            id: "dash_wings",
            slot: "offhand",
            nameUk: "Стрибкові крила",
            primaryColor: 0x1e1b4b,
            accentColor: 0xf43f5e,
            style: "holo_wings",
          },
          {
            id: "stealth_shroud",
            slot: "offhand",
            nameUk: "Стелс-кожух",
            primaryColor: 0x1e293b,
            accentColor: 0xc084fc,
            style: "shoulder_shield",
          },
          {
            id: "vortex_thrusters",
            slot: "offhand",
            nameUk: "Вихрові турбіни",
            primaryColor: 0x27272a,
            accentColor: 0xfb7185,
            style: "thrusters",
          },
        ],
      },
      {
        id: "chassis",
        labelUk: "Броня",
        socketName: "socket_chassis",
        items: [
          CHASSIS_PRESETS.violet_stealth,
          CHASSIS_PRESETS.crimson_oni,
          CHASSIS_PRESETS.obsidian_gold,
        ],
      },
    ],
  },

  aegis_sentinel: {
    unitId: "aegis_sentinel",
    targetHeight: 1.95,
    defaultLoadout: {
      weapon: "bastion_projector",
      offhand: "sentinel_core",
      chassis: "emerald_medic",
    },
    slots: [
      {
        id: "weapon",
        labelUk: "Проєктор",
        socketName: "socket_weapon",
        items: [
          {
            id: "bastion_projector",
            slot: "weapon",
            nameUk: "Кільце Егіди",
            tagUk: "Щит",
            primaryColor: 0x0f2937,
            accentColor: 0x2dd4bf,
            style: "arc_ring",
          },
          {
            id: "aegis_ring",
            slot: "weapon",
            nameUk: "Орбітальний обід",
            tagUk: "Підтримка",
            primaryColor: 0x1e3a5f,
            accentColor: 0x22d3ee,
            style: "twin_coils",
          },
          {
            id: "orbital_beacon",
            slot: "weapon",
            nameUk: "Маяк Бастіону",
            tagUk: "Еліт",
            primaryColor: 0x27272a,
            accentColor: 0x34d399,
            style: "emp_spire",
          },
        ],
      },
      {
        id: "offhand",
        labelUk: "Ядро",
        socketName: "socket_offhand",
        items: [
          {
            id: "sentinel_core",
            slot: "offhand",
            nameUk: "Ядро Вартового",
            primaryColor: 0x0f172a,
            accentColor: 0x2dd4bf,
            style: "core_sphere",
          },
          {
            id: "nanite_matrix",
            slot: "offhand",
            nameUk: "Наніт-матриця",
            primaryColor: 0x132a27,
            accentColor: 0x34d399,
            style: "core_crystal",
          },
          {
            id: "reactor_halo",
            slot: "offhand",
            nameUk: "Квантовий щит",
            primaryColor: 0x1e293b,
            accentColor: 0x22d3ee,
            style: "core_octa",
          },
        ],
      },
      {
        id: "chassis",
        labelUk: "Корпус",
        socketName: "socket_chassis",
        items: [
          CHASSIS_PRESETS.emerald_medic,
          CHASSIS_PRESETS.bastion_blue,
          CHASSIS_PRESETS.arctic_white,
        ],
      },
    ],
  },
};

export const UNIT_3D_CATALOG: Record<UnitId, Unit3DConfig> = Object.fromEntries(
  (Object.entries(UNIT_3D_CATALOG_BASE) as [UnitId, Unit3DConfig][]).map(([id, cfg]) => [
    id,
    {
      ...cfg,
      glbUrl: MESHY_UNIT_MODELS.has(id) ? cfg.glbUrl ?? `/assets/models/units/${id}.glb` : cfg.glbUrl,
      slots: cfg.slots.map((slot) => ({
        ...slot,
        items: slot.items.map((item) =>
          MESHY_ITEM_MODELS.has(item.id)
            ? { ...item, glbUrl: item.glbUrl ?? `/assets/models/items/${item.id}.glb` }
            : item,
        ),
      })),
    },
  ]),
) as Record<UnitId, Unit3DConfig>;

/** Looks up any equipment item definition by ID across all unit catalogs and chassis presets. */
export function findEquipmentItemById(itemId: string): EquipmentItem | null {
  for (const cfg of Object.values(UNIT_3D_CATALOG)) {
    for (const slot of cfg.slots) {
      const found = slot.items.find((i) => i.id === itemId);
      if (found) return found;
    }
  }
  const preset = CHASSIS_PRESETS[itemId];
  if (!preset) return null;
  return MESHY_ITEM_MODELS.has(preset.id)
    ? { ...preset, glbUrl: preset.glbUrl ?? `/assets/models/items/${preset.id}.glb` }
    : preset;
}

const STORAGE_PREFIX = "cyber_bastion_unit_loadout_v1_";

export type UnitLoadout = Record<EquipmentSlotId, string>;

export function loadSavedUnitLoadout(unitId: UnitId): UnitLoadout {
  const cfg = UNIT_3D_CATALOG[unitId];
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${unitId}`);
    if (!raw) return { ...cfg.defaultLoadout };
    const parsed = JSON.parse(raw) as Partial<UnitLoadout>;
    return {
      offhand: parsed.offhand ?? cfg.defaultLoadout.offhand,
      weapon: parsed.weapon ?? cfg.defaultLoadout.weapon,
      chassis: parsed.chassis ?? cfg.defaultLoadout.chassis,
    };
  } catch {
    return { ...cfg.defaultLoadout };
  }
}

export function saveUnitLoadout(unitId: UnitId, loadout: UnitLoadout): void {
  try {
    window.localStorage.setItem(`${STORAGE_PREFIX}${unitId}`, JSON.stringify(loadout));
  } catch {
    // Ignore storage quota or private mode errors
  }
}
