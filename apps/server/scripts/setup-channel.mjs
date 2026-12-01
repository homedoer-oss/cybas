// One-time setup for the @cyber_bastion Telegram channel via the Bot API:
//  1. checks the bot is an admin that can post & change channel info
//  2. sets the channel photo from screenshots/cyber-bastion-logo-512x512.png
//  3. publishes and pins a welcome post with a "Play" button (only if --welcome is passed)
//
// Usage:  BOT_TOKEN=... node scripts/setup-channel.mjs [--welcome]
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";

const CHANNEL = process.env.TG_CHANNEL_ID || "@cyber_bastion";
const GAME_URL = "https://t.me/cyber_bastion_bot/game";
const here = path.dirname(fileURLToPath(import.meta.url));
const LOGO = path.resolve(here, "../../../screenshots/cyber-bastion-logo-512x512.png");

const WELCOME = [
  "🛡️ <b>Welcome to Cyber Bastion HQ!</b>",
  "",
  "Build your planetary fortress, assemble a 4×4 squad and fight real players in the Arena.",
  "",
  "This channel automatically publishes:",
  "🏆 Daily & weekly tournament results",
  "⚡ Live standings — and when there's still time to grab the top spot",
  "🏁 Season recaps and countdowns",
  "🎁 Events, updates and rewards",
  "",
  "Turn on notifications so you never miss your prize 🔔",
].join("\n");

async function main() {
  let token = process.env.BOT_TOKEN?.trim();
  if (!token) {
    const rl = readline.createInterface({ input, output });
    token = (await rl.question("Telegram BOT_TOKEN: ")).trim();
    rl.close();
  }
  const api = async (method, body, isForm = false) => {
    const resp = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST",
      ...(isForm ? { body } : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    });
    const data = await resp.json();
    if (!data.ok) throw new Error(`${method}: ${data.description}`);
    return data.result;
  };

  const me = await api("getMe", {});
  console.log(`Bot: @${me.username}`);
  const member = await api("getChatMember", { chat_id: CHANNEL, user_id: me.id });
  if (member.status !== "administrator" || !member.can_post_messages) {
    throw new Error(`@${me.username} must be an admin of ${CHANNEL} with "Post messages" right (status: ${member.status})`);
  }
  console.log(`✔ @${me.username} is admin of ${CHANNEL} (post: ${member.can_post_messages}, info: ${member.can_change_info})`);

  if (member.can_change_info) {
    const form = new FormData();
    form.append("chat_id", CHANNEL);
    form.append("photo", new Blob([await readFile(LOGO)], { type: "image/png" }), "logo.png");
    await api("setChatPhoto", form, true);
    console.log("✔ Channel photo set");
  }

  if (process.argv.includes("--welcome")) {
    const msg = await api("sendMessage", {
      chat_id: CHANNEL,
      text: WELCOME,
      parse_mode: "HTML",
      link_preview_options: { is_disabled: true },
      reply_markup: { inline_keyboard: [[{ text: "🎮 Play Cyber Bastion", url: GAME_URL }]] },
    });
    await api("pinChatMessage", { chat_id: CHANNEL, message_id: msg.message_id, disable_notification: true });
    console.log(`✔ Welcome post published & pinned (message ${msg.message_id})`);
  }
}

main().catch((err) => {
  console.error("✖", err.message);
  process.exit(1);
});
