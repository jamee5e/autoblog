import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(3000),
  SCHEDULER_ENABLED: z.enum(["true", "false"]).default("true").transform((value) => value === "true"),
  DATABASE_URL: z.url(),
  JWT_SECRET: z.string().min(16),
  JWT_EXPIRES_IN: z.string().default("12h"),
  ENCRYPTION_KEY: z.string().min(32),
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().min(1).default("gemini-3.8-flash"),
  GEMINI_RESEARCH_FALLBACK_MODEL: z.string().min(1).default("gemini-3.5-flash-lite"),
  GEMINI_WRITER_MODEL: z.string().min(1).optional(),
  GEMINI_WRITER_FALLBACK_MODEL: z.string().min(1).default("gemini-3.5-flash-lite"),
  GEMINI_QUALITY_MODEL: z.string().min(1).optional(),
  GEMINI_QUALITY_FALLBACK_MODEL: z.string().min(1).default("gemini-3.5-flash-lite"),
  ANTHROPIC_API_KEY: z.string().optional(),
  OPENAI_API_KEY: z.string().optional(),
  LINE_CHANNEL_ACCESS_TOKEN: z.string().optional()
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error("Invalid environment configuration", parsed.error.flatten().fieldErrors);
  throw new Error("Invalid environment configuration");
}

export const env = parsed.data;
