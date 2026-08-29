import {
  LocationType,
  SaleStatus,
  StockDirection,
  StockTransactionType,
  TransactionStatus,
} from "../../generated/prisma/enums.js";
import { HttpError } from "../../lib/http-error.js";
import { prisma } from "../../lib/prisma.js";
import {
  addLine,
  assertPositive,
  createTransaction,
  ensureLocation,
  ensureProduct,
  getTenantSettings,
  makeNumber,
  productInclude,
  toPieces,
} from "../inventory/stock-ledger.js";
import type { CreateSaleInput } from "./sales.schemas.js";

const saleInclude = {
  customer: {
    select: { id: true, name: true, phone: true, address: true },
  },
  createdBy: { select: { id: true, name: true } },
  lines: {
    include: {
      product: { include: productInclude },
    },
  },
  stockTransaction: { select: { id: true, number: true } },
} as const;

export async function listSales(tenantId: string) {
  return prisma.sale.findMany({
    where: { tenantId },
    include: saleInclude,
    orderBy: [{ occurredAt: "desc" }, { createdAt: "desc" }],
    take: 100,
  });
}

export async function getSale(tenantId: string, saleId: string) {
  const sale = await prisma.sale.findFirst({
    where: { id: saleId, tenantId },
    include: saleInclude,
  });
  if (!sale) {
    throw new HttpError(404, "SALE_NOT_FOUND", "Sale was not found");
  }
  return sale;
}

export async function createSale(
  tenantId: string,
  userId: string,
  input: CreateSaleInput,
) {
  const tenant = await getTenantSettings(tenantId);
  const customer = await prisma.customer.findFirst({
    where: { id: input.customerId, tenantId, isActive: true },
    select: { id: true },
  });
  if (!customer) {
    throw new HttpError(400, "INVALID_CUSTOMER", "Customer was not found");
  }

  const piecesPerStockToda =
    tenant.gandaPerToda * tenant.piecesPerGanda;
  const prepared: Array<{
    productId: string;
    quantityPieces: number;
    unitPrice: number;
    ratePerToda: number;
    lineAmount: number;
    quantity: CreateSaleInput["lines"][number]["quantity"];
  }> = [];
  for (const line of input.lines) {
    const quantityPieces = toPieces(line.quantity, tenant.piecesPerGanda);
    assertPositive(quantityPieces);
    const productId = await ensureProduct(tenantId, line);
    const unitPricePerPiece =
      piecesPerStockToda > 0 ? line.ratePerToda / piecesPerStockToda : 0;
    const lineAmount = roundMoney(quantityPieces * unitPricePerPiece);
    prepared.push({
      productId,
      quantityPieces,
      unitPrice: unitPricePerPiece,
      ratePerToda: line.ratePerToda,
      lineAmount,
      quantity: line.quantity,
    });
  }

  const totalAmount = prepared.reduce(
    (sum, line) => sum + line.lineAmount,
    0,
  );

  return prisma.$transaction(async (tx) => {
    const warehouse = await ensureLocation(tx, tenantId, {
      type: LocationType.WAREHOUSE,
      name: "Main Warehouse",
    });
    const dispatch = await ensureLocation(tx, tenantId, {
      type: LocationType.DISPATCH,
      name: "Dispatch",
    });

    const transaction = await createTransaction(tx, {
      tenantId,
      userId,
      type: StockTransactionType.SALE,
      prefix: "SL",
      note: input.note || null,
      reference: `Sale to customer ${customer.id}`,
    });

    for (const line of prepared) {
      await addLine(tx, {
        tenantId,
        transactionId: transaction.id,
        productId: line.productId,
        locationId: warehouse.id,
        direction: StockDirection.OUT,
        quantityPieces: line.quantityPieces,
        quantity: line.quantity,
        insufficientMessage:
          "Finished stock is not enough for this sale line",
      });
      await addLine(tx, {
        tenantId,
        transactionId: transaction.id,
        productId: line.productId,
        locationId: dispatch.id,
        direction: StockDirection.IN,
        quantityPieces: line.quantityPieces,
        quantity: line.quantity,
      });
    }

    const sale = await tx.sale.create({
      data: {
        tenantId,
        number: makeNumber("SA"),
        customerId: customer.id,
        status: SaleStatus.POSTED,
        occurredAt: new Date(),
        totalAmount: totalAmount.toFixed(2),
        stockTransactionId: transaction.id,
        note: input.note || null,
        createdById: userId,
        lines: {
          create: prepared.map((line) => ({
            tenantId,
            productId: line.productId,
            quantityPieces: line.quantityPieces,
            unitPrice: line.unitPrice.toFixed(6),
            lineAmount: line.lineAmount.toFixed(2),
            enteredToda: line.quantity.toda,
            enteredGanda: line.quantity.ganda,
            enteredPieces: line.quantity.pieces,
            enteredGandaPerToda: line.quantity.gandaPerToda,
          })),
        },
      },
      include: saleInclude,
    });

    return { sale, transaction };
  });
}

export async function reverseSale(
  tenantId: string,
  userId: string,
  saleId: string,
) {
  const sale = await prisma.sale.findFirst({
    where: { id: saleId, tenantId },
    include: {
      stockTransaction: { include: { lines: true } },
    },
  });

  if (!sale) {
    throw new HttpError(404, "SALE_NOT_FOUND", "Sale was not found");
  }
  if (sale.status !== SaleStatus.POSTED) {
    throw new HttpError(400, "ALREADY_REVERSED", "Sale is already reversed");
  }
  if (!sale.stockTransaction) {
    throw new HttpError(
      400,
      "MISSING_STOCK_TX",
      "Sale has no linked stock transaction",
    );
  }

  return prisma.$transaction(async (tx) => {
    const reversal = await createTransaction(tx, {
      tenantId,
      userId,
      type: StockTransactionType.REVERSAL,
      prefix: "RV",
      note: `Reversal of sale ${sale.number}`,
      reversalOfId: sale.stockTransaction!.id,
    });

    for (const line of sale.stockTransaction!.lines) {
      await addLine(tx, {
        tenantId,
        transactionId: reversal.id,
        productId: line.productId,
        locationId: line.locationId,
        direction:
          line.direction === StockDirection.IN
            ? StockDirection.OUT
            : StockDirection.IN,
        quantityPieces: line.quantityPieces,
        allowNegative: true,
      });
    }

    await tx.stockTransaction.update({
      where: { id: sale.stockTransaction!.id },
      data: {
        status: TransactionStatus.REVERSED,
        reversedAt: new Date(),
      },
    });

    const updated = await tx.sale.update({
      where: { id: sale.id },
      data: {
        status: SaleStatus.REVERSED,
        reversedAt: new Date(),
      },
      include: saleInclude,
    });

    return { sale: updated, transaction: reversal };
  });
}

function roundMoney(value: number) {
  return Math.round(value * 100) / 100;
}
