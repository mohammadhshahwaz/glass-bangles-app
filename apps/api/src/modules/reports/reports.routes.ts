import { Router, type Request } from "express";
import { z } from "zod";

import { HttpError } from "../../lib/http-error.js";
import { authenticate } from "../../middleware/authenticate.js";
import { requirePermission } from "../../middleware/authorize.js";
import { requireActiveSubscription } from "../../middleware/subscription.js";
import {
  createReportsWorkbook,
  getReports,
  type ReportRange,
} from "./reports.service.js";

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const reportsRouter = Router();
reportsRouter.use(authenticate);
reportsRouter.use(requireActiveSubscription);
reportsRouter.use(requirePermission("reports.view"));

reportsRouter.get("/", async (request, response) => {
  const tenantId = getTenantId(request);
  const range = parseRange(request.query.from, request.query.to);
  response.json(await getReports(tenantId, range));
});

reportsRouter.get("/export", async (request, response) => {
  const tenantId = getTenantId(request);
  const range = parseRange(request.query.from, request.query.to);
  const workbook = await createReportsWorkbook(tenantId, range);

  response.setHeader(
    "Content-Type",
    "application/vnd.ms-excel; charset=utf-8",
  );
  response.setHeader(
    "Content-Disposition",
    `attachment; filename="glass-ledger-${range.fromLabel}-to-${range.toLabel}.xml"`,
  );
  response.send(Buffer.from(workbook));
});

function parseRange(fromInput: unknown, toInput: unknown): ReportRange {
  const today = new Date();
  const defaultTo = formatInputDate(today);
  const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
  const defaultFrom = formatInputDate(monthStart);

  const fromResult = dateSchema.safeParse(fromInput ?? defaultFrom);
  const toResult = dateSchema.safeParse(toInput ?? defaultTo);
  if (!fromResult.success || !toResult.success) {
    throw new HttpError(
      400,
      "INVALID_DATE_RANGE",
      "Dates must use YYYY-MM-DD format",
    );
  }

  const from = new Date(`${fromResult.data}T00:00:00+05:30`);
  const toInclusive = new Date(`${toResult.data}T00:00:00+05:30`);
  if (
    Number.isNaN(from.getTime()) ||
    Number.isNaN(toInclusive.getTime()) ||
    from > toInclusive
  ) {
    throw new HttpError(
      400,
      "INVALID_DATE_RANGE",
      "From date must be before or equal to the To date",
    );
  }

  const toExclusive = new Date(toInclusive);
  toExclusive.setDate(toExclusive.getDate() + 1);

  return {
    from,
    toExclusive,
    fromLabel: fromResult.data,
    toLabel: toResult.data,
  };
}

function formatInputDate(value: Date) {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getTenantId(request: Request) {
  if (!request.auth) {
    throw new HttpError(401, "AUTH_REQUIRED", "Authentication is required");
  }
  return request.auth.tenantId;
}
