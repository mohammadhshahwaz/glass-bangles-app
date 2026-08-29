import { Router, type Request } from "express";
import type { ZodType } from "zod";

import { HttpError } from "../../lib/http-error.js";
import { authenticate } from "../../middleware/authenticate.js";
import { requirePermission } from "../../middleware/authorize.js";
import { requireActiveSubscription } from "../../middleware/subscription.js";
import {
  finishBatchSchema,
  handoffBatchSchema,
  settlementSchema,
  startBatchSchema,
} from "./production.schemas.js";
import {
  createSettlement,
  finishBatch,
  getBatch,
  getReconciliation,
  handoffBatch,
  listBatches,
  listSettlements,
  startBatch,
} from "./production.service.js";

export const productionRouter = Router();
productionRouter.use(authenticate);
productionRouter.use(requireActiveSubscription);

productionRouter.get(
  "/batches",
  requirePermission("stock.view"),
  async (request, response) => {
    const { tenantId } = getAuth(request);
    const status = String(request.query.status ?? "ALL") as
      | "IN_PROGRESS"
      | "COMPLETED"
      | "ALL";
    response.json({ batches: await listBatches(tenantId, status) });
  },
);

productionRouter.get(
  "/batches/:id",
  requirePermission("stock.view"),
  async (request, response) => {
    const { tenantId } = getAuth(request);
    const batchId = paramId(request.params.id);
    response.json({ batch: await getBatch(tenantId, batchId) });
  },
);

productionRouter.post(
  "/batches",
  requirePermission("stock.manage"),
  async (request, response) => {
    const { tenantId, userId } = getAuth(request);
    const input = parse(startBatchSchema, request.body);
    const result = await startBatch(tenantId, userId, input);
    response.status(201).json(result);
  },
);

productionRouter.post(
  "/batches/:id/handoff",
  requirePermission("stock.manage"),
  async (request, response) => {
    const { tenantId, userId } = getAuth(request);
    const batchId = paramId(request.params.id);
    const input = parse(handoffBatchSchema, request.body);
    const result = await handoffBatch(tenantId, userId, batchId, input);
    response.status(201).json(result);
  },
);

productionRouter.post(
  "/batches/:id/finish",
  requirePermission("stock.manage"),
  async (request, response) => {
    const { tenantId, userId } = getAuth(request);
    const batchId = paramId(request.params.id);
    const input = parse(finishBatchSchema, request.body);
    const result = await finishBatch(tenantId, userId, batchId, input);
    response.status(201).json(result);
  },
);

productionRouter.get(
  "/reconciliation",
  requirePermission("reports.view"),
  async (request, response) => {
    const { tenantId } = getAuth(request);
    const from = String(request.query.from ?? "");
    const to = String(request.query.to ?? "");
    if (!from || !to) {
      throw new HttpError(
        400,
        "VALIDATION_ERROR",
        "from and to dates are required",
      );
    }
    response.json(await getReconciliation(tenantId, from, to));
  },
);

productionRouter.get(
  "/settlements",
  requirePermission("reports.view"),
  async (request, response) => {
    const { tenantId } = getAuth(request);
    response.json({ settlements: await listSettlements(tenantId) });
  },
);

productionRouter.post(
  "/settlements",
  requirePermission("stock.manage"),
  async (request, response) => {
    const { tenantId, userId } = getAuth(request);
    const input = parse(settlementSchema, request.body);
    const settlement = await createSettlement(tenantId, userId, input);
    response.status(201).json({ settlement });
  },
);

function parse<T>(schema: ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body);
  if (!result.success) {
    throw new HttpError(
      400,
      "VALIDATION_ERROR",
      result.error.issues[0]?.message ?? "Invalid production input",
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
