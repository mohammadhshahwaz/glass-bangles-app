import type { NextFunction, Request, Response } from "express";

import { HttpError } from "../lib/http-error.js";
import { verifyAccessToken } from "../lib/tokens.js";

export function authenticate(
  request: Request,
  _response: Response,
  next: NextFunction,
) {
  const authorization = request.header("authorization");

  if (!authorization?.startsWith("Bearer ")) {
    next(new HttpError(401, "AUTH_REQUIRED", "Authentication is required"));
    return;
  }

  try {
    const claims = verifyAccessToken(authorization.slice(7));
    request.auth = {
      userId: claims.userId,
      tenantId: claims.tenantId,
    };
    next();
  } catch (error) {
    next(error);
  }
}
