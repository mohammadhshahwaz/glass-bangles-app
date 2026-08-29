import { randomBytes } from "node:crypto";

import {
  LocationType,
  StockDirection,
  StockTransactionType,
  TransactionStatus,
} from "../../generated/prisma/enums.js";
import type { PrismaClient } from "../../generated/prisma/client.js";
import { HttpError } from "../../lib/http-error.js";
import { prisma } from "../../lib/prisma.js";

export type TransactionClient = Parameters<
  Parameters<PrismaClient["$transaction"]>[0]
>[0];

export type QuantityInput = {
  toda: number;
  ganda: number;
  pieces: number;
  gandaPerToda: number;
};

export const productInclude = {
  category: { select: { id: true, name: true } },
  design: { select: { id: true, name: true, code: true } },
  size: { select: { id: true, name: true } },
  color: { select: { id: true, name: true, hex: true } },
} as const;

export function toPieces(quantity: QuantityInput, piecesPerGanda: number) {
  return (
    (quantity.toda * quantity.gandaPerToda + quantity.ganda) * piecesPerGanda +
    quantity.pieces
  );
}

export function fromPieces(
  totalPieces: number,
  gandaPerToda: number,
  piecesPerGanda: number,
): QuantityInput {
  const piecesPerToda = gandaPerToda * piecesPerGanda;
  const toda = Math.floor(totalPieces / piecesPerToda);
  const afterToda = totalPieces % piecesPerToda;
  const ganda = Math.floor(afterToda / piecesPerGanda);
  const pieces = afterToda % piecesPerGanda;
  return { toda, ganda, pieces, gandaPerToda };
}

export function assertPositive(quantityPieces: number) {
  if (quantityPieces <= 0) {
    throw new HttpError(
      400,
      "EMPTY_QUANTITY",
      "Quantity must be more than zero",
    );
  }
}

export function makeNumber(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}-${randomBytes(2).toString("hex")}`.toUpperCase();
}

export async function getTenantSettings(tenantId: string) {
  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    select: {
      piecesPerGanda: true,
      gandaPerToda: true,
      factoryGandaPerToda: true,
    },
  });
  if (!tenant) {
    throw new HttpError(404, "TENANT_NOT_FOUND", "Business was not found");
  }
  return tenant;
}

export async function ensureProduct(
  tenantId: string,
  selection: {
    designId: string;
    sizeId: string;
    colorId: string;
    productType: "PLAIN" | "DECORATED";
  },
) {
  const design = await prisma.design.findFirst({
    where: { id: selection.designId, tenantId },
    select: { id: true, categoryId: true },
  });
  if (!design) {
    throw new HttpError(400, "INVALID_DESIGN", "Design was not found");
  }

  const [size, color] = await Promise.all([
    prisma.size.findFirst({
      where: { id: selection.sizeId, tenantId },
      select: { id: true },
    }),
    prisma.color.findFirst({
      where: { id: selection.colorId, tenantId },
      select: { id: true },
    }),
  ]);
  if (!size) {
    throw new HttpError(400, "INVALID_SIZE", "Size was not found");
  }
  if (!color) {
    throw new HttpError(400, "INVALID_COLOR", "Color was not found");
  }

  const identity = {
    tenantId,
    type: selection.productType,
    categoryId: design.categoryId,
    designId: design.id,
    sizeId: size.id,
    colorId: color.id,
  };

  const existing = await prisma.product.findFirst({
    where: identity,
    select: { id: true },
  });
  if (existing) return existing.id;

  const created = await prisma.product.create({
    data: identity,
    select: { id: true },
  });
  return created.id;
}

export async function ensureLocation(
  tx: TransactionClient,
  tenantId: string,
  target: { type: LocationType; name: string },
) {
  const existing = await tx.stockLocation.findFirst({
    where: { tenantId, type: target.type, workerId: null, stageId: null },
    orderBy: { createdAt: "asc" },
  });
  if (existing) return existing;

  return tx.stockLocation.create({
    data: { tenantId, name: target.name, type: target.type },
  });
}

export async function ensureWipLocation(
  tx: TransactionClient,
  tenantId: string,
  worker: { id: string; name: string },
  stage: { id: string; name: string },
) {
  const existing = await tx.stockLocation.findFirst({
    where: {
      tenantId,
      type: LocationType.WORKER_WIP,
      workerId: worker.id,
      stageId: stage.id,
    },
  });
  if (existing) return existing;

  return tx.stockLocation.create({
    data: {
      tenantId,
      name: `WIP: ${worker.name} · ${stage.name} · ${randomBytes(2).toString("hex")}`,
      type: LocationType.WORKER_WIP,
      workerId: worker.id,
      stageId: stage.id,
    },
  });
}

export async function createTransaction(
  tx: TransactionClient,
  input: {
    tenantId: string;
    userId: string;
    type: StockTransactionType;
    prefix: string;
    note: string | null;
    reversalOfId?: string;
    reference?: string | null;
  },
) {
  return tx.stockTransaction.create({
    data: {
      tenantId: input.tenantId,
      number: makeNumber(input.prefix),
      type: input.type,
      status: TransactionStatus.POSTED,
      occurredAt: new Date(),
      note: input.note,
      reference: input.reference ?? null,
      createdById: input.userId,
      postedAt: new Date(),
      reversalOfId: input.reversalOfId ?? null,
    },
  });
}

export async function addLine(
  tx: TransactionClient,
  input: {
    tenantId: string;
    transactionId: string;
    productId: string;
    locationId: string;
    direction: StockDirection;
    quantityPieces: number;
    quantity?: QuantityInput;
    allowNegative?: boolean;
    insufficientMessage?: string;
    note?: string | null;
  },
) {
  await tx.stockTransactionLine.create({
    data: {
      tenantId: input.tenantId,
      transactionId: input.transactionId,
      productId: input.productId,
      locationId: input.locationId,
      direction: input.direction,
      quantityPieces: input.quantityPieces,
      enteredToda: input.quantity?.toda ?? null,
      enteredGanda: input.quantity?.ganda ?? null,
      enteredPieces: input.quantity?.pieces ?? null,
      enteredGandaPerToda: input.quantity?.gandaPerToda ?? null,
      note: input.note ?? null,
    },
  });

  const delta =
    input.direction === StockDirection.IN
      ? input.quantityPieces
      : -input.quantityPieces;

  const balance = await tx.stockBalance.upsert({
    where: {
      tenantId_productId_locationId: {
        tenantId: input.tenantId,
        productId: input.productId,
        locationId: input.locationId,
      },
    },
    create: {
      tenantId: input.tenantId,
      productId: input.productId,
      locationId: input.locationId,
      quantityPieces: delta,
    },
    update: {
      quantityPieces: { increment: delta },
    },
  });

  if (!input.allowNegative && balance.quantityPieces < 0) {
    throw new HttpError(
      400,
      "INSUFFICIENT_STOCK",
      input.insufficientMessage ?? "Stock is not enough for this entry",
    );
  }
}

export async function getWorker(tenantId: string, workerId: string) {
  const worker = await prisma.worker.findFirst({
    where: { id: workerId, tenantId, isActive: true },
    select: { id: true, name: true },
  });
  if (!worker) {
    throw new HttpError(400, "INVALID_WORKER", "Worker was not found");
  }
  return worker;
}

export async function getStage(tenantId: string, stageId: string) {
  const stage = await prisma.productionStage.findFirst({
    where: { id: stageId, tenantId, isActive: true },
    select: { id: true, name: true, sequence: true },
  });
  if (!stage) {
    throw new HttpError(400, "INVALID_STAGE", "Stage was not found");
  }
  return stage;
}
