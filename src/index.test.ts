import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { listen, startScheduleWorker } = vi.hoisted(() => ({
  listen: vi.fn((_port: number, onListening: () => void) => onListening()),
  startScheduleWorker: vi.fn()
}));

vi.mock("dotenv", () => ({ default: { config: vi.fn() } }));
vi.mock("./app", () => ({ app: { listen } }));
vi.mock("./services/schedule.service", () => ({ startScheduleWorker }));

describe("scheduler startup configuration", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv("PORT", "3100");
    vi.stubEnv("DATABASE_URL", "postgresql://test:test@127.0.0.1:1/autoblog_test");
    vi.stubEnv("JWT_SECRET", "only-for-scheduler-tests");
    vi.stubEnv("ENCRYPTION_KEY", "only-for-scheduler-tests-32-characters");
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("starts the API without the worker when set to false", async () => {
    vi.stubEnv("SCHEDULER_ENABLED", "false");
    await import("./index.js");
    expect(listen).toHaveBeenCalledExactlyOnceWith(3100, expect.any(Function));
    expect(startScheduleWorker).not.toHaveBeenCalled();
    expect(console.log).toHaveBeenCalledWith(expect.stringContaining("disabled"));
  });

  it.each(["true", undefined])("starts the worker for %s (including the default)", async (value) => {
    vi.stubEnv("SCHEDULER_ENABLED", value);
    await import("./index.js");
    expect(listen).toHaveBeenCalledOnce();
    expect(startScheduleWorker).toHaveBeenCalledOnce();
    expect(console.log).toHaveBeenCalledWith(expect.stringContaining("enabled"));
  });

  it("rejects invalid configuration before listening or starting the worker", async () => {
    vi.stubEnv("SCHEDULER_ENABLED", "yes");
    await expect(import("./index.js")).rejects.toThrow("Invalid environment configuration");
    expect(console.error).toHaveBeenCalledWith(
      "Invalid environment configuration",
      expect.objectContaining({ SCHEDULER_ENABLED: [expect.stringContaining("true")] })
    );
    expect(listen).not.toHaveBeenCalled();
    expect(startScheduleWorker).not.toHaveBeenCalled();
  });
});
