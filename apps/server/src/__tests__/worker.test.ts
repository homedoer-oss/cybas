/// <reference types="@cloudflare/vitest-pool-workers" />
import { env, SELF } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";

declare module "cloudflare:test" {
  interface ProvidedEnv extends Env {}
}

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS users (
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
CREATE TABLE IF NOT EXISTS tycoon_state (
  user_id TEXT PRIMARY KEY REFERENCES users(id),
  credits_str TEXT NOT NULL DEFAULT '0',
  last_collected_at INTEGER NOT NULL,
  storage_level INTEGER NOT NULL DEFAULT 1,
  boost_mult REAL NOT NULL DEFAULT 1.0,
  boost_until INTEGER NOT NULL DEFAULT 0,
  modules_json TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS user_units (
  user_id TEXT NOT NULL REFERENCES users(id),
  unit_id TEXT NOT NULL,
  level INTEGER NOT NULL DEFAULT 1,
  stars INTEGER NOT NULL DEFAULT 1,
  unlocked INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, unit_id)
);
CREATE TABLE IF NOT EXISTS matches (
  id TEXT PRIMARY KEY,
  mode TEXT NOT NULL,
  status TEXT NOT NULL,
  winner_id TEXT,
  started_at INTEGER NOT NULL,
  ended_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS match_players (
  match_id TEXT NOT NULL REFERENCES matches(id),
  user_id TEXT NOT NULL,
  rounds_won INTEGER NOT NULL,
  mmr_delta INTEGER NOT NULL,
  cores_reward INTEGER NOT NULL,
  is_bot INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (match_id, user_id)
);
CREATE TABLE IF NOT EXISTS clans (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  tag TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  total_mmr INTEGER NOT NULL DEFAULT 0,
  member_count INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS user_quests (
  user_id TEXT NOT NULL REFERENCES users(id),
  quest_date TEXT NOT NULL,
  quest_id TEXT NOT NULL,
  progress INTEGER NOT NULL DEFAULT 0,
  claimed INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, quest_date, quest_id)
);
CREATE TABLE IF NOT EXISTS transactions (
  id TEXT PRIMARY KEY,
  telegram_payment_charge_id TEXT UNIQUE NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id),
  product_id TEXT NOT NULL,
  stars_amount INTEGER NOT NULL,
  status TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
`;

describe("Cyber Bastion Worker & Durable Objects", () => {
  beforeAll(async () => {
    for (const stmt of SCHEMA_SQL.split(";").map((s) => s.trim()).filter(Boolean)) {
      await env.DB.prepare(stmt).run();
    }
  });

  it("authenticates dev user, upgrades tycoon module, and spawns bot match", async () => {
    const authResp = await SELF.fetch("https://example.com/api/auth/telegram", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ devUser: { id: 9001, firstName: "Commander" } }),
    });
    expect(authResp.status).toBe(200);
    const authJson = (await authResp.json()) as {
      token: string;
      state: { tycoon: { modules: Array<{ id: string; level: number }> }; user: { energy: number } };
    };
    expect(authJson.token).toBeTruthy();
    expect(authJson.state.user.energy).toBe(5);

    const upgradeResp = await SELF.fetch("https://example.com/api/tycoon/upgrade-module", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${authJson.token}`,
      },
      body: JSON.stringify({ moduleId: "energy_core", action: "level" }),
    });
    expect(upgradeResp.status).toBe(200);
    const upgraded = (await upgradeResp.json()) as {
      state: { tycoon: { modules: Array<{ id: string; level: number }> } };
    };
    expect(upgraded.state.tycoon.modules[0].level).toBe(2);

    const matchResp = await SELF.fetch("https://example.com/api/matchmaking/join", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${authJson.token}`,
      },
      body: JSON.stringify({ allowBotFallback: true }),
    });
    expect(matchResp.status).toBe(200);
    const matchJson = (await matchResp.json()) as { status: string; roomId: string; vsBot: boolean };
    expect(matchJson.status).toBe("matched");
    expect(matchJson.vsBot).toBe(true);
    expect(matchJson.roomId).toMatch(/^ranked_/);

    // Overdrive boost doubles rate
    const odResp = await SELF.fetch("https://example.com/api/tycoon/overdrive", {
      method: "POST",
      headers: { Authorization: `Bearer ${authJson.token}` },
    });
    expect(odResp.status).toBe(200);
    const odJson = (await odResp.json()) as {
      state: { user: { hardGems: number }; tycoon: { boostMult: number } };
    };
    expect(odJson.state.user.hardGems).toBe(20);
    expect(odJson.state.tycoon.boostMult).toBe(2);

    // Clan creation adds +10% passive bonus (2.0 * 1.1 = 2.2)
    const clanResp = await SELF.fetch("https://example.com/api/clans/create", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${authJson.token}`,
      },
      body: JSON.stringify({ name: "Iron Vanguard", tag: "IRON" }),
    });
    expect(clanResp.status).toBe(200);
    const clanJson = (await clanResp.json()) as {
      clan: { tag: string };
      state: { tycoon: { boostMult: number } };
    };
    expect(clanJson.clan.tag).toBe("IRON");
    expect(clanJson.state.tycoon.boostMult).toBeCloseTo(2.2, 2);

    // Collect 3 times to complete daily quest & claim reward
    for (let i = 0; i < 3; i++) {
      const cResp = await SELF.fetch("https://example.com/api/tycoon/collect", {
        method: "POST",
        headers: { Authorization: `Bearer ${authJson.token}` },
      });
      expect(cResp.status).toBe(200);
    }

    const claimResp = await SELF.fetch("https://example.com/api/quests/claim", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${authJson.token}`,
      },
      body: JSON.stringify({ questId: "collect_3" }),
    });
    expect(claimResp.status).toBe(200);
    const claimJson = (await claimResp.json()) as {
      quests: Array<{ id: string; claimed: boolean }>;
      state: { user: { hardGems: number } };
    };
    expect(claimJson.quests.find((q) => q.id === "collect_3")?.claimed).toBe(true);
    expect(claimJson.state.user.hardGems).toBe(25);

    // Core gating: ore_quarry requires energy_core Lv.2 (passes), alloy_smelter requires Lv.3 (blocked)
    const lockedBuild = await SELF.fetch("https://example.com/api/tycoon/upgrade-module", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${authJson.token}`,
      },
      body: JSON.stringify({ moduleId: "alloy_smelter", action: "level" }),
    });
    expect(lockedBuild.status).toBe(400);
    expect(((await lockedBuild.json()) as { error: string }).error).toBe("CORE_LEVEL_TOO_LOW");

    // Auxiliary prerequisite: upgrade energy_core to Lv.3, then alloy_smelter still requires ore_quarry
    const coreUpResp = await SELF.fetch("https://example.com/api/tycoon/upgrade-module", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${authJson.token}`,
      },
      body: JSON.stringify({ moduleId: "energy_core", action: "level" }),
    });
    expect(coreUpResp.status).toBe(200);
    const missingAuxResp = await SELF.fetch("https://example.com/api/tycoon/upgrade-module", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${authJson.token}`,
      },
      body: JSON.stringify({ moduleId: "alloy_smelter", action: "level" }),
    });
    expect(missingAuxResp.status).toBe(400);
    expect(((await missingAuxResp.json()) as { error: string }).error).toBe("REQUIRED_MODULE_NOT_BUILT");

    // Unit gating: field_medic requires alloy_smelter built
    const lockedUnit = await SELF.fetch("https://example.com/api/units/upgrade", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${authJson.token}`,
      },
      body: JSON.stringify({ unitId: "field_medic", action: "level" }),
    });
    expect(lockedUnit.status).toBe(400);
    expect(((await lockedUnit.json()) as { error: string }).error).toBe("REQUIRED_BUILDING_NOT_BUILT");

    // Equip starter inventory item (plasma_wall) onto shield_guard
    const equipResp = await SELF.fetch("https://example.com/api/inventory/equip", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${authJson.token}`,
      },
      body: JSON.stringify({ itemId: "plasma_wall", unitId: "shield_guard" }),
    });
    expect(equipResp.status).toBe(200);
    const eqJson = (await equipResp.json()) as {
      state: {
        units: Array<{ unitId: string; equipped: Record<string, string> }>;
        inventory: Array<{ itemId: string; quantity: number }>;
      };
    };
    expect(eqJson.state.units.find((u) => u.unitId === "shield_guard")?.equipped.offhand).toBe("plasma_wall");
    expect(eqJson.state.inventory.find((i) => i.itemId === "plasma_wall")).toBeUndefined();
  });

  it("sanitizes spam Telegram names, hides usernames from leaderboard, and filters nickname/clan updates", async () => {
    const authResp = await SELF.fetch("https://example.com/api/auth/telegram", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        devUser: {
          id: 9099,
          firstName: "Promo @scam_bot t.me/free",
          username: "secret_tg_handle",
        },
      }),
    });
    expect(authResp.status).toBe(200);
    const authJson = (await authResp.json()) as {
      token: string;
      state: { user: { id: string; nickname: string } };
    };
    expect(authJson.state.user.nickname).toMatch(/^Commander-\d{4}$/);

    // Leaderboard exposes only safe nickname, never raw first_name or username
    const lbResp = await SELF.fetch("https://example.com/api/leaderboard", {
      headers: { Authorization: `Bearer ${authJson.token}` },
    });
    expect(lbResp.status).toBe(200);
    const lbJson = (await lbResp.json()) as {
      entries: Array<Record<string, unknown>>;
    };
    const mine = lbJson.entries.find((e) => e.id === authJson.state.user.id);
    expect(mine).toBeDefined();
    expect(mine?.nickname).toBe(authJson.state.user.nickname);
    expect(mine?.username).toBeUndefined();
    expect(mine?.first_name).toBeUndefined();

    // Rejects link in nickname update
    const badNickResp = await SELF.fetch("https://example.com/api/profile/nickname", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${authJson.token}`,
      },
      body: JSON.stringify({ nickname: "t.me/other_bot" }),
    });
    expect(badNickResp.status).toBe(400);

    // Accepts valid callsign and refreshes leaderboard
    const okNickResp = await SELF.fetch("https://example.com/api/profile/nickname", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${authJson.token}`,
      },
      body: JSON.stringify({ nickname: "Valkyrie_UA" }),
    });
    expect(okNickResp.status).toBe(200);
    const okNickJson = (await okNickResp.json()) as {
      state: { user: { nickname: string } };
    };
    expect(okNickJson.state.user.nickname).toBe("Valkyrie_UA");

    const lbResp2 = await SELF.fetch("https://example.com/api/leaderboard", {
      headers: { Authorization: `Bearer ${authJson.token}` },
    });
    const lbJson2 = (await lbResp2.json()) as {
      entries: Array<{ id: string; nickname: string }>;
    };
    expect(lbJson2.entries.find((e) => e.id === authJson.state.user.id)?.nickname).toBe("Valkyrie_UA");

    // Rejects spam link in clan name
    const badClanResp = await SELF.fetch("https://example.com/api/clans/create", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${authJson.token}`,
      },
      body: JSON.stringify({ name: "Join @free_ton_bot", tag: "BOT" }),
    });
    expect(badClanResp.status).toBe(400);
    expect(((await badClanResp.json()) as { error: string }).error).toBe("CLAN_NAME_FORBIDDEN_LINK");
  });

  it("tracks daily and weekly competition points and allows idempotent previous-period reward claim", async () => {
    const authResp = await SELF.fetch("https://example.com/api/auth/telegram", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ devUser: { id: 9123, firstName: "Racer" } }),
    });
    expect(authResp.status).toBe(200);
    const authJson = (await authResp.json()) as {
      token: string;
      state: { user: { id: string; cores: number; hardGems: number } };
    };

    // Upgrade energy_core -> awards +3 competition points to both daily and weekly
    const upResp = await SELF.fetch("https://example.com/api/tycoon/upgrade-module", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${authJson.token}`,
      },
      body: JSON.stringify({ moduleId: "energy_core", action: "level" }),
    });
    expect(upResp.status).toBe(200);

    const dailyResp = await SELF.fetch("https://example.com/api/competitions?period=daily", {
      headers: { Authorization: `Bearer ${authJson.token}` },
    });
    expect(dailyResp.status).toBe(200);
    const dailyJson = (await dailyResp.json()) as {
      competition: { myScore: number; myRank: number; entries: Array<{ userId: string; score: number }> };
    };
    expect(dailyJson.competition.myScore).toBeGreaterThanOrEqual(3);
    expect(dailyJson.competition.myRank).toBeGreaterThanOrEqual(1);

    const weeklyResp = await SELF.fetch("https://example.com/api/competitions?period=weekly", {
      headers: { Authorization: `Bearer ${authJson.token}` },
    });
    expect(weeklyResp.status).toBe(200);
    const weeklyJson = (await weeklyResp.json()) as {
      competition: { myScore: number };
    };
    expect(weeklyJson.competition.myScore).toBeGreaterThanOrEqual(3);

    // Seed a previous-day #1 score and claim reward
    const prevDate = new Date();
    prevDate.setUTCDate(prevDate.getUTCDate() - 1);
    const prevKey = prevDate.toISOString().slice(0, 10);
    await env.DB.prepare(
      `INSERT OR REPLACE INTO competition_scores (period_type, period_key, user_id, score, wins, updated_at)
       VALUES ('daily', ?, ?, 500, 10, 1000)`
    )
      .bind(prevKey, authJson.state.user.id)
      .run();

    const claimResp = await SELF.fetch("https://example.com/api/competitions/claim", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${authJson.token}`,
      },
      body: JSON.stringify({ period: "daily" }),
    });
    expect(claimResp.status).toBe(200);
    const claimJson = (await claimResp.json()) as {
      competition: { previousReward: { rank: number; claimed: boolean; cores: number; gems: number } };
      state: { user: { cores: number; hardGems: number } };
    };
    expect(claimJson.competition.previousReward.rank).toBe(1);
    expect(claimJson.competition.previousReward.claimed).toBe(true);
    expect(claimJson.state.user.cores).toBe(authJson.state.user.cores + 15);
    expect(claimJson.state.user.hardGems).toBe(authJson.state.user.hardGems + 35);

    // Second claim must be rejected
    const claimAgain = await SELF.fetch("https://example.com/api/competitions/claim", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${authJson.token}`,
      },
      body: JSON.stringify({ period: "daily" }),
    });
    expect(claimAgain.status).toBe(400);
    expect(((await claimAgain.json()) as { error: string }).error).toBe("REWARD_ALREADY_CLAIMED");
  });

  it("enforces season milestones: CBB shop unlocks after Season 1, TON withdrawal unlocks after Season 3", async () => {
    const authResp = await SELF.fetch("https://example.com/api/auth/telegram", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ devUser: { id: 9333, firstName: "SeasonTester" } }),
    });
    expect(authResp.status).toBe(200);
    const authJson = (await authResp.json()) as {
      token: string;
      state: { user: { id: string; currentSeason: number; completedSeasons: number; cbbBalance: number } };
    };
    expect(authJson.state.user.completedSeasons).toBe(0);

    // During Season 1 (0 completed seasons): both CBB shop and TON withdrawal must be locked
    const lockedShop = await SELF.fetch("https://example.com/api/season/shop/buy", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${authJson.token}`,
      },
      body: JSON.stringify({ itemId: "cbb_income_boost" }),
    });
    expect(lockedShop.status).toBe(400);
    expect(((await lockedShop.json()) as { error: string }).error).toBe("CBB_SHOP_LOCKED");

    const lockedTon = await SELF.fetch("https://example.com/api/season/withdraw", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${authJson.token}`,
      },
      body: JSON.stringify({
        tonAddress: "UQD_CyberBastion_TON_Test_7x9K8mN2pQrStUvWxYz",
        amount: 500,
      }),
    });
    expect(lockedTon.status).toBe(400);
    expect(((await lockedTon.json()) as { error: string }).error).toBe("TON_WITHDRAW_LOCKED");

    // Simulate Season 1 completion (user lagging behind active season triggers automatic 50% conversion + 50% burn + reset)
    await env.DB.prepare("UPDATE users SET current_season = 0, cores = 60, mmr = 1400 WHERE id = ?")
      .bind(authJson.state.user.id)
      .run();

    const overviewAfterS1 = await SELF.fetch("https://example.com/api/season/overview", {
      headers: { Authorization: `Bearer ${authJson.token}` },
    });
    expect(overviewAfterS1.status).toBe(200);
    const s1Json = (await overviewAfterS1.json()) as {
      season: {
        completedSeasons: number;
        cbbBalance: number;
        cbbShopUnlocked: boolean;
        tonWithdrawUnlocked: boolean;
        history: Array<{ convertedCbb: number }>;
      };
    };
    expect(s1Json.season.completedSeasons).toBe(1);
    expect(s1Json.season.cbbBalance).toBeGreaterThan(250);
    expect(s1Json.season.cbbShopUnlocked).toBe(true);
    expect(s1Json.season.tonWithdrawUnlocked).toBe(false);
    expect(s1Json.season.history.length).toBeGreaterThanOrEqual(1);

    // Buy permanent CBB income upgrade after Season 1
    const buyResp = await SELF.fetch("https://example.com/api/season/shop/buy", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${authJson.token}`,
      },
      body: JSON.stringify({ itemId: "cbb_income_boost" }),
    });
    expect(buyResp.status).toBe(200);
    const buyJson = (await buyResp.json()) as {
      season: { cbbUpgrades: { cbb_income_boost?: number }; cbbBalance: number };
    };
    expect(buyJson.season.cbbUpgrades.cbb_income_boost).toBe(1);
    expect(buyJson.season.cbbBalance).toBe(s1Json.season.cbbBalance - 250);

    // After 3 completed seasons, TON withdrawal unlocks
    await env.DB.prepare("UPDATE users SET completed_seasons = 3, cbb_balance = 1200 WHERE id = ?")
      .bind(authJson.state.user.id)
      .run();

    const wdResp = await SELF.fetch("https://example.com/api/season/withdraw", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${authJson.token}`,
      },
      body: JSON.stringify({
        tonAddress: "UQD_CyberBastion_TON_Test_7x9K8mN2pQrStUvWxYz",
        amount: 600,
      }),
    });
    expect(wdResp.status).toBe(200);
    const wdJson = (await wdResp.json()) as {
      season: { cbbBalance: number; tonWithdrawUnlocked: boolean; withdrawals: Array<{ cbbAmount: number; status: string }> };
    };
    expect(wdJson.season.tonWithdrawUnlocked).toBe(true);
    expect(wdJson.season.cbbBalance).toBe(600);
    expect(wdJson.season.withdrawals[0]).toMatchObject({ cbbAmount: 600, status: "pending" });
  });

  it("matches ranked opponents by similar squad power and MMR, rejecting huge mismatches", async () => {
    const mm = env.MATCHMAKER.getByName("fair-match-test");
    const rookie = {
      userId: "u_rookie",
      name: "Rookie",
      mmr: 1000,
      roster: [
        { unitId: "shield_guard" as const, level: 1, stars: 1 },
        { unitId: "rail_sniper" as const, level: 1, stars: 1 },
        { unitId: "phantom_blade" as const, level: 1, stars: 1 },
      ],
    };
    const whale = {
      userId: "u_whale",
      name: "Whale",
      mmr: 1650,
      roster: [
        { unitId: "shield_guard" as const, level: 28, stars: 5 },
        { unitId: "rail_sniper" as const, level: 28, stars: 5 },
        { unitId: "phantom_blade" as const, level: 28, stars: 5 },
        { unitId: "tesla_drone" as const, level: 28, stars: 5 },
      ],
    };
    const peer = {
      userId: "u_peer",
      name: "Peer",
      mmr: 1030,
      roster: [
        { unitId: "shield_guard" as const, level: 2, stars: 1 },
        { unitId: "rail_sniper" as const, level: 2, stars: 1 },
        { unitId: "phantom_blade" as const, level: 1, stars: 1 },
      ],
    };

    const r1 = await mm.joinRankedQueue(rookie, false);
    expect(r1.status).toBe("waiting");

    // Huge mismatch must NOT match rookie
    const r2 = await mm.joinRankedQueue(whale, false);
    expect(r2.status).toBe("waiting");

    // Similar-strength peer MUST match rookie
    const r3 = await mm.joinRankedQueue(peer, false);
    expect(r3.status).toBe("matched");
    if (r3.status === "matched") {
      expect(r3.vsBot).toBe(false);
    }
  });

  it("seeds 50 mid-level NPC bots across leaderboard, competitions, clans, and matchmaking, then disables them at 1000 real registrations", async () => {
    const authResp = await SELF.fetch("https://example.com/api/auth/telegram", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ devUser: { id: 9444, firstName: "BotObserver" } }),
    });
    expect(authResp.status).toBe(200);
    const { token } = (await authResp.json()) as { token: string };

    // 1. Before 1000 real users: bots must be enabled & populate leaderboard, competitions, clans
    const lbRes = await SELF.fetch("https://example.com/api/leaderboard", {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(lbRes.status).toBe(200);
    const lbJson = (await lbRes.json()) as {
      entries: Array<{ id: string; nickname: string; mmr: number }>;
      botsEnabled: boolean;
      realUsersCount: number;
    };
    expect(lbJson.botsEnabled).toBe(true);
    expect(lbJson.realUsersCount).toBeLessThan(1000);
    const npcEntries = lbJson.entries.filter((e) => e.id.startsWith("npc_bot_"));
    expect(npcEntries.length).toBeGreaterThanOrEqual(45);
    for (const bot of npcEntries) {
      expect(bot.mmr).toBeGreaterThanOrEqual(1010);
      expect(bot.mmr).toBeLessThanOrEqual(1590);
    }

    const compRes = await SELF.fetch("https://example.com/api/competitions?period=daily", {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(compRes.status).toBe(200);
    const compJson = (await compRes.json()) as {
      competition: { entries: Array<{ userId: string }> };
    };
    expect(compJson.competition.entries.some((e) => e.userId.startsWith("npc_bot_"))).toBe(true);

    const clanRes = await SELF.fetch("https://example.com/api/clans", {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(clanRes.status).toBe(200);
    const clanJson = (await clanRes.json()) as { clans: Array<{ id: string }> };
    expect(clanJson.clans.filter((c) => c.id.startsWith("clan_bot_")).length).toBe(4);

    // 2. Reach 1000 real registrations -> bots must automatically deactivate everywhere
    const nowSec = Math.floor(Date.now() / 1000);
    const insertStmts: D1PreparedStatement[] = [];
    for (let i = 0; i < 1000; i++) {
      insertStmts.push(
        env.DB.prepare(
          `INSERT OR IGNORE INTO users
           (id, telegram_id, username, first_name, nickname, mmr, cores, hard_gems, energy, energy_updated_at, clan_id, vip_until, referred_by, version, created_at, last_seen_at, is_bot)
           VALUES (?, ?, NULL, ?, ?, 1100, 0, 0, 5, ?, NULL, 0, NULL, 0, ?, ?, 0)`
        ).bind(`real_seed_${i}`, 800000 + i, `Player${i}`, `Player${i}`, nowSec, nowSec, nowSec)
      );
    }
    for (let i = 0; i < insertStmts.length; i += 100) {
      await env.DB.batch(insertStmts.slice(i, i + 100));
    }

    const lbAfter = await SELF.fetch("https://example.com/api/leaderboard", {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(lbAfter.status).toBe(200);
    const lbAfterJson = (await lbAfter.json()) as {
      entries: Array<{ id: string }>;
      botsEnabled: boolean;
      realUsersCount: number;
    };
    expect(lbAfterJson.realUsersCount).toBeGreaterThanOrEqual(1000);
    expect(lbAfterJson.botsEnabled).toBe(false);
    expect(lbAfterJson.entries.some((e) => e.id.startsWith("npc_bot_"))).toBe(false);

    const compAfter = await SELF.fetch("https://example.com/api/competitions?period=daily", {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(compAfter.status).toBe(200);
    const compAfterJson = (await compAfter.json()) as {
      competition: { entries: Array<{ userId: string }> };
    };
    expect(compAfterJson.competition.entries.some((e) => e.userId.startsWith("npc_bot_"))).toBe(false);

    const clanAfter = await SELF.fetch("https://example.com/api/clans", {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(clanAfter.status).toBe(200);
    const clanAfterJson = (await clanAfter.json()) as { clans: Array<{ id: string }> };
    expect(clanAfterJson.clans.some((c) => c.id.startsWith("clan_bot_"))).toBe(false);

    // Matchmaking with allowBotFallback=true must NOT spawn a bot once 1000 real registrations exist
    const mmAfter = await SELF.fetch("https://example.com/api/matchmaking/join", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ allowBotFallback: true }),
    });
    expect(mmAfter.status).toBe(200);
    const mmAfterJson = (await mmAfter.json()) as { status: string };
    expect(mmAfterJson.status).toBe("waiting");
  });
  it("grants AdsGram rewarded-ad energy and quest progress via server callback with daily limits", async () => {
    const authResp = await SELF.fetch("https://example.com/api/auth/telegram", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ devUser: { id: 9555, firstName: "AdWatcher" } }),
    });
    const { token, state } = (await authResp.json()) as {
      token: string;
      state: { user: { energy: number; maxEnergy: number } };
    };
    const auth = { Authorization: `Bearer ${token}` };
    const base = "https://example.com/api/adsgram/reward";

    // Spend energy on two bot matches so there is room to refill.
    for (let i = 0; i < 2; i++) {
      const mm = await SELF.fetch("https://example.com/api/matchmaking/join", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...auth },
        body: JSON.stringify({ allowBotFallback: true }),
      });
      expect(mm.status).toBe(200);
    }
    const before = (await (await SELF.fetch("https://example.com/api/tycoon/state", { headers: auth })).json()) as {
      state: { user: { energy: number } };
    };
    expect(before.state.user.energy).toBe(state.user.energy - 2);

    // Wrong secret is rejected
    const bad = await SELF.fetch(`${base}?userid=9555&kind=energy&s=nope`);
    expect(bad.status).toBe(403);

    const ok = await SELF.fetch(`${base}?userid=9555&kind=energy&s=test-adsgram-secret`);
    expect(ok.status).toBe(200);
    expect(((await ok.json()) as { ok: boolean }).ok).toBe(true);

    const after = (await (await SELF.fetch("https://example.com/api/tycoon/state", { headers: auth })).json()) as {
      state: { user: { energy: number } };
    };
    expect(after.state.user.energy).toBe(before.state.user.energy + 1);

    // Two quest-placement views + the energy view complete the 3-ad daily mission.
    for (let i = 0; i < 2; i++) {
      const q = await SELF.fetch(`${base}?userid=9555&kind=quest&s=test-adsgram-secret`);
      expect(((await q.json()) as { ok: boolean }).ok).toBe(true);
    }
    const quests = (await (await SELF.fetch("https://example.com/api/quests", { headers: auth })).json()) as {
      quests: Array<{ id: string; progress: number; target: number }>;
    };
    const adQuest = quests.quests.find((q) => q.id === "watch_ads_3");
    expect(adQuest?.progress).toBe(3);

    const claim = await SELF.fetch("https://example.com/api/quests/claim", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...auth },
      body: JSON.stringify({ questId: "watch_ads_3" }),
    });
    expect(claim.status).toBe(200);

    // Quest placement daily limit is 3
    await SELF.fetch(`${base}?userid=9555&kind=quest&s=test-adsgram-secret`);
    const over = await SELF.fetch(`${base}?userid=9555&kind=quest&s=test-adsgram-secret`);
    expect(await over.json()).toEqual({ ok: false, reason: "DAILY_LIMIT" });

    const status = (await (await SELF.fetch("https://example.com/api/ads/status", { headers: auth })).json()) as {
      ads: { energy: { used: number; limit: number }; quest: { used: number; limit: number } };
    };
    expect(status.ads.energy).toEqual({ used: 1, limit: 5 });
    expect(status.ads.quest).toEqual({ used: 3, limit: 3 });
  });

  it("tracks 5-step onboarding tutorial completion, rewards, and dismissal", async () => {
    const authResp = await SELF.fetch("https://example.com/api/auth/telegram", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ devUser: { id: 9666, firstName: "Cadet" } }),
    });
    expect(authResp.status).toBe(200);
    const { token, state: initialState } = (await authResp.json()) as {
      token: string;
      state: {
        user: { cores: number; hardGems: number };
        tutorial: {
          dismissed: boolean;
          completedCount: number;
          claimedCount: number;
          activeStepId: string | null;
        };
      };
    };
    expect(initialState.tutorial.dismissed).toBe(false);
    expect(initialState.tutorial.completedCount).toBe(0);
    expect(initialState.tutorial.claimedCount).toBe(0);
    expect(initialState.tutorial.activeStepId).toBe("upgrade_core");

    // Cannot claim step before completing it
    const earlyClaim = await SELF.fetch("https://example.com/api/tutorial/claim", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ stepId: "upgrade_core" }),
    });
    expect(earlyClaim.status).toBe(400);
    expect(((await earlyClaim.json()) as { error: string }).error).toBe("TUTORIAL_STEP_NOT_COMPLETED");

    // Step 1: Upgrade energy_core -> Lv.2
    const upCore = await SELF.fetch("https://example.com/api/tycoon/upgrade-module", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ moduleId: "energy_core", action: "level" }),
    });
    expect(upCore.status).toBe(200);
    const afterCore = (await upCore.json()) as {
      state: { tutorial: { steps: Array<{ id: string; completed: boolean }> } };
    };
    expect(afterCore.state.tutorial.steps.find((s) => s.id === "upgrade_core")?.completed).toBe(true);

    // Claim step 1 reward (+150 cr, +2 cores, +5 gems)
    const claim1 = await SELF.fetch("https://example.com/api/tutorial/claim", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ stepId: "upgrade_core" }),
    });
    expect(claim1.status).toBe(200);
    const claimed1 = (await claim1.json()) as {
      state: {
        user: { cores: number; hardGems: number };
        tutorial: { claimedCount: number; activeStepId: string | null };
      };
    };
    expect(claimed1.state.user.cores).toBe(initialState.user.cores + 2);
    expect(claimed1.state.user.hardGems).toBe(initialState.user.hardGems + 5);
    expect(claimed1.state.tutorial.claimedCount).toBe(1);
    expect(claimed1.state.tutorial.activeStepId).toBe("unlock_quarry");

    // Step 3: Equip starter item from storage
    const equipRes = await SELF.fetch("https://example.com/api/inventory/equip", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ itemId: "plasma_wall", unitId: "shield_guard" }),
    });
    expect(equipRes.status).toBe(200);
    const afterEquip = (await equipRes.json()) as {
      state: { tutorial: { steps: Array<{ id: string; completed: boolean }>; activeStepId: string | null } };
    };
    expect(afterEquip.state.tutorial.steps.find((s) => s.id === "equip_item")?.completed).toBe(true);
    // Completed unclaimed reward prioritizes activeStepId so player sees Claim CTA
    expect(afterEquip.state.tutorial.activeStepId).toBe("equip_item");

    // Dismiss and re-enable tutorial cleanly
    const dismissRes = await SELF.fetch("https://example.com/api/tutorial/dismiss", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ dismissed: true }),
    });
    expect(dismissRes.status).toBe(200);
    const dismissedJson = (await dismissRes.json()) as { state: { tutorial: { dismissed: boolean } } };
    expect(dismissedJson.state.tutorial.dismissed).toBe(true);
  });
  it("builds channel auto-posts: daily results, live standings, weekly results and season countdown", async () => {
    const authResp = await SELF.fetch("https://example.com/api/auth/telegram", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ devUser: { id: 9666, firstName: "<b>Herald</b>" } }),
    });
    const { token } = (await authResp.json()) as { token: string };
    await SELF.fetch("https://example.com/api/tycoon/collect", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    });

    const today = new Date().toISOString().slice(0, 10);
    const preview = async (at: string) => {
      const r = await SELF.fetch(
        `https://example.com/api/channel/preview?s=test-webhook-secret&at=${encodeURIComponent(at)}`
      );
      expect(r.status).toBe(200);
      return ((await r.json()) as { posts: Array<{ key: string; text: string }> }).posts;
    };

    expect((await SELF.fetch("https://example.com/api/channel/preview?s=wrong")).status).toBe(403);

    // Midday today: live standings include our player (name HTML-escaped)
    const midday = await preview(`${today}T12:30:00Z`);
    const live = midday.find((p) => p.key === `daily_midday:${today}`);
    expect(live).toBeDefined();
    expect(live!.text).not.toContain("<b>Herald</b>");

    // Next day: results for today are published
    const next = new Date(Date.parse(`${today}T00:00:00Z`) + 86_400_000);
    const nextDay = next.toISOString().slice(0, 10);
    const results = await preview(`${nextDay}T08:00:00Z`);
    const daily = results.find((p) => p.key === `daily_results:${today}`);
    expect(daily?.text).toContain("Daily Tournament results");
    expect(daily?.text).toContain("🥇");

    // Season 1 (starts 2026-11-23, 35 days) — 3-day countdown on 2026-12-25
    const countdown = await preview("2026-12-25T06:00:00Z");
    expect(countdown.some((p) => p.key === "season_countdown:1:3d")).toBe(true);
  });

  it("rewards valid referrals, ignores bot referrers, and tracks referralCount", async () => {
    const inviterAuth = await SELF.fetch("https://example.com/api/auth/telegram", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ devUser: { id: 9771, firstName: "Inviter" } }),
    });
    expect(inviterAuth.status).toBe(200);
    const inviterData = (await inviterAuth.json()) as {
      token: string;
      state: { user: { id: string; cores: number; hardGems: number; referralCount: number } };
    };
    expect(inviterData.state.user.cores).toBe(5);
    expect(inviterData.state.user.hardGems).toBe(25);
    expect(inviterData.state.user.referralCount).toBe(0);

    // Register a real invitee via ref_<inviterId>
    const inviteeAuth = await SELF.fetch("https://example.com/api/auth/telegram", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        devUser: { id: 9772, firstName: "Invitee", startParam: `ref_${inviterData.state.user.id}` },
      }),
    });
    expect(inviteeAuth.status).toBe(200);
    const inviteeData = (await inviteeAuth.json()) as {
      state: { user: { cores: number; hardGems: number } };
    };
    expect(inviteeData.state.user.cores).toBe(7); // 5 + 2 invitee bonus
    expect(inviteeData.state.user.hardGems).toBe(35); // 25 + 10 invitee bonus

    // Verify inviter got +3 cores, +15 gems, and referralCount = 1
    const inviterRefresh = await SELF.fetch("https://example.com/api/tycoon/state", {
      headers: { Authorization: `Bearer ${inviterData.token}` },
    });
    const refreshed = (await inviterRefresh.json()) as {
      state: { user: { cores: number; hardGems: number; referralCount: number } };
    };
    expect(refreshed.state.user.cores).toBe(8);
    expect(refreshed.state.user.hardGems).toBe(40);
    expect(refreshed.state.user.referralCount).toBe(1);

    // Referrer pointing to an NPC bot must NOT grant bonus
    const botId = "bot-ref-test";
    const nowSec = Math.floor(Date.now() / 1000);
    await env.DB.prepare(
      `INSERT OR IGNORE INTO users (id, telegram_id, first_name, nickname, mmr, cores, hard_gems, energy, energy_updated_at, is_bot, created_at, last_seen_at)
       VALUES (?, -999771, 'BotRef', 'BotRef', 1000, 0, 0, 5, ?, 1, ?, ?)`
    )
      .bind(botId, nowSec, nowSec, nowSec)
      .run();

    const botInvitee = await SELF.fetch("https://example.com/api/auth/telegram", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        devUser: { id: 9773, firstName: "NoBotBonus", startParam: `ref_${botId}` },
      }),
    });
    const botInviteeData = (await botInvitee.json()) as {
      state: { user: { cores: number; hardGems: number } };
    };
    expect(botInviteeData.state.user.cores).toBe(5);
    expect(botInviteeData.state.user.hardGems).toBe(25);
  });

  it("salvages storage inventory items into cores safely", async () => {
    const authResp = await SELF.fetch("https://example.com/api/auth/telegram", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ devUser: { id: 9881, firstName: "Salvager" } }),
    });
    const { token, state: initState } = (await authResp.json()) as {
      token: string;
      state: { user: { cores: number }; inventory: Array<{ itemId: string; quantity: number }> };
    };
    expect(initState.inventory.some((i) => i.itemId === "plasma_wall" && i.quantity === 1)).toBe(true);

    const salvageResp = await SELF.fetch("https://example.com/api/inventory/salvage", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ itemId: "plasma_wall" }),
    });
    expect(salvageResp.status).toBe(200);
    const salvageData = (await salvageResp.json()) as {
      state: { user: { cores: number }; inventory: Array<{ itemId: string; quantity: number }> };
    };
    expect(salvageData.state.user.cores).toBe(initState.user.cores + 1);
    expect(salvageData.state.inventory.some((i) => i.itemId === "plasma_wall")).toBe(false);

    const emptyResp = await SELF.fetch("https://example.com/api/inventory/salvage", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ itemId: "plasma_wall" }),
    });
    expect(emptyResp.status).toBe(400);
  });

  it("fulfills Stars time_warp_4h payment once idempotently via bot webhook", async () => {
    const authResp = await SELF.fetch("https://example.com/api/auth/telegram", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ devUser: { id: 9992, firstName: "TimeWarper" } }),
    });
    const { token, state: before } = (await authResp.json()) as {
      token: string;
      state: { user: { id: string }; tycoon: { creditsStr: string } };
    };
    const chargeId = `chg_warp_${Date.now()}`;
    const webhookBody = {
      message: {
        successful_payment: {
          telegram_payment_charge_id: chargeId,
          invoice_payload: JSON.stringify({ userId: before.user.id, productId: "time_warp_4h" }),
          total_amount: 25,
        },
      },
    };

    const payResp = await SELF.fetch("https://example.com/api/bot/webhook", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Telegram-Bot-Api-Secret-Token": "test-webhook-secret",
      },
      body: JSON.stringify(webhookBody),
    });
    expect(payResp.status).toBe(200);

    const afterResp = await SELF.fetch("https://example.com/api/tycoon/state", {
      headers: { Authorization: `Bearer ${token}` },
    });
    const afterData = (await afterResp.json()) as { state: { tycoon: { creditsStr: string } } };
    expect(Number(afterData.state.tycoon.creditsStr)).toBeGreaterThanOrEqual(
      Number(before.tycoon.creditsStr) + 500
    );

    // Duplicate webhook with same chargeId must be idempotent
    await SELF.fetch("https://example.com/api/bot/webhook", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Telegram-Bot-Api-Secret-Token": "test-webhook-secret",
      },
      body: JSON.stringify(webhookBody),
    });
    const replayResp = await SELF.fetch("https://example.com/api/tycoon/state", {
      headers: { Authorization: `Bearer ${token}` },
    });
    const replayData = (await replayResp.json()) as { state: { tycoon: { creditsStr: string } } };
    expect(replayData.state.tycoon.creditsStr).toBe(afterData.state.tycoon.creditsStr);
  });

  it("supports 7-day daily check-in streaks, clan members list, battle history, and notification toggle", async () => {
    const authA = await SELF.fetch("https://example.com/api/auth/telegram", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ devUser: { id: 9911, firstName: "DailyLeader" } }),
    });
    const playerA = (await authA.json()) as {
      token: string;
      state: { user: { id: string; hardGems: number; energy: number; notifyOffline: boolean }; tycoon: { creditsStr: string } };
    };
    expect(playerA.state.user.notifyOffline).toBe(true);

    // 1. Daily check-in day 1
    const dailyInit = await SELF.fetch("https://example.com/api/daily", {
      headers: { Authorization: `Bearer ${playerA.token}` },
    });
    expect(dailyInit.status).toBe(200);
    const dailyInitJson = (await dailyInit.json()) as {
      daily: { canClaim: boolean; nextDayIndex: number; days: Array<{ day: number }> };
    };
    expect(dailyInitJson.daily.canClaim).toBe(true);
    expect(dailyInitJson.daily.nextDayIndex).toBe(1);
    expect(dailyInitJson.daily.days).toHaveLength(7);

    const claim1 = await SELF.fetch("https://example.com/api/daily/claim", {
      method: "POST",
      headers: { Authorization: `Bearer ${playerA.token}` },
    });
    expect(claim1.status).toBe(200);
    const claim1Json = (await claim1.json()) as {
      daily: { streak: number; canClaim: boolean; claimedToday: boolean };
      state: { user: { energy: number }; tycoon: { creditsStr: string } };
    };
    expect(claim1Json.daily.streak).toBe(1);
    expect(claim1Json.daily.canClaim).toBe(false);
    expect(claim1Json.daily.claimedToday).toBe(true);
    expect(claim1Json.state.user.energy).toBe(playerA.state.user.energy + 1);
    expect(Number(claim1Json.state.tycoon.creditsStr)).toBeGreaterThanOrEqual(
      Number(playerA.state.tycoon.creditsStr) + 500
    );

    const claimDup = await SELF.fetch("https://example.com/api/daily/claim", {
      method: "POST",
      headers: { Authorization: `Bearer ${playerA.token}` },
    });
    expect(claimDup.status).toBe(400);

    // Simulate yesterday claim to verify streak day 2 reward (+5 gems)
    const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
    await env.DB.prepare("UPDATE user_daily_checkin SET last_claim_date = ? WHERE user_id = ?")
      .bind(yesterday, playerA.state.user.id)
      .run();
    const claim2 = await SELF.fetch("https://example.com/api/daily/claim", {
      method: "POST",
      headers: { Authorization: `Bearer ${playerA.token}` },
    });
    expect(claim2.status).toBe(200);
    const claim2Json = (await claim2.json()) as {
      daily: { streak: number };
      state: { user: { hardGems: number } };
    };
    expect(claim2Json.daily.streak).toBe(2);
    expect(claim2Json.state.user.hardGems).toBe(playerA.state.user.hardGems + 5);

    // 2. Notification preference toggle
    const prefOff = await SELF.fetch("https://example.com/api/profile/preferences", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${playerA.token}` },
      body: JSON.stringify({ notifyOffline: false }),
    });
    expect(prefOff.status).toBe(200);
    const prefOffJson = (await prefOff.json()) as { state: { user: { notifyOffline: boolean } } };
    expect(prefOffJson.state.user.notifyOffline).toBe(false);

    // 3. Clan members overview
    const clanCreate = await SELF.fetch("https://example.com/api/clans/create", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${playerA.token}` },
      body: JSON.stringify({ name: "PhaseTwoUnit", tag: "P2U" }),
    });
    expect(clanCreate.status).toBe(200);
    const authB = await SELF.fetch("https://example.com/api/auth/telegram", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ devUser: { id: 9912, firstName: "ClanRecruit" } }),
    });
    const playerB = (await authB.json()) as { token: string; state: { user: { id: string } } };
    const createdClan = ((await clanCreate.json()) as { clan: { id: string } }).clan;
    await SELF.fetch("https://example.com/api/clans/join", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${playerB.token}` },
      body: JSON.stringify({ clanId: createdClan.id }),
    });

    const clansRes = await SELF.fetch("https://example.com/api/clans", {
      headers: { Authorization: `Bearer ${playerA.token}` },
    });
    const clansJson = (await clansRes.json()) as {
      myClanMembers: Array<{ id: string; isOwner: boolean }>;
    };
    expect(clansJson.myClanMembers).toHaveLength(2);
    expect(clansJson.myClanMembers.find((m) => m.id === playerA.state.user.id)?.isOwner).toBe(true);
    expect(clansJson.myClanMembers.find((m) => m.id === playerB.state.user.id)?.isOwner).toBe(false);

    // 4. Battle history log
    const matchId = `hist_${Date.now()}`;
    const nowSec = Math.floor(Date.now() / 1000);
    await env.DB.batch([
      env.DB.prepare(
        "INSERT INTO matches (id, mode, status, winner_id, started_at, ended_at) VALUES (?, 'ranked', 'finished', ?, ?, ?)"
      ).bind(matchId, playerA.state.user.id, nowSec - 40, nowSec),
      env.DB.prepare(
        "INSERT INTO match_players (match_id, user_id, rounds_won, mmr_delta, cores_reward, is_bot) VALUES (?, ?, 2, 24, 1, 0)"
      ).bind(matchId, playerA.state.user.id),
      env.DB.prepare(
        "INSERT INTO match_players (match_id, user_id, rounds_won, mmr_delta, cores_reward, is_bot) VALUES (?, ?, 1, -20, 0, 0)"
      ).bind(matchId, playerB.state.user.id),
    ]);
    const histRes = await SELF.fetch("https://example.com/api/matches/history", {
      headers: { Authorization: `Bearer ${playerA.token}` },
    });
    expect(histRes.status).toBe(200);
    const histJson = (await histRes.json()) as {
      history: Array<{ matchId: string; result: string; myRounds: number; oppRounds: number; mmrDelta: number }>;
    };
    expect(histJson.history.some((h) => h.matchId === matchId && h.result === "win" && h.myRounds === 2 && h.oppRounds === 1 && h.mmrDelta === 24)).toBe(true);
  });

  it("credits AdsGram views via authenticated client fallback, enforces cooldown, and deduplicates late S2S callbacks", async () => {
    const authResp = await SELF.fetch("https://example.com/api/auth/telegram", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ devUser: { id: 9933, firstName: "AdFallbackUser" } }),
    });
    const { token, state } = (await authResp.json()) as {
      token: string;
      state: { user: { id: string; energy: number } };
    };
    const auth = { Authorization: `Bearer ${token}` };

    // Spend 1 energy so there is room to refill
    await SELF.fetch("https://example.com/api/matchmaking/join", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...auth },
      body: JSON.stringify({ allowBotFallback: true }),
    });

    const claim1 = await SELF.fetch("https://example.com/api/ads/claim", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...auth },
      body: JSON.stringify({ kind: "energy" }),
    });
    expect(claim1.status).toBe(200);
    const claim1Json = (await claim1.json()) as {
      ok: boolean;
      ads: { energy: { used: number } };
      state: { user: { energy: number } };
    };
    expect(claim1Json.ok).toBe(true);
    expect(claim1Json.ads.energy.used).toBe(1);
    expect(claim1Json.state.user.energy).toBe(state.user.energy); // -1 + 1

    // Immediate duplicate client claim hits cooldown (429)
    const claimFast = await SELF.fetch("https://example.com/api/ads/claim", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...auth },
      body: JSON.stringify({ kind: "energy" }),
    });
    expect(claimFast.status).toBe(429);

    // Late S2S callback for the same energy view is deduplicated (used stays 1)
    const lateS2S = await SELF.fetch(
      "https://example.com/api/adsgram/reward?userid=9933&kind=energy&s=test-adsgram-secret"
    );
    expect(lateS2S.status).toBe(200);
    const lateJson = (await lateS2S.json()) as { ok: boolean; used: number; deduplicated?: boolean };
    expect(lateJson.ok).toBe(true);
    expect(lateJson.used).toBe(1);
    expect(lateJson.deduplicated).toBe(true);

    // Flexible S2S params (userId, blockid=62983, secret=...) work for quest placement
    const flexS2S = await SELF.fetch(
      "https://example.com/api/adsgram/reward?userId=9933&blockid=62983&secret=test-adsgram-secret"
    );
    expect(flexS2S.status).toBe(200);
    const flexJson = (await flexS2S.json()) as { ok: boolean; kind: string; used: number };
    expect(flexJson.ok).toBe(true);
    expect(flexJson.kind).toBe("quest");
    expect(flexJson.used).toBe(1);
  });

  it("handles Telegram bot commands (/paysupport, /terms, /help, /stats) via webhook cleanly", async () => {
    for (const cmd of ["/paysupport", "/terms", "/help", "/stats"]) {
      const resp = await SELF.fetch("https://example.com/api/bot/webhook", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Telegram-Bot-Api-Secret-Token": "test-webhook-secret",
        },
        body: JSON.stringify({
          message: {
            chat: { id: 123456 },
            from: { id: 123456, language_code: "uk" },
            text: cmd,
          },
        }),
      });
      expect(resp.status).toBe(200);
      expect(await resp.json()).toEqual({ ok: true });
    }
  });

  it("tracks partner referral stats and shared clan missions with per-member claim", async () => {
    const authLeader = await SELF.fetch("https://example.com/api/auth/telegram", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ devUser: { id: 9951, firstName: "ClanLeader" } }),
    });
    const leader = (await authLeader.json()) as {
      token: string;
      state: { user: { id: string; hardGems: number } };
    };
    const leaderAuth = { Authorization: `Bearer ${leader.token}` };

    const authMate = await SELF.fetch("https://example.com/api/auth/telegram", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        devUser: { id: 9952, firstName: "ClanMate", startParam: `ref_${leader.state.user.id}` },
      }),
    });
    expect(authMate.status).toBe(200);
    const mate = (await authMate.json()) as { token: string };
    const mateAuth = { Authorization: `Bearer ${mate.token}` };

    // Referrals overview reflects the invited friend and earned partner bonus
    const refRes = await SELF.fetch("https://example.com/api/referrals", {
      headers: leaderAuth,
    });
    expect(refRes.status).toBe(200);
    const refJson = (await refRes.json()) as {
      referrals: {
        referralCount: number;
        totalEarnedCores: number;
        totalEarnedGems: number;
        referrals: Array<{ nickname: string }>;
      };
    };
    expect(refJson.referrals.referralCount).toBe(1);
    expect(refJson.referrals.totalEarnedCores).toBe(3);
    expect(refJson.referrals.totalEarnedGems).toBe(15);
    expect(refJson.referrals.referrals[0]?.nickname).toBe("ClanMate");

    // Non-clan user cannot claim clan quests
    const noClanClaim = await SELF.fetch("https://example.com/api/clans/quests/claim", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...leaderAuth },
      body: JSON.stringify({ questId: "clan_collect_10" }),
    });
    expect(noClanClaim.status).toBe(400);

    // Create clan & join with mate
    const createRes = await SELF.fetch("https://example.com/api/clans/create", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...leaderAuth },
      body: JSON.stringify({ name: "MissionSquad", tag: "MSQ" }),
    });
    expect(createRes.status).toBe(200);
    const createdClan = ((await createRes.json()) as { clan: { id: string } }).clan;

    const joinRes = await SELF.fetch("https://example.com/api/clans/join", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...mateAuth },
      body: JSON.stringify({ clanId: createdClan.id }),
    });
    expect(joinRes.status).toBe(200);

    // Leader collects 6 times, Mate collects 4 times => 10/10 shared progress
    for (let i = 0; i < 6; i++) {
      const c = await SELF.fetch("https://example.com/api/tycoon/collect", {
        method: "POST",
        headers: leaderAuth,
      });
      expect(c.status).toBe(200);
    }
    for (let i = 0; i < 4; i++) {
      const c = await SELF.fetch("https://example.com/api/tycoon/collect", {
        method: "POST",
        headers: mateAuth,
      });
      expect(c.status).toBe(200);
    }

    const clansOverview = await SELF.fetch("https://example.com/api/clans", {
      headers: leaderAuth,
    });
    expect(clansOverview.status).toBe(200);
    const clansOverviewJson = (await clansOverview.json()) as {
      clanQuests: Array<{ id: string; progress: number; target: number; claimed: boolean }>;
    };
    const collectQuest = clansOverviewJson.clanQuests.find((q) => q.id === "clan_collect_10");
    expect(collectQuest?.progress).toBe(10);
    expect(collectQuest?.target).toBe(10);
    expect(collectQuest?.claimed).toBe(false);

    // Claim succeeds once and rejects duplicates
    const claimOk = await SELF.fetch("https://example.com/api/clans/quests/claim", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...leaderAuth },
      body: JSON.stringify({ questId: "clan_collect_10" }),
    });
    expect(claimOk.status).toBe(200);
    const claimOkJson = (await claimOk.json()) as {
      clanQuests: Array<{ id: string; claimed: boolean }>;
    };
    expect(claimOkJson.clanQuests.find((q) => q.id === "clan_collect_10")?.claimed).toBe(true);

    const claimDup = await SELF.fetch("https://example.com/api/clans/quests/claim", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...leaderAuth },
      body: JSON.stringify({ questId: "clan_collect_10" }),
    });
    expect(claimDup.status).toBe(400);
    expect(((await claimDup.json()) as { error: string }).error).toBe("QUEST_ALREADY_CLAIMED");
  });
});
