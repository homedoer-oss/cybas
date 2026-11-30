# Cyber Bastion — Telegram Mini App (Cloudflare)

Мобільна багатокористувацька Hybrid-Casual гра: **Idle / Tycoon (`1K–1T+`)** + **Тактичний PvP Auto-Battler `4×4`**.

## Структура проєкту
- `packages/shared` — `BigNum`, баланс-конфіг, Zod-протокол, детермінований симулятор бою `4×4`.
- `apps/server` — Cloudflare Workers (Hono API + Bot Webhook + Cron), Durable Objects (`MatchmakerDO`, `GameRoomDO`), міграції D1, KV.
- `apps/client` — Telegram Mini App на React + PixiJS v8 + Vite.
- `docs/TZ.md` — повне технічне завдання проєкту.

## Локальний запуск
```powershell
pnpm install
pnpm cf-typegen
pnpm --filter @cyber-bastion/server db:migrate:local
pnpm build

# В двох терміналах для dev-режиму:
pnpm dev:server
pnpm dev:client
```

## Деплой на Cloudflare
1. Створіть D1 (`wrangler d1 create cyber-bastion-db`) та KV (`wrangler kv namespace create KV`) і впишіть їхні ID у `apps/server/wrangler.jsonc`.
2. Додайте секрети:
   ```powershell
   pnpm --filter @cyber-bastion/server exec wrangler secret put BOT_TOKEN
   pnpm --filter @cyber-bastion/server exec wrangler secret put JWT_SECRET
   pnpm --filter @cyber-bastion/server exec wrangler secret put WEBHOOK_SECRET
   ```
3. Застосуйте міграції D1 (`--remote`), зберіть клієнт (`pnpm build`) та виконайте `pnpm --filter @cyber-bastion/server deploy`.
