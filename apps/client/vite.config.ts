import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      "/api": "http://127.0.0.1:8787",
      "/ws": {
        target: "ws://127.0.0.1:8787",
        ws: true,
      },
    },
  },
  build: {
    outDir: "dist",
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes("node_modules")) return;
          if (id.includes("meshopt_decoder")) return "meshopt";
          if (id.includes("three")) return "three-vendor";
          if (id.includes("react-dom") || id.includes(`${"/"}react${"/"}`) || id.includes("\\react\\") || id.includes("scheduler")) {
            return "react-vendor";
          }
        },
      },
    },
  },
});
