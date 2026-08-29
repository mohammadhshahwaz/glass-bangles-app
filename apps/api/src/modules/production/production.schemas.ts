import { z } from "zod";

const noteSchema = z
  .union([z.string().trim().max(500), z.literal("")])
  .optional();

const productSelectionSchema = z.object({
  designId: z.string().min(1, "Design is required"),
  sizeId: z.string().min(1, "Size is required"),
  colorId: z.string().min(1, "Color is required"),
  productType: z.enum(["PLAIN", "DECORATED"]).default("PLAIN"),
});

export const startBatchSchema = productSelectionSchema.extend({
  judaiyaId: z.string().min(1, "Judaiya is required"),
  todas: z.coerce.number().int().positive("Todas must be more than zero"),
  note: noteSchema,
});

export const handoffBatchSchema = z.object({
  workerId: z.string().min(1, "Next worker is required"),
  note: noteSchema,
});

export const finishBatchSchema = z.object({
  finishedTodas: z.coerce
    .number()
    .int()
    .positive("Finished todas must be more than zero"),
  note: noteSchema,
});

export const settlementSchema = z.object({
  workerId: z.string().min(1, "Judaiya is required"),
  periodStart: z.string().min(1, "Period start is required"),
  periodEnd: z.string().min(1, "Period end is required"),
  decision: z.enum(["NONE", "CUT", "FORGIVE", "BONUS"]).default("NONE"),
  cutPercent: z.coerce.number().min(0).max(100).optional(),
  amount: z.coerce.number().min(0).optional(),
  note: noteSchema,
});

export type StartBatchInput = z.infer<typeof startBatchSchema>;
export type HandoffBatchInput = z.infer<typeof handoffBatchSchema>;
export type FinishBatchInput = z.infer<typeof finishBatchSchema>;
export type SettlementInput = z.infer<typeof settlementSchema>;
