import { createHash, randomUUID } from "node:crypto";
import jwt, { type JwtPayload } from "jsonwebtoken";

import { env } from "../config/env.js";
import { HttpError } from "./http-error.js";

const ISSUER = "glass-bangles-api";
const AUDIENCE = "glass-bangles-web";
const REFRESH_DAYS = 30;

type SessionIdentity = {
  userId: string;
  tenantId: string;
};

export type AccessClaims = SessionIdentity & {
  tokenType: "access";
};

export type RefreshClaims = SessionIdentity & {
  sessionId: string;
  tokenType: "refresh";
};

export function createAccessToken(identity: SessionIdentity) {
  return jwt.sign(
    {
      userId: identity.userId,
      tenantId: identity.tenantId,
      tokenType: "access",
    } satisfies AccessClaims,
    env.JWT_ACCESS_SECRET,
    {
      issuer: ISSUER,
      audience: AUDIENCE,
      expiresIn: "15m",
    },
  );
}

export function createRefreshToken(
  identity: SessionIdentity & { sessionId: string },
) {
  return jwt.sign(
    {
      userId: identity.userId,
      tenantId: identity.tenantId,
      sessionId: identity.sessionId,
      tokenType: "refresh",
    } satisfies RefreshClaims,
    env.JWT_REFRESH_SECRET,
    {
      issuer: ISSUER,
      audience: AUDIENCE,
      expiresIn: `${REFRESH_DAYS}d`,
      jwtid: randomUUID(),
    },
  );
}

export function verifyAccessToken(token: string): AccessClaims {
  const payload = verifyToken(token, env.JWT_ACCESS_SECRET);

  if (
    payload.tokenType !== "access" ||
    typeof payload.userId !== "string" ||
    typeof payload.tenantId !== "string"
  ) {
    throw new HttpError(401, "INVALID_ACCESS_TOKEN", "Access token is invalid");
  }

  return {
    userId: payload.userId,
    tenantId: payload.tenantId,
    tokenType: "access",
  };
}

export function verifyRefreshToken(token: string): RefreshClaims {
  const payload = verifyToken(token, env.JWT_REFRESH_SECRET);

  if (
    payload.tokenType !== "refresh" ||
    typeof payload.userId !== "string" ||
    typeof payload.tenantId !== "string" ||
    typeof payload.sessionId !== "string"
  ) {
    throw new HttpError(401, "INVALID_REFRESH_TOKEN", "Session is invalid");
  }

  return {
    userId: payload.userId,
    tenantId: payload.tenantId,
    sessionId: payload.sessionId,
    tokenType: "refresh",
  };
}

function verifyToken(token: string, secret: string): JwtPayload {
  try {
    const payload = jwt.verify(token, secret, {
      issuer: ISSUER,
      audience: AUDIENCE,
    });

    if (typeof payload === "string") {
      throw new Error("Unexpected token payload");
    }

    return payload;
  } catch {
    throw new HttpError(401, "INVALID_TOKEN", "Session has expired or is invalid");
  }
}

export function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function getRefreshExpiry() {
  const expiresAt = new Date();
  expiresAt.setDate(expiresAt.getDate() + REFRESH_DAYS);
  return expiresAt;
}
