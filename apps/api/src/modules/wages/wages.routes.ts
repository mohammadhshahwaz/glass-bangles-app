import { Router, type Request } from "express";
import type { ZodType } from "zod";

import { HttpError } from "../../lib/http-error.js";
import { authenticate } from "../../middleware/authenticate.js";
import { requirePermission } from "../../middleware/authorize.js";
import { requireActiveSubscription } from "../../middleware/subscription.js";
import {
  payoutSchema,
  previewRateSchema,
  updateWageRateSchema,
  wageRateSchema,
} from "./wages.schemas.js";
import {
  createPayout,
  createWageRate,
  deactivateWageRate,
  getWorkerKhata,
  listWageOverview,
  listWageRates,
  previewWageRate,
  reversePayout,
  updateWageRate,
} from "./wages.service.js";

export const wagesRouter = Router();
wagesRouter.use(authenticate);
wagesRouter.use(requireActiveSubscription);

wagesRouter.get(
  "/overview",
  requirePermission("wages.view"),
  async (request, response) => {
    const { tenantId } = getAuth(request);
    response.json({ workers: await listWageOverview(tenantId) });
  },
);

wagesRouter.get(
  "/workers/:id",
  requirePermission("wages.view"),
  async (request, response) => {
    const { tenantId } = getAuth(request);
    const workerId = paramId(request.params.id);
    const from = optionalQuery(request.query.from);
    const to = optionalQuery(request.query.to);
    response.json(await getWorkerKhata(tenantId, workerId, from, to));
  },
);

wagesRouter.get(
  "/rates",
  requirePermission("wages.view"),
  async (request, response) => {
    const { tenantId } = getAuth(request);
    const workerId = optionalQuery(request.query.workerId);
    response.json({ rates: await listWageRates(tenantId, workerId) });
  },
);

wagesRouter.post(
  "/rates/preview",
  requirePermission("wages.view"),
  async (request, response) => {
    const { tenantId } = getAuth(request);
    const input = parse(previewRateSchema, request.body);
    response.json(await previewWageRate(tenantId, input));
  },
);

wagesRouter.post(
  "/rates",
  requirePermission("wages.manage"),
  async (request, response) => {
    const { tenantId } = getAuth(request);
    const input = parse(wageRateSchema, request.body);
    const rate = await createWageRate(tenantId, input);
    response.status(201).json({ rate });
  },
);

wagesRouter.patch(
  "/rates/:id",
  requirePermission("wages.manage"),
  async (request, response) => {
    const { tenantId } = getAuth(request);
    const rateId = paramId(request.params.id);
    const input = parse(updateWageRateSchema, request.body);
    response.json({ rate: await updateWageRate(tenantId, rateId, input) });
  },
);

wagesRouter.delete(
  "/rates/:id",
  requirePermission("wages.manage"),
  async (request, response) => {
    const { tenantId } = getAuth(request);
    const rateId = paramId(request.params.id);
    response.json({ rate: await deactivateWageRate(tenantId, rateId) });
  },
);

wagesRouter.post(
  "/payouts",
  requirePermission("wages.pay"),
  async (request, response) => {
    const { tenantId, userId } = getAuth(request);
    const input = parse(payoutSchema, request.body);
    const payout = await createPayout(tenantId, userId, input);
    response.status(201).json({ payout });
  },
);

wagesRouter.post(
  "/payouts/:id/reverse",
  requirePermission("wages.pay"),
  async (request, response) => {
    const { tenantId, userId } = getAuth(request);
    const payoutId = paramId(request.params.id);
    const payout = await reversePayout(tenantId, userId, payoutId);
    response.status(201).json({ payout });
  },
);

function parse<T>(schema: ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body);
  if (!result.success) {
    throw new HttpError(
      400,
      "VALIDATION_ERROR",
      result.error.issues[0]?.message ?? "Invalid wage input",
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

function optionalQuery(value: unknown) {
  return typeof value === "string" && value ? value : undefined;
}
