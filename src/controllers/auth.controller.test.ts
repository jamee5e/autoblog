import request from "supertest";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { env } from "../config/env";

const { prismaMock } = vi.hoisted(() => ({
  prismaMock: {
    user: {
      findUnique: vi.fn(),
      updateMany: vi.fn()
    }
  }
}));

vi.mock("../config/database", () => ({
  prisma: prismaMock
}));

describe("authentication endpoints", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("logs in successfully with valid credentials", async () => {
    const passwordHash = await bcrypt.hash("TopSecret123!", 10);
    prismaMock.user.findUnique.mockResolvedValue({
      id: "user-1",
      companyId: "company-1",
      email: "admin@example.com",
      name: "Admin",
      role: "ADMIN",
      active: true,
      authVersion: 0,
      passwordHash
    });

    const { app } = await import("../app.js");
    const response = await request(app).post("/api/auth/login").send({
      email: "admin@example.com",
      password: "TopSecret123!"
    });

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.accessToken).toEqual(expect.any(String));
    expect(response.body.user.email).toBe("admin@example.com");
  });

  it("fails login with wrong password", async () => {
    const passwordHash = await bcrypt.hash("TopSecret123!", 10);
    prismaMock.user.findUnique.mockResolvedValue({
      id: "user-1",
      companyId: "company-1",
      email: "admin@example.com",
      name: "Admin",
      role: "ADMIN",
      active: true,
      authVersion: 0,
      passwordHash
    });

    const { app } = await import("../app.js");
    const response = await request(app).post("/api/auth/login").send({
      email: "admin@example.com",
      password: "wrong-password"
    });

    expect(response.status).toBe(401);
    expect(response.body.message).toBe("Invalid email or password");
  });

  it("blocks protected route without token", async () => {
    const { app } = await import("../app.js");
    const response = await request(app).get("/api/websites");

    expect(response.status).toBe(401);
    expect(response.body.message).toBe("Missing authorization token");
  });

  it("allows the production frontend to send JSON and bearer headers cross-origin", async () => {
    const { app } = await import("../app.js");
    await request(app).options("/api/auth/me")
      .set("Origin", "https://autoblog-ksd-cms.up.railway.app")
      .set("Access-Control-Request-Method", "GET")
      .set("Access-Control-Request-Headers", "authorization,content-type")
      .expect("Access-Control-Allow-Origin", "*")
      .expect("Access-Control-Allow-Headers", "authorization,content-type")
      .expect(204);
    expect(prismaMock.user.findUnique).not.toHaveBeenCalled();
  });

  it("revokes every token for the reset account, including pre-version tokens", async () => {
    const previousPassword = "previous-password";
    const newPassword = "replacement-password";
    const editor = {
      id: "editor-1", companyId: "company-1", email: "editor@example.com", name: "Editor",
      role: "EDITOR", active: true, authVersion: 0, passwordHash: await bcrypt.hash(previousPassword, 4)
    };
    const admin = { ...editor, id: "admin-1", role: "ADMIN", email: "admin@example.com" };
    prismaMock.user.findUnique.mockImplementation(async ({ where }) =>
      [editor, admin].find((user) => user.id === where.id || user.email === where.email)
    );
    prismaMock.user.updateMany.mockImplementation(async ({ where, data }) => {
      expect(where).toEqual({ id: editor.id, companyId: admin.companyId, role: "EDITOR" });
      if (data.passwordHash) {
        expect(data.authVersion).toEqual({ increment: 1 });
        editor.passwordHash = data.passwordHash;
        editor.authVersion += data.authVersion.increment;
      } else {
        expect(data.authVersion).toBeUndefined();
      }
      return { count: 1 };
    });

    const { app } = await import("../app.js");
    const signIn = (email: string, password: string) =>
      request(app).post("/api/auth/login").send({ email, password });
    const getMe = (token: string) => request(app).get("/api/auth/me").set("Authorization", `Bearer ${token}`);
    const adminLogin = await signIn(admin.email, previousPassword).expect(200);
    const updateEditor = (fields: object) => request(app)
      .patch(`/api/users/${editor.id}`)
      .set("Authorization", `Bearer ${adminLogin.body.accessToken}`)
      .send(fields);
    const editorLogin = await signIn(editor.email, previousPassword).expect(200);
    const secondDeviceToken = jwt.sign({ sub: editor.id, authVersion: 0, jti: "second-device" }, env.JWT_SECRET);
    const legacyToken = jwt.sign({ sub: editor.id }, env.JWT_SECRET);
    const oldTokens = [editorLogin.body.accessToken, secondDeviceToken, legacyToken];

    await updateEditor({ active: true }).expect(200);
    for (const token of oldTokens) await getMe(token).expect(200);

    await updateEditor({ password: newPassword }).expect(200);
    for (const token of oldTokens) await getMe(token).expect(401);
    await getMe(adminLogin.body.accessToken).expect(200);
    await signIn(editor.email, previousPassword).expect(401);
    const newLogin = await signIn(editor.email, newPassword).expect(200);
    await getMe(newLogin.body.accessToken).expect(200);
  });
});
