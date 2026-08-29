import {
  SettlementDecision,
  TransactionStatus,
  WageLedgerType,
  WagePayoutKind,
} from "../../generated/prisma/enums.js";
import { HttpError } from "../../lib/http-error.js";
import { prisma } from "../../lib/prisma.js";
import {
  ensureProduct,
  getWorker,
  makeNumber,
  productInclude,
  type TransactionClient,
} from "../inventory/stock-ledger.js";
import {
  moneyAmount,
  pickWageRate,
  toNumber,
  type ProductIdentity,
} from "./rate-resolver.js";
import type {
  PayoutInput,
  PreviewRateInput,
  UpdateWageRateInput,
  WageRateInput,
} from "./wages.schemas.js";

const rateInclude = {
  worker: { select: { id: true, name: true } },
  category: { select: { id: true, name: true } },
  design: { select: { id: true, name: true } },
  size: { select: { id: true, name: true } },
  color: { select: { id: true, name: true } },
  product: { include: productInclude },
  stage: { select: { id: true, name: true } },
} as const;

const ledgerInclude = {
  worker: { select: { id: true, name: true } },
  product: { include: productInclude },
  stage: { select: { id: true, name: true } },
  createdBy: { select: { id: true, name: true } },
  stockTransaction: { select: { id: true, number: true } },
  wagePayout: { select: { id: true, number: true } },
} as const;

const payoutInclude = {
  worker: { select: { id: true, name: true } },
  createdBy: { select: { id: true, name: true } },
  ledgerEntries: {
    select: { id: true, number: true, type: true, amount: true, status: true },
  },
} as const;

export async function listWageOverview(tenantId: string) {
  const [workers, entries] = await Promise.all([
    prisma.worker.findMany({
      where: { tenantId, isActive: true },
      select: { id: true, name: true, phone: true },
      orderBy: { name: "asc" },
    }),
    prisma.wageLedgerEntry.findMany({
      where: { tenantId, status: TransactionStatus.POSTED },
      select: {
        workerId: true,
        type: true,
        amount: true,
        todas: true,
      },
    }),
  ]);

  return workers.map((worker) => ({
    ...worker,
    ...summarizeEntries(
      entries.filter((entry) => entry.workerId === worker.id),
    ),
  }));
}

export async function getWorkerKhata(
  tenantId: string,
  workerId: string,
  from?: string,
  to?: string,
) {
  const worker = await prisma.worker.findFirst({
    where: { id: workerId, tenantId },
    select: { id: true, name: true, phone: true, address: true, isActive: true },
  });
  if (!worker) {
    throw new HttpError(404, "WORKER_NOT_FOUND", "Worker was not found");
  }

  const range = parseOptionalRange(from, to);

  const [rates, ledger, payouts, allPosted] = await Promise.all([
    prisma.wageRate.findMany({
      where: { tenantId, workerId },
      include: rateInclude,
      orderBy: [{ isActive: "desc" }, { effectiveFrom: "desc" }],
    }),
    prisma.wageLedgerEntry.findMany({
      where: {
        tenantId,
        workerId,
        ...(range
          ? { occurredAt: { gte: range.from, lte: range.to } }
          : {}),
      },
      include: ledgerInclude,
      orderBy: [{ occurredAt: "desc" }, { createdAt: "desc" }],
      take: 200,
    }),
    prisma.wagePayout.findMany({
      where: { tenantId, workerId },
      include: payoutInclude,
      orderBy: { occurredAt: "desc" },
      take: 50,
    }),
    prisma.wageLedgerEntry.findMany({
      where: { tenantId, workerId, status: TransactionStatus.POSTED },
      select: { type: true, amount: true, todas: true },
    }),
  ]);

  return {
    worker,
    summary: summarizeEntries(allPosted),
    rates: rates.map(serializeRate),
    ledger: ledger.map(serializeLedger),
    payouts: payouts.map(serializePayout),
  };
}

export async function listWageRates(tenantId: string, workerId?: string) {
  const rates = await prisma.wageRate.findMany({
    where: { tenantId, ...(workerId ? { workerId } : {}) },
    include: rateInclude,
    orderBy: [{ worker: { name: "asc" } }, { effectiveFrom: "desc" }],
  });
  return rates.map(serializeRate);
}

export async function createWageRate(tenantId: string, input: WageRateInput) {
  await getWorker(tenantId, input.workerId);
  await assertRateDimensions(tenantId, input);
  const effectiveFrom = parseDayStart(input.effectiveFrom);
  const effectiveTo = input.effectiveTo
    ? parseDayEnd(input.effectiveTo)
    : null;

  return prisma.$transaction(async (tx) => {
    await closeOverlappingRates(tx, tenantId, input, effectiveFrom);
    const rate = await tx.wageRate.create({
      data: {
        tenantId,
        workerId: input.workerId,
        productType: input.productType,
        categoryId: input.categoryId,
        designId: input.designId,
        sizeId: input.sizeId,
        colorId: input.colorId,
        productId: input.productId,
        stageId: input.stageId,
        ratePerToda: money(input.ratePerToda),
        effectiveFrom,
        effectiveTo,
        note: input.note || null,
      },
      include: rateInclude,
    });
    return serializeRate(rate);
  });
}

export async function updateWageRate(
  tenantId: string,
  rateId: string,
  input: UpdateWageRateInput,
) {
  const existing = await prisma.wageRate.findFirst({
    where: { id: rateId, tenantId },
  });
  if (!existing) {
    throw new HttpError(404, "RATE_NOT_FOUND", "Wage rate was not found");
  }

  const rate = await prisma.wageRate.update({
    where: { id: rateId },
    data: {
      ...(input.ratePerToda !== undefined
        ? { ratePerToda: money(input.ratePerToda) }
        : {}),
      ...(input.effectiveFrom
        ? { effectiveFrom: parseDayStart(input.effectiveFrom) }
        : {}),
      ...(input.effectiveTo !== undefined
        ? {
            effectiveTo: input.effectiveTo
              ? parseDayEnd(input.effectiveTo)
              : null,
          }
        : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      ...(input.note !== undefined ? { note: input.note || null } : {}),
    },
    include: rateInclude,
  });
  return serializeRate(rate);
}

export async function deactivateWageRate(tenantId: string, rateId: string) {
  const existing = await prisma.wageRate.findFirst({
    where: { id: rateId, tenantId },
    select: { id: true },
  });
  if (!existing) {
    throw new HttpError(404, "RATE_NOT_FOUND", "Wage rate was not found");
  }

  const rate = await prisma.wageRate.update({
    where: { id: rateId },
    data: { isActive: false, effectiveTo: new Date() },
    include: rateInclude,
  });
  return serializeRate(rate);
}

export async function previewWageRate(
  tenantId: string,
  input: PreviewRateInput,
) {
  const worker = await getWorker(tenantId, input.workerId);
  const productId = await ensureProduct(tenantId, input);
  const product = await prisma.product.findFirstOrThrow({
    where: { id: productId, tenantId },
    include: productInclude,
  });
  const occurredAt = input.date ? parseDayStart(input.date) : new Date();
  const resolved = await resolveOpenRate(prisma, {
    tenantId,
    workerId: worker.id,
    workerName: worker.name,
    product,
    stageId: input.stageId,
    occurredAt,
  });
  return {
    worker,
    product,
    ratePerToda: resolved.ratePerToda,
    rateId: resolved.id,
  };
}

export async function postEarnedWage(
  tx: TransactionClient,
  input: {
    tenantId: string;
    userId: string;
    workerId: string;
    workerName: string;
    productId: string;
    stageId: string;
    todas: number;
    gandaPerToda: number;
    stockTransactionId: string;
    productionBatchEventId?: string | undefined;
    note?: string | null | undefined;
  },
) {
  if (input.todas <= 0) return null;

  const product = await tx.product.findFirst({
    where: { id: input.productId, tenantId: input.tenantId },
    include: productInclude,
  });
  if (!product) {
    throw new HttpError(400, "INVALID_PRODUCT", "Product was not found");
  }

  const resolved = await resolveOpenRate(tx, {
    tenantId: input.tenantId,
    workerId: input.workerId,
    workerName: input.workerName,
    product,
    stageId: input.stageId,
    occurredAt: new Date(),
  });

  const amount = moneyAmount(input.todas, resolved.ratePerToda);
  return tx.wageLedgerEntry.create({
    data: {
      tenantId: input.tenantId,
      number: makeNumber("WG"),
      workerId: input.workerId,
      type: WageLedgerType.EARNED,
      status: TransactionStatus.POSTED,
      occurredAt: new Date(),
      amount: money(amount),
      todas: input.todas.toFixed(4),
      gandaPerToda: input.gandaPerToda,
      ratePerToda: money(resolved.ratePerToda),
      productType: product.type,
      productId: product.id,
      stageId: input.stageId,
      stockTransactionId: input.stockTransactionId,
      productionBatchEventId: input.productionBatchEventId ?? null,
      note: input.note ?? null,
      createdById: input.userId,
      postedAt: new Date(),
    },
  });
}

export async function reverseWagesForStockTransaction(
  tx: TransactionClient,
  input: {
    tenantId: string;
    userId: string;
    originalTransactionId: string;
    reversalTransactionId: string;
  },
) {
  const originals = await tx.wageLedgerEntry.findMany({
    where: {
      tenantId: input.tenantId,
      stockTransactionId: input.originalTransactionId,
      status: TransactionStatus.POSTED,
      type: { not: WageLedgerType.REVERSAL },
    },
  });

  for (const original of originals) {
    await reverseLedgerEntry(tx, {
      tenantId: input.tenantId,
      userId: input.userId,
      original,
      stockTransactionId: input.reversalTransactionId,
      note: `Reversal of ${original.number}`,
    });
  }
}

export async function postSettlementAdjustment(
  tenantId: string,
  userId: string,
  input: {
    workerId: string;
    decision: SettlementDecision;
    amount: number | null | undefined;
    settlementId: string;
    note: string | null;
  },
) {
  if (
    input.decision !== SettlementDecision.CUT &&
    input.decision !== SettlementDecision.BONUS
  ) {
    return null;
  }
  if (!input.amount || input.amount <= 0) {
    return null;
  }

  const signed =
    input.decision === SettlementDecision.CUT ? -input.amount : input.amount;

  return prisma.wageLedgerEntry.create({
    data: {
      tenantId,
      number: makeNumber("WG"),
      workerId: input.workerId,
      type: WageLedgerType.ADJUSTMENT,
      status: TransactionStatus.POSTED,
      occurredAt: new Date(),
      amount: money(signed),
      productionSettlementId: input.settlementId,
      note:
        input.note ||
        (input.decision === SettlementDecision.CUT
          ? "Settlement cut"
          : "Settlement bonus"),
      createdById: userId,
      postedAt: new Date(),
    },
  });
}

export async function createPayout(
  tenantId: string,
  userId: string,
  input: PayoutInput,
) {
  const worker = await getWorker(tenantId, input.workerId);
  const occurredAt = input.occurredAt
    ? parseDayStart(input.occurredAt)
    : new Date();
  const cash = roundMoney(input.amount);

  return prisma.$transaction(async (tx) => {
    const posted = await tx.wageLedgerEntry.findMany({
      where: {
        tenantId,
        workerId: worker.id,
        status: TransactionStatus.POSTED,
      },
      select: { type: true, amount: true, todas: true },
    });
    const summary = summarizeEntries(posted);

    const payout = await tx.wagePayout.create({
      data: {
        tenantId,
        number: makeNumber("WP"),
        workerId: worker.id,
        kind: input.kind,
        method: input.method,
        amount: money(cash),
        recoverAdvance: input.recoverAdvance ?? false,
        occurredAt,
        note: input.note || null,
        createdById: userId,
      },
    });

    if (input.kind === WagePayoutKind.ADVANCE) {
      await createLedgerLine(tx, {
        tenantId,
        userId,
        workerId: worker.id,
        type: WageLedgerType.ADVANCE,
        amount: -cash,
        occurredAt,
        wagePayoutId: payout.id,
        note: input.note || "Peshgi",
      });
    } else {
      let remainingPending = Math.max(0, summary.earnedPending);
      let openAdvance = Math.max(0, summary.openAdvance);
      let remainingCash = cash;

      if (input.recoverAdvance && openAdvance > 0 && remainingPending > 0) {
        const recovery = Math.min(openAdvance, remainingPending);
        await createLedgerLine(tx, {
          tenantId,
          userId,
          workerId: worker.id,
          type: WageLedgerType.ADVANCE_RECOVERY,
          amount: recovery,
          occurredAt,
          wagePayoutId: payout.id,
          note: "Peshgi recovered against wages",
        });
        await createLedgerLine(tx, {
          tenantId,
          userId,
          workerId: worker.id,
          type: WageLedgerType.PAID,
          amount: -recovery,
          occurredAt,
          wagePayoutId: payout.id,
          note: "Wages settled by peshgi recovery",
        });
        remainingPending -= recovery;
        openAdvance -= recovery;
      }

      const paidWages = Math.min(remainingPending, remainingCash);
      const overpay = roundMoney(remainingCash - paidWages);

      if (paidWages > 0) {
        await createLedgerLine(tx, {
          tenantId,
          userId,
          workerId: worker.id,
          type: WageLedgerType.PAID,
          amount: -paidWages,
          occurredAt,
          wagePayoutId: payout.id,
          note: input.note || "Wage payment",
        });
      }

      if (overpay > 0) {
        await createLedgerLine(tx, {
          tenantId,
          userId,
          workerId: worker.id,
          type: WageLedgerType.ADVANCE,
          amount: -overpay,
          occurredAt,
          wagePayoutId: payout.id,
          note: "Extra cash recorded as peshgi",
        });
      }
    }

    return tx.wagePayout.findFirstOrThrow({
      where: { id: payout.id },
      include: payoutInclude,
    });
  }).then(serializePayout);
}

export async function reversePayout(
  tenantId: string,
  userId: string,
  payoutId: string,
) {
  const payout = await prisma.wagePayout.findFirst({
    where: { id: payoutId, tenantId },
    include: { ledgerEntries: true },
  });
  if (!payout) {
    throw new HttpError(404, "PAYOUT_NOT_FOUND", "Payout was not found");
  }
  if (payout.reversedAt) {
    throw new HttpError(400, "ALREADY_REVERSED", "Payout is already reversed");
  }

  await prisma.$transaction(async (tx) => {
    for (const original of payout.ledgerEntries) {
      if (original.status !== TransactionStatus.POSTED) continue;
      await reverseLedgerEntry(tx, {
        tenantId,
        userId,
        original,
        note: `Reversal of payout ${payout.number}`,
      });
    }
    await tx.wagePayout.update({
      where: { id: payout.id },
      data: { reversedAt: new Date() },
    });
  });

  return prisma.wagePayout.findFirstOrThrow({
    where: { id: payout.id },
    include: payoutInclude,
  }).then(serializePayout);
}

export async function getWageReport(
  tenantId: string,
  range: { from: Date; toExclusive: Date },
) {
  const [workers, entries] = await Promise.all([
    prisma.worker.findMany({
      where: { tenantId },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
    prisma.wageLedgerEntry.findMany({
      where: {
        tenantId,
        status: TransactionStatus.POSTED,
        occurredAt: { gte: range.from, lt: range.toExclusive },
      },
      select: {
        workerId: true,
        type: true,
        amount: true,
        todas: true,
      },
    }),
  ]);

  const rows = workers
    .map((worker) => ({
      workerId: worker.id,
      workerName: worker.name,
      ...summarizeEntries(
        entries.filter((entry) => entry.workerId === worker.id),
      ),
    }))
    .filter(
      (row) =>
        row.earned !== 0 ||
        row.paid !== 0 ||
        row.advance !== 0 ||
        row.adjustment !== 0 ||
        row.todas !== 0,
    );

  const totals = rows.reduce(
    (acc, row) => ({
      todas: acc.todas + row.todas,
      earned: roundMoney(acc.earned + row.earned),
      paid: roundMoney(acc.paid + row.paid),
      advance: roundMoney(acc.advance + row.advance),
      recovery: roundMoney(acc.recovery + row.recovery),
      adjustment: roundMoney(acc.adjustment + row.adjustment),
      netPosition: roundMoney(acc.netPosition + row.netPosition),
      earnedPending: roundMoney(acc.earnedPending + row.earnedPending),
      openAdvance: roundMoney(acc.openAdvance + row.openAdvance),
    }),
    emptySummary(),
  );

  return { workers: rows, totals };
}

async function resolveOpenRate(
  db: TransactionClient | typeof prisma,
  input: {
    tenantId: string;
    workerId: string;
    workerName: string;
    product: ProductIdentity & {
      design?: { name: string };
      size?: { name: string };
      color?: { name: string };
    };
    stageId: string;
    occurredAt: Date;
  },
) {
  const rates = await db.wageRate.findMany({
    where: {
      tenantId: input.tenantId,
      workerId: input.workerId,
      isActive: true,
      effectiveFrom: { lte: input.occurredAt },
      OR: [{ effectiveTo: null }, { effectiveTo: { gte: input.occurredAt } }],
    },
  });

  const picked = pickWageRate(rates, input.product, input.stageId);
  if (!picked) {
    const sku = [
      input.product.design?.name,
      input.product.size?.name,
      input.product.color?.name,
      input.product.type,
    ]
      .filter(Boolean)
      .join(" · ");
    throw new HttpError(
      400,
      "WAGE_RATE_MISSING",
      `No wage rate is set for ${input.workerName} on ${sku || "this item"}. Add a rate in Workers / Khata first.`,
    );
  }

  return { id: picked.id, ratePerToda: toNumber(picked.ratePerToda) };
}

async function closeOverlappingRates(
  tx: TransactionClient,
  tenantId: string,
  input: WageRateInput,
  effectiveFrom: Date,
) {
  const overlapping = await tx.wageRate.findMany({
    where: {
      tenantId,
      workerId: input.workerId,
      isActive: true,
      productType: input.productType,
      categoryId: input.categoryId,
      designId: input.designId,
      sizeId: input.sizeId,
      colorId: input.colorId,
      productId: input.productId,
      stageId: input.stageId,
      OR: [{ effectiveTo: null }, { effectiveTo: { gte: effectiveFrom } }],
    },
  });

  for (const rate of overlapping) {
    const closeAt = new Date(effectiveFrom.getTime() - 1);
    await tx.wageRate.update({
      where: { id: rate.id },
      data: { effectiveTo: closeAt },
    });
  }
}

async function assertRateDimensions(
  tenantId: string,
  input: WageRateInput,
) {
  const checks = [
    input.categoryId
      ? prisma.category.findFirst({
          where: { id: input.categoryId, tenantId },
          select: { id: true },
        })
      : Promise.resolve({ id: true }),
    input.designId
      ? prisma.design.findFirst({
          where: { id: input.designId, tenantId },
          select: { id: true },
        })
      : Promise.resolve({ id: true }),
    input.sizeId
      ? prisma.size.findFirst({
          where: { id: input.sizeId, tenantId },
          select: { id: true },
        })
      : Promise.resolve({ id: true }),
    input.colorId
      ? prisma.color.findFirst({
          where: { id: input.colorId, tenantId },
          select: { id: true },
        })
      : Promise.resolve({ id: true }),
    input.productId
      ? prisma.product.findFirst({
          where: { id: input.productId, tenantId },
          select: { id: true },
        })
      : Promise.resolve({ id: true }),
    input.stageId
      ? prisma.productionStage.findFirst({
          where: { id: input.stageId, tenantId },
          select: { id: true },
        })
      : Promise.resolve({ id: true }),
  ];

  const results = await Promise.all(checks);
  if (results.some((item) => !item)) {
    throw new HttpError(
      400,
      "INVALID_RATE_DIMENSION",
      "One of the selected rate filters was not found",
    );
  }
}

async function createLedgerLine(
  tx: TransactionClient,
  input: {
    tenantId: string;
    userId: string;
    workerId: string;
    type: WageLedgerType;
    amount: number;
    occurredAt: Date;
    wagePayoutId?: string;
    note?: string | null;
  },
) {
  return tx.wageLedgerEntry.create({
    data: {
      tenantId: input.tenantId,
      number: makeNumber("WG"),
      workerId: input.workerId,
      type: input.type,
      status: TransactionStatus.POSTED,
      occurredAt: input.occurredAt,
      amount: money(input.amount),
      wagePayoutId: input.wagePayoutId ?? null,
      note: input.note ?? null,
      createdById: input.userId,
      postedAt: new Date(),
    },
  });
}

async function reverseLedgerEntry(
  tx: TransactionClient,
  input: {
    tenantId: string;
    userId: string;
    original: {
      id: string;
      number: string;
      workerId: string;
      amount: { toString(): string } | number | string;
      productType?: ProductIdentity["type"] | null;
      productId?: string | null;
      stageId?: string | null;
    };
    stockTransactionId?: string;
    note: string;
  },
) {
  const opposite = -toNumber(input.original.amount);
  await tx.wageLedgerEntry.create({
    data: {
      tenantId: input.tenantId,
      number: makeNumber("WG"),
      workerId: input.original.workerId,
      type: WageLedgerType.REVERSAL,
      status: TransactionStatus.POSTED,
      occurredAt: new Date(),
      amount: money(opposite),
      productType: input.original.productType ?? null,
      productId: input.original.productId ?? null,
      stageId: input.original.stageId ?? null,
      stockTransactionId: input.stockTransactionId ?? null,
      reversalOfId: input.original.id,
      note: input.note,
      createdById: input.userId,
      postedAt: new Date(),
    },
  });
  await tx.wageLedgerEntry.update({
    where: { id: input.original.id },
    data: {
      status: TransactionStatus.REVERSED,
      reversedAt: new Date(),
    },
  });
}

function summarizeEntries(
  entries: Array<{
    type: WageLedgerType | string;
    amount: { toString(): string } | number | string;
    todas?: { toString(): string } | number | string | null;
  }>,
) {
  const summary = emptySummary();
  for (const entry of entries) {
    if (entry.type === WageLedgerType.REVERSAL) continue;
    const amount = toNumber(entry.amount);
    if (entry.type === WageLedgerType.EARNED) {
      summary.earned = roundMoney(summary.earned + amount);
      summary.todas += toNumber(entry.todas ?? 0);
    } else if (entry.type === WageLedgerType.PAID) {
      summary.paid = roundMoney(summary.paid + Math.abs(amount));
    } else if (entry.type === WageLedgerType.ADVANCE) {
      summary.advance = roundMoney(summary.advance + Math.abs(amount));
    } else if (entry.type === WageLedgerType.ADVANCE_RECOVERY) {
      summary.recovery = roundMoney(summary.recovery + amount);
    } else if (entry.type === WageLedgerType.ADJUSTMENT) {
      summary.adjustment = roundMoney(summary.adjustment + amount);
    }
  }
  summary.todas = roundMoney(summary.todas);
  summary.openAdvance = roundMoney(Math.max(0, summary.advance - summary.recovery));
  summary.earnedPending = roundMoney(
    summary.earned + summary.adjustment - summary.paid,
  );
  summary.netPosition = roundMoney(
    summary.earned + summary.adjustment - summary.paid - summary.openAdvance,
  );
  return summary;
}

function emptySummary() {
  return {
    todas: 0,
    earned: 0,
    paid: 0,
    advance: 0,
    recovery: 0,
    adjustment: 0,
    openAdvance: 0,
    earnedPending: 0,
    netPosition: 0,
  };
}

function serializeRate(rate: {
  id: string;
  workerId: string;
  productType: "PLAIN" | "DECORATED" | null;
  categoryId: string | null;
  designId: string | null;
  sizeId: string | null;
  colorId: string | null;
  productId: string | null;
  stageId: string | null;
  ratePerToda: { toString(): string } | number | string;
  effectiveFrom: Date;
  effectiveTo: Date | null;
  isActive: boolean;
  note: string | null;
  worker: { id: string; name: string };
  category: { id: string; name: string } | null;
  design: { id: string; name: string } | null;
  size: { id: string; name: string } | null;
  color: { id: string; name: string } | null;
  product: unknown;
  stage: { id: string; name: string } | null;
}) {
  return {
    ...rate,
    ratePerToda: toNumber(rate.ratePerToda),
    effectiveFrom: rate.effectiveFrom.toISOString(),
    effectiveTo: rate.effectiveTo?.toISOString() ?? null,
  };
}

function serializeLedger(entry: {
  id: string;
  number: string;
  type: string;
  status: string;
  occurredAt: Date;
  amount: { toString(): string } | number | string;
  todas: { toString(): string } | number | string | null;
  gandaPerToda: number | null;
  ratePerToda: { toString(): string } | number | string | null;
  productType: string | null;
  note: string | null;
  createdAt: Date;
  reversedAt: Date | null;
  worker: { id: string; name: string };
  product: unknown;
  stage: { id: string; name: string } | null;
  createdBy: { id: string; name: string };
  stockTransaction: { id: string; number: string } | null;
  wagePayout: { id: string; number: string } | null;
}) {
  return {
    ...entry,
    amount: toNumber(entry.amount),
    todas: entry.todas == null ? null : toNumber(entry.todas),
    ratePerToda: entry.ratePerToda == null ? null : toNumber(entry.ratePerToda),
    occurredAt: entry.occurredAt.toISOString(),
    createdAt: entry.createdAt.toISOString(),
    reversedAt: entry.reversedAt?.toISOString() ?? null,
  };
}

function serializePayout(payout: {
  id: string;
  number: string;
  kind: string;
  method: string;
  amount: { toString(): string } | number | string;
  recoverAdvance: boolean;
  occurredAt: Date;
  note: string | null;
  reversedAt: Date | null;
  createdAt: Date;
  worker: { id: string; name: string };
  createdBy: { id: string; name: string };
  ledgerEntries: unknown;
}) {
  return {
    ...payout,
    amount: toNumber(payout.amount),
    occurredAt: payout.occurredAt.toISOString(),
    createdAt: payout.createdAt.toISOString(),
    reversedAt: payout.reversedAt?.toISOString() ?? null,
  };
}

function parseDayStart(value: string) {
  const date = new Date(`${value}T00:00:00+05:30`);
  if (Number.isNaN(date.getTime())) {
    throw new HttpError(400, "INVALID_DATE", "Invalid date");
  }
  return date;
}

function parseDayEnd(value: string) {
  const date = new Date(`${value}T23:59:59.999+05:30`);
  if (Number.isNaN(date.getTime())) {
    throw new HttpError(400, "INVALID_DATE", "Invalid date");
  }
  return date;
}

function parseOptionalRange(from?: string, to?: string) {
  if (!from && !to) return null;
  if (!from || !to) {
    throw new HttpError(
      400,
      "INVALID_DATE_RANGE",
      "Both from and to dates are required",
    );
  }
  return { from: parseDayStart(from), to: parseDayEnd(to) };
}

function money(value: number) {
  return roundMoney(value).toFixed(2);
}

function roundMoney(value: number) {
  return Math.round(value * 100) / 100;
}
