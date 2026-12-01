import { Context, Hono, Next } from "hono";
import { z } from "zod";
import {
  ADSGRAM_BLOCK_ENERGY,
  ADSGRAM_BLOCK_QUEST,
  AdRewardKind,
  CBB_SHOP_ITEM_IDS,
  CLAN_QUEST_IDS,
  MODULE_IDS,
  STAR_SHOP_PRODUCTS,
  TUTORIAL_STEP_IDS,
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
  applyTimeWarpCredits,
  collectIdleCredits,
  consumeEnergyForMatch,
  ensureNicknameColumn,
  ensureUserAndState,
  equipInventoryItem,
  equipTycoonModuleMod,
  equipUnitMod,
  loadHydratedState,
  salvageInventoryItem,
  tapReactorBoost,
  updateUserNickname,
  upgradeTycoonModule,
  upgradeTycoonStorage,
  upgradeUnit,
} from "./services/tycoon.js";
import { claimQuestReward, getDailyQuests } from "./services/quests.js";
import { claimTutorialStepReward, setTutorialDismissed } from "./services/tutorial.js";
import { claimClientAdReward, getAdViewsStatus, grantAdReward } from "./services/ads.js";
import { collectDuePosts, runChannelScheduler } from "./services/channel.js";
import { claimClanQuestReward, createClan, getClansOverview, joinClan, leaveClan } from "./services/clans.js";
import { claimCompetitionReward, getCompetitionOverview } from "./services/competitions.js";
import {
  claimDailyCheckin,
  getBattleHistory,
  getDailyCheckinOverview,
  getReferralsOverview,
  runPlayerNotifications,
  setNotifyOfflinePreference,
} from "./services/retention.js";
import {
  areBotsEnabled,
  pickMidLevelBotForMatch,
  tickBotSimulationIfNeeded,
} from "./services/bots.js";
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
  ADSGRAM_REWARD_SECRET?: string;
  /** Telegram channel for automatic posts, e.g. "@cyber_bastion" (wrangler var). */
  TG_CHANNEL_ID?: string;
  /** Optional admin Telegram numeric chat ID for withdrawal and purchase alerts. */
  ADMIN_TG_ID?: string;
};

type AppEnv = Env & SecretBindings;

function escapeTelegramHtml(input: string): string {
  return input.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

async function notifyAdminTg(env: AppEnv, text: string): Promise<void> {
  if (!env.BOT_TOKEN || !env.ADMIN_TG_ID) return;
  try {
    await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: env.ADMIN_TG_ID,
        text,
        parse_mode: "HTML",
        disable_web_page_preview: true,
      }),
    });
  } catch {
    // Non-critical admin alert
  }
}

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
app.use("/api/daily/*", async (c, next) => authMiddleware(c, next));
app.use("/api/daily", async (c, next) => authMiddleware(c, next));
app.use("/api/referrals*", async (c, next) => authMiddleware(c, next));
app.use("/api/matches/*", async (c, next) => authMiddleware(c, next));
app.use("/api/tutorial/*", async (c, next) => authMiddleware(c, next));
app.use("/api/clans/*", async (c, next) => authMiddleware(c, next));
app.use("/api/clans", async (c, next) => authMiddleware(c, next));
app.use("/api/leaderboard", async (c, next) => authMiddleware(c, next));
app.use("/api/competitions", async (c, next) => authMiddleware(c, next));
app.use("/api/competitions/*", async (c, next) => authMiddleware(c, next));
app.use("/api/season/*", async (c, next) => authMiddleware(c, next));
app.use("/api/ads/*", async (c, next) => authMiddleware(c, next));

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
    await Promise.all([
      c.env.KV.delete("leaderboard:v3:top100:bots"),
      c.env.KV.delete("leaderboard:v3:top100:real"),
    ]);
    return c.json({ state });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "UNKNOWN";
    return c.json({ error: msg }, 400);
  }
});

const PreferencesSchema = z.object({
  notifyOffline: z.boolean(),
});

app.post("/api/profile/preferences", async (c) => {
  const parsed = PreferencesSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "INVALID_PAYLOAD" }, 400);
  await setNotifyOfflinePreference(c.env.DB, c.get("userId"), parsed.data.notifyOffline);
  const state = await loadHydratedState(c.env.DB, c.get("userId"));
  return c.json({ state });
});

app.get("/api/daily", async (c) => {
  const daily = await getDailyCheckinOverview(c.env.DB, c.get("userId"));
  return c.json({ daily });
});

app.post("/api/daily/claim", async (c) => {
  try {
    const daily = await claimDailyCheckin(c.env.DB, c.get("userId"));
    const state = await loadHydratedState(c.env.DB, c.get("userId"));
    return c.json({ daily, state });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "UNKNOWN";
    return c.json({ error: msg }, msg === "CONCURRENT_MODIFICATION" ? 409 : 400);
  }
});

app.get("/api/matches/history", async (c) => {
  const history = await getBattleHistory(c.env.DB, c.get("userId"));
  return c.json({ history });
});

app.get("/api/referrals", async (c) => {
  const referrals = await getReferralsOverview(c.env.DB, c.get("userId"));
  return c.json({ referrals });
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
  questId: z.enum(["collect_3", "upgrade_3", "play_pvp_2", "watch_ads_3"]),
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

const ClaimTutorialSchema = z.object({
  stepId: z.enum(TUTORIAL_STEP_IDS),
});

app.post("/api/tutorial/claim", async (c) => {
  const parsed = ClaimTutorialSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "INVALID_PAYLOAD" }, 400);
  try {
    await claimTutorialStepReward(c.env.DB, c.get("userId"), parsed.data.stepId);
    const state = await loadHydratedState(c.env.DB, c.get("userId"));
    return c.json({ state });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "UNKNOWN";
    return c.json({ error: msg }, 400);
  }
});

app.post("/api/tutorial/dismiss", async (c) => {
  const body = await c.req
    .json<{ dismissed?: boolean }>()
    .catch((): { dismissed?: boolean } => ({}));
  await setTutorialDismissed(c.env.DB, c.get("userId"), body.dismissed !== false);
  const state = await loadHydratedState(c.env.DB, c.get("userId"));
  return c.json({ state });
});

// AdsGram server-to-server reward callback (configured as the block's Reward URL):
// https://<host>/api/adsgram/reward?userid=[userId]&kind=energy|quest&s=<ADSGRAM_REWARD_SECRET>
app.get("/api/adsgram/reward", async (c) => {
  const secret = c.env.ADSGRAM_REWARD_SECRET;
  if (!secret) return c.json({ error: "ADSGRAM_NOT_CONFIGURED" }, 501);
  const providedSecret = c.req.query("s") ?? c.req.query("secret") ?? "";
  if (!(await timingSafeEqualStrings(providedSecret, secret))) {
    logEvent("info", "adsgram reward rejected", { reason: "FORBIDDEN", hasSecret: Boolean(providedSecret) });
    return c.json({ error: "FORBIDDEN" }, 403);
  }
  const rawUid = c.req.query("userid") ?? c.req.query("userId") ?? c.req.query("tgid");
  const telegramId = Number(rawUid);
  const rawKind = c.req.query("kind");
  const rawBlock = c.req.query("blockid") ?? c.req.query("blockId") ?? c.req.query("block");
  let kind: AdRewardKind | null =
    rawKind === "energy" || rawKind === "quest"
      ? rawKind
      : rawBlock === ADSGRAM_BLOCK_QUEST
      ? "quest"
      : rawBlock === ADSGRAM_BLOCK_ENERGY || (!rawKind && !rawBlock)
      ? "energy"
      : null;
  if (!Number.isSafeInteger(telegramId) || telegramId <= 0 || !kind) {
    logEvent("info", "adsgram reward rejected", { reason: "INVALID_PAYLOAD", rawUid, rawKind, rawBlock });
    return c.json({ error: "INVALID_PAYLOAD" }, 400);
  }
  const result = await grantAdReward(c.env.DB, telegramId, kind, { fromWebhook: true });
  if (!result.ok) {
    logEvent("info", "adsgram reward rejected", { telegramId, kind, reason: result.reason });
  }
  // Always 200 so AdsGram does not retry rejected (limit / unknown user) callbacks.
  return c.json(result);
});

// Ops: preview (dry-run) or force-run the channel auto-poster. Protected by WEBHOOK_SECRET.
// GET  /api/channel/preview?s=<secret>&at=2026-12-02T12:30:00Z  -> posts that would be due
// POST /api/channel/run?s=<secret>                                -> publish due posts now
app.get("/api/channel/preview", async (c) => {
  if (!c.env.WEBHOOK_SECRET || c.req.query("s") !== c.env.WEBHOOK_SECRET) return c.json({ error: "FORBIDDEN" }, 403);
  const at = c.req.query("at");
  const now = at ? new Date(at) : new Date();
  if (Number.isNaN(now.getTime())) return c.json({ error: "INVALID_DATE" }, 400);
  const posts = await collectDuePosts(c.env.DB, now);
  return c.json({ channel: c.env.TG_CHANNEL_ID ?? null, now: now.toISOString(), posts });
});

app.post("/api/channel/run", async (c) => {
  if (!c.env.WEBHOOK_SECRET || c.req.query("s") !== c.env.WEBHOOK_SECRET) return c.json({ error: "FORBIDDEN" }, 403);
  const published = await runChannelScheduler(c.env);
  return c.json({ published });
});

app.get("/api/ads/status", async (c) => {
  const ads = await getAdViewsStatus(c.env.DB, c.get("userId"));
  return c.json({ ads });
});

const ClaimAdSchema = z.object({
  kind: z.enum(["energy", "quest"]),
});

app.post("/api/ads/claim", async (c) => {
  const parsed = ClaimAdSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "INVALID_PAYLOAD" }, 400);
  const { result, ads } = await claimClientAdReward(c.env.DB, c.get("userId"), parsed.data.kind);
  const state = await loadHydratedState(c.env.DB, c.get("userId"));
  if (!result.ok && result.reason === "COOLDOWN") {
    return c.json({ ...result, ads, state }, 429);
  }
  return c.json({ ...result, ads, state });
});

app.get("/api/clans", async (c) => {
  const botStatus = await tickBotSimulationIfNeeded(c.env.DB);
  const overview = await getClansOverview(c.env.DB, c.get("userId"), botStatus.enabled);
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

const ClaimClanQuestSchema = z.object({
  questId: z.enum(CLAN_QUEST_IDS),
});

app.post("/api/clans/quests/claim", async (c) => {
  const parsed = ClaimClanQuestSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "INVALID_PAYLOAD" }, 400);
  try {
    const clanQuests = await claimClanQuestReward(c.env.DB, c.get("userId"), parsed.data.questId);
    const state = await loadHydratedState(c.env.DB, c.get("userId"));
    return c.json({ clanQuests, state });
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

const SalvageInventorySchema = z.object({
  itemId: z.string().min(1).max(40),
});

app.post("/api/inventory/salvage", async (c) => {
  const parsed = SalvageInventorySchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "INVALID_PAYLOAD" }, 400);
  try {
    const state = await salvageInventoryItem(c.env.DB, c.get("userId"), parsed.data.itemId);
    return c.json({ state });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "UNKNOWN";
    return c.json({ error: msg }, msg === "CONCURRENT_MODIFICATION" ? 409 : 400);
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

  const botsEnabled = await areBotsEnabled(c.env.DB);
  const effectiveBotFallback = botsEnabled && Boolean(body.allowBotFallback);
  const botOverride = effectiveBotFallback
    ? await pickMidLevelBotForMatch(c.env.DB, state.user.mmr)
    : null;

  const mmStub = c.env.MATCHMAKER.getByName("global-ranked");
  const res = await mmStub.joinRankedQueue(
    {
      userId,
      name: state.user.nickname,
      mmr: state.user.mmr,
      roster: extractRoster(state),
    },
    effectiveBotFallback,
    botOverride ?? undefined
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

async function querySafeLeaderboard(db: D1Database, includeBots?: boolean) {
  await ensureNicknameColumn(db);
  const botsActive = includeBots ?? (await tickBotSimulationIfNeeded(db)).enabled;
  const rows = await db
    .prepare(
      botsActive
        ? "SELECT id, telegram_id, nickname, first_name, mmr FROM users ORDER BY mmr DESC LIMIT 100"
        : "SELECT id, telegram_id, nickname, first_name, mmr FROM users WHERE COALESCE(is_bot, 0) = 0 ORDER BY mmr DESC LIMIT 100"
    )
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
  const botStatus = await tickBotSimulationIfNeeded(c.env.DB);
  const cacheKey = `leaderboard:v3:top100:${botStatus.enabled ? "bots" : "real"}`;
  if (!botStatus.ticked) {
    const cached = await c.env.KV.get(cacheKey, "json");
    if (cached) {
      return c.json({ entries: cached, botsEnabled: botStatus.enabled, realUsersCount: botStatus.realUsersCount });
    }
  }
  const entries = await querySafeLeaderboard(c.env.DB, botStatus.enabled);
  await c.env.KV.put(cacheKey, JSON.stringify(entries), { expirationTtl: 120 });
  return c.json({ entries, botsEnabled: botStatus.enabled, realUsersCount: botStatus.realUsersCount });
});

app.get("/api/competitions", async (c) => {
  const rawPeriod = c.req.query("period");
  const period = rawPeriod === "weekly" ? "weekly" : "daily";
  await ensureNicknameColumn(c.env.DB);
  const botStatus = await tickBotSimulationIfNeeded(c.env.DB);
  const competition = await getCompetitionOverview(
    c.env.DB,
    c.get("userId"),
    period,
    new Date(),
    botStatus.enabled
  );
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
    const botsEnabled = await areBotsEnabled(c.env.DB);
    const competition = await claimCompetitionReward(
      c.env.DB,
      c.get("userId"),
      parsed.data.period,
      new Date(),
      botsEnabled
    );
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
    c.executionCtx.waitUntil(
      notifyAdminTg(
        c.env,
        `💸 <b>TON withdrawal request</b>\nUser: <code>${escapeTelegramHtml(c.get("userId"))}</code> (${escapeTelegramHtml(state.user.nickname)})\nAmount: <b>${parsed.data.amount} CBB</b>\nAddress: <code>${escapeTelegramHtml(parsed.data.tonAddress)}</code>`
      )
    );
    return c.json({ season, state });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "UNKNOWN";
    return c.json({ error: msg }, 400);
  }
});

app.post("/api/shop/invoice", async (c) => {
  const body = await c.req.json<{ productId: string; lang?: string }>().catch(() => null);
  const product = STAR_SHOP_PRODUCTS.find((p) => p.id === body?.productId);
  if (!product) return c.json({ error: "UNKNOWN_PRODUCT" }, 400);
  if (!c.env.BOT_TOKEN) return c.json({ error: "BOT_TOKEN_NOT_CONFIGURED" }, 501);

  const useUk = body?.lang === "uk";
  const title = useUk ? product.titleUk : product.titleEn;
  const description = useUk ? product.descriptionUk : product.descriptionEn;
  const payload = JSON.stringify({ userId: c.get("userId"), productId: product.id });
  const tgResp = await fetch(`https://api.telegram.org/bot${c.env.BOT_TOKEN}/createInvoiceLink`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      title,
      description,
      payload,
      currency: "XTR",
      prices: [{ label: title, amount: product.starsAmount }],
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
  const fromId = update?.message?.from?.id;
  const lang = (update?.message?.from?.language_code ?? "en").toLowerCase().split(/[-_]/)[0];
  const appOrigin = new URL(c.req.url).origin;

  if (chatId && c.env.BOT_TOKEN && msgText.startsWith("/start")) {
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
          inline_keyboard: [
            [{ text: localized.button, web_app: { url: webAppUrl } }],
            ...(c.env.TG_CHANNEL_ID?.startsWith("@")
              ? [[{ text: "📢 News & tournaments", url: `https://t.me/${c.env.TG_CHANNEL_ID.slice(1)}` }]]
              : []),
          ],
        },
      }),
    });
  } else if (chatId && c.env.BOT_TOKEN && msgText.startsWith("/paysupport")) {
    const channelHint = c.env.TG_CHANNEL_ID ? `\nChannel: ${escapeTelegramHtml(c.env.TG_CHANNEL_ID)}` : "";
    const text =
      lang === "uk"
        ? `💫 <b>Підтримка платежів Telegram Stars</b>\n\nУсі покупки в магазині Cyber Bastion (VIP, Стрибок часу, Енергія, Ядра) нараховуються автоматично одразу після оплати.\n\nЯкщо платіж не зарахувався або виникло питання щодо списання Telegram Stars — надішліть у підтримку свій Telegram ID (<code>${chatId}</code>) та квитанцію про оплату (Charge ID).${channelHint}`
        : lang === "ru"
        ? `💫 <b>Поддержка платежей Telegram Stars</b>\n\nВсе покупки в магазине Cyber Bastion начисляются автоматически после оплаты.\n\nЕсли покупка не была начислена — обратитесь в поддержку, указав ваш Telegram ID (<code>${chatId}</code>) и ID транзакции (Charge ID).${channelHint}`
        : `💫 <b>Telegram Stars Payment Support</b>\n\nAll Cyber Bastion in-app purchases (VIP, Time Warp, Energy, Cores) are credited automatically after confirmation.\n\nIf a purchase was not credited or you need assistance with a Stars payment, contact support with your Telegram ID (<code>${chatId}</code>) and the transaction Charge ID.${channelHint}`;

    await fetch(`https://api.telegram.org/bot${c.env.BOT_TOKEN}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: "HTML",
        reply_markup: {
          inline_keyboard: [[{ text: lang === "uk" ? "🎮 Відкрити гру" : "🎮 Open Game", web_app: { url: appOrigin } }]],
        },
      }),
    });
  } else if (chatId && c.env.BOT_TOKEN && msgText.startsWith("/terms")) {
    const text =
      lang === "uk"
        ? "📜 <b>Умови користування Cyber Bastion</b>\n\n• Ігрові кредити, Ядра, Геми, VIP-статус та внутрішньоігрові предмети є цифровими ігровими ресурсами.\n• Цифрові товари, активовані через Telegram Stars, не підлягають повторному перенесенню після витрачання.\n• Сезонні нагороди CBB та запити на вивід у мережі TON доступні лише після виконання сезонних умов без порушення правил чесної гри (без мультиакаунтів та автоматизації)."
        : "📜 <b>Cyber Bastion Terms of Service</b>\n\n• Credits, Cores, Gems, VIP status, and equipment are digital in-game assets.\n• Consumable digital items purchased with Telegram Stars are credited immediately upon successful payment.\n• Seasonal CBB rewards and TON withdrawal requests require meeting seasonal milestones with fair-play compliance (no multi-accounting or bots).";

    await fetch(`https://api.telegram.org/bot${c.env.BOT_TOKEN}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: "HTML",
      }),
    });
  } else if (chatId && c.env.BOT_TOKEN && msgText.startsWith("/help")) {
    const text =
      lang === "uk"
        ? "ℹ️ <b>Команди Cyber Bastion</b>\n\n/start — запустити гру\n/paysupport — підтримка платежів Telegram Stars\n/terms — правила та умови гри"
        : "ℹ️ <b>Cyber Bastion Commands</b>\n\n/start — launch the game\n/paysupport — Telegram Stars payment support\n/terms — terms of service";

    await fetch(`https://api.telegram.org/bot${c.env.BOT_TOKEN}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: "HTML",
        reply_markup: {
          inline_keyboard: [[{ text: lang === "uk" ? "🎮 Грати" : "🎮 Play", web_app: { url: appOrigin } }]],
        },
      }),
    });
  } else if (
    chatId &&
    c.env.BOT_TOKEN &&
    c.env.ADMIN_TG_ID &&
    msgText.startsWith("/stats") &&
    String(fromId ?? chatId) === c.env.ADMIN_TG_ID
  ) {
    const now = new Date();
    const todayDate = now.toISOString().slice(0, 10);
    const todayStartSec = Math.floor(Date.parse(`${todayDate}T00:00:00Z`) / 1000);
    const [uRow, newRow, mRow, mtRow, adsRow, txRow, wdRow] = await Promise.all([
      c.env.DB.prepare("SELECT COUNT(*) AS cnt FROM users WHERE COALESCE(is_bot, 0) = 0").first<{ cnt: number }>(),
      c.env.DB.prepare("SELECT COUNT(*) AS cnt FROM users WHERE COALESCE(is_bot, 0) = 0 AND created_at >= ?")
        .bind(todayStartSec)
        .first<{ cnt: number }>(),
      c.env.DB.prepare("SELECT COUNT(*) AS cnt FROM matches").first<{ cnt: number }>(),
      c.env.DB.prepare("SELECT COUNT(*) AS cnt FROM matches WHERE ended_at >= ?")
        .bind(todayStartSec)
        .first<{ cnt: number }>(),
      c.env.DB.prepare("SELECT COALESCE(SUM(count), 0) AS cnt FROM ad_views WHERE view_date = ?")
        .bind(todayDate)
        .first<{ cnt: number }>()
        .catch(() => ({ cnt: 0 })),
      c.env.DB.prepare("SELECT COUNT(*) AS cnt, COALESCE(SUM(stars_amount), 0) AS total FROM transactions WHERE status = 'paid'")
        .first<{ cnt: number; total: number }>()
        .catch(() => ({ cnt: 0, total: 0 })),
      c.env.DB.prepare("SELECT COUNT(*) AS cnt FROM ton_withdrawals WHERE status = 'pending'")
        .first<{ cnt: number }>()
        .catch(() => ({ cnt: 0 })),
    ]);

    let channelStatus = "not configured";
    if (c.env.TG_CHANNEL_ID) {
      try {
        const meResp = await fetch(`https://api.telegram.org/bot${c.env.BOT_TOKEN}/getMe`);
        const meData = (await meResp.json()) as { ok: boolean; result?: { id: number } };
        if (meData.ok && meData.result?.id) {
          const cmResp = await fetch(
            `https://api.telegram.org/bot${c.env.BOT_TOKEN}/getChatMember?chat_id=${encodeURIComponent(c.env.TG_CHANNEL_ID)}&user_id=${meData.result.id}`
          );
          const cmData = (await cmResp.json()) as { ok: boolean; result?: { status?: string; can_post_messages?: boolean } };
          channelStatus = cmData.ok
            ? `${cmData.result?.status ?? "unknown"} (post: ${cmData.result?.can_post_messages !== false ? "yes" : "no"})`
            : "check_failed";
        }
      } catch {
        channelStatus = "error";
      }
    }

    const statsText = [
      `📊 <b>Cyber Bastion Stats (${todayDate})</b>`,
      `👥 Real players: <b>${uRow?.cnt ?? 0}</b> (+${newRow?.cnt ?? 0} today)`,
      `⚔️ Matches: <b>${mRow?.cnt ?? 0}</b> (+${mtRow?.cnt ?? 0} today)`,
      `📺 AdsGram views today: <b>${adsRow?.cnt ?? 0}</b>`,
      `⭐ Stars paid: <b>${txRow?.cnt ?? 0}</b> orders (<b>${txRow?.total ?? 0} XTR</b>)`,
      `💸 Pending TON withdrawals: <b>${wdRow?.cnt ?? 0}</b>`,
      `📢 Channel (${escapeTelegramHtml(c.env.TG_CHANNEL_ID ?? "-")}): <code>${escapeTelegramHtml(channelStatus)}</code>`,
    ].join("\n");

    await fetch(`https://api.telegram.org/bot${c.env.BOT_TOKEN}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text: statsText,
        parse_mode: "HTML",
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
        } else if (parsedPayload.productId === "time_warp_4h") {
          await applyTimeWarpCredits(c.env.DB, parsedPayload.userId);
        }
        await notifyAdminTg(
          c.env,
          `⭐ <b>Stars payment</b>\nUser: <code>${escapeTelegramHtml(parsedPayload.userId)}</code>\nProduct: <code>${escapeTelegramHtml(parsedPayload.productId)}</code>\nAmount: <b>${payment.total_amount} XTR</b>`
        );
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
    const botStatus = await tickBotSimulationIfNeeded(env.DB);
    const entries = await querySafeLeaderboard(env.DB, botStatus.enabled);
    const cacheKey = `leaderboard:v3:top100:${botStatus.enabled ? "bots" : "real"}`;
    await env.KV.put(cacheKey, JSON.stringify(entries), { expirationTtl: 600 });
    logEvent("info", "Refreshed Top-100 leaderboard cache", {
      count: entries.length,
      botsEnabled: botStatus.enabled,
      realUsersCount: botStatus.realUsersCount,
    });
    try {
      const published = await runChannelScheduler(env);
      if (published.length > 0) logEvent("info", "Channel posts published", { published });
    } catch (err) {
      logEvent("error", "Channel scheduler failed", { error: err instanceof Error ? err.message : String(err) });
    }
    try {
      const notified = await runPlayerNotifications(env, "https://cyber-bastion.mywmus.workers.dev");
      if (notified > 0) logEvent("info", "Player offline reminders sent", { notified });
    } catch (err) {
      logEvent("error", "Player notifications failed", { error: err instanceof Error ? err.message : String(err) });
    }
  },
} satisfies ExportedHandler<AppEnv>;
