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
});
