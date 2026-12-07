import { Router } from "express";
import {
  createWebsite,
  createWordPressTestDraft,
  getWebsiteById,
  listWebsites,
  testWordPressConnection,
  updateWebsite
} from "../controllers/website.controller";
import { authorizeRoles } from "../middlewares/auth.middleware";
import { UserRole } from "@prisma/client";

export const websiteRouter = Router();

websiteRouter.post("/", authorizeRoles(UserRole.DEVELOPER), createWebsite);
websiteRouter.get("/", authorizeRoles(UserRole.ADMIN, UserRole.EDITOR), listWebsites);
websiteRouter.get("/:id", authorizeRoles(UserRole.DEVELOPER), getWebsiteById);
websiteRouter.put("/:id", authorizeRoles(UserRole.DEVELOPER), updateWebsite);
websiteRouter.post("/:id/test-connection", authorizeRoles(UserRole.DEVELOPER), testWordPressConnection);
websiteRouter.post("/:id/test-draft", authorizeRoles(UserRole.DEVELOPER), createWordPressTestDraft);
