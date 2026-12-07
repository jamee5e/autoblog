import request from "supertest";
import { SystemLogLevel } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createAccessToken } from "../auth/jwt";
import { createSystemLog } from "../services/system-log.service";

const { prismaMock } = vi.hoisted(() => ({
  prismaMock: {
    user: { findUnique: vi.fn() },
    systemLog: { create: vi.fn(), findMany: vi.fn() }
  }
}));

vi.mock("../config/database", () => ({ prisma: prismaMock }));

const passwordHash = "$2b$12$" + "a".repeat(53);
const legacyLog = {
  module: "wordpress",
  level: SystemLogLevel.ERROR,
  message: "Request failed: password=message-secret; Authorization: Basic dXNlcjpwYXNz",
  metadata: {
    articleId: "article-1",
    request: [{ headers: { Authorization: "Bearer header-secret", "x-api-key": "header-api-secret" } }],
    credentials: { login: "database-user-secret" },
    databaseConfig: { user: "nested-database-user" },
    dbUser: "database-login",
    PASSWORD_HASH: passwordHash,
    lines: [
      "database: postgres://user:db-secret@host/db",
      "connection refused: token=query-secret",
      "raw hash " + passwordHash,
      "https://private-user:url-secret@example.com/?api_key=url-api-secret",
      '{"api_key":"json key secret","status":403,"refresh_token":"json-token"}',
      '{"credentials":{"database":{"user":"serialized-database-user"}},"status":403}',
      "Authorization: Digest username=private-user, response=private-response",
      "status=403"
    ]
  }
};

const expectRedactedLog = (log: unknown) => {
  const serialized = JSON.stringify(log);
  for (const secret of [
    passwordHash, "message-secret", "dXNlcjpwYXNz", "header-secret", "header-api-secret",
    "database-user-secret", "database-login", "db-secret", "query-secret", "json key secret",
    "json-token", "private-user", "private-response", "nested-database-user", "url-secret",
    "url-api-secret", "serialized-database-user"
  ]) {
    expect(serialized).not.toContain(secret);
  }
  expect(log).toMatchObject({
    module: "wordpress",
    level: SystemLogLevel.ERROR,
    message: "Request failed: password=[REDACTED]; Authorization: [REDACTED]",
    metadata: {
      articleId: "article-1",
      request: [{ headers: { Authorization: "[REDACTED]", "x-api-key": "[REDACTED]" } }],
      lines: [
        "database: [REDACTED]",
        "connection refused: token=[REDACTED]",
        "raw hash [REDACTED]",
        "https://[REDACTED]@example.com/?api_key=[REDACTED]",
        '{"api_key":"[REDACTED]","status":403,"refresh_token":"[REDACTED]"}',
        '{"credentials":"[REDACTED]","status":403}',
        "Authorization: [REDACTED]",
        "status=403"
      ]
    }
  });
};

describe("system log redaction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("redacts log text and nested metadata before creating the database row", async () => {
    await createSystemLog(legacyLog);
    expect(prismaMock.systemLog.create).toHaveBeenCalledOnce();
    expectRedactedLog(prismaMock.systemLog.create.mock.calls[0][0].data);
  });

  it("redacts existing rows when returning logs and keeps their identifying fields", async () => {
    prismaMock.user.findUnique.mockResolvedValue({
      id: "admin-1", companyId: "company-1", role: "ADMIN", active: true, authVersion: 0
    });
    const createdAt = new Date("2026-01-01T00:00:00Z");
    prismaMock.systemLog.findMany.mockResolvedValue([
      { ...legacyLog, id: "log-1", createdAt },
      { ...legacyLog, id: "log-2", createdAt, metadata: null }
    ]);

    const { app } = await import("../app.js");
    const response = await request(app).get("/api/system-logs?module=wordpress&level=ERROR")
      .set("Authorization", "Bearer " + createAccessToken("admin-1", 0))
      .expect(200);

    expect(prismaMock.systemLog.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { module: "wordpress", level: "ERROR" },
      take: 200
    }));
    expectRedactedLog(response.body.data[0]);
    expect(response.body.data[0]).toMatchObject({ id: "log-1", createdAt: createdAt.toISOString() });
    expect(response.body.data[1]).toMatchObject({ id: "log-2", metadata: null });
    expect(prismaMock.systemLog.create).not.toHaveBeenCalled();
  });

  it.each([["DEVELOPER", 200], ["EDITOR", 403], [null, 401]] as const)(
    "enforces System Logs access for %s",
    async (role, expectedStatus) => {
      prismaMock.user.findUnique.mockResolvedValue({
        id: "user-1", companyId: "company-1", role, active: true, authVersion: 0
      });
      prismaMock.systemLog.findMany.mockResolvedValue([{ ...legacyLog, id: "log-1", createdAt: new Date() }]);

      const { app } = await import("../app.js");
      const call = request(app).get("/api/system-logs");
      if (role) call.set("Authorization", "Bearer " + createAccessToken("user-1", 0));
      const response = await call.expect(expectedStatus);
      if (expectedStatus === 200) {
        expectRedactedLog(response.body.data[0]);
      } else {
        expect(prismaMock.systemLog.findMany).not.toHaveBeenCalled();
      }
    }
  );
});
