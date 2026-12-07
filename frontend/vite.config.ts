
import { defineConfig, loadEnv } from "vite";
import vue from "@vitejs/plugin-vue";
import { fileURLToPath, URL } from "node:url";

const frontendRoot = fileURLToPath(new URL(".", import.meta.url));

const requireProductionApiUrl = (value: string | undefined): string => {
  const input = value?.trim() ?? "";
  const url = URL.canParse(input) ? new URL(input) : undefined;
  if (
    !url || !/^https:\/\//i.test(input) || url.username || url.password ||
    /(?:^|\.)localhost\.?$|^127\.|^0\.0\.0\.0$|^\[::(?:1)?\]$/i.test(url.hostname) ||
    /[?#]/.test(input) || !["/api", "/api/"].includes(url.pathname)
  ) {
    throw new Error("Production build requires VITE_API_URL to be an absolute HTTPS backend URL ending in /api without a loopback host, credentials, query or fragment.");
  }
  return url.origin + "/api";
};

export default defineConfig(({ command, mode }) => ({
  plugins: [vue()],

  ...(command === "build" && {
    define: {
      "import.meta.env.VITE_API_URL": JSON.stringify(
        requireProductionApiUrl(loadEnv(mode, frontendRoot, "VITE_").VITE_API_URL)
      )
    }
  }),

  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url))
    }
  },

  server: {
    port: 5173,
    proxy: {
      "/api": {
        target: "http://localhost:3000",
        changeOrigin: true
      },
      "/health": {
        target: "http://localhost:3000",
        changeOrigin: true
      }
    }
  },

  preview: {
    host: "0.0.0.0",
    // An explicit empty map prevents preview from inheriting server.proxy.
    proxy: {},
    allowedHosts: [
      "autoblog-ksd-cms.up.railway.app",
      "healthcheck.railway.app"
    ]
  }
}));
