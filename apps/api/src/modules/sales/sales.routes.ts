import { Router, type Request } from "express";
import type { ZodType } from "zod";

import { HttpError } from "../../lib/http-error.js";
import { authenticate } from "../../middleware/authenticate.js";
import { requirePermission } from "../../middleware/authorize.js";
import { requireActiveSubscription } from "../../middleware/subscription.js";
import { createSaleSchema } from "./sales.schemas.js";
import {
  createSale,
  getSale,
  listSales,
  reverseSale,
} from "./sales.service.js";

export const salesRouter = Router();
salesRouter.use(authenticate);
salesRouter.use(requireActiveSubscription);

salesRouter.get(
  "/",
  requirePermission("stock.view"),
  async (request, response) => {
    const { tenantId } = getAuth(request);
    response.json({ sales: await listSales(tenantId) });
  },
);

salesRouter.get(
  "/:id",
  requirePermission("stock.view"),
  async (request, response) => {
    const { tenantId } = getAuth(request);
    const saleId = paramId(request.params.id);
    response.json({ sale: await getSale(tenantId, saleId) });
  },
);

salesRouter.post(
  "/",
  requirePermission("stock.manage"),
  async (request, response) => {
    const { tenantId, userId } = getAuth(request);
    const input = parse(createSaleSchema, request.body);
    const result = await createSale(tenantId, userId, input);
    response.status(201).json(result);
  },
);

salesRouter.post(
  "/:id/reverse",
  requirePermission("stock.manage"),
  async (request, response) => {
    const { tenantId, userId } = getAuth(request);
    const saleId = paramId(request.params.id);
    const result = await reverseSale(tenantId, userId, saleId);
    response.status(201).json(result);
  },
);

function parse<T>(schema: ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body);
  if (!result.success) {
    throw new HttpError(
      400,
      "VALIDATION_ERROR",
      result.error.issues[0]?.message ?? "Invalid sale input",
    );
  }
  return result.data;
}

function getAuth(request: Request) {
  if (!request.auth) {
    throw new HttpError(401, "AUTH_REQUIRED", "Authentication is required");
  }
  return request.auth;
}

function paramId(value: string | string[] | undefined) {
  const id = Array.isArray(value) ? value[0] : value;
  if (!id) {
    throw new HttpError(400, "VALIDATION_ERROR", "Id is required");
  }
  return id;
}
