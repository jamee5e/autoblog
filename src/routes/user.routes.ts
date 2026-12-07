import { Router } from "express";
import { UserRole } from "@prisma/client";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "../config/database";
import { HttpError } from "../errors/http.error";
import { authorizeRoles, requireAuthUser } from "../middlewares/auth.middleware";

export const userRouter = Router();
userRouter.use(authorizeRoles(UserRole.ADMIN));
const select = { id: true, name: true, email: true, role: true, active: true, createdAt: true } as const;
const roleSchema = z.enum(["DEVELOPER", "ADMIN", "EDITOR"]);
const passwordSchema = z.string().min(12).max(72).refine(v => Buffer.byteLength(v, "utf8") <= 72);
userRouter.get("/", async (req, res) => {
  const actor = requireAuthUser(req);
  res.json({ success: true, data: await prisma.user.findMany({ where: { companyId: actor.companyId, ...(actor.role === UserRole.ADMIN ? { role: UserRole.EDITOR } : {}) }, select, orderBy: { createdAt: "asc" } }) });
});
userRouter.post("/", async (req, res) => {
  const actor = requireAuthUser(req);
  const parsed = z.object({ name: z.string().trim().min(1).max(120), email: z.email(), password: passwordSchema, role: roleSchema }).safeParse(req.body);
  if (!parsed.success) throw new HttpError(400, "Invalid user details");
  const { password, ...fields } = parsed.data;
  if (actor.role === UserRole.ADMIN && fields.role !== UserRole.EDITOR) throw new HttpError(403, "Forbidden");
  const data = await prisma.user.create({ data: { ...fields, companyId: actor.companyId, passwordHash: await bcrypt.hash(password, 12) }, select });
  res.status(201).json({ success: true, data });
});
userRouter.patch("/:id", async (req, res) => {
  const actor = requireAuthUser(req);
  const parsed = z.object({ role: roleSchema.optional(), active: z.boolean().optional(), password: passwordSchema.optional() }).safeParse(req.body);
  if (!parsed.success || !Object.keys(parsed.data).length) throw new HttpError(400, "Invalid update");
  const { password, ...fields } = parsed.data;
  const id = String(req.params.id);
  if (id === actor.id) throw new HttpError(403, "Cannot modify your own account here");
  if (actor.role === UserRole.ADMIN && fields.role && fields.role !== UserRole.EDITOR) throw new HttpError(403, "Forbidden");
  const passwordUpdate = password
    ? { passwordHash: await bcrypt.hash(password, 12), authVersion: { increment: 1 } }
    : {};
  const result = await prisma.user.updateMany({
    where: { id, companyId: actor.companyId, ...(actor.role === UserRole.ADMIN ? { role: UserRole.EDITOR } : {}) },
    data: { ...fields, ...passwordUpdate }
  });
  if (!result.count) throw new HttpError(404, "Manageable user not found");
  res.json({ success: true });
});
