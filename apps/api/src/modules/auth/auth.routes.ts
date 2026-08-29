import { Router, type Request, type Response } from "express";
import { rateLimit } from "express-rate-limit";
import type { ZodType } from "zod";

import { env } from "../../config/env.js";
import { HttpError } from "../../lib/http-error.js";
import { authenticate } from "../../middleware/authenticate.js";
import { loginSchema, registerSchema } from "./auth.schemas.js";
import {
  getCurrentUser,
  login,
  refreshSession,
  registerTenant,
  revokeSession,
} from "./auth.service.js";

const REFRESH_COOKIE = "glass_refresh";
const REFRESH_COOKIE_MAX_AGE = 30 * 24 * 60 * 60 * 1000;

export const authRouter = Router();

const authRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    error: {
      code: "TOO_MANY_ATTEMPTS",
      message: "Too many authentication attempts. Please try again later.",
    },
  },
});

authRouter.post("/register", authRateLimit, async (request, response) => {
  const input = parseBody(registerSchema, request.body);
  const result = await registerTenant(input, getRequestMetadata(request));
  setRefreshCookie(response, result.refreshToken);
  response.status(201).json({
    accessToken: result.accessToken,
    user: result.user,
  });
});

authRouter.post("/login", authRateLimit, async (request, response) => {
  const input = parseBody(loginSchema, request.body);
  const result = await login(input, getRequestMetadata(request));
  setRefreshCookie(response, result.refreshToken);
  response.status(200).json({
    accessToken: result.accessToken,
    user: result.user,
  });
});

authRouter.post("/refresh", async (request, response) => {
  const refreshToken = request.cookies[REFRESH_COOKIE] as string | undefined;

  if (!refreshToken) {
    throw new HttpError(401, "SESSION_REQUIRED", "Session cookie is missing");
  }

  const result = await refreshSession(
    refreshToken,
    getRequestMetadata(request),
  );
  setRefreshCookie(response, result.refreshToken);
  response.status(200).json({
    accessToken: result.accessToken,
    user: result.user,
  });
});

authRouter.post("/logout", async (request, response) => {
  const refreshToken = request.cookies[REFRESH_COOKIE] as string | undefined;
  await revokeSession(refreshToken);
  clearRefreshCookie(response);
  response.status(204).send();
});

authRouter.get("/me", authenticate, async (request, response) => {
  const auth = request.auth;

  if (!auth) {
    throw new HttpError(401, "AUTH_REQUIRED", "Authentication is required");
  }

  const user = await getCurrentUser(auth.userId, auth.tenantId);
  response.status(200).json({ user });
});

function parseBody<T>(schema: ZodType<T>, body: unknown) {
  const result = schema.safeParse(body);

  if (!result.success) {
    const firstIssue = result.error.issues[0];
    throw new HttpError(
      400,
      "VALIDATION_ERROR",
      firstIssue?.message ?? "Request data is invalid",
    );
  }

  return result.data;
}

function getRequestMetadata(request: Request) {
  return {
    ipAddress: request.ip,
    userAgent: request.get("user-agent")?.slice(0, 255),
  };
}

function setRefreshCookie(response: Response, refreshToken: string) {
  response.cookie(REFRESH_COOKIE, refreshToken, {
    httpOnly: true,
    secure: env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api/auth",
    maxAge: REFRESH_COOKIE_MAX_AGE,
  });
}

function clearRefreshCookie(response: Response) {
  response.clearCookie(REFRESH_COOKIE, {
    httpOnly: true,
    secure: env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api/auth",
  });
}
