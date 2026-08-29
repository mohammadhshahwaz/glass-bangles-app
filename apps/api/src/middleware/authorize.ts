import type { NextFunction, Request, Response } from "express";

import { HttpError } from "../lib/http-error.js";
import { prisma } from "../lib/prisma.js";

export function requirePermission(permission: string) {
  return async (
    request: Request,
    _response: Response,
    next: NextFunction,
  ) => {
    if (!request.auth) {
      next(new HttpError(401, "AUTH_REQUIRED", "Authentication is required"));
      return;
    }

    try {
      const user = await prisma.user.findFirst({
        where: {
          id: request.auth.userId,
          tenantId: request.auth.tenantId,
          status: "ACTIVE",
        },
        select: {
          roles: {
            select: {
              role: { select: { permissions: true } },
            },
          },
        },
      });

      const permissions = user?.roles.flatMap(({ role }) =>
        Array.isArray(role.permissions)
          ? role.permissions.filter(
              (value): value is string => typeof value === "string",
            )
          : [],
      );

      if (
        !permissions ||
        (!permissions.includes("*") &&
          !permissions.includes(permission) &&
          !(
            permission.endsWith(".view") &&
            permissions.includes(permission.replace(/\.view$/, ".manage"))
          ))
      ) {
        throw new HttpError(
          403,
          "PERMISSION_DENIED",
          "You do not have permission to perform this action",
        );
      }

      next();
    } catch (error) {
      next(error);
    }
  };
}
