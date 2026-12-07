import jwt from "jsonwebtoken";
import { env } from "../config/env";
import { JwtPayload } from "./auth.types";
import { HttpError } from "../errors/http.error";

export const createAccessToken = (userId: string, authVersion: number): string => {
  const signOptions: jwt.SignOptions = {
    expiresIn: env.JWT_EXPIRES_IN as jwt.SignOptions["expiresIn"]
  };

  return jwt.sign({ sub: userId, authVersion }, env.JWT_SECRET, {
    ...signOptions
  });
};

export const verifyAccessToken = (token: string): JwtPayload => {
  try {
    const payload = jwt.verify(token, env.JWT_SECRET);

    if (!payload || typeof payload !== "object" || typeof payload.sub !== "string") {
      throw new HttpError(401, "Invalid access token");
    }

    // Tokens issued before versioning are valid only until the first reset.
    const authVersion = payload.authVersion === undefined ? 0 : payload.authVersion;
    if (typeof authVersion !== "number" || !Number.isSafeInteger(authVersion) || authVersion < 0) {
      throw new HttpError(401, "Invalid access token");
    }

    return { sub: payload.sub, authVersion };
  } catch {
    throw new HttpError(401, "Invalid access token");
  }
};
