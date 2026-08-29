import {
  LocationType,
  ProductionBatchEventType,
  StockDirection,
  StockTransactionType,
  WorkOrderStatus,
} from "../../generated/prisma/enums.js";
import { HttpError } from "../../lib/http-error.js";
import { prisma } from "../../lib/prisma.js";
import {
  addLine,
  createTransaction,
  ensureLocation,
  ensureProduct,
  ensureWipLocation,
  getTenantSettings,
  getWorker,
  makeNumber,
  productInclude,
} from "../inventory/stock-ledger.js";
import { postEarnedWage, postSettlementAdjustment } from "../wages/wages.service.js";
import type {
  FinishBatchInput,
  HandoffBatchInput,
  SettlementInput,
  StartBatchInput,
} from "./production.schemas.js";

const batchInclude = {
  product: { include: productInclude },
  judaiya: { select: { id: true, name: true } },
  currentWorker: { select: { id: true, name: true } },
  currentStage: { select: { id: true, name: true, sequence: true } },
  events: {
    orderBy: { createdAt: "asc" as const },
    take: 20,
  },
} as const;

export async function listBatches(
  tenantId: string,
  status?: "IN_PROGRESS" | "COMPLETED" | "ALL",
) {
  return prisma.productionBatch.findMany({
    where: {
      tenantId,
      ...(status && status !== "ALL" ? { status } : {}),
    },
    include: batchInclude,
    orderBy: [{ startedAt: "desc" }],
    take: 100,
  });
}

export async function getBatch(tenantId: string, batchId: string) {
  const batch = await prisma.productionBatch.findFirst({
    where: { id: batchId, tenantId },
    include: batchInclude,
  });
  if (!batch) {
    throw new HttpError(404, "BATCH_NOT_FOUND", "Production batch was not found");
  }
  return batch;
}

export async function startBatch(
  tenantId: string,
  userId: string,
  input: StartBatchInput,
) {
  const tenant = await getTenantSettings(tenantId);
  const [productId, judaiya, stages] = await Promise.all([
    ensureProduct(tenantId, input),
    getWorker(tenantId, input.judaiyaId),
    prisma.productionStage.findMany({
      where: { tenantId, isActive: true },
      orderBy: [{ sequence: "asc" }, { name: "asc" }],
      select: { id: true, name: true, sequence: true },
    }),
  ]);

  if (stages.length === 0) {
    throw new HttpError(
      400,
      "NO_STAGES",
      "Add production stages (Sadai, Judai, Chhatai, Chaklai) first",
    );
  }

  const firstStage = stages[0]!;
  const factoryGanda = tenant.factoryGandaPerToda;
  const stockGanda = tenant.gandaPerToda;
  const issuedPieces =
    input.todas * factoryGanda * tenant.piecesPerGanda;

  return prisma.$transaction(async (tx) => {
    const factory = await ensureLocation(tx, tenantId, {
      type: LocationType.FACTORY,
      name: "Factory Stock",
    });
    const wip = await ensureWipLocation(tx, tenantId, judaiya, firstStage);

    const transaction = await createTransaction(tx, {
      tenantId,
      userId,
      type: StockTransactionType.PRODUCTION_START,
      prefix: "PS",
      note: input.note || null,
      reference: `Start ${input.todas} factory toda`,
    });

    await addLine(tx, {
      tenantId,
      transactionId: transaction.id,
      productId,
      locationId: factory.id,
      direction: StockDirection.OUT,
      quantityPieces: issuedPieces,
      quantity: {
        toda: input.todas,
        ganda: 0,
        pieces: 0,
        gandaPerToda: factoryGanda,
      },
      insufficientMessage: "Factory stock is not enough for this batch",
    });
    await addLine(tx, {
      tenantId,
      transactionId: transaction.id,
      productId,
      locationId: wip.id,
      direction: StockDirection.IN,
      quantityPieces: issuedPieces,
      quantity: {
        toda: input.todas,
        ganda: 0,
        pieces: 0,
        gandaPerToda: factoryGanda,
      },
    });

    const batch = await tx.productionBatch.create({
      data: {
        tenantId,
        number: makeNumber("PB"),
        productId,
        judaiyaId: judaiya.id,
        currentWorkerId: judaiya.id,
        currentStageId: firstStage.id,
        status: WorkOrderStatus.IN_PROGRESS,
        issuedTodas: input.todas,
        factoryGandaPerToda: factoryGanda,
        stockGandaPerToda: stockGanda,
        issuedPieces,
        note: input.note || null,
        events: {
          create: {
            tenantId,
            type: ProductionBatchEventType.START,
            toStageId: firstStage.id,
            workerId: judaiya.id,
            transactionId: transaction.id,
            note: input.note || null,
          },
        },
      },
      include: batchInclude,
    });

    return { batch, transaction };
  });
}

export async function handoffBatch(
  tenantId: string,
  userId: string,
  batchId: string,
  input: HandoffBatchInput,
) {
  const batch = await getBatch(tenantId, batchId);
  if (batch.status !== WorkOrderStatus.IN_PROGRESS) {
    throw new HttpError(
      400,
      "BATCH_NOT_ACTIVE",
      "Only in-progress batches can move to the next stage",
    );
  }

  const stages = await prisma.productionStage.findMany({
    where: { tenantId, isActive: true },
    orderBy: [{ sequence: "asc" }, { name: "asc" }],
    select: { id: true, name: true, sequence: true },
  });

  const currentIndex = stages.findIndex(
    (stage) => stage.id === batch.currentStageId,
  );
  if (currentIndex < 0) {
    throw new HttpError(400, "INVALID_STAGE", "Current stage was not found");
  }
  if (currentIndex >= stages.length - 1) {
    throw new HttpError(
      400,
      "LAST_STAGE",
      "This is the final stage — use Finish to stock instead",
    );
  }

  const nextStage = stages[currentIndex + 1]!;
  const nextWorker = await getWorker(tenantId, input.workerId);
  const fromWorker = {
    id: batch.currentWorkerId,
    name: batch.currentWorker.name,
  };
  const fromStage = {
    id: batch.currentStage.id,
    name: batch.currentStage.name,
  };

  return prisma.$transaction(async (tx) => {
    const fromWip = await ensureWipLocation(tx, tenantId, fromWorker, fromStage);
    const toWip = await ensureWipLocation(tx, tenantId, nextWorker, nextStage);

    const transaction = await createTransaction(tx, {
      tenantId,
      userId,
      type: StockTransactionType.PRODUCTION_HANDOFF,
      prefix: "PH",
      note: input.note || null,
      reference: `${fromStage.name} → ${nextStage.name}`,
    });

    await addLine(tx, {
      tenantId,
      transactionId: transaction.id,
      productId: batch.productId,
      locationId: fromWip.id,
      direction: StockDirection.OUT,
      quantityPieces: batch.issuedPieces,
      insufficientMessage: "Current stage WIP does not have this batch stock",
    });
    await addLine(tx, {
      tenantId,
      transactionId: transaction.id,
      productId: batch.productId,
      locationId: toWip.id,
      direction: StockDirection.IN,
      quantityPieces: batch.issuedPieces,
    });

    const updated = await tx.productionBatch.update({
      where: { id: batch.id },
      data: {
        currentWorkerId: nextWorker.id,
        currentStageId: nextStage.id,
        events: {
          create: {
            tenantId,
            type: ProductionBatchEventType.HANDOFF,
            fromStageId: fromStage.id,
            toStageId: nextStage.id,
            workerId: nextWorker.id,
            transactionId: transaction.id,
            note: input.note || null,
          },
        },
      },
      include: batchInclude,
    });

    const event = await tx.productionBatchEvent.findFirst({
      where: { tenantId, batchId: batch.id, transactionId: transaction.id },
      orderBy: { createdAt: "desc" },
    });

    await postEarnedWage(tx, {
      tenantId,
      userId,
      workerId: fromWorker.id,
      workerName: fromWorker.name,
      productId: batch.productId,
      stageId: fromStage.id,
      todas: batch.issuedTodas,
      gandaPerToda: batch.factoryGandaPerToda,
      stockTransactionId: transaction.id,
      productionBatchEventId: event?.id,
      note: `${fromStage.name} completed`,
    });

    return { batch: updated, transaction };
  });
}

export async function finishBatch(
  tenantId: string,
  userId: string,
  batchId: string,
  input: FinishBatchInput,
) {
  const tenant = await getTenantSettings(tenantId);
  const batch = await getBatch(tenantId, batchId);

  if (batch.status !== WorkOrderStatus.IN_PROGRESS) {
    throw new HttpError(
      400,
      "BATCH_NOT_ACTIVE",
      "Only in-progress batches can be finished",
    );
  }

  const stages = await prisma.productionStage.findMany({
    where: { tenantId, isActive: true },
    orderBy: [{ sequence: "asc" }, { name: "asc" }],
    select: { id: true },
  });
  const lastStage = stages[stages.length - 1];
  if (!lastStage || batch.currentStageId !== lastStage.id) {
    throw new HttpError(
      400,
      "NOT_FINAL_STAGE",
      "Move the batch through all stages before finishing to stock",
    );
  }

  if (input.finishedTodas > batch.issuedTodas) {
    throw new HttpError(
      400,
      "FINISHED_EXCEEDS_ISSUED",
      "Finished todas cannot exceed factory issued todas for this batch",
    );
  }

  const factoryGanda = batch.factoryGandaPerToda;
  const stockGanda = batch.stockGandaPerToda;
  const allowanceGandaPerToda = factoryGanda - stockGanda;
  if (allowanceGandaPerToda < 0) {
    throw new HttpError(
      400,
      "INVALID_PACKING",
      "Factory ganda/toda must be greater than or equal to stock ganda/toda",
    );
  }

  const finishedPieces =
    input.finishedTodas * stockGanda * tenant.piecesPerGanda;
  const allowancePieces =
    input.finishedTodas * allowanceGandaPerToda * tenant.piecesPerGanda;
  const expectedConsumed =
    input.finishedTodas * factoryGanda * tenant.piecesPerGanda;
  const shortfallPieces = batch.issuedPieces - expectedConsumed;

  const fromWorker = {
    id: batch.currentWorkerId,
    name: batch.currentWorker.name,
  };
  const fromStage = {
    id: batch.currentStage.id,
    name: batch.currentStage.name,
  };

  return prisma.$transaction(async (tx) => {
    const wip = await ensureWipLocation(tx, tenantId, fromWorker, fromStage);
    const finished = await ensureLocation(tx, tenantId, {
      type: LocationType.WAREHOUSE,
      name: "Main Warehouse",
    });
    const allowance = await ensureLocation(tx, tenantId, {
      type: LocationType.PROCESS_LOSS,
      name: "Process Allowance",
    });

    const transaction = await createTransaction(tx, {
      tenantId,
      userId,
      type: StockTransactionType.PRODUCTION_FINISH,
      prefix: "PF",
      note: input.note || null,
      reference: `Finish ${input.finishedTodas} stock toda`,
    });

    await addLine(tx, {
      tenantId,
      transactionId: transaction.id,
      productId: batch.productId,
      locationId: wip.id,
      direction: StockDirection.OUT,
      quantityPieces: batch.issuedPieces,
      insufficientMessage: "Final stage WIP does not have this batch stock",
    });

    if (finishedPieces > 0) {
      await addLine(tx, {
        tenantId,
        transactionId: transaction.id,
        productId: batch.productId,
        locationId: finished.id,
        direction: StockDirection.IN,
        quantityPieces: finishedPieces,
        quantity: {
          toda: input.finishedTodas,
          ganda: 0,
          pieces: 0,
          gandaPerToda: stockGanda,
        },
        note: "Finished / pakka stock",
      });
    }

    if (allowancePieces > 0) {
      await addLine(tx, {
        tenantId,
        transactionId: transaction.id,
        productId: batch.productId,
        locationId: allowance.id,
        direction: StockDirection.IN,
        quantityPieces: allowancePieces,
        quantity: {
          toda: input.finishedTodas,
          ganda: 0,
          pieces: 0,
          gandaPerToda: allowanceGandaPerToda || stockGanda,
        },
        note: "Normal process allowance (not wastage)",
      });
    }

    if (shortfallPieces > 0) {
      const reject = await ensureLocation(tx, tenantId, {
        type: LocationType.REJECT,
        name: "Rejected Stock",
      });
      await addLine(tx, {
        tenantId,
        transactionId: transaction.id,
        productId: batch.productId,
        locationId: reject.id,
        direction: StockDirection.IN,
        quantityPieces: shortfallPieces,
        note: "Toda shortfall beyond process allowance",
      });
    }

    const updated = await tx.productionBatch.update({
      where: { id: batch.id },
      data: {
        status: WorkOrderStatus.COMPLETED,
        finishedTodas: input.finishedTodas,
        finishedPieces,
        allowancePieces,
        shortfallPieces: shortfallPieces > 0 ? shortfallPieces : 0,
        completedAt: new Date(),
        events: {
          create: {
            tenantId,
            type: ProductionBatchEventType.FINISH,
            fromStageId: fromStage.id,
            workerId: fromWorker.id,
            transactionId: transaction.id,
            note: input.note || null,
          },
        },
      },
      include: batchInclude,
    });

    const event = await tx.productionBatchEvent.findFirst({
      where: { tenantId, batchId: batch.id, transactionId: transaction.id },
      orderBy: { createdAt: "desc" },
    });

    await postEarnedWage(tx, {
      tenantId,
      userId,
      workerId: fromWorker.id,
      workerName: fromWorker.name,
      productId: batch.productId,
      stageId: fromStage.id,
      todas: input.finishedTodas,
      gandaPerToda: stockGanda,
      stockTransactionId: transaction.id,
      productionBatchEventId: event?.id,
      note: "Final stage finished to stock",
    });

    return { batch: updated, transaction };
  });
}

function parseDayStart(value: string) {
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) {
    throw new HttpError(400, "INVALID_DATE", "Invalid period date");
  }
  return date;
}

function parseDayEnd(value: string) {
  const date = new Date(`${value}T23:59:59.999Z`);
  if (Number.isNaN(date.getTime())) {
    throw new HttpError(400, "INVALID_DATE", "Invalid period date");
  }
  return date;
}

export async function getReconciliation(
  tenantId: string,
  from: string,
  to: string,
) {
  const periodStart = parseDayStart(from);
  const periodEnd = parseDayEnd(to);

  const batches = await prisma.productionBatch.findMany({
    where: {
      tenantId,
      startedAt: { gte: periodStart, lte: periodEnd },
    },
    include: {
      judaiya: { select: { id: true, name: true } },
      currentStage: { select: { id: true, name: true } },
    },
  });

  type Row = {
    workerId: string;
    workerName: string;
    issuedTodas: number;
    wipTodas: number;
    finishedTodas: number;
    varianceTodas: number;
    openBatches: number;
    completedBatches: number;
  };

  const byWorker = new Map<string, Row>();

  for (const batch of batches) {
    const row = byWorker.get(batch.judaiyaId) ?? {
      workerId: batch.judaiyaId,
      workerName: batch.judaiya.name,
      issuedTodas: 0,
      wipTodas: 0,
      finishedTodas: 0,
      varianceTodas: 0,
      openBatches: 0,
      completedBatches: 0,
    };

    row.issuedTodas += batch.issuedTodas;
    if (batch.status === WorkOrderStatus.IN_PROGRESS) {
      row.wipTodas += batch.issuedTodas;
      row.openBatches += 1;
    }
    if (batch.status === WorkOrderStatus.COMPLETED) {
      row.finishedTodas += batch.finishedTodas ?? 0;
      row.completedBatches += 1;
    }
    byWorker.set(batch.judaiyaId, row);
  }

  const judaiya = [...byWorker.values()].map((row) => ({
    ...row,
    varianceTodas: row.finishedTodas + row.wipTodas - row.issuedTodas,
  }));

  const factory = judaiya.reduce(
    (acc, row) => ({
      issuedTodas: acc.issuedTodas + row.issuedTodas,
      wipTodas: acc.wipTodas + row.wipTodas,
      finishedTodas: acc.finishedTodas + row.finishedTodas,
      varianceTodas: 0,
      openBatches: acc.openBatches + row.openBatches,
      completedBatches: acc.completedBatches + row.completedBatches,
    }),
    {
      issuedTodas: 0,
      wipTodas: 0,
      finishedTodas: 0,
      varianceTodas: 0,
      openBatches: 0,
      completedBatches: 0,
    },
  );
  factory.varianceTodas =
    factory.finishedTodas + factory.wipTodas - factory.issuedTodas;

  const daily = await prisma.productionBatch.findMany({
    where: {
      tenantId,
      OR: [
        { startedAt: { gte: periodStart, lte: periodEnd } },
        { completedAt: { gte: periodStart, lte: periodEnd } },
      ],
    },
    include: {
      judaiya: { select: { id: true, name: true } },
    },
    orderBy: { startedAt: "desc" },
    take: 200,
  });

  return {
    range: { from, to },
    factory,
    judaiya: judaiya.sort((a, b) => a.workerName.localeCompare(b.workerName)),
    batches: daily.map((batch) => ({
      id: batch.id,
      number: batch.number,
      status: batch.status,
      judaiya: batch.judaiya,
      issuedTodas: batch.issuedTodas,
      finishedTodas: batch.finishedTodas,
      startedAt: batch.startedAt,
      completedAt: batch.completedAt,
    })),
  };
}

export async function createSettlement(
  tenantId: string,
  userId: string,
  input: SettlementInput,
) {
  const reconciliation = await getReconciliation(
    tenantId,
    input.periodStart,
    input.periodEnd,
  );
  const row = reconciliation.judaiya.find(
    (entry) => entry.workerId === input.workerId,
  );
  if (!row) {
    throw new HttpError(
      400,
      "NO_ACTIVITY",
      "No production activity for this Judaiya in the selected period",
    );
  }

  await getWorker(tenantId, input.workerId);

  const settlement = await prisma.productionSettlement.create({
    data: {
      tenantId,
      workerId: input.workerId,
      periodStart: parseDayStart(input.periodStart),
      periodEnd: parseDayEnd(input.periodEnd),
      issuedTodas: row.issuedTodas,
      wipTodas: row.wipTodas,
      finishedTodas: row.finishedTodas,
      varianceTodas: row.varianceTodas,
      decision: input.decision,
      cutPercent: input.cutPercent ?? null,
      amount: input.amount ?? null,
      note: input.note || null,
      createdById: userId,
    },
    include: {
      worker: { select: { id: true, name: true } },
      createdBy: { select: { id: true, name: true } },
    },
  });

  await postSettlementAdjustment(tenantId, userId, {
    workerId: input.workerId,
    decision: input.decision,
    amount: input.amount ?? null,
    settlementId: settlement.id,
    note: input.note || null,
  });

  return settlement;
}

export async function listSettlements(tenantId: string) {
  return prisma.productionSettlement.findMany({
    where: { tenantId },
    include: {
      worker: { select: { id: true, name: true } },
      createdBy: { select: { id: true, name: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 50,
  });
}
