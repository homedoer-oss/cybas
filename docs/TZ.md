# Технічне завдання (ТЗ) — Фінальна специфікація
**Проєкт:** «Cyber Bastion» — Мобільна багатокористувацька Hybrid-Casual гра (Telegram Mini App)  
**Жанр:** Idle / Tycoon (прогресія `1K → 1M → 1B → 1T+`) + Тактичний PvP Auto-Battler `4×4`  
**Платформа хостингу:** Cloudflare (Workers + Static Assets, Durable Objects, D1, KV, Cron Triggers, R2)  
**Версія:** 3.0 (Final Baseline)

---

## 1. Концепція та Core Loop

### 1.1. Ігрова модель «Cyber Bastion»
Гравець керує високотехнологічною базою дронів та бойових модулів:
1. **Шар Idle / Tycoon (База):**
   - 6 виробничих модулів генерують **Кредити** (`1K`, `1M`, `1B`, `1T`, `1Qa`...) у реальному часі та офлайн (до капа Складу).
   - Кредити витрачаються на прокачку модулів бази, розширення місткості складу та підвищення рівня юнітів загону.
2. **Шар PvP Auto-Battler `4×4` (Активна міні-гра):**
   - За **Енергію** (макс. 5, відновлення 1 од. / 20 хв) гравець входить у швидку дуель формату **Best of 3** (60–90 с).
   - Перемога приносить **Трофеї (MMR)**, **Ядра (Cores)** — дефіцитний ресурс для прориву зірковості (1★ → 5★) модулів та юнітів на базі — та **миттєвий Idle-буст** (`+20 хв` пасивного доходу бази).
3. **Шар Соціальної метагри:**
   - Дуелі з друзями за диплінком, клани/синдикати з бонусом до доходу, щотижневі сезонні таблиці лідерів.

### 1.2. Цільові платформи
- **Основні:** Telegram iOS (WKWebView) та Android (System WebView).
- **Додаткові:** Telegram Desktop та Web (адаптація під портретне вікно).
- **Орієнтація:** жорстка фіксація `portrait` (керування однією рукою).

---

## 2. Архітектура системи на Cloudflare

```mermaid
flowchart TD
    Client["TMA Client (Portrait: Preact/React + PixiJS v8)"]
    TG["Telegram Client & Bot API"]
    Assets["Cloudflare Workers Static Assets (SPA, WebP, Audio)"]
    API["Cloudflare Worker (Hono: Auth, Tycoon, Shop, Webhook)"]
    MM["Durable Object: MatchmakerDO"]
    Room["Durable Object: GameRoomDO (Hibernatable WS)"]
    D1[("Cloudflare D1 (SQLite)")]
    KV[("Cloudflare KV (Leaderboard, Config, Duel Codes)")]
    Cron["Cloudflare Cron Triggers (Топ-100, Сезони)"]

    Client -->|"HTTPS"| Assets
    Client -->|"REST + JWT"| API
    Client <-->|"WSS"| Room
    Client <-->|"HTTPS / WSS"| MM
    Client <-->|"JS Bridge"| TG
    TG -->|"Webhook (Stars, Updates)"| API
    API <-->|"Lazy BigNum + Optimistic Lock"| D1
    API <--> KV
    MM -->|"Spawn / Match"| Room
    Room -->|"Result + Cores + MMR"| D1
    Cron -->|"Snapshot Top-100"| D1
    Cron -->|"Write Cache"| KV
```

---

## 3. Економіка Idle / Tycoon та математика `BigNum`

### 3.1. Представлення великих чисел (`BigNum`)
Стандартний `Number` у JS та `INTEGER` у SQLite мають обмежену точність для експоненційної idle-прогресії. У спільному пакеті `packages/shared/bignum.ts` реалізується легкий незмінний тип:
- **Структура:** `{ m: number, e: number }`, нормалізована до `1 <= m < 10` (або `m = 0, e = 0`), де значення дорівнює $m \times 10^e$.
- **Збереження в D1:** у вигляді нормалізованого рядка `"1.452e12"` (або наукової нотації з 6 значущими цифрами мантиси).
- **Форматування на UI:** суфікси `""` (< 1K), `K` ($10^3$), `M` ($10^6$), `B` ($10^9$), `T` ($10^{12}$), `Qa` ($10^{15}$), `Qi` ($10^{18}$), `Sx` ($10^{21}$), `Sp` ($10^{24}$), далі `aa`, `ab`, `ac`...

### 3.2. Виробничі модулі та формули
Стартовий набір модулів бази (6 тирів):
1. `energy_core` — Енергоядро (доступний одразу)
2. `alloy_smelter` — Плавильня сплавів
3. `assembly_line` — Складальний конвеєр
4. `chip_lab` — Лабораторія чіпів
5. `drone_dock` — Дрон-док
6. `quantum_reactor` — Квантовий реактор

**Формули (єдині в `packages/shared/balance.ts`):**
- **Дохід модуля рівня $L$ та зірковості $S$:**
  $$\text{Rate}(L, S) = \text{BaseRate} \times L \times 1.12^{L-1} \times 2^{S-1}$$
- **Вартість покращення до рівня $L+1$:**
  $$\text{Cost}(L) = \text{BaseCost} \times \text{Growth}^{L-1}, \quad \text{Growth} \in [1.15,\ 1.22]$$
- **Прорив зірковості ($S \to S+1$, кожні 25 рівнів):** потребує **Кредитів** + **Ядер (Cores)** з PvP.
- **Офлайн-накопичення (Lazy Evaluation на сервері):**
  $$\text{Earned} = \min\Big(\text{TotalRate} \times \Delta t \times \text{BoostMult},\ \text{TotalRate} \times \text{StorageHours} \times 3600\Big)$$
  де $\Delta t = \max(0, \text{nowSec} - \text{lastCollectedAt})$. Базова місткість складу — `4 год`, прокачується до `12 год`.

---

## 4. Механіка та протокол Auto-Battler `4×4`

### 4.1. Поле та правила бою
- **Сітка:** `4×4` клітинки (`x ∈ 0..3`, `y ∈ 0..3`).
  - Гравець 1 розміщує юнітів у зоні `y ∈ {2, 3}`, Гравець 2 — `y ∈ {0, 1}`. Клієнт завжди рендерить зону локального гравця знизу (з дзеркаленням координат для Гравця 2).
- **Формат матчу:** **Best of 3** раунди (до 2 перемог у раундах). Старт із 3 юнітів у 1-му раунді, +1 слот у кожному наступному раунді (або фіксований слот 4 юніти).
- **Цикл раунду:**
  1. **Тактична фаза (`15 с`):** гравці таємно виставляють/переставляють юнітів зі свого ростера на свою половину поля `4×2` і можуть натиснути «Готово» для дострокового початку бою. Позиції суперника приховані до завершення фази.
  2. **Симуляція бою (`GameRoomDO`):** серверний детермінований рушій (`packages/shared/combat`) з фіксованим кроком `100 мс` (макс. 200 кроків = 20 с бою) прораховує весь раунд із серверним `seed` і відправляє клієнтам масив подій `CombatEvent[]`.
  3. **Програвання на клієнті:** PixiJS-сцена анімує події бою (`10–18 с`, підтримка кнопки швидкості `x2`).

### 4.2. Стартовий ростер юнітів (5 архетипів)
| ID | Назва | Роль | Особливість (Вміння / Ульта) |
| :--- | :--- | :--- | :--- |
| `shield_guard` | Щитоносець | Tank | На старті раунду накладає щит на сусідів по горизонталі; ульта — тимчасове поглинання шкоди |
| `rail_sniper` | Снайпер | Ranged DPS | Дальність 4, атакує найдальшого ворога; ульта — пробивний постріл зі збільшеним критичним уроном |
| `phantom_blade` | Фантом | Assassin | На `t = 0` стрибає у дзеркальну клітинку заднього ряду ворога; висока швидкість атаки |
| `field_medic` | Інженер | Support | Кожні 2 с відновлює HP союзнику з найменшим відсотком здоров'я |
| `tesla_drone` | Тесла-бот | AoE / Control | Атакує ланцюговою блискавкою по 2 цілях; ульта оглушує ціль на `1.0 с` |

> **Балансування PvP:** у рейтингових матчах характеристики юнітів з Tycoon-бази нормалізуються за тиром ліги (м'який кап бонусу від прокачки), щоб тактична розстановка й контр-піки залишалися вирішальними.

---

## 5. Специфікація API, WebSocket та Бази даних (D1)

### 5.1. SQL-схема Cloudflare D1 (`migrations/0001_init.sql`)
```sql
CREATE TABLE users (
  id TEXT PRIMARY KEY,
  telegram_id INTEGER UNIQUE NOT NULL,
  username TEXT,
  first_name TEXT NOT NULL,
  mmr INTEGER NOT NULL DEFAULT 1000,
  cores INTEGER NOT NULL DEFAULT 0,
  hard_gems INTEGER NOT NULL DEFAULT 0,
  energy INTEGER NOT NULL DEFAULT 5,
  energy_updated_at INTEGER NOT NULL,
  clan_id TEXT,
  vip_until INTEGER NOT NULL DEFAULT 0,
  referred_by TEXT,
  version INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL
);

CREATE TABLE tycoon_state (
  user_id TEXT PRIMARY KEY REFERENCES users(id),
  credits_str TEXT NOT NULL DEFAULT '0',
  last_collected_at INTEGER NOT NULL,
  storage_level INTEGER NOT NULL DEFAULT 1,
  boost_mult REAL NOT NULL DEFAULT 1.0,
  boost_until INTEGER NOT NULL DEFAULT 0,
  modules_json TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE user_units (
  user_id TEXT NOT NULL REFERENCES users(id),
  unit_id TEXT NOT NULL,
  level INTEGER NOT NULL DEFAULT 1,
  stars INTEGER NOT NULL DEFAULT 1,
  unlocked INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, unit_id)
);

CREATE TABLE matches (
  id TEXT PRIMARY KEY,
  mode TEXT NOT NULL, -- 'ranked' | 'duel'
  status TEXT NOT NULL, -- 'finished' | 'aborted'
  winner_id TEXT,
  started_at INTEGER NOT NULL,
  ended_at INTEGER NOT NULL
);

CREATE TABLE match_players (
  match_id TEXT NOT NULL REFERENCES matches(id),
  user_id TEXT NOT NULL,
  rounds_won INTEGER NOT NULL,
  mmr_delta INTEGER NOT NULL,
  cores_reward INTEGER NOT NULL,
  is_bot INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (match_id, user_id)
);

CREATE TABLE clans (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  tag TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  total_mmr INTEGER NOT NULL DEFAULT 0,
  member_count INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);

CREATE TABLE user_quests (
  user_id TEXT NOT NULL REFERENCES users(id),
  quest_date TEXT NOT NULL,
  quest_id TEXT NOT NULL,
  progress INTEGER NOT NULL DEFAULT 0,
  claimed INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, quest_date, quest_id)
);

CREATE TABLE transactions (
  id TEXT PRIMARY KEY,
  telegram_payment_charge_id TEXT UNIQUE NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id),
  product_id TEXT NOT NULL,
  stars_amount INTEGER NOT NULL,
  status TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX idx_users_tg ON users(telegram_id);
CREATE INDEX idx_users_mmr ON users(mmr DESC);
CREATE INDEX idx_match_players_user ON match_players(user_id);
```

### 5.2. REST API Ендпоїнти (Cloudflare Worker)
- `POST /api/auth/telegram` — верифікація `initData` HMAC-SHA256, ініціалізація нового гравця, обробка `start_param` (`ref_`, `duel_`), видача сесійного JWT.
- `GET /api/tycoon/state` — поточний стан бази, перерахований дохід і відновлена енергія станом на `now`.
- `POST /api/tycoon/collect` — збір накопичених Кредитів (із `optimistic lock` через `version`).
- `POST /api/tycoon/upgrade-module` — покращення рівня або зірковості модуля (`{ moduleId, action: 'level' | 'star' }`).
- `POST /api/tycoon/upgrade-storage` — розширення місткості складу.
- `POST /api/units/upgrade` — відкриття / прокачка рівня чи зірковості юніта (`{ unitId, action }`).
- `POST /api/matchmaking/join` — постановка в чергу рейтингового PvP (`MatchmakerDO`), списання 1 Енергії при підтвердженні кімнати.
- `POST /api/matchmaking/duel` — створення або приєднання до приватної дуелі за кодом.
- `GET /api/leaderboard` — Топ-100 гравців (з Cloudflare KV) + позиція поточного користувача.
- `POST /api/shop/invoice` — створення інвойсу Telegram Stars (`XTR`) через Bot API `createInvoiceLink`.
- `POST /api/bot/webhook` — прийом оновлень Telegram (перевірка `X-Telegram-Bot-Api-Secret-Token`, `pre_checkout_query`, `successful_payment`, `/start`).

### 5.3. WebSocket Протокол (`GameRoomDO`)
- **Клієнт → Сервер:**
  - `place_units`: `{ type: "place_units", round: number, placements: Array<{ unitId: string, x: number, y: number }> }`
  - `ready`: `{ type: "ready", round: number }`
  - `surrender`: `{ type: "surrender" }`
  - `ping`: `{ type: "ping", ts: number }`
- **Сервер → Клієнт:**
  - `room_state`: повний знімок матчу при підключенні/реконекті (раунд, фаза, таймер, рахунок, склад суперника).
  - `phase_prep`: `{ type: "phase_prep", round, deadlineTs, maxUnits, myRoster }`
  - `phase_combat`: `{ type: "phase_combat", round, seed, p1Units, p2Units, events: CombatEvent[], winnerSide }`
  - `match_end`: `{ type: "match_end", winnerId, roundsScore, rewards: { mmrDelta, cores, idleBoostCredits }, newMmr }`
  - `pong` / `error`.

---

## 6. Інтеграція з Telegram Mini Apps та UX/UI

- **Життєвий цикл TMA:** `ready()`, `expand()`, `requestFullscreen()`, `disableVerticalSwipes()`, `lockOrientation('portrait')`, `enableClosingConfirmation()` під час активного матчу.
- **Safe Area:** верхній HUD враховує `--tg-content-safe-area-inset-top` та `--tg-safe-area-inset-top`.
- **Haptics:** `selectionChanged` на апгрейди, `impactOccurred` на удари/спавн юнітів, `notificationOccurred` на підсумок матчу.
- **UI Компонування (4 таби):**
  1. **База:** візуальна сітка 6 модулів + анімований лічильник `BigNum` + кнопка «Зібрати» + індикатор складу.
  2. **Загін / Бій:** вибір/прокачка 5 юнітів, кнопка «В Бій (1⚡)», «Дуель із другом».
  3. **Клан / Квести:** щоденні завдання, реферальне посилання, клановий рейтинг.
  4. **Топ / Магазин:** ліги, лідерборд та вітрина Telegram Stars (`VIP`, скіни, `Time Warp`).

---

## 7. Нефункціональні вимоги та перевірка якості

- **Продуктивність:** початковий бандл ≤ 1.8 МБ (gzip), 60 FPS на мобільному WebView (`devicePixelRatio` ≤ 2).
- **Надійність DO:** Hibernatable WebSockets у `GameRoomDO`, таймаут реконекту 30 с, бот-фолбек у `MatchmakerDO` через 12 с очікування.
- **Тестування:**
  - Unit-тести `BigNum` та детермінованої бойової симуляції (`Vitest`).
  - Інтеграційні тести Worker + D1 + Durable Objects (`@cloudflare/vitest-pool-workers` / Miniflare).
  - Ручне QA на iOS та Android клієнтах Telegram (Safe Area, згортання під час бою, оплата Stars у test environment).
