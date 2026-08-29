import {
  LocationType,
  StockDirection,
  StockTransactionType,
  TransactionStatus,
} from "../../generated/prisma/enums.js";
import { prisma } from "../../lib/prisma.js";
import { getWageReport } from "../wages/wages.service.js";

const productInclude = {
  design: { select: { name: true, code: true } },
  size: { select: { name: true } },
  color: { select: { name: true } },
} as const;

export type ReportRange = {
  from: Date;
  toExclusive: Date;
  fromLabel: string;
  toLabel: string;
};

export async function getReports(tenantId: string, range: ReportRange) {
  const [tenant, balances, transactions, conversionRecords, wageReport] =
    await Promise.all([
    prisma.tenant.findUniqueOrThrow({
      where: { id: tenantId },
      select: { name: true, piecesPerGanda: true, gandaPerToda: true },
    }),
    prisma.stockBalance.findMany({
      where: {
        tenantId,
        quantityPieces: { not: 0 },
        location: {
          type: {
            in: [
              LocationType.WAREHOUSE,
              LocationType.WORKER_WIP,
              LocationType.REJECT,
            ],
          },
        },
      },
      include: {
        product: { include: productInclude },
        location: {
          include: {
            worker: { select: { name: true } },
            stage: { select: { name: true } },
          },
        },
      },
      orderBy: [{ product: { design: { name: "asc" } } }],
    }),
    prisma.stockTransaction.findMany({
      where: {
        tenantId,
        occurredAt: { gte: range.from, lt: range.toExclusive },
        status: { in: [TransactionStatus.POSTED, TransactionStatus.REVERSED] },
      },
      include: {
        createdBy: { select: { name: true } },
        lines: {
          include: {
            product: { include: productInclude },
            location: {
              select: { name: true, type: true },
            },
          },
        },
      },
      orderBy: [{ occurredAt: "desc" }, { createdAt: "desc" }],
    }),
    prisma.stockConversion.findMany({
      where: {
        tenantId,
        createdAt: { gte: range.from, lt: range.toExclusive },
        transaction: { status: TransactionStatus.POSTED },
      },
      include: {
        transaction: { select: { number: true, occurredAt: true } },
        inputProduct: { include: productInclude },
        outputProduct: { include: productInclude },
      },
      orderBy: { createdAt: "desc" },
    }),
    getWageReport(tenantId, range),
  ]);

  const currentStock = balances
    .filter(
      (balance) =>
        balance.location.type === LocationType.WAREHOUSE &&
        balance.quantityPieces > 0,
    )
    .map((balance) => ({
      id: balance.id,
      productType: balance.product.type,
      design: balance.product.design.name,
      designCode: balance.product.design.code,
      size: balance.product.size.name,
      color: balance.product.color.name,
      quantityPieces: balance.quantityPieces,
      quantityGanda: Math.floor(
        balance.quantityPieces / tenant.piecesPerGanda,
      ),
    }));

  const workerPending = balances
    .filter(
      (balance) =>
        balance.location.type === LocationType.WORKER_WIP &&
        balance.quantityPieces > 0,
    )
    .map((balance) => ({
      id: balance.id,
      worker: balance.location.worker?.name ?? "Unknown",
      stage: balance.location.stage?.name ?? "Unknown",
      design: balance.product.design.name,
      designCode: balance.product.design.code,
      size: balance.product.size.name,
      color: balance.product.color.name,
      quantityPieces: balance.quantityPieces,
      quantityGanda: Math.floor(
        balance.quantityPieces / tenant.piecesPerGanda,
      ),
    }));

  const rejectedStock = balances
    .filter(
      (balance) =>
        balance.location.type === LocationType.REJECT &&
        balance.quantityPieces > 0,
    )
    .map((balance) => ({
      id: balance.id,
      design: balance.product.design.name,
      designCode: balance.product.design.code,
      size: balance.product.size.name,
      color: balance.product.color.name,
      quantityPieces: balance.quantityPieces,
      quantityGanda: Math.floor(
        balance.quantityPieces / tenant.piecesPerGanda,
      ),
    }));

  const dailyMap = new Map<
    string,
    { date: string; issuedPieces: number; receivedPieces: number; rejectedPieces: number }
  >();
  const rejectionMovements: Array<{
    id: string;
    date: string;
    transactionNumber: string;
    design: string;
    designCode: string;
    size: string;
    color: string;
    quantityPieces: number;
    workerOrLocation: string;
  }> = [];

  for (const transaction of transactions) {
    if (
      transaction.status !== TransactionStatus.POSTED ||
      transaction.type === StockTransactionType.REVERSAL
    ) {
      continue;
    }

    const date = formatDateKey(transaction.occurredAt);
    const daily = dailyMap.get(date) ?? {
      date,
      issuedPieces: 0,
      receivedPieces: 0,
      rejectedPieces: 0,
    };

    for (const line of transaction.lines) {
      if (
        transaction.type === StockTransactionType.ISSUE_TO_WORKER &&
        line.direction === StockDirection.OUT &&
        line.location.type === LocationType.WAREHOUSE
      ) {
        daily.issuedPieces += line.quantityPieces;
      }

      if (
        transaction.type === StockTransactionType.RECEIVE_FROM_WORKER &&
        line.direction === StockDirection.IN &&
        line.location.type === LocationType.WAREHOUSE
      ) {
        daily.receivedPieces += line.quantityPieces;
      }

      if (
        transaction.type === StockTransactionType.RECEIVE_FROM_WORKER &&
        line.direction === StockDirection.IN &&
        line.location.type === LocationType.REJECT
      ) {
        daily.rejectedPieces += line.quantityPieces;
        rejectionMovements.push({
          id: line.id,
          date,
          transactionNumber: transaction.number,
          design: line.product.design.name,
          designCode: line.product.design.code,
          size: line.product.size.name,
          color: line.product.color.name,
          quantityPieces: line.quantityPieces,
          workerOrLocation: line.location.name,
        });
      }
    }

    dailyMap.set(date, daily);
  }

  const dailyProduction = [...dailyMap.values()].sort((a, b) =>
    b.date.localeCompare(a.date),
  );

  const conversions = conversionRecords.map((conversion) => ({
    id: conversion.id,
    date: formatDateKey(conversion.transaction.occurredAt),
    transactionNumber: conversion.transaction.number,
    inputDesign: conversion.inputProduct.design.name,
    inputDesignCode: conversion.inputProduct.design.code,
    inputSize: conversion.inputProduct.size.name,
    inputColor: conversion.inputProduct.color.name,
    outputDesign: conversion.outputProduct.design.name,
    outputDesignCode: conversion.outputProduct.design.code,
    outputSize: conversion.outputProduct.size.name,
    outputColor: conversion.outputProduct.color.name,
    inputPieces: conversion.inputPieces,
    outputPieces: conversion.outputPieces,
    rejectedPieces: conversion.rejectedPieces,
    yieldPercent:
      conversion.inputPieces > 0
        ? Number(
            ((conversion.outputPieces / conversion.inputPieces) * 100).toFixed(
              2,
            ),
          )
        : 0,
  }));

  const summary = {
    plainStockPieces: sum(
      currentStock
        .filter((row) => row.productType === "PLAIN")
        .map((row) => row.quantityPieces),
    ),
    decoratedStockPieces: sum(
      currentStock
        .filter((row) => row.productType === "DECORATED")
        .map((row) => row.quantityPieces),
    ),
    workerPendingPieces: sum(
      workerPending.map((row) => row.quantityPieces),
    ),
    rejectedStockPieces: sum(
      rejectedStock.map((row) => row.quantityPieces),
    ),
    issuedInRangePieces: sum(
      dailyProduction.map((row) => row.issuedPieces),
    ),
    receivedInRangePieces: sum(
      dailyProduction.map((row) => row.receivedPieces),
    ),
    rejectedInRangePieces: sum(
      dailyProduction.map((row) => row.rejectedPieces),
    ),
    convertedInputPieces: sum(
      conversions.map((row) => row.inputPieces),
    ),
    decoratedOutputPieces: sum(
      conversions.map((row) => row.outputPieces),
    ),
    conversionWastagePieces: sum(
      conversions.map((row) => row.rejectedPieces),
    ),
    wageTodas: wageReport.totals.todas,
    wageEarned: wageReport.totals.earned,
    wagePaid: wageReport.totals.paid,
    wagePending: wageReport.totals.netPosition,
  };

  return {
    businessName: tenant.name,
    piecesPerGanda: tenant.piecesPerGanda,
    gandaPerToda: tenant.gandaPerToda,
    range: { from: range.fromLabel, to: range.toLabel },
    summary,
    currentStock,
    workerPending,
    rejectedStock,
    dailyProduction,
    rejectionMovements,
    conversions,
    workerWages: wageReport.workers,
    wageTotals: wageReport.totals,
    ledger: transactions.map((transaction) => ({
      id: transaction.id,
      number: transaction.number,
      type: transaction.type,
      status: transaction.status,
      occurredAt: transaction.occurredAt.toISOString(),
      createdBy: transaction.createdBy.name,
      note: transaction.note,
      totalPieces: Math.max(
        sum(
          transaction.lines
            .filter((line) => line.direction === StockDirection.IN)
            .map((line) => line.quantityPieces),
        ),
        sum(
          transaction.lines
            .filter((line) => line.direction === StockDirection.OUT)
            .map((line) => line.quantityPieces),
        ),
      ),
    })),
  };
}

export async function createReportsWorkbook(
  tenantId: string,
  range: ReportRange,
) {
  const report = await getReports(tenantId, range);
  const sheets: Array<{ name: string; title: string; rows: CellValue[][] }> = [
    {
      name: "Summary",
      title: `${report.businessName} — Report Summary`,
      rows: [
        ["Metric", "Pieces", "Ganda"],
        summaryRow(
          "Plain warehouse stock",
          report.summary.plainStockPieces,
          report.piecesPerGanda,
        ),
        summaryRow(
          "Decorated warehouse stock",
          report.summary.decoratedStockPieces,
          report.piecesPerGanda,
        ),
        summaryRow(
          "Pending with workers",
          report.summary.workerPendingPieces,
          report.piecesPerGanda,
        ),
        summaryRow(
          "Current rejected stock",
          report.summary.rejectedStockPieces,
          report.piecesPerGanda,
        ),
        summaryRow(
          "Issued in selected range",
          report.summary.issuedInRangePieces,
          report.piecesPerGanda,
        ),
        summaryRow(
          "Received in selected range",
          report.summary.receivedInRangePieces,
          report.piecesPerGanda,
        ),
        summaryRow(
          "Rejected in selected range",
          report.summary.rejectedInRangePieces,
          report.piecesPerGanda,
        ),
        summaryRow(
          "Plain input converted",
          report.summary.convertedInputPieces,
          report.piecesPerGanda,
        ),
        summaryRow(
          "Decorated output created",
          report.summary.decoratedOutputPieces,
          report.piecesPerGanda,
        ),
        summaryRow(
          "Conversion wastage",
          report.summary.conversionWastagePieces,
          report.piecesPerGanda,
        ),
        ["Worker wages earned (₹)", report.summary.wageEarned, ""],
        ["Worker wages paid (₹)", report.summary.wagePaid, ""],
        ["Worker net pending (₹)", report.summary.wagePending, ""],
        ["Worker todas completed", report.summary.wageTodas, ""],
      ],
    },
    {
      name: "Current Stock",
      title: "Current Warehouse Stock",
      rows: [
        ["Type", "Design", "Design Code", "Size", "Color", "Pieces", "Ganda"],
        ...report.currentStock.map((row) => [
          row.productType,
          row.design,
          row.designCode,
          row.size,
          row.color,
          row.quantityPieces,
          row.quantityGanda,
        ]),
      ],
    },
    {
      name: "Worker Pending",
      title: "Worker Pending Stock",
      rows: [
        ["Worker", "Stage", "Design", "Code", "Size", "Color", "Pieces", "Ganda"],
        ...report.workerPending.map((row) => [
          row.worker,
          row.stage,
          row.design,
          row.designCode,
          row.size,
          row.color,
          row.quantityPieces,
          row.quantityGanda,
        ]),
      ],
    },
    {
      name: "Daily Production",
      title: "Daily Production",
      rows: [
        ["Date", "Issued Pieces", "Received Pieces", "Rejected Pieces"],
        ...report.dailyProduction.map((row) => [
          row.date,
          row.issuedPieces,
          row.receivedPieces,
          row.rejectedPieces,
        ]),
      ],
    },
    {
      name: "Rejections",
      title: "Rejection Movements",
      rows: [
        ["Date", "Entry", "Design", "Code", "Size", "Color", "Pieces", "Location"],
        ...report.rejectionMovements.map((row) => [
          row.date,
          row.transactionNumber,
          row.design,
          row.designCode,
          row.size,
          row.color,
          row.quantityPieces,
          row.workerOrLocation,
        ]),
      ],
    },
    {
      name: "Conversions",
      title: "Plain to Decorated Conversions",
      rows: [
        [
          "Date",
          "Entry",
          "Plain Design",
          "Plain Size",
          "Plain Color",
          "Decorated Design",
          "Decorated Size",
          "Decorated Color",
          "Input Pieces",
          "Output Pieces",
          "Wastage Pieces",
          "Yield %",
        ],
        ...report.conversions.map((row) => [
          row.date,
          row.transactionNumber,
          row.inputDesign,
          row.inputSize,
          row.inputColor,
          row.outputDesign,
          row.outputSize,
          row.outputColor,
          row.inputPieces,
          row.outputPieces,
          row.rejectedPieces,
          row.yieldPercent,
        ]),
      ],
    },
    {
      name: "Worker Wages",
      title: "Worker Wages",
      rows: [
        [
          "Worker",
          "Todas",
          "Earned",
          "Paid",
          "Peshgi",
          "Recovery",
          "Adjustment",
          "Net pending",
        ],
        ...report.workerWages.map((row) => [
          row.workerName,
          row.todas,
          row.earned,
          row.paid,
          row.openAdvance,
          row.recovery,
          row.adjustment,
          row.netPosition,
        ]),
      ],
    },
    {
      name: "Ledger",
      title: "Stock Ledger",
      rows: [
        ["Date", "Entry", "Type", "Status", "User", "Pieces", "Note"],
        ...report.ledger.map((row) => [
          row.occurredAt,
          row.number,
          row.type,
          row.status,
          row.createdBy,
          row.totalPieces,
          row.note ?? "",
        ]),
      ],
    },
  ];

  return buildExcelXml(sheets, range);
}

type CellValue = string | number;

function buildExcelXml(
  sheets: Array<{ name: string; title: string; rows: CellValue[][] }>,
  range: ReportRange,
) {
  const worksheetXml = sheets
    .map(({ name, title, rows }) => {
      const dataRows = [
        [title],
        [`Period: ${range.fromLabel} to ${range.toLabel}`],
        [],
        ...rows,
      ];
      return `<Worksheet ss:Name="${escapeXml(name)}"><Table>${dataRows
        .map((row, rowIndex) => {
          const style =
            rowIndex === 0
              ? ' ss:StyleID="Title"'
              : rowIndex === 3
                ? ' ss:StyleID="Header"'
                : "";
          return `<Row${style}>${row.map(toExcelCell).join("")}</Row>`;
        })
        .join("")}</Table><WorksheetOptions xmlns="urn:schemas-microsoft-com:office:excel"><FreezePanes/><FrozenNoSplit/><SplitHorizontal>4</SplitHorizontal><TopRowBottomPane>4</TopRowBottomPane></WorksheetOptions></Worksheet>`;
    })
    .join("");

  return `<?xml version="1.0"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Styles><Style ss:ID="Default" ss:Name="Normal"><Alignment ss:Vertical="Bottom"/><Font ss:FontName="Calibri" ss:Size="11"/></Style><Style ss:ID="Title"><Font ss:Bold="1" ss:Size="16"/></Style><Style ss:ID="Header"><Font ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#8A4B2A" ss:Pattern="Solid"/></Style></Styles>${worksheetXml}</Workbook>`;
}

function toExcelCell(value: CellValue) {
  const type = typeof value === "number" ? "Number" : "String";
  return `<Cell><Data ss:Type="${type}">${escapeXml(String(value))}</Data></Cell>`;
}

function escapeXml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function summaryRow(
  label: string,
  pieces: number,
  piecesPerGanda: number,
): CellValue[] {
  return [label, pieces, Math.floor(pieces / piecesPerGanda)];
}

function formatDateKey(value: Date) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(value);
}

function sum(values: number[]) {
  return values.reduce((total, value) => total + value, 0);
}
