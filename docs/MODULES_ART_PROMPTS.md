# Каталог ізометричних артів будівель бази (10 модулів)

Усі файли зберігаються в `apps/client/public/assets/modules/<id>.webp` (`256×256` або `512×512`, RGBA з прозорим фоном) і автоматично відображаються на карті бази (`PlanetBaseMap.tsx`).

**3D-моделі (2026-11-30): 10/10 ✅.** Зберігаються в `apps/client/public/assets/models/modules/<id>.glb` (Meshy Image→3D, Meshy 6 Lite + Texture, ліцензія CC BY 4.0; оптимізовані meshopt + WebP 1024, ~380–670 KB кожна). Підключені через `MESHY_MODULE_MODELS` у `apps/client/src/three/moduleCatalog.ts` і показуються в `Module3DModal`. Meshy-моделі не мають сокетів, тому аддони/ядра не відображаються на будівлі; обрана обробка корпусу (finish) тонує текстуру.

## Базовий стиль для генерації (додавати до кожного промпту)

```text
Isometric 3/4 top-down strategy game building render, resting on a heavy beveled dark gunmetal octagonal/hexagonal base foundation platform. Crisp PBR brushed dark charcoal-slate steel armor panels, pipes, vents, subtle weathering, and glowing neon energy trim lights. Centered in square 1:1 frame with 8-10% margin on all sides. PURE SOLID FLAT WHITE BACKGROUND (#FFFFFF), no ground plane outside the foundation, no cast floor shadow outside the platform, no text, no watermark.
```

## Статус усіх 10 будівель

| Статус | ID | Назва | Файл | Промпт |
| :--- | :--- | :--- | :--- | :--- |
| ✅ | `ore_quarry` | Рудний кар'єр | `apps/client/public/assets/modules/ore_quarry.webp` | Вже готовий 3D ізометричний рендер |
| ✅ | `arsenal_workshop` | Збройовий цех | `apps/client/public/assets/modules/arsenal_workshop.webp` | Вже готовий 3D ізометричний рендер |
| ✅ | `silicon_mine` | Шахта кремнію | `apps/client/public/assets/modules/silicon_mine.webp` | Вже готовий 3D ізометричний рендер |
| ✅ | `shield_foundry` | Генератор щитів | `apps/client/public/assets/modules/shield_foundry.webp` | Вже готовий 3D ізометричний рендер |
| ✅ | `energy_core` | Енергоядро | `apps/client/public/assets/modules/energy_core.webp` | Central sci-fi power generator station on a dark beveled hexagonal steel platform, featuring a glowing cyan plasma sphere reactor core (#22d3ee) held inside armored radiator fins and vertical cooling pylons. |
| ✅ | `alloy_smelter` | Плавильня сплавів | `apps/client/public/assets/modules/alloy_smelter.webp` | Heavy sci-fi industrial metal foundry on a dark beveled octagonal steel platform, featuring a glowing molten orange-amber plasma crucible furnace (#f97316), twin reinforced exhaust smokestacks, and armored alloy ingot chutes. |
| ✅ | `assembly_line` | Складальний конвеєр | `apps/client/public/assets/modules/assembly_line.webp` | High-tech automated mech factory building on a dark beveled octagonal steel platform, featuring an open armored bay with articulated robotic assembly arms, conveyor tracks, and glowing cyan scanner arch lights (#22d3ee). |
| ✅ | `chip_lab` | Лабораторія чіпів | `apps/client/public/assets/modules/chip_lab.webp` | Futuristic microelectronics research lab building on a dark beveled octagonal steel platform, featuring a sleek dark-metal laboratory dome, glowing emerald-green holographic microchip core display (#34d399), and a compact rooftop communications dish. |
| ✅ | `drone_dock` | Дрон-док | `apps/client/public/assets/modules/drone_dock.webp` | Sci-fi armored drone landing pad and hangar bay on a dark beveled octagonal steel platform, featuring a recessed illuminated cyan landing pad (#38bdf8) with a sleek combat drone docked in the center, service gantries, and twin radar pylons. |
| ✅ | `quantum_reactor` | Квантовий реактор | `apps/client/public/assets/modules/quantum_reactor.webp` | Ultra-high-tier endgame sci-fi singularity power plant on a dark beveled hexagonal steel platform, featuring a floating glowing violet-purple quantum singularity orb (#c084fc) suspended inside rotating concentric magnetic containment rings and dark obsidian pylons. |
