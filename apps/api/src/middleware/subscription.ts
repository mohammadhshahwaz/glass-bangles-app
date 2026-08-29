import type { NextFunction, Request, Response } from "express";

import { HttpError } from "../lib/http-error.js";
import { prisma } from "../lib/prisma.js";

export async function requireActiveSubscription(
  request: Request,
  _response: Response,
  next: NextFunction,
) {
  if (!request.auth) {
    next(new HttpError(401, "AUTH_REQUIRED", "Authentication is required"));
    return;
  }

  try {
    const subscription = await prisma.subscription.findUnique({
      where: { tenantId: request.auth.tenantId },
    });
    const now = new Date();
    const isTrialActive =
      subscription?.status === "TRIALING" && subscription.trialEndsAt > now;
    const isPaidActive =
      subscription?.status === "ACTIVE" &&
      (!subscription.currentPeriodEnd || subscription.currentPeriodEnd > now);

    if (!isTrialActive && !isPaidActive) {
      throw new HttpError(
        402,
        "SUBSCRIPTION_REQUIRED",
        "Your trial or subscription has expired. Ask the Owner to renew the plan.",
      );
    }

    next();
  } catch (error) {
    next(error);
  }
}
