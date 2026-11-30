import { defineWorkersConfig } from "@cloudflare/vitest-pool-workers/config";

export default defineWorkersConfig({
  test: {
    poolOptions: {
      workers: {
        wrangler: { configPath: "./wrangler.jsonc" },
        miniflare: {
          bindings: {
            ALLOW_DEV_AUTH: "true",
            JWT_SECRET: "test-jwt-secret-min-32-characters-long",
          },
        },
      },
    },
  },
});
