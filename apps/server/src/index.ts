import { Context, Hono, Next } from "hono";
import { z } from "zod";
import {
  CBB_SHOP_ITEM_IDS,
  MODULE_IDS,
  STAR_SHOP_PRODUCTS,
  UNIT_IDS,
  UnitId,
  getSafeDisplayName,
  isUnitBuildingBuilt,
} from "@cyber-bastion/shared";
import {
  signSessionJwt,
  timingSafeEqualStrings,
  verifySessionJwt,
  verifyTelegramInitData,
} from "./auth/telegram.js";
import {
  activateOverdrive,
  collectIdleCredits,
  consumeEnergyForMatch,
  ensureNicknameColumn,
  ensureUserAndState,
  equipInventoryItem,
  equipTycoonModuleMod,
  equipUnitMod,
  loadHydratedState,
  tapReactorBoost,
  updateUserNickname,
  upgradeTycoonModule,
  upgradeTycoonStorage,
  upgradeUnit,
} from "./services/tycoon.js";
import { claimQuestReward, getDailyQuests } from "./services/quests.js";
import { createClan, getClansOverview, joinClan, leaveClan } from "./services/clans.js";
import { claimCompetitionReward, getCompetitionOverview } from "./services/competitions.js";
import {
  buyCbbShopItem,
  getSeasonOverview,
  requestTonWithdrawal,
} from "./services/seasons.js";
import { GameRoomDO } from "./durable-objects/GameRoomDO.js";
import { MatchmakerDO, MatchRosterUnit } from "./durable-objects/MatchmakerDO.js";

export { MatchmakerDO, GameRoomDO };

type SecretBindings = {
  BOT_TOKEN?: string;
  JWT_SECRET?: string;
  WEBHOOK_SECRET?: string;
};

type AppEnv = Env & SecretBindings;

type Variables = {
  userId: string;
};

const app = new Hono<{ Bindings: AppEnv; Variables: Variables }>();

const DEV_JWT_FALLBACK = "dev-local-jwt-secret-change-in-production-32chars";

function getJwtSecret(env: AppEnv): string {
  return env.JWT_SECRET || (env.ALLOW_DEV_AUTH === "true" ? DEV_JWT_FALLBACK : "");
}

function logEvent(level: "info" | "error", message: string, extra?: Record<string, unknown>) {
  const line = JSON.stringify({ level, message, ts: Date.now(), ...extra });
  if (level === "error") console.error(line);
  else console.log(line);
}

app.get("/api/health", (c) => c.json({ ok: true, service: "cyber-bastion" }));

app.post("/api/auth/telegram", async (c) => {
  const body = await c.req
    .json<{ initData?: string; devUser?: { id: number; firstName: string; username?: string; startParam?: string } }>()
    .catch(() => null);

  if (!body) return c.json({ error: "INVALID_BODY" }, 400);

  const jwtSecret = getJwtSecret(c.env);
  if (!jwtSecret) {
    logEvent("error", "JWT_SECRET missing in production mode");
    return c.json({ error: "SERVER_MISCONFIGURED" }, 500);
  }

  let tgUser: { id: number; first_name: string; username?: string } | null = null;
  let startParam: string | undefined;

  if (body.initData && c.env.BOT_TOKEN) {
    const verified = await verifyTelegramInitData(body.initData, c.env.BOT_TOKEN);
    if (!verified) return c.json({ error: "INVALID_INIT_DATA" }, 401);
    tgUser = verified.user;
    startParam = verified.startParam;
  } else if (c.env.ALLOW_DEV_AUTH === "true" && body.devUser) {
    tgUser = {
      id: body.devUser.id,
      first_name: body.devUser.firstName,
      username: body.devUser.username,
    };
    startParam = body.devUser.startParam;
  } else {
    return c.json({ error: "UNAUTHORIZED" }, 401);
  }

  const referredBy = startParam?.startsWith("ref_") ? startParam.slice(4) : undefined;
  const user = await ensureUserAndState(c.env.DB, tgUser, referredBy);
  const safeName = getSafeDisplayName(user.nickname, user.first_name, user.telegram_id);
  const token = await signSessionJwt(
    { sub: user.id, tgId: user.telegram_id, name: safeName },
    jwtSecret
  );
  const state = await loadHydratedState(c.env.DB, user.id);

  return c.json({ token, startParam: startParam ?? null, state });
});

app.use("/api/profile/*", async (c, next) => authMiddleware(c, next));
app.use("/api/tycoon/*", async (c, next) => authMiddleware(c, next));
app.use("/api/units/*", async (c, next) => authMiddleware(c, next));
app.use("/api/inventory/*", async (c, next) => authMiddleware(c, next));
app.use("/api/matchmaking/*", async (c, next) => authMiddleware(c, next));
app.use("/api/shop/*", async (c, next) => authMiddleware(c, next));
app.use("/api/quests/*", async (c, next) => authMiddleware(c, next));
app.use("/api/quests", async (c, next) => authMiddleware(c, next));
app.use("/api/clans/*", async (c, next) => authMiddleware(c, next));
app.use("/api/clans", async (c, next) => authMiddleware(c, next));
app.use("/api/leaderboard", async (c, next) => authMiddleware(c, next));
app.use("/api/competitions", async (c, next) => authMiddleware(c, next));
app.use("/api/competitions/*", async (c, next) => authMiddleware(c, next));
app.use("/api/season/*", async (c, next) => authMiddleware(c, next));

async function authMiddleware(
  c: Context<{ Bindings: AppEnv; Variables: Variables }>,
  next: Next
) {
  const authHeader = c.req.header("Authorization");
  const token = authHeader?.startsWith("Bearer ") ? authHeader.slice(7) : null;
  if (!token) return c.json({ error: "MISSING_TOKEN" }, 401);

  const secret = getJwtSecret(c.env);
  if (!secret) return c.json({ error: "SERVER_MISCONFIGURED" }, 500);

  const payload = await verifySessionJwt(token, secret);
  if (!payload) return c.json({ error: "INVALID_TOKEN" }, 401);
  c.set("userId", payload.sub);
  await next();
}

const UpdateNicknameSchema = z.object({
  nickname: z.string().min(1).max(32),
});

app.post("/api/profile/nickname", async (c) => {
  const parsed = UpdateNicknameSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "INVALID_PAYLOAD" }, 400);
  try {
    const state = await updateUserNickname(c.env.DB, c.get("userId"), parsed.data.nickname);
    await c.env.KV.delete("leaderboard:v2:top100");
    return c.json({ state });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "UNKNOWN";
    return c.json({ error: msg }, 400);
  }
});

app.get("/api/tycoon/state", async (c) => {
  const state = await loadHydratedState(c.env.DB, c.get("userId"));
  return c.json({ state });
});

app.post("/api/tycoon/collect", async (c) => {
  try {
    const state = await collectIdleCredits(c.env.DB, c.get("userId"));
    return c.json({ state });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "UNKNOWN";
    return c.json({ error: msg }, msg === "CONCURRENT_MODIFICATION" ? 409 : 400);
  }
});

const UpgradeModuleSchema = z.object({
  moduleId: z.enum(MODULE_IDS),
  action: z.enum(["level", "star"]),
  count: z.number().int().min(1).max(50).optional(),
});

app.post("/api/tycoon/upgrade-module", async (c) => {
  const parsed = UpgradeModuleSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "INVALID_PAYLOAD" }, 400);
  try {
    const state = await upgradeTycoonModule(
      c.env.DB,
      c.get("userId"),
      parsed.data.moduleId,
      parsed.data.action,
      parsed.data.count ?? 1
    );
    return c.json({ state });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "UNKNOWN";
    return c.json({ error: msg }, 400);
  }
});

app.post("/api/tycoon/tap", async (c) => {
  const body = await c.req.json<{ taps?: number }>().catch(() => ({ taps: 1 }));
  try {
    const res = await tapReactorBoost(c.env.DB, c.get("userId"), body.taps ?? 1);
    return c.json(res);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "UNKNOWN";
    return c.json({ error: msg }, 400);
  }
});

const EquipModuleSchema = z.object({
  moduleId: z.enum(MODULE_IDS),
  slot: z.enum(["core", "addon", "finish"]),
  itemId: z.string().min(1).max(40),
});

app.post("/api/tycoon/equip-module", async (c) => {
  const parsed = EquipModuleSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "INVALID_PAYLOAD" }, 400);
  try {
    const state = await equipTycoonModuleMod(
      c.env.DB,
      c.get("userId"),
      parsed.data.moduleId,
      parsed.data.slot,
      parsed.data.itemId
    );
    return c.json({ state });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "UNKNOWN";
    return c.json({ error: msg }, 400);
  }
});

app.post("/api/tycoon/upgrade-storage", async (c) => {
  try {
    const state = await upgradeTycoonStorage(c.env.DB, c.get("userId"));
    return c.json({ state });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "UNKNOWN";
    return c.json({ error: msg }, 400);
  }
});

app.post("/api/tycoon/overdrive", async (c) => {
  try {
    const state = await activateOverdrive(c.env.DB, c.get("userId"));
    return c.json({ state });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "UNKNOWN";
    return c.json({ error: msg }, 400);
  }
});

app.get("/api/quests", async (c) => {
  const quests = await getDailyQuests(c.env.DB, c.get("userId"));
  return c.json({ quests });
});

const ClaimQuestSchema = z.object({
  questId: z.enum(["collect_3", "upgrade_3", "play_pvp_2"]),
});

app.post("/api/quests/claim", async (c) => {
  const parsed = ClaimQuestSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "INVALID_PAYLOAD" }, 400);
  try {
    const quests = await claimQuestReward(c.env.DB, c.get("userId"), parsed.data.questId);
    const state = await loadHydratedState(c.env.DB, c.get("userId"));
    return c.json({ quests, state });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "UNKNOWN";
    return c.json({ error: msg }, 400);
  }
});

app.get("/api/clans", async (c) => {
  const overview = await getClansOverview(c.env.DB, c.get("userId"));
  return c.json(overview);
});

const CreateClanSchema = z.object({
  name: z.string().min(3).max(24),
  tag: z.string().min(2).max(5),
});

app.post("/api/clans/create", async (c) => {
  const parsed = CreateClanSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "INVALID_PAYLOAD" }, 400);
  try {
    const clan = await createClan(c.env.DB, c.get("userId"), parsed.data.name, parsed.data.tag);
    const state = await loadHydratedState(c.env.DB, c.get("userId"));
    return c.json({ clan, state });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "UNKNOWN";
    return c.json({ error: msg }, 400);
  }
});

app.post("/api/clans/join", async (c) => {
  const body = await c.req.json<{ clanId?: string }>().catch(() => null);
  if (!body?.clanId) return c.json({ error: "INVALID_PAYLOAD" }, 400);
  try {
    const clan = await joinClan(c.env.DB, c.get("userId"), body.clanId);
    const state = await loadHydratedState(c.env.DB, c.get("userId"));
    return c.json({ clan, state });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "UNKNOWN";
    return c.json({ error: msg }, 400);
  }
});

app.post("/api/clans/leave", async (c) => {
  try {
    await leaveClan(c.env.DB, c.get("userId"));
    const state = await loadHydratedState(c.env.DB, c.get("userId"));
    return c.json({ state });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "UNKNOWN";
    return c.json({ error: msg }, 400);
  }
});

const UpgradeUnitSchema = z.object({
  unitId: z.enum(UNIT_IDS as [UnitId, ...UnitId[]]),
  action: z.enum(["level", "star"]),
});

app.post("/api/units/upgrade", async (c) => {
  const parsed = UpgradeUnitSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "INVALID_PAYLOAD" }, 400);
  try {
    const state = await upgradeUnit(
      c.env.DB,
      c.get("userId"),
      parsed.data.unitId,
      parsed.data.action
    );
    return c.json({ state });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "UNKNOWN";
    return c.json({ error: msg }, 400);
  }
});

const EquipUnitSchema = z.object({
  unitId: z.enum(UNIT_IDS as [UnitId, ...UnitId[]]),
  slot: z.enum(["offhand", "weapon", "chassis"]),
  itemId: z.string().min(1).max(40),
});

app.post("/api/units/equip", async (c) => {
  const parsed = EquipUnitSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "INVALID_PAYLOAD" }, 400);
  try {
    const state = await equipUnitMod(
      c.env.DB,
      c.get("userId"),
      parsed.data.unitId,
      parsed.data.slot,
      parsed.data.itemId
    );
    return c.json({ state });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "UNKNOWN";
    return c.json({ error: msg }, 400);
  }
});

const EquipInventorySchema = z.object({
  itemId: z.string().min(1).max(40),
  unitId: z.enum(UNIT_IDS as [UnitId, ...UnitId[]]),
});

app.post("/api/inventory/equip", async (c) => {
  const parsed = EquipInventorySchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "INVALID_PAYLOAD" }, 400);
  try {
    const state = await equipInventoryItem(
      c.env.DB,
      c.get("userId"),
      parsed.data.itemId,
      parsed.data.unitId
    );
    return c.json({ state });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "UNKNOWN";
    return c.json({ error: msg }, 400);
  }
});

function extractRoster(state: Awaited<ReturnType<typeof loadHydratedState>>): MatchRosterUnit[] {
  return state.units
    .filter((u) => u.unlocked && isUnitBuildingBuilt(state.tycoon.modules, u.unitId))
    .map((u) => ({
      unitId: u.unitId as UnitId,
      level: u.level,
      stars: u.stars,
      equipped: u.equipped,
    }));
}

app.post("/api/matchmaking/join", async (c) => {
  const body = await c.req
    .json<{ allowBotFallback?: boolean }>()
    .catch((): { allowBotFallback?: boolean } => ({}));
  const userId = c.get("userId");
  const state = await loadHydratedState(c.env.DB, userId);

  if (state.user.energy < 1) {
    return c.json({ error: "NOT_ENOUGH_ENERGY" }, 400);
  }

  const mmStub = c.env.MATCHMAKER.getByName("global-ranked");
  const res = await mmStub.joinRankedQueue(
    {
      userId,
      name: state.user.nickname,
      mmr: state.user.mmr,
      roster: extractRoster(state),
    },
    Boolean(body.allowBotFallback)
  );

  if (res.status === "matched") {
    const consumed = await consumeEnergyForMatch(c.env.DB, userId);
    if (!consumed) return c.json({ error: "NOT_ENOUGH_ENERGY" }, 400);
  }

  return c.json(res);
});

app.post("/api/matchmaking/leave", async (c) => {
  const mmStub = c.env.MATCHMAKER.getByName("global-ranked");
  await mmStub.leaveRankedQueue(c.get("userId"));
  return c.json({ ok: true });
});

app.post("/api/matchmaking/duel", async (c) => {
  const body = await c.req.json<{ action: "create" | "join"; code?: string }>().catch(() => null);
  if (!body) return c.json({ error: "INVALID_PAYLOAD" }, 400);
  const userId = c.get("userId");
  const state = await loadHydratedState(c.env.DB, userId);
  const mmStub = c.env.MATCHMAKER.getByName("global-ranked");
  const player = {
    userId,
    name: state.user.nickname,
    mmr: state.user.mmr,
    roster: extractRoster(state),
  };

  if (body.action === "create") {
    const created = await mmStub.createDuelLobby(player);
    return c.json({ code: created.code });
  }
  if (!body.code) return c.json({ error: "MISSING_CODE" }, 400);
  const joined = await mmStub.joinDuelLobby(body.code, player);
  if (!joined.ok) return c.json({ error: joined.reason }, 400);
  return c.json({ status: "matched", roomId: joined.roomId });
});

async function querySafeLeaderboard(db: D1Database) {
  await ensureNicknameColumn(db);
  const rows = await db
    .prepare("SELECT id, telegram_id, nickname, first_name, mmr FROM users ORDER BY mmr DESC LIMIT 100")
    .all<{
      id: string;
      telegram_id: number;
      nickname: string | null;
      first_name: string;
      mmr: number;
    }>();
  return rows.results.map((r) => ({
    id: r.id,
    nickname: getSafeDisplayName(r.nickname, r.first_name, r.telegram_id),
    mmr: r.mmr,
  }));
}

app.get("/api/leaderboard", async (c) => {
  const cached = await c.env.KV.get("leaderboard:v2:top100", "json");
  if (cached) {
    return c.json({ entries: cached });
  }
  const entries = await querySafeLeaderboard(c.env.DB);
  await c.env.KV.put("leaderboard:v2:top100", JSON.stringify(entries), { expirationTtl: 120 });
  return c.json({ entries });
});

app.get("/api/competitions", async (c) => {
  const rawPeriod = c.req.query("period");
  const period = rawPeriod === "weekly" ? "weekly" : "daily";
  await ensureNicknameColumn(c.env.DB);
  const competition = await getCompetitionOverview(c.env.DB, c.get("userId"), period);
  return c.json({ competition });
});

const ClaimCompetitionSchema = z.object({
  period: z.enum(["daily", "weekly"]),
});

app.post("/api/competitions/claim", async (c) => {
  const parsed = ClaimCompetitionSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "INVALID_PAYLOAD" }, 400);
  try {
    await ensureNicknameColumn(c.env.DB);
    const competition = await claimCompetitionReward(c.env.DB, c.get("userId"), parsed.data.period);
    const state = await loadHydratedState(c.env.DB, c.get("userId"));
    return c.json({ competition, state });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "UNKNOWN";
    return c.json({ error: msg }, 400);
  }
});

app.get("/api/season/overview", async (c) => {
  const season = await getSeasonOverview(c.env.DB, c.get("userId"));
  return c.json({ season });
});

const BuyCbbShopSchema = z.object({
  itemId: z.enum(CBB_SHOP_ITEM_IDS),
});

app.post("/api/season/shop/buy", async (c) => {
  const parsed = BuyCbbShopSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "INVALID_PAYLOAD" }, 400);
  try {
    const season = await buyCbbShopItem(c.env.DB, c.get("userId"), parsed.data.itemId);
    const state = await loadHydratedState(c.env.DB, c.get("userId"));
    return c.json({ season, state });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "UNKNOWN";
    return c.json({ error: msg }, 400);
  }
});

const WithdrawTonSchema = z.object({
  tonAddress: z.string().min(20).max(80),
  amount: z.number().int().min(1),
});

app.post("/api/season/withdraw", async (c) => {
  const parsed = WithdrawTonSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "INVALID_PAYLOAD" }, 400);
  try {
    const season = await requestTonWithdrawal(
      c.env.DB,
      c.get("userId"),
      parsed.data.tonAddress,
      parsed.data.amount
    );
    const state = await loadHydratedState(c.env.DB, c.get("userId"));
    return c.json({ season, state });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "UNKNOWN";
    return c.json({ error: msg }, 400);
  }
});

app.post("/api/shop/invoice", async (c) => {
  const body = await c.req.json<{ productId: string }>().catch(() => null);
  const product = STAR_SHOP_PRODUCTS.find((p) => p.id === body?.productId);
  if (!product) return c.json({ error: "UNKNOWN_PRODUCT" }, 400);
  if (!c.env.BOT_TOKEN) return c.json({ error: "BOT_TOKEN_NOT_CONFIGURED" }, 501);

  const payload = JSON.stringify({ userId: c.get("userId"), productId: product.id });
  const tgResp = await fetch(`https://api.telegram.org/bot${c.env.BOT_TOKEN}/createInvoiceLink`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      title: product.titleUk,
      description: product.descriptionUk,
      payload,
      currency: "XTR",
      prices: [{ label: product.titleUk, amount: product.starsAmount }],
    }),
  });
  const data = (await tgResp.json()) as { ok: boolean; result?: string; description?: string };
  if (!data.ok || !data.result) {
    logEvent("error", "Telegram createInvoiceLink failed", { description: data.description });
    return c.json({ error: "INVOICE_FAILED" }, 502);
  }
  return c.json({ invoiceUrl: data.result });
});

app.post("/api/bot/webhook", async (c) => {
  if (c.env.WEBHOOK_SECRET) {
    const headerSecret = c.req.header("X-Telegram-Bot-Api-Secret-Token") ?? "";
    const valid = await timingSafeEqualStrings(headerSecret, c.env.WEBHOOK_SECRET);
    if (!valid) return c.json({ error: "FORBIDDEN" }, 403);
  }

  const update = (await c.req.json().catch(() => null)) as {
    pre_checkout_query?: { id: string };
    message?: {
      chat?: { id: number };
      from?: { id: number; first_name?: string; language_code?: string };
      text?: string;
      successful_payment?: {
        telegram_payment_charge_id: string;
        invoice_payload: string;
        total_amount: number;
      };
    };
  } | null;

  if (update?.pre_checkout_query && c.env.BOT_TOKEN) {
    await fetch(`https://api.telegram.org/bot${c.env.BOT_TOKEN}/answerPreCheckoutQuery`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pre_checkout_query_id: update.pre_checkout_query.id, ok: true }),
    });
  }

  const msgText = update?.message?.text?.trim() ?? "";
  const chatId = update?.message?.chat?.id;
  if (chatId && c.env.BOT_TOKEN && msgText.startsWith("/start")) {
    const lang = (update?.message?.from?.language_code ?? "en").toLowerCase().split(/[-_]/)[0];
    const appOrigin = new URL(c.req.url).origin;
    const startArg = msgText.split(/\s+/)[1];
    const webAppUrl = startArg ? `${appOrigin}/?tgWebAppStartParam=${encodeURIComponent(startArg)}` : appOrigin;

    const copyByLang: Record<string, { text: string; button: string }> = {
      uk: {
        text: "🛡️ <b>Cyber Bastion</b>\n\nРозвивай базу, збирай загін 4×4 та перемагай у тактичних PvP-боях!\n\nНатисни кнопку нижче, щоб почати гру:",
        button: "🎮 Грати в Cyber Bastion",
      },
      ru: {
        text: "🛡️ <b>Cyber Bastion</b>\n\nРазвивай базу, собирай отряд 4×4 и побеждай в тактических PvP-боях!\n\nНажми кнопку ниже, чтобы начать игру:",
        button: "🎮 Играть в Cyber Bastion",
      },
      es: {
        text: "🛡️ <b>Cyber Bastion</b>\n\n¡Construye tu base, forma un escuadrón 4×4 y gana batallas PvP tácticas!\n\nPulsa el botón de abajo para jugar:",
        button: "🎮 Jugar a Cyber Bastion",
      },
      pt: {
        text: "🛡️ <b>Cyber Bastion</b>\n\nConstrua sua base, monte um esquadrão 4×4 e vença batalhas PvP táticas!\n\nToque no botão abaixo para jogar:",
        button: "🎮 Jogar Cyber Bastion",
      },
      id: {
        text: "🛡️ <b>Cyber Bastion</b>\n\nBangun markasmu, susun skuad 4×4, dan menangkan pertempuran PvP taktis!\n\nTekan tombol di bawah untuk bermain:",
        button: "🎮 Main Cyber Bastion",
      },
      en: {
        text: "🛡️ <b>Cyber Bastion</b>\n\nBuild your base, assemble a 4×4 squad, and win tactical PvP auto-battles!\n\nTap the button below to play:",
        button: "🎮 Play Cyber Bastion",
      },
    };
    const localized = copyByLang[lang] ?? copyByLang.en;

    await fetch(`https://api.telegram.org/bot${c.env.BOT_TOKEN}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text: localized.text,
        parse_mode: "HTML",
        reply_markup: {
          inline_keyboard: [[{ text: localized.button, web_app: { url: webAppUrl } }]],
        },
      }),
    });
  }

  const payment = update?.message?.successful_payment;
  if (payment) {
    try {
      const parsedPayload = JSON.parse(payment.invoice_payload) as { userId: string; productId: string };
      const nowSec = Math.floor(Date.now() / 1000);
      const txInsert = await c.env.DB.prepare(
        `INSERT OR IGNORE INTO transactions (id, telegram_payment_charge_id, user_id, product_id, stars_amount, status, created_at)
         VALUES (?, ?, ?, ?, ?, 'paid', ?)`
      )
        .bind(
          crypto.randomUUID(),
          payment.telegram_payment_charge_id,
          parsedPayload.userId,
          parsedPayload.productId,
          payment.total_amount,
          nowSec
        )
        .run();

      if ((txInsert.meta.changes ?? 0) > 0) {
        if (parsedPayload.productId === "cores_pack_s") {
          await c.env.DB.prepare("UPDATE users SET cores = cores + 20 WHERE id = ?")
            .bind(parsedPayload.userId)
            .run();
        } else if (parsedPayload.productId === "energy_refill") {
          await c.env.DB.prepare("UPDATE users SET energy = 7, energy_updated_at = ? WHERE id = ?")
            .bind(nowSec, parsedPayload.userId)
            .run();
        } else if (parsedPayload.productId === "vip_7d") {
          await c.env.DB.prepare("UPDATE users SET vip_until = ? WHERE id = ?")
            .bind(nowSec + 7 * 86400, parsedPayload.userId)
            .run();
        }
      }
    } catch (err) {
      logEvent("error", "Payment fulfillment error", {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return c.json({ ok: true });
});

app.get("/ws/room/:roomId", async (c) => {
  const token = c.req.query("token");
  if (!token) return c.text("Missing token", 401);
  const secret = getJwtSecret(c.env);
  if (!secret) return c.text("Server misconfigured", 500);
  const payload = await verifySessionJwt(token, secret);
  if (!payload) return c.text("Invalid token", 401);

  const roomId = c.req.param("roomId");
  const stub = c.env.GAME_ROOM.getByName(roomId);
  const forwardedUrl = new URL(c.req.url);
  forwardedUrl.searchParams.set("userId", payload.sub);
  return stub.fetch(new Request(forwardedUrl.toString(), c.req.raw));
});

app.all("*", (c) => {
  if (c.env.ASSETS) {
    return c.env.ASSETS.fetch(c.req.raw);
  }
  return c.text("Not Found", 404);
});

export default {
  fetch: app.fetch,
  async scheduled(_controller: ScheduledController, env: AppEnv): Promise<void> {
    const entries = await querySafeLeaderboard(env.DB);
    await env.KV.put("leaderboard:v2:top100", JSON.stringify(entries), { expirationTtl: 600 });
    logEvent("info", "Refreshed Top-100 leaderboard cache", { count: entries.length });
  },
} satisfies ExportedHandler<AppEnv>;
