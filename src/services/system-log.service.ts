import { Prisma, SystemLogLevel } from "@prisma/client";
import { prisma } from "../config/database";
import { redactLogText, sanitizeMetadata } from "../utils/sanitize-metadata";

const toPrismaJsonValue = (value: unknown): Prisma.InputJsonValue => {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
};

export const createSystemLog = async (params: {
  module: string;
  level: SystemLogLevel;
  message: string;
  metadata?: unknown;
}): Promise<void> => {
  await prisma.systemLog.create({
    data: {
      module: redactLogText(params.module),
      level: params.level,
      message: redactLogText(params.message),
      metadata:
        params.metadata === undefined
          ? undefined
          : params.metadata === null
            ? Prisma.JsonNull
            : toPrismaJsonValue(sanitizeMetadata(params.metadata))
    }
  });
};
