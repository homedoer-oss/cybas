/**
 * Automatic Telegram channel posts (@cyber_bastion) for player retention:
 * competition results, live standings reminders, season countdowns and season recaps.
 *
 * Driven by the Worker cron (every 5 min). Every post has a unique key stored in
 * `channel_posts`, so each one is published exactly once even though the cron fires often.
 */
import {
  CompetitionPeriod,
  getActiveSeasonInfo,
  getCompetitionEndsAtSec,
  getCompetitionRewardTiers,
  getDailyPeriodKey,
  getPreviousDailyPeriodKey,
  getPreviousWeeklyPeriodKey,
  getSafeDisplayName,
  getWeeklyPeriodKey,
} from "@cyber-bastion/shared";
import { areBotsEnabled } from "./bots.js";
import { ensureCompetitionTables } from "./competitions.js";
import { ensureSeasonSchema } from "./seasons.js";

export interface ChannelEnv {
  DB: D1Database;
  BOT_TOKEN?: string;
  TG_CHANNEL_ID?: string;
  BOT_USERNAME?: string;
  APP_NAME?: string;
}

export interface ChannelPost {
  key: string;
  text: string;
}

interface StandingRow {
  nickname: string;
  score: number;
  wins: number;
}

const MEDALS = ["🥇", "🥈", "🥉"];

export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function rankLabel(i: number): string {
  return MEDALS[i] ?? `<b>${i + 1}.</b>`;
}

function fmt(n: number): string {
  return n.toLocaleString("en-US");
}

function gameUrl(env: ChannelEnv): string {
  return `https://t.me/${env.BOT_USERNAME || "cyber_bastion_bot"}/${env.APP_NAME || "game"}`;
}

async function ensureChannelTables(db: D1Database): Promise<void> {
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS channel_posts (
        post_key TEXT PRIMARY KEY,
        posted_at INTEGER NOT NULL,
        message_id INTEGER
      )`
    )
    .run();
}

async function getStandings(
  db: D1Database,
  period: CompetitionPeriod,
  periodKey: string,
  limit: number,
  includeBots: boolean
): Promise<{ rows: StandingRow[]; participants: number }> {
  const botFilter = includeBots ? "" : "AND COALESCE(u.is_bot, 0) = 0";
  const [rows, count] = await Promise.all([
    db
      .prepare(
        `SELECT u.nickname, u.first_name, u.telegram_id, cs.score, cs.wins
         FROM competition_scores cs JOIN users u ON u.id = cs.user_id
         WHERE cs.period_type = ? AND cs.period_key = ? AND cs.score > 0 ${botFilter}
         ORDER BY cs.score DESC, cs.updated_at ASC
         LIMIT ?`
      )
      .bind(period, periodKey, limit)
      .all<{ nickname: string | null; first_name: string; telegram_id: number; score: number; wins: number }>(),
    db
      .prepare(
        `SELECT COUNT(*) AS n FROM competition_scores cs JOIN users u ON u.id = cs.user_id
         WHERE cs.period_type = ? AND cs.period_key = ? AND cs.score > 0 ${botFilter}`
      )
      .bind(period, periodKey)
      .first<{ n: number }>(),
  ]);
  return {
    rows: rows.results.map((r) => ({
      nickname: getSafeDisplayName(r.nickname, r.first_name, r.telegram_id),
      score: r.score,
      wins: r.wins,
    })),
    participants: Number(count?.n ?? 0),
  };
}

function formatStandings(rows: StandingRow[]): string {
  return rows
    .map((r, i) => `${rankLabel(i)} ${escapeHtml(r.nickname)} — <b>${fmt(r.score)}</b> pts · ${r.wins} W`)
    .join("\n");
}

function formatTopRewards(period: CompetitionPeriod): string {
  return getCompetitionRewardTiers(period)
    .slice(0, 3)
    .map((t, i) => `${MEDALS[i]} ${t.cores} cores · ${t.gems} gems${t.energy ? ` · ${t.energy} energy` : ""}`)
    .join("\n");
}

function hoursLeft(endsAtSec: number, nowSec: number): number {
  return Math.max(1, Math.round((endsAtSec - nowSec) / 3600));
}

// ---------- Post builders (pure apart from DB reads; no sending) ----------

async function buildResultsPost(
  db: D1Database,
  period: CompetitionPeriod,
  periodKey: string,
  includeBots: boolean
): Promise<ChannelPost | null> {
  const { rows, participants } = await getStandings(db, period, periodKey, 10, includeBots);
  if (rows.length === 0) return null;
  const title =
    period === "daily"
      ? `🏆 <b>Daily Tournament results — ${periodKey}</b>`
      : `🏆 <b>Weekly Tournament results — ${periodKey.replace("-W", ", week ")}</b>`;
  const text = [
    title,
    "",
    formatStandings(rows),
    "",
    `⚔️ ${fmt(participants)} commanders competed.`,
    `🎁 Top-50 earned rewards — open the <b>Top</b> tab in the game to claim yours!`,
    "",
    period === "daily"
      ? "A new daily tournament has already started. Win battles, upgrade and collect to climb the board 👇"
      : "A new weekly tournament has started — this week's champion gets 60 cores & 150 gems 👇",
  ].join("\n");
  return { key: `${period}_results:${periodKey}`, text };
}

async function buildLiveStandingsPost(
  db: D1Database,
  period: CompetitionPeriod,
  periodKey: string,
  nowSec: number,
  includeBots: boolean,
  variant: "midday" | "final"
): Promise<ChannelPost | null> {
  const { rows, participants } = await getStandings(db, period, periodKey, period === "daily" ? 3 : 5, includeBots);
  const left = hoursLeft(getCompetitionEndsAtSec(period, new Date(nowSec * 1000)), nowSec);
  const header =
    period === "daily"
      ? variant === "midday"
        ? `⚡ <b>Daily Tournament is live!</b> ${left}h left`
        : `⏳ <b>Only ${left}h left in today's tournament!</b>`
      : `🔥 <b>Last day of the Weekly Tournament!</b> ${left}h left`;
  const board = rows.length > 0 ? `Current leaders:\n${formatStandings(rows)}` : "The board is still empty — grab the 🥇 first!";
  const tips =
    variant === "midday"
      ? [
          "💡 Win = 25 pts · battle = 8 · collect = 5 · upgrade = 3",
          "📺 Out of energy? Watch a short ad in the Arena for +1 attempt.",
          "📋 Don't forget your daily missions!",
        ]
      : [`🏅 Top-3 prizes:\n${formatTopRewards(period)}`];
  const text = [
    header,
    "",
    board,
    participants > rows.length ? `…and ${fmt(participants - rows.length)} more commanders fighting.` : "",
    "",
    ...tips,
  ]
    .filter((l, i, arr) => !(l === "" && arr[i - 1] === ""))
    .join("\n");
  return { key: `${period}_${variant}:${periodKey}`, text };
}

async function buildSeasonRecapPost(
  db: D1Database,
  seasonNumber: number,
  includeBots: boolean
): Promise<ChannelPost | null> {
  await ensureSeasonSchema(db);
  const botFilter = includeBots ? "" : "AND COALESCE(u.is_bot, 0) = 0";
  const rows = await db
    .prepare(
      `SELECT u.nickname, u.first_name, u.telegram_id, COALESCE(sh.final_mmr, u.mmr) AS mmr
       FROM users u
       LEFT JOIN season_history sh ON sh.user_id = u.id AND sh.season_number = ?
       WHERE (sh.user_id IS NOT NULL OR u.current_season <= ?) ${botFilter}
       ORDER BY mmr DESC
       LIMIT 10`
    )
    .bind(seasonNumber, seasonNumber)
    .all<{ nickname: string | null; first_name: string; telegram_id: number; mmr: number }>();
  if (rows.results.length === 0) return null;
  const board = rows.results
    .map(
      (r, i) =>
        `${rankLabel(i)} ${escapeHtml(getSafeDisplayName(r.nickname, r.first_name, r.telegram_id))} — <b>${fmt(r.mmr)}</b> MMR`
    )
    .join("\n");
  const text = [
    `🏁 <b>Season ${seasonNumber} is over!</b>`,
    "",
    "Final MMR ranking:",
    board,
    "",
    "💠 Your base progress has been converted into <b>CBB</b> — open the game to see your season payout.",
    `🚀 <b>Season ${seasonNumber + 1} has begun!</b> Everyone starts fresh — the perfect moment to take the throne.`,
  ].join("\n");
  return { key: `season_recap:${seasonNumber}`, text };
}

function buildSeasonCountdownPost(seasonNumber: number, daysLeft: 3 | 1): ChannelPost {
  const text =
    daysLeft === 3
      ? [
          `📢 <b>Season ${seasonNumber} ends in 3 days!</b>`,
          "",
          "At season end your base value is converted into CBB — the more you build now, the bigger your payout.",
          "🛠 Upgrade modules · ⚔️ push MMR · 📋 finish daily missions",
        ].join("\n")
      : [
          `⏰ <b>Final 24 hours of Season ${seasonNumber}!</b>`,
          "",
          "Last chance to climb the MMR ranking and boost your CBB conversion. See you on the battlefield, commander!",
        ].join("\n");
  return { key: `season_countdown:${seasonNumber}:${daysLeft}d`, text };
}

/**
 * Decides which posts are due at `now`. Each window is wide (hours) so a missed cron
 * tick never drops a post; the `channel_posts` key guarantees it is sent only once.
 */
export async function collectDuePosts(db: D1Database, now: Date): Promise<ChannelPost[]> {
  await ensureCompetitionTables(db);
  const includeBots = await areBotsEnabled(db);
  const nowSec = Math.floor(now.getTime() / 1000);
  const hour = now.getUTCHours();
  const minute = now.getUTCMinutes();
  const weekday = now.getUTCDay(); // 0 = Sunday, 1 = Monday
  const posts: Array<ChannelPost | null> = [];

  // Results: shortly after the period closes (give late matches a few minutes to land).
  if (hour > 0 || minute >= 5) {
    posts.push(await buildResultsPost(db, "daily", getPreviousDailyPeriodKey(now), includeBots));
  }
  if (weekday === 1 && (hour > 0 || minute >= 10)) {
    posts.push(await buildResultsPost(db, "weekly", getPreviousWeeklyPeriodKey(now), includeBots));
  }

  // Live standings reminders.
  const dayKey = getDailyPeriodKey(now);
  if (hour >= 12 && hour < 15) {
    posts.push(await buildLiveStandingsPost(db, "daily", dayKey, nowSec, includeBots, "midday"));
  }
  if (hour >= 20 && hour < 22) {
    posts.push(await buildLiveStandingsPost(db, "daily", dayKey, nowSec, includeBots, "final"));
  }
  if (weekday === 0 && hour >= 15 && hour < 18) {
    posts.push(await buildLiveStandingsPost(db, "weekly", getWeeklyPeriodKey(now), nowSec, includeBots, "final"));
  }

  // Seasons.
  const season = getActiveSeasonInfo(nowSec);
  if (season.seasonNumber > 1 && nowSec - season.startsAtSec < 2 * 86_400) {
    posts.push(await buildSeasonRecapPost(db, season.seasonNumber - 1, includeBots));
  }
  const left = season.remainingSec;
  if (left <= 3 * 86_400 && left > 2.5 * 86_400) posts.push(buildSeasonCountdownPost(season.seasonNumber, 3));
  if (left <= 86_400 && left > 0.5 * 86_400) posts.push(buildSeasonCountdownPost(season.seasonNumber, 1));

  return posts.filter((p): p is ChannelPost => p !== null);
}

export async function sendChannelMessage(env: ChannelEnv, text: string): Promise<number | null> {
  const resp = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: env.TG_CHANNEL_ID,
      text,
      parse_mode: "HTML",
      link_preview_options: { is_disabled: true },
      reply_markup: { inline_keyboard: [[{ text: "🎮 Play Cyber Bastion", url: gameUrl(env) }]] },
    }),
  });
  const data = (await resp.json().catch(() => null)) as { ok?: boolean; result?: { message_id: number }; description?: string } | null;
  if (!resp.ok || !data?.ok) {
    throw new Error(`Telegram sendMessage failed: ${resp.status} ${data?.description ?? ""}`);
  }
  return data.result?.message_id ?? null;
}

/** Cron entry point. Returns keys that were published. Max 3 posts per tick to avoid spam bursts. */
export async function runChannelScheduler(env: ChannelEnv, now: Date = new Date()): Promise<string[]> {
  if (!env.BOT_TOKEN || !env.TG_CHANNEL_ID) return [];
  await ensureChannelTables(env.DB);
  const due = await collectDuePosts(env.DB, now);
  const published: string[] = [];
  for (const post of due) {
    if (published.length >= 3) break;
    // Claim the key first so concurrent cron runs can't double-post.
    const claim = await env.DB
      .prepare("INSERT OR IGNORE INTO channel_posts (post_key, posted_at) VALUES (?, ?)")
      .bind(post.key, Math.floor(now.getTime() / 1000))
      .run();
    if ((claim.meta.changes ?? 0) === 0) continue;
    try {
      const messageId = await sendChannelMessage(env, post.text);
      await env.DB.prepare("UPDATE channel_posts SET message_id = ? WHERE post_key = ?").bind(messageId, post.key).run();
      published.push(post.key);
    } catch (err) {
      // Release the claim so the next tick retries.
      await env.DB.prepare("DELETE FROM channel_posts WHERE post_key = ?").bind(post.key).run();
      console.error(JSON.stringify({ level: "error", message: "channel post failed", key: post.key, error: String(err) }));
    }
  }
  return published;
}
