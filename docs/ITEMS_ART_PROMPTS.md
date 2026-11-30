# Каталог артів та 3D-моделей екіпірування (61 предмет)

Усі 2D-арти зберігаються в `apps/client/public/assets/items/<id>.webp` (`512×512`, RGBA з прозорим фоном) і автоматично підхоплюються в інтерфейсі (`BaseInventory` та `Unit3DModal`).

Усі 3D-моделі предметів зберігаються в `apps/client/public/assets/models/items/<id>.glb` і підключаються через поле `glbUrl` у `apps/client/src/three/unitCatalog.ts` до вузлів `socket_weapon` / `socket_offhand` всередині `.glb` юнітів.

**Статус 3D (2026-11-30): 61/61 ✅.** Моделі згенеровані в Meshy (Image→3D, Meshy 6 Lite + Texture, ліцензія CC BY 4.0 — потрібна атрибуція Meshy) з 2D-артів цього каталогу, оптимізовані `gltf-transform optimize --compress meshopt --simplify-ratio 0.06 --texture-compress webp --texture-size 1024` (~120–880 KB кожна, ~21 MB разом) і зареєстровані в `MESHY_ITEM_MODELS` (`unitCatalog.ts`). Показуються в `Item3DModal`; на процедурних юнітах (`plasma_reaper`, `aegis_sentinel`) вписуються в габарити процедурного предмета сокета (`three/fitEquipment.ts`). Meshy-юніти не мають сокетів, тому на них предмети не відображаються (лише тонування корпусу).

---

## Базовий стиль для генерації (додавати до кожного промпту)

```text
Hard-surface sci-fi cyberpunk mech 3D game asset render, crisp PBR brushed dark metal & matte composite materials with glowing neon energy accents, isometric 3/4 view, isolated object only (no character/hand holding it), centered with 12% margin on all sides, PURE SOLID FLAT WHITE BACKGROUND (#FFFFFF), no floor shadow, no pedestal, no text, no watermark.
```

---

## 1. Броня / Корпус (`chassis`) — 7 комплектів (7 готові)

| Статус | ID | Назва | Файл арту | Промпт |
| :--- | :--- | :--- | :--- | :--- |
| ✅ | `bastion_blue` | Бастіон (Стандарт) | `apps/client/public/assets/items/bastion_blue.webp` | Isolated futuristic mech armor cuirass, pauldrons & helmet, dark slate-navy (#1e293b) with glowing cyan trims (#22d3ee). |
| ✅ | `obsidian_gold` | Обсидіан (Еліт) | `apps/client/public/assets/items/obsidian_gold.webp` | Isolated matte black obsidian-carbon elite mech armor cuirass, ornate layered pauldrons & helmet (#18181b) with glowing gold-amber trims (#fbbf24). |
| ✅ | `arctic_white` | Арктика (Титан) | `apps/client/public/assets/items/arctic_white.webp` | Isolated frost-white composite ceramic heavy titan mech armor cuirass, broad pauldrons & helmet (#dbeafe) with emerald-mint energy vents (#34d399). |
| ✅ | `violet_stealth` | Тінь (Стелс) | `apps/client/public/assets/items/violet_stealth.webp` | Isolated deep midnight-indigo sleek assassin stealth cyber-armor (#1e1b4b) with glowing violet-purple plasma seams (#c084fc) and angular visor helmet. |
| ✅ | `crimson_oni` | Кримсон (Штурм) | `apps/client/public/assets/items/crimson_oni.webp` | Isolated dark charcoal-crimson assault mech armor cuirass, aggressive samurai-mech pauldrons & helmet (#2a1218) with hot coral-red neon energy trims (#fb7185). |
| ✅ | `emerald_medic` | Медкор (Підтримка) | `apps/client/public/assets/items/emerald_medic.webp` | Isolated dark teal-slate field engineer/medic mech armor cuirass, pauldrons & helmet (#132a27) with bright emerald-green bioluminescent trims (#34d399) and tactical sensor pack. |
| ✅ | `tesla_cobalt` | Кобальт (Вольт) | `apps/client/public/assets/items/tesla_cobalt.webp` | Isolated deep cobalt-blue insulated high-voltage mech armor cuirass, pauldrons & helmet (#172554) with electric sky-blue arc conduits (#38bdf8) and copper-steel coil accents. |

---

## 2. Щити та додаткові модулі (`offhand` / `socket_offhand`) — 27 предметів (27 готові)

### Щитоносець (`shield_guard`)
| Статус | ID | Назва | Файл арту | Промпт |
| :--- | :--- | :--- | :--- | :--- |
| ✅ | `aegis_std` | Егіда МК-1 | `apps/client/public/assets/items/aegis_std.webp` | Hexagonal tactical riot energy shield, dark navy-steel frame (#1e3a5f) with glowing translucent cyan hex-grid energy panels (#22d3ee). |
| ✅ | `plasma_wall` | Плазмобар'єр | `apps/client/public/assets/items/plasma_wall.webp` | Wide curved futuristic plasma barrier shield, dark teal-steel emitter frame (#0f2937) projecting a bright glowing emerald-green plasma wall (#34d399). |
| ✅ | `titan_tower` | Титанова вежа | `apps/client/public/assets/items/titan_tower.webp` | Massive heavy fortress tower shield, dark obsidian-gunmetal reinforced armor slabs (#27272a) with glowing gold-amber energy core strips (#fbbf24). |

### Снайпер (`rail_sniper`)
| Статус | ID | Назва | Файл арту | Промпт |
| :--- | :--- | :--- | :--- | :--- |
| ✅ | `holo_visor` | Сенсор-крило | `apps/client/public/assets/items/holo_visor.webp` | Compact shoulder-mounted holographic targeting sensor fin / tactical antenna wing, dark slate metal (#1e293b) with cyan holographic reticle glow (#22d3ee). |
| ✅ | `target_drone` | Дрон-навідник | `apps/client/public/assets/items/target_drone.webp` | Compact hovering tactical recon spotter drone pod, slate-gray armored shell (#334155) with glowing golden-amber optical targeting lens (#fbbf24) and micro-thrusters. |
| ✅ | `stealth_fin` | Термо-щиток | `apps/client/public/assets/items/stealth_fin.webp` | Angled thermal-cloak shoulder deflector armor plate, dark charcoal composite (#1f2937) with glowing emerald-green stealth field emitter vents (#34d399). |

### Фантом (`phantom_blade`)
| Статус | ID | Назва | Файл арту | Промпт |
| :--- | :--- | :--- | :--- | :--- |
| ✅ | `phase_pack` | Фазовий ранець | `apps/client/public/assets/items/phase_pack.webp` | Sleek cybernetic phase-shift jump backpack, deep midnight-indigo casing (#1e1b4b) with glowing violet-purple plasma exhaust vents (#c084fc). |
| ✅ | `holo_wings` | Голо-крила | `apps/client/public/assets/items/holo_wings.webp` | Sharp swept-back holographic energy wings mounted on a sleek dark slate dorsal backpack frame (#1e293b), radiant translucent cyan energy blades (#22d3ee). |
| ✅ | `blink_thrusters` | Блінк-турбіни | `apps/client/public/assets/items/blink_thrusters.webp` | Twin high-thrust compact cybernetic jetpack micro-turbines, matte dark gunmetal (#27272a) with glowing coral-red plasma afterburner nozzles (#fb7185). |

### Інженер (`field_medic`)
| Статус | ID | Назва | Файл арту | Промпт |
| :--- | :--- | :--- | :--- | :--- |
| ✅ | `med_pack` | Мед-капсула | `apps/client/public/assets/items/med_pack.webp` | Futuristic pressurized nanite medical canister backpack, dark teal-slate armored housing (#132a27) with glowing emerald-green translucent liquid nanite tubes (#34d399). |
| ✅ | `bio_drone` | Біо-дрон | `apps/client/public/assets/items/bio_drone.webp` | Hovering spherical medical support bio-drone, dark slate-gray armored chassis (#1e293b) with glowing cyan healing beam emitters (#22d3ee) and sleek stabilizer fins. |
| ✅ | `shield_gen` | Генератор щита | `apps/client/public/assets/items/shield_gen.webp` | Portable hexagonal energy-shield generator backpack module, dark gunmetal frame (#27272a) with a glowing golden-amber geometric field projector core (#fbbf24). |

### Тесла-бот (`tesla_drone`)
| Статус | ID | Назва | Файл арту | Промпт |
| :--- | :--- | :--- | :--- | :--- |
| ✅ | `plasma_core` | Плазмоядро | `apps/client/public/assets/items/plasma_core.webp` | Glowing blue spherical plasma reactor power core (#38bdf8) suspended inside a dark obsidian metallic containment cage (#0f172a). |
| ✅ | `quantum_orb` | Квантова сфера | `apps/client/public/assets/items/quantum_orb.webp` | Floating octahedral violet quantum energy core (#c084fc) surrounded by sleek dark indigo gyroscopic stabilizer rings (#1e1b4b). |
| ✅ | `cryo_core` | Кріо-кристал | `apps/client/public/assets/items/cryo_core.webp` | Faceted glowing emerald-cyan cryogenic power crystal (#34d399) locked inside a dark metallic cooling cradle (#0f2937). |

### Ракетник (`rocket_trooper`)
| Статус | ID | Назва | Файл арту | Промпт |
| :--- | :--- | :--- | :--- | :--- |
| ✅ | `std_pack` | Касета ракет | `apps/client/public/assets/items/std_pack.webp` | Armored vertical tactical missile cassette ammo backpack, dark slate steel (#1e293b) loaded with sleek missiles showing coral-red warhead tips (#fb7185). |
| ✅ | `ammo_pack` | Броне-ракети | `apps/client/public/assets/items/ammo_pack.webp` | Heavy twin drum armor-piercing rocket ammo backpack, dark gunmetal (#27272a) with golden-amber hazard stripes and brass-gold rocket tubes (#fbbf24). |
| ✅ | `radar_pod` | Радар-навідник | `apps/client/public/assets/items/radar_pod.webp` | Shoulder-mounted tactical radar dish and missile lock-on targeting pod, dark slate metal (#1e293b) with glowing cyan scanner array (#22d3ee). |

### Криголам (`cryo_titan`)
| Статус | ID | Назва | Файл арту | Промпт |
| :--- | :--- | :--- | :--- | :--- |
| ✅ | `std_ice_shield` | Кріо-плита | `apps/client/public/assets/items/std_ice_shield.webp` | Heavy frosted composite cryo-plate mech shield, deep steel-blue armor (#1e3a5f) with glowing ice-cyan cooling vents and frost trim (#67e8f9). |
| ✅ | `frost_buckler` | Льодовий бар'єр | `apps/client/public/assets/items/frost_buckler.webp` | Reinforced crystalline frost barrier shield, dark arctic-slate frame (#0f2937) with glowing sky-blue ice energy edge (#38bdf8). |
| ✅ | `ice_aegis` | Глетчер-вежа | `apps/client/public/assets/items/ice_aegis.webp` | Colossal glacier-steel heavy fortress tower shield, deep cobalt-navy armor slabs (#172554) with glowing cyan cryogenic core (#22d3ee). |

### Жнець (`plasma_reaper`)
| Статус | ID | Назва | Файл арту | Промпт |
| :--- | :--- | :--- | :--- | :--- |
| ✅ | `dash_wings` | Стрибкові крила | `apps/client/public/assets/items/dash_wings.webp` | Razor-edged crimson holographic dash wings (#f43f5e) mounted on a sleek dark indigo dorsal cyber-pack (#1e1b4b). |
| ✅ | `stealth_shroud` | Стелс-кожух | `apps/client/public/assets/items/stealth_shroud.webp` | Armored dark cybernetic stealth mantle and angular shoulder cowl (#1e293b) with glowing violet-purple optical-camo trim (#c084fc). |
| ✅ | `vortex_thrusters` | Вихрові турбіни | `apps/client/public/assets/items/vortex_thrusters.webp` | Twin angled vortex plasma back-thrusters, matte dark gunmetal (#27272a) with glowing coral-red vortex intake rings (#fb7185). |

### Оберіг (`aegis_sentinel`)
| Статус | ID | Назва | Файл арту | Промпт |
| :--- | :--- | :--- | :--- | :--- |
| ✅ | `sentinel_core` | Ядро Вартового | `apps/client/public/assets/items/sentinel_core.webp` | Floating radiant teal-cyan guardian energy sphere (#2dd4bf) suspended inside dark metallic concentric stabilizer rings (#0f172a). |
| ✅ | `nanite_matrix` | Наніт-матриця | `apps/client/public/assets/items/nanite_matrix.webp` | Crystalline emerald-green nanite-swarm matrix cube-crystal core (#34d399) held in dark teal-metal brackets (#132a27). |
| ✅ | `reactor_halo` | Квантовий щит | `apps/client/public/assets/items/reactor_halo.webp` | Radiant circular halo-ring quantum shield projector, dark slate-steel ring (#1e293b) emitting a glowing cyan energy barrier field (#22d3ee). |

---

## 3. Зброя (`weapon` / `socket_weapon`) — 27 предметів (27 готові)

### Щитоносець (`shield_guard`)
| Статус | ID | Назва | Файл арту | Промпт |
| :--- | :--- | :--- | :--- | :--- |
| ✅ | `shock_baton` | Шок-жезл | `apps/client/public/assets/items/shock_baton.webp` | Heavy futuristic electro-shock stun baton, brushed dark slate steel (#334155) with glowing cyan electric arc coils along the tip (#22d3ee). |
| ✅ | `plasma_lance` | Плазмоспис | `apps/client/public/assets/items/plasma_lance.webp` | Sleek futuristic energy plasma jousting lance, dark navy-slate shaft (#1e293b) with an elongated glowing sky-blue plasma blade tip (#38bdf8). |
| ✅ | `kinetic_hammer` | Кінет-молот | `apps/client/public/assets/items/kinetic_hammer.webp` | Massive heavy cybernetic kinetic warhammer, matte dark gunmetal head (#27272a) with glowing golden-amber hydraulic shock pistons and impact face (#fbbf24). |

### Снайпер (`rail_sniper`)
| Статус | ID | Назва | Файл арту | Промпт |
| :--- | :--- | :--- | :--- | :--- |
| ✅ | `mk1_railgun` | Рейкотрон МК-1 | `apps/client/public/assets/items/mk1_railgun.webp` | Long sleek electromagnetic railgun sniper rifle, brushed slate gunmetal (#334155) with glowing cyan twin barrel rails and digital scope (#22d3ee). |
| ✅ | `cryo_lance` | Кріо-спис | `apps/client/public/assets/items/cryo_lance.webp` | Futuristic cryogenic sniper rifle, deep steel-blue chassis (#1e3a5f) with frosted cooling fins and glowing ice-cyan barrel conduit (#67e8f9). |
| ✅ | `plasma_cannon` | Плазма-ствол | `apps/client/public/assets/items/plasma_cannon.webp` | Heavy anti-materiel plasma sniper cannon, dark obsidian-gunmetal frame (#27272a) with glowing coral-red thermal vents and heavy muzzle brake (#fb7185). |

### Фантом (`phantom_blade`)
| Статус | ID | Назва | Файл арту | Промпт |
| :--- | :--- | :--- | :--- | :--- |
| ✅ | `cyber_katana` | Кібер-катани | `apps/client/public/assets/items/cyber_katana.webp` | Pair of crossed sleek futuristic cyber-katanas, dark slate-steel hilts (#1e293b) with razor-sharp glowing violet-purple plasma blade edges (#c084fc). |
| ✅ | `mantis_blades` | Леза Мантіс | `apps/client/public/assets/items/mantis_blades.webp` | Pair of curved cybernetic forearm-mounted mantis blades, matte dark gunmetal housing (#27272a) with glowing hot coral-pink plasma edges (#fb7185). |
| ✅ | `void_daggers` | Клинки Пустоти | `apps/client/public/assets/items/void_daggers.webp` | Pair of jagged obsidian stealth energy daggers (#0f172a) with bright glowing cyan void-plasma cores and angular hilts (#22d3ee). |

### Інженер (`field_medic`)
| Статус | ID | Назва | Файл арту | Промпт |
| :--- | :--- | :--- | :--- | :--- |
| ✅ | `nanite_beam` | Наніт-промінь | `apps/client/public/assets/items/nanite_beam.webp` | Compact sci-fi medical nanite beam projector rifle, dark slate body (#1e293b) with glowing emerald-green nanite canisters and emitter nozzle (#34d399). |
| ✅ | `cryo_repair` | Кріо-ремонт | `apps/client/public/assets/items/cryo_repair.webp` | Futuristic cryo-weld industrial repair gun, deep steel-blue casing (#1e3a5f) with glowing cyan holographic welding prongs (#22d3ee). |
| ✅ | `pulse_staff` | Імпульс-посох | `apps/client/public/assets/items/pulse_staff.webp` | Sleek cybernetic support pulse staff, dark gunmetal shaft (#27272a) topped with a glowing golden-amber harmonic energy emitter ring (#fbbf24). |

### Тесла-бот (`tesla_drone`)
| Статус | ID | Назва | Файл арту | Промпт |
| :--- | :--- | :--- | :--- | :--- |
| ✅ | `twin_arc` | Подвійні дуги | `apps/client/public/assets/items/twin_arc.webp` | Twin-pronged Tesla arc emitter weapon turret, dark navy-steel mount (#1e3a5f) with electric sky-blue copper-steel high-voltage coils (#38bdf8). |
| ✅ | `overcharge_ring` | Кільце розгону | `apps/client/public/assets/items/overcharge_ring.webp` | Circular magnetic overcharge accelerator coil ring, dark slate frame (#1e293b) lined with glowing cyan lightning discharge nodes (#22d3ee). |
| ✅ | `emp_spire` | ЕМІ-шпиль | `apps/client/public/assets/items/emp_spire.webp` | Tall spiked electromagnetic pulse spire emitter, matte dark gunmetal (#27272a) with concentric glowing golden-amber voltage rings (#fbbf24). |

### Ракетник (`rocket_trooper`)
| Статус | ID | Назва | Файл арту | Промпт |
| :--- | :--- | :--- | :--- | :--- |
| ✅ | `rocket_launcher` | Ракетниця МК-1 | `apps/client/public/assets/items/rocket_launcher.webp` | Heavy shoulder-fired single-tube sci-fi rocket launcher, brushed slate steel (#334155) with coral-red targeting optic and exhaust vent (#fb7185). |
| ✅ | `salvo_pod` | Залповий блок | `apps/client/public/assets/items/salvo_pod.webp` | Bulky quad-tube multi-missile salvo launcher pod, dark slate armor (#1e293b) with golden-amber tactical stripes and loaded missile tips (#fbbf24). |
| ✅ | `nuke_launcher` | Термо-базука | `apps/client/public/assets/items/nuke_launcher.webp` | Massive heavy thermobaric siege bazooka, matte dark gunmetal barrel (#27272a) with glowing orange reactor chamber and blast shield (#f97316). |

### Криголам (`cryo_titan`)
| Статус | ID | Назва | Файл арту | Промпт |
| :--- | :--- | :--- | :--- | :--- |
| ✅ | `std_ice_mace` | Кріо-булава | `apps/client/public/assets/items/std_ice_mace.webp` | Heavy flanged cryogenic power mace, deep steel-blue metal (#1e3a5f) with glowing ice-cyan frost energy core (#67e8f9). |
| ✅ | `cryo_hammer` | Льодоруб | `apps/client/public/assets/items/cryo_hammer.webp` | Brutal cybernetic ice-breaker poleaxe-hammer, cobalt-navy heavy alloy (#172554) with a razor-sharp glowing sky-blue glacial energy blade (#38bdf8). |
| ✅ | `glacier_maul` | Молот Льодовика | `apps/client/public/assets/items/glacier_maul.webp` | Colossal two-handed glacier crusher maul, dark obsidian-slate head (#0f172a) with glowing cyan cryo-pistons and frost crystals (#22d3ee). |

### Жнець (`plasma_reaper`)
| Статус | ID | Назва | Файл арту | Промпт |
| :--- | :--- | :--- | :--- | :--- |
| ✅ | `twin_scythes` | Парні коси | `apps/client/public/assets/items/twin_scythes.webp` | Pair of curved futuristic plasma war-scythes, dark indigo-black shafts (#1e1b2e) with glowing ruby-crimson energy crescent blades (#f43f5e). |
| ✅ | `reaper_halberd` | Плазмо-алебарда | `apps/client/public/assets/items/reaper_halberd.webp` | Long brutal sci-fi plasma halberd, matte dark gunmetal polearm (#27272a) with a glowing coral-red plasma axe head and spear tip (#fb7185). |
| ✅ | `crimson_glaive` | Багряна глефа | `apps/client/public/assets/items/crimson_glaive.webp` | Double-bladed elite crimson-orange plasma glaive, matte black carbon shaft (#18181b) with blazing fiery orange-red plasma blades at both ends (#f97316). |

### Оберіг (`aegis_sentinel`)
| Статус | ID | Назва | Файл арту | Промпт |
| :--- | :--- | :--- | :--- | :--- |
| ✅ | `bastion_projector` | Кільце Егіди | `apps/client/public/assets/items/bastion_projector.webp` | Floating hexagonal shield-projector ring emitter, dark teal-steel frame (#0f2937) with glowing teal-cyan energy arcs (#2dd4bf). |
| ✅ | `aegis_ring` | Орбітальний обід | `apps/client/public/assets/items/aegis_ring.webp` | Concentric orbital stabilizer coil rings, deep navy-steel hardware (#1e3a5f) with glowing cyan plasma emitter nodes (#22d3ee). |
| ✅ | `orbital_beacon` | Маяк Бастіону | `apps/client/public/assets/items/orbital_beacon.webp` | Ornate sci-fi orbital defense beacon spire, dark gunmetal housing (#27272a) crowned with a radiant emerald-green energy crystal (#34d399). |
