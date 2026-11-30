import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { pathToFileURL } from "node:url";

export const BOT_LOCALES = [
  {
    code: "",
    label: "default (en)",
    shortDescription:
      "Sci-fi Idle Tycoon + 4×4 Tactical PvP Auto-Battler. Build your planetary base, upgrade your squad, and climb the ranks!",
    description:
      "🛡️ Welcome to Cyber Bastion!\n\nBuild your planetary fortress, automate credit production, craft cyber modules, and assemble a 4×4 tactical squad for real-time PvP auto-battles.\n\n⚡ Idle Tycoon + 4×4 PvP Arena\n🤖 Upgradeable units, gear & synergies\n🏆 Clans, daily quests & seasonal rewards\n\nTap START to launch the game!",
    startCommandDesc: "Launch Cyber Bastion",
  },
  {
    code: "uk",
    label: "Ukrainian (uk)",
    shortDescription:
      "Sci-fi Idle Tycoon + тактичний PvP Auto-Battler 4×4. Розвивай базу, збирай загін і перемагай в арені!",
    description:
      "🛡️ Ласкаво просимо до Cyber Bastion!\n\nБудуй планетарну фортецю, розвивай виробництво кредитів, встановлюй кібер-модулі та збирай тактичний загін 4×4 для PvP-боїв.\n\n⚡ Idle Tycoon + PvP Арена 4×4\n🤖 Прокачка юнітів, екіпірування та синергії\n🏆 Клани, щоденні квести та сезонні нагороди\n\nНатисни START, щоб почати гру!",
    startCommandDesc: "Запустити Cyber Bastion",
  },
  {
    code: "ru",
    label: "Russian (ru)",
    shortDescription:
      "Sci-fi Idle Tycoon + тактический PvP Auto-Battler 4×4. Развивай базу, собирай отряд и побеждай на арене!",
    description:
      "🛡️ Добро пожаловать в Cyber Bastion!\n\nСтрой планетарную крепость, развивай производство кредитов, устанавливай кибер-модули и собирай тактический отряд 4×4 для PvP-боёв.\n\n⚡ Idle Tycoon + PvP Арена 4×4\n🤖 Прокачка юнитов, экипировки и синергии\n🏆 Кланы, ежедневные квесты и сезонные награды\n\nНажми START, чтобы начать игру!",
    startCommandDesc: "Запустить Cyber Bastion",
  },
  {
    code: "es",
    label: "Spanish (es)",
    shortDescription:
      "Idle Tycoon sci-fi + Auto-Battler PvP táctico 4×4. ¡Construye tu base, mejora tu escuadrón y domina la arena!",
    description:
      "🛡️ ¡Bienvenido a Cyber Bastion!\n\nConstruye tu fortaleza planetaria, automatiza créditos, equipa módulos cibernéticos y forma un escuadrón táctico 4×4 para batallas PvP.\n\n⚡ Idle Tycoon + Arena PvP 4×4\n🤖 Mejora unidades, equipo y sinergias\n🏆 Clanes, misiones diarias y recompensas de temporada\n\n¡Pulsa START para jugar!",
    startCommandDesc: "Iniciar Cyber Bastion",
  },
  {
    code: "pt",
    label: "Portuguese (pt)",
    shortDescription:
      "Idle Tycoon sci-fi + Auto-Battler PvP tático 4×4. Construa sua base, melhore seu esquadrão e domine a arena!",
    description:
      "🛡️ Bem-vindo ao Cyber Bastion!\n\nConstrua sua fortaleza planetária, automatize créditos, equipe módulos cibernéticos e monte um esquadrão tático 4×4 para batalhas PvP.\n\n⚡ Idle Tycoon + Arena PvP 4×4\n🤖 Evolua unidades, equipamentos e sinergias\n🏆 Clãs, missões diárias e recompensas de temporada\n\nToque em START para jogar!",
    startCommandDesc: "Iniciar Cyber Bastion",
  },
  {
    code: "id",
    label: "Indonesian (id)",
    shortDescription:
      "Idle Tycoon sci-fi + Auto-Battler PvP taktis 4×4. Bangun markasmu, tingkatkan skuad, dan kuasai arena!",
    description:
      "🛡️ Selamat datang di Cyber Bastion!\n\nBangun benteng planetmu, otomatisasi produksi kredit, pasang modul siber, dan susun skuad taktis 4×4 untuk pertempuran PvP.\n\n⚡ Idle Tycoon + Arena PvP 4×4\n🤖 Upgrade unit, perlengkapan & sinergi\n🏆 Klan, misi harian & hadiah musiman\n\nTekan START untuk mulai bermain!",
    startCommandDesc: "Mulai Cyber Bastion",
  },
];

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

export async function applyBotProfile(botToken) {
  await tgApi(botToken, "setMyName", { name: "Cyber Bastion" });

  for (const locale of BOT_LOCALES) {
    const langParam = locale.code ? { language_code: locale.code } : {};
    await tgApi(botToken, "setMyShortDescription", {
      short_description: locale.shortDescription,
      ...langParam,
    });
    await tgApi(botToken, "setMyDescription", {
      description: locale.description,
      ...langParam,
    });
    await tgApi(botToken, "setMyCommands", {
      commands: [{ command: "start", description: locale.startCommandDesc }],
      ...langParam,
    });
    console.log(`    ✓ Applied profile & commands for ${locale.label}`);
  }
}

async function main() {
  const rl = readline.createInterface({ input, output });
  try {
    const botToken =
      process.env.BOT_TOKEN?.trim() || (await rl.question("Telegram BOT_TOKEN (from @BotFather): ")).trim();
    if (!botToken || !botToken.includes(":")) {
      throw new Error("Invalid BOT_TOKEN format. Expected something like 123456:ABC-DEF...");
    }

    const me = await tgApi(botToken, "getMe");
    console.log(`\nUpdating multilingual profile for @${me.username}...`);
    await applyBotProfile(botToken);
    console.log(`\n✅ Multilingual name, descriptions, and commands updated for @${me.username}!`);
  } finally {
    rl.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(`\n❌ Failed: ${err.message}`);
    process.exit(1);
  });
}
