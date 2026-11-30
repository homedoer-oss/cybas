import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";

const DEFAULT_APP_URL = "https://cyber-bastion.mywmus.workers.dev";

async function tgApi(token, method, body) {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  if (!data.ok) {
    throw new Error(`Telegram ${method} failed: ${data.description ?? res.statusText}`);
  }
  return data.result;
}

function putWranglerSecret(name, value) {
  const result = spawnSync("pnpm", ["exec", "wrangler", "secret", "put", name], {
    input: `${value}\n`,
    encoding: "utf8",
    shell: process.platform === "win32",
    stdio: ["pipe", "inherit", "inherit"],
  });
  if (result.status !== 0) {
    throw new Error(`Failed to set Cloudflare secret ${name}`);
  }
}

async function main() {
  const rl = readline.createInterface({ input, output });
  try {
    const appUrlArg = process.argv[2]?.trim();
    const appUrlInput =
      appUrlArg || (await rl.question(`Worker URL [${DEFAULT_APP_URL}]: `)).trim() || DEFAULT_APP_URL;
    const appUrl = appUrlInput.replace(/\/+$/, "");

    const botToken =
      process.env.BOT_TOKEN?.trim() || (await rl.question("Telegram BOT_TOKEN (from @BotFather): ")).trim();
    if (!botToken || !botToken.includes(":")) {
      throw new Error("Invalid BOT_TOKEN format. Expected something like 123456:ABC-DEF...");
    }

    console.log("\n1/5 Verifying bot token with Telegram...");
    const me = await tgApi(botToken, "getMe");
    console.log(`    Connected to @${me.username} (id: ${me.id})`);

    const jwtSecret = crypto.randomBytes(48).toString("hex");
    const webhookSecret = crypto.randomBytes(32).toString("hex");

    console.log("\n2/5 Uploading Cloudflare Worker secrets (BOT_TOKEN, JWT_SECRET, WEBHOOK_SECRET)...");
    putWranglerSecret("BOT_TOKEN", botToken);
    putWranglerSecret("JWT_SECRET", jwtSecret);
    putWranglerSecret("WEBHOOK_SECRET", webhookSecret);

    console.log("\n3/5 Registering Telegram webhook...");
    const webhookUrl = `${appUrl}/api/bot/webhook`;
    await tgApi(botToken, "setWebhook", {
      url: webhookUrl,
      secret_token: webhookSecret,
      allowed_updates: ["message", "pre_checkout_query"],
      drop_pending_updates: true,
    });

    console.log("4/5 Configuring bot Menu Button and /start command...");
    await tgApi(botToken, "setChatMenuButton", {
      menu_button: {
        type: "web_app",
        text: "Play",
        web_app: { url: appUrl },
      },
    });
    await tgApi(botToken, "setMyCommands", {
      commands: [{ command: "start", description: "Launch Cyber Bastion" }],
    });

    console.log("5/5 Verifying webhook status...");
    const info = await tgApi(botToken, "getWebhookInfo");
    console.log(`    Webhook URL: ${info.url}`);
    console.log(`    Pending updates: ${info.pending_update_count}`);
    if (info.last_error_message) {
      console.log(`    Last error: ${info.last_error_message}`);
    }

    console.log(`\n✅ @${me.username} is configured and connected to ${appUrl}!`);
    console.log("   Next (optional in @BotFather for Direct Link t.me/cyber_bastion_bot/game):");
    console.log("   /mybots -> @cyber_bastion_bot -> Bot Settings -> Configure Mini App -> Enable");
    console.log(`   URL: ${appUrl}`);
  } finally {
    rl.close();
  }
}

main().catch((err) => {
  console.error(`\n❌ Setup failed: ${err.message}`);
  process.exit(1);
});
