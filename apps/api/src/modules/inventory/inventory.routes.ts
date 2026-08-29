import { Router, type Request } from "express";
import type { ZodType } from "zod";

import { HttpError } from "../../lib/http-error.js";
import { authenticate } from "../../middleware/authenticate.js";
import { requirePermission } from "../../middleware/authorize.js";
import { requireActiveSubscription } from "../../middleware/subscription.js";
import {
  conversionSchema,
  issueSchema,
  openingSchema,
  receiveSchema,
} from "./inventory.schemas.js";
import {
  getLedger,
  getOverview,
  postIssue,
  postConversion,
  postOpening,
  postReceive,
  reverseTransaction,
} from "./inventory.service.js";

export const inventoryRouter = Router();
inventoryRouter.use(authenticate);
inventoryRouter.use(requireActiveSubscription);
inventoryRouter.use((request, response, next) =>
  requirePermission(
    request.method === "GET" ? "stock.view" : "stock.manage",
  )(request, response, next),
);

inventoryRouter.get("/overview", async (request, response) => {
  const { tenantId } = getAuth(request);
  response.json(await getOverview(tenantId));
});

inventoryRouter.get("/ledger", async (request, response) => {
  const { tenantId } = getAuth(request);
  response.json({ transactions: await getLedger(tenantId) });
});

inventoryRouter.post("/opening", async (request, response) => {
  const { tenantId, userId } = getAuth(request);
  const input = parse(openingSchema, request.body);
  const transaction = await postOpening(tenantId, userId, input);
  response.status(201).json({ transaction });
});

inventoryRouter.post("/issue", async (request, response) => {
  const { tenantId, userId } = getAuth(request);
  const input = parse(issueSchema, request.body);
  const transaction = await postIssue(tenantId, userId, input);
  response.status(201).json({ transaction });
});

inventoryRouter.post("/receive", async (request, response) => {
  const { tenantId, userId } = getAuth(request);
  const input = parse(receiveSchema, request.body);
  const transaction = await postReceive(tenantId, userId, input);
  response.status(201).json({ transaction });
});

inventoryRouter.post("/conversion", async (request, response) => {
  const { tenantId, userId } = getAuth(request);
  const input = parse(conversionSchema, request.body);
  const result = await postConversion(tenantId, userId, input);
  response.status(201).json(result);
});

inventoryRouter.post(
  "/transactions/:id/reverse",
  async (request, response) => {
    const { tenantId, userId } = getAuth(request);
    const transactionId = request.params.id;
    if (!transactionId) {
      throw new HttpError(400, "VALIDATION_ERROR", "Entry id is required");
    }
    const transaction = await reverseTransaction(
      tenantId,
      userId,
      transactionId,
    );
    response.status(201).json({ transaction });
  },
);

function parse<T>(schema: ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body);
  if (!result.success) {
    throw new HttpError(
      400,
      "VALIDATION_ERROR",
      result.error.issues[0]?.message ?? "Invalid stock entry",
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
