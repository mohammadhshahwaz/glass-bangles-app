import {
  LocationType,
  StockDirection,
  StockTransactionType,
  TransactionStatus,
} from "../../generated/prisma/enums.js";
import { HttpError } from "../../lib/http-error.js";
import { prisma } from "../../lib/prisma.js";
import type {
  ConversionInput,
  IssueInput,
  OpeningInput,
  ReceiveInput,
} from "./inventory.schemas.js";
import {
  addLine,
  assertPositive,
  createTransaction,
  ensureLocation,
  ensureProduct,
  ensureWipLocation,
  fromPieces,
  getStage,
  getTenantSettings,
  getWorker,
  productInclude,
  toPieces,
} from "./stock-ledger.js";
import { postEarnedWage, reverseWagesForStockTransaction } from "../wages/wages.service.js";

export async function getOverview(tenantId: string) {
  const [tenant, balances] = await Promise.all([
    getTenantSettings(tenantId),
    prisma.stockBalance.findMany({
      where: { tenantId, quantityPieces: { not: 0 } },
      include: {
        product: { include: productInclude },
        location: {
          include: {
            worker: { select: { id: true, name: true } },
            stage: { select: { id: true, name: true } },
          },
        },
      },
      orderBy: [{ updatedAt: "desc" }],
    }),
  ]);

  return {
    piecesPerGanda: tenant.piecesPerGanda,
    gandaPerToda: tenant.gandaPerToda,
    factoryGandaPerToda: tenant.factoryGandaPerToda,
    balances,
  };
}

export async function getLedger(tenantId: string) {
  return prisma.stockTransaction.findMany({
    where: { tenantId },
    include: {
      createdBy: { select: { name: true } },
      lines: {
        include: {
          product: { include: productInclude },
          location: { select: { id: true, name: true, type: true } },
        },
      },
    },
    orderBy: [{ occurredAt: "desc" }, { createdAt: "desc" }],
    take: 120,
  });
}

export async function postOpening(
  tenantId: string,
  userId: string,
  input: OpeningInput,
) {
  const tenant = await getTenantSettings(tenantId);
  const quantityPieces = toPieces(input.quantity, tenant.piecesPerGanda);
  assertPositive(quantityPieces);

  const productId = await ensureProduct(tenantId, input);
  const targetType =
    input.destination === "FINISHED"
      ? LocationType.WAREHOUSE
      : LocationType.FACTORY;
  const targetName =
    targetType === LocationType.WAREHOUSE ? "Main Warehouse" : "Factory Stock";

  return prisma.$transaction(async (tx) => {
    const control = await ensureLocation(tx, tenantId, {
      type: LocationType.CONTROL,
      name: "Opening Control",
    });
    const destination = await ensureLocation(tx, tenantId, {
      type: targetType,
      name: targetName,
    });

    const transaction = await createTransaction(tx, {
      tenantId,
      userId,
      type: StockTransactionType.OPENING,
      prefix: "OP",
      note: input.note || null,
    });

    await addLine(tx, {
      tenantId,
      transactionId: transaction.id,
      productId,
      locationId: control.id,
      direction: StockDirection.OUT,
      quantityPieces,
      quantity: input.quantity,
      allowNegative: true,
    });
    await addLine(tx, {
      tenantId,
      transactionId: transaction.id,
      productId,
      locationId: destination.id,
      direction: StockDirection.IN,
      quantityPieces,
      quantity: input.quantity,
    });

    return transaction;
  });
}

export async function postIssue(
  tenantId: string,
  userId: string,
  input: IssueInput,
) {
  const tenant = await getTenantSettings(tenantId);
  const quantityPieces = toPieces(input.quantity, tenant.piecesPerGanda);
  assertPositive(quantityPieces);

  const [productId, worker, stage] = await Promise.all([
    ensureProduct(tenantId, input),
    getWorker(tenantId, input.workerId),
    getStage(tenantId, input.stageId),
  ]);

  return prisma.$transaction(async (tx) => {
    const warehouse = await ensureLocation(tx, tenantId, {
      type: LocationType.WAREHOUSE,
      name: "Main Warehouse",
    });
    const wip = await ensureWipLocation(tx, tenantId, worker, stage);

    const transaction = await createTransaction(tx, {
      tenantId,
      userId,
      type: StockTransactionType.ISSUE_TO_WORKER,
      prefix: "IS",
      note: input.note || null,
    });

    await addLine(tx, {
      tenantId,
      transactionId: transaction.id,
      productId,
      locationId: warehouse.id,
      direction: StockDirection.OUT,
      quantityPieces,
      quantity: input.quantity,
      insufficientMessage: "Warehouse stock is not enough for this issue",
    });
    await addLine(tx, {
      tenantId,
      transactionId: transaction.id,
      productId,
      locationId: wip.id,
      direction: StockDirection.IN,
      quantityPieces,
      quantity: input.quantity,
    });

    return transaction;
  });
}

export async function postReceive(
  tenantId: string,
  userId: string,
  input: ReceiveInput,
) {
  const tenant = await getTenantSettings(tenantId);
  const goodPieces = toPieces(input.good, tenant.piecesPerGanda);
  const rejectPieces = toPieces(input.reject, tenant.piecesPerGanda);
  const totalPieces = goodPieces + rejectPieces;
  assertPositive(totalPieces);

  const [productId, worker, stage] = await Promise.all([
    ensureProduct(tenantId, input),
    getWorker(tenantId, input.workerId),
    getStage(tenantId, input.stageId),
  ]);

  return prisma.$transaction(async (tx) => {
    const wip = await ensureWipLocation(tx, tenantId, worker, stage);
    const warehouse = await ensureLocation(tx, tenantId, {
      type: LocationType.WAREHOUSE,
      name: "Main Warehouse",
    });

    const transaction = await createTransaction(tx, {
      tenantId,
      userId,
      type: StockTransactionType.RECEIVE_FROM_WORKER,
      prefix: "RC",
      note: input.note || null,
    });

    await addLine(tx, {
      tenantId,
      transactionId: transaction.id,
      productId,
      locationId: wip.id,
      direction: StockDirection.OUT,
      quantityPieces: totalPieces,
      insufficientMessage: "Worker does not have this much pending stock",
    });

    if (goodPieces > 0) {
      await addLine(tx, {
        tenantId,
        transactionId: transaction.id,
        productId,
        locationId: warehouse.id,
        direction: StockDirection.IN,
        quantityPieces: goodPieces,
        quantity: input.good,
      });
    }

    if (rejectPieces > 0) {
      const reject = await ensureLocation(tx, tenantId, {
        type: LocationType.REJECT,
        name: "Rejected Stock",
      });
      await addLine(tx, {
        tenantId,
        transactionId: transaction.id,
        productId,
        locationId: reject.id,
        direction: StockDirection.IN,
        quantityPieces: rejectPieces,
        quantity: input.reject,
      });
    }

    if (goodPieces > 0) {
      const piecesPerToda =
        input.good.gandaPerToda * tenant.piecesPerGanda;
      const todas = piecesPerToda > 0 ? goodPieces / piecesPerToda : 0;
      await postEarnedWage(tx, {
        tenantId,
        userId,
        workerId: worker.id,
        workerName: worker.name,
        productId,
        stageId: stage.id,
        todas,
        gandaPerToda: input.good.gandaPerToda,
        stockTransactionId: transaction.id,
      });
    }

    return transaction;
  });
}

export async function postConversion(
  tenantId: string,
  userId: string,
  input: ConversionInput,
) {
  const tenant = await getTenantSettings(tenantId);
  const inputPieces = toPieces(input.inputQuantity, tenant.piecesPerGanda);
  const outputPieces = toPieces(input.outputQuantity, tenant.piecesPerGanda);
  assertPositive(inputPieces);
  assertPositive(outputPieces);

  if (outputPieces > inputPieces) {
    throw new HttpError(
      400,
      "INVALID_CONVERSION_QUANTITY",
      "Decorated output cannot be more than plain input",
    );
  }

  const rejectedPieces = inputPieces - outputPieces;
  const [inputProductId, outputProductId] = await Promise.all([
    ensureProduct(tenantId, {
      ...input.inputProduct,
      productType: "PLAIN",
    }),
    ensureProduct(tenantId, {
      ...input.outputProduct,
      productType: "DECORATED",
    }),
  ]);

  return prisma.$transaction(async (tx) => {
    const warehouse = await ensureLocation(tx, tenantId, {
      type: LocationType.WAREHOUSE,
      name: "Main Warehouse",
    });
    const transaction = await createTransaction(tx, {
      tenantId,
      userId,
      type: StockTransactionType.CONVERSION,
      prefix: "CV",
      note: input.note || null,
    });

    await addLine(tx, {
      tenantId,
      transactionId: transaction.id,
      productId: inputProductId,
      locationId: warehouse.id,
      direction: StockDirection.OUT,
      quantityPieces: inputPieces,
      quantity: input.inputQuantity,
      insufficientMessage:
        "Plain warehouse stock is not enough for this conversion",
    });

    await addLine(tx, {
      tenantId,
      transactionId: transaction.id,
      productId: outputProductId,
      locationId: warehouse.id,
      direction: StockDirection.IN,
      quantityPieces: outputPieces,
      quantity: input.outputQuantity,
    });

    if (rejectedPieces > 0) {
      const rejectLocation = await ensureLocation(tx, tenantId, {
        type: LocationType.REJECT,
        name: "Rejected Stock",
      });
      await addLine(tx, {
        tenantId,
        transactionId: transaction.id,
        productId: inputProductId,
        locationId: rejectLocation.id,
        direction: StockDirection.IN,
        quantityPieces: rejectedPieces,
        quantity: fromPieces(
          rejectedPieces,
          input.inputQuantity.gandaPerToda,
          tenant.piecesPerGanda,
        ),
      });
    }

    const conversion = await tx.stockConversion.create({
      data: {
        tenantId,
        transactionId: transaction.id,
        inputProductId,
        outputProductId,
        inputPieces,
        outputPieces,
        rejectedPieces,
      },
    });

    return { transaction, conversion };
  });
}

export async function reverseTransaction(
  tenantId: string,
  userId: string,
  transactionId: string,
) {
  const original = await prisma.stockTransaction.findFirst({
    where: { id: transactionId, tenantId },
    include: { lines: true },
  });

  if (!original) {
    throw new HttpError(404, "TRANSACTION_NOT_FOUND", "Entry was not found");
  }

  if (original.status !== TransactionStatus.POSTED) {
    throw new HttpError(
      400,
      "ALREADY_REVERSED",
      "This entry has already been reversed",
    );
  }

  if (original.type === StockTransactionType.REVERSAL) {
    throw new HttpError(
      400,
      "CANNOT_REVERSE_REVERSAL",
      "A reversal entry cannot be reversed",
    );
  }

  return prisma.$transaction(async (tx) => {
    const reversal = await createTransaction(tx, {
      tenantId,
      userId,
      type: StockTransactionType.REVERSAL,
      prefix: "RV",
      note: `Reversal of ${original.number}`,
      reversalOfId: original.id,
    });

    for (const line of original.lines) {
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
      where: { id: original.id },
      data: {
        status: TransactionStatus.REVERSED,
        reversedAt: new Date(),
      },
    });

    await reverseWagesForStockTransaction(tx, {
      tenantId,
      userId,
      originalTransactionId: original.id,
      reversalTransactionId: reversal.id,
    });

    return reversal;
  });
}
