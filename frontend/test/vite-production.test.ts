import { afterEach, describe, expect, it, vi } from "vitest";
import config from "../vite.config";

const resolveConfig = (command: "serve" | "build", isPreview = false) => {
  if (typeof config !== "function") throw new Error("Expected a Vite config factory");
  return config({ command, mode: command === "build" || isPreview ? "production" : "development", isPreview });
};

afterEach(() => vi.unstubAllEnvs());

describe("frontend production configuration", () => {
  it.each([
    "", "/api", "http://backend.example.test/api", "https://localhost/api",
    "https://backend.example.test", "https://backend.example.test/api?debug=1",
    "https://user:password@backend.example.test/api", "https://backend.example.test/api#fragment"
  ])("rejects an invalid build API URL %j", (value) => {
    vi.stubEnv("VITE_API_URL", value);
    expect(() => resolveConfig("build")).toThrow("Production build requires VITE_API_URL");
  });

  it("provides an absolute, normalized API base at build time", async () => {
    vi.stubEnv("VITE_API_URL", "https://autoblog-kds.up.railway.app/api/");
    const resolved = await resolveConfig("build");
    expect(resolved.define?.["import.meta.env.VITE_API_URL"]).toBe(
      JSON.stringify("https://autoblog-kds.up.railway.app/api")
    );
  });

  it("keeps both local proxy routes and leaves VITE_API_URL optional for development", async () => {
    vi.stubEnv("VITE_API_URL", "");
    const resolved = await resolveConfig("serve");
    expect(resolved.server?.proxy).toMatchObject({
      "/api": { target: "http://localhost:3000" },
      "/health": { target: "http://localhost:3000" }
    });
    expect(resolved.define).toBeUndefined();
  });

  it("prevents proxy inheritance in preview and allows Railway healthcheck requests", async () => {
    vi.stubEnv("VITE_API_URL", "");
    const resolved = await resolveConfig("serve", true);
    expect(resolved.preview).toMatchObject({
      host: "0.0.0.0",
      proxy: {},
      allowedHosts: ["autoblog-ksd-cms.up.railway.app", "healthcheck.railway.app"]
    });
  });
});
