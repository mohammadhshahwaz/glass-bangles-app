import { z } from "zod";

const optionalId = z
  .union([z.string().min(1), z.literal("")])
  .optional()
  .transform((value) => (value ? value : null));

const optionalType = z
  .union([z.enum(["PLAIN", "DECORATED"]), z.literal("")])
  .optional()
  .transform((value) => (value ? value : null));

const noteSchema = z
  .union([z.string().trim().max(500), z.literal("")])
  .optional();

export const wageRateSchema = z.object({
  workerId: z.string().min(1, "Worker is required"),
  productType: optionalType,
  categoryId: optionalId,
  designId: optionalId,
  sizeId: optionalId,
  colorId: optionalId,
  productId: optionalId,
  stageId: optionalId,
  ratePerToda: z.coerce.number().min(0, "Rate must be zero or more"),
  effectiveFrom: z.string().min(1, "Effective from date is required"),
  effectiveTo: z
    .union([z.string(), z.literal("")])
    .optional()
    .transform((value) => (value ? value : null)),
  note: noteSchema,
});

export const updateWageRateSchema = z
  .object({
    ratePerToda: z.coerce.number().min(0).optional(),
    effectiveFrom: z.string().min(1).optional(),
    effectiveTo: z
      .union([z.string(), z.literal("")])
      .optional()
      .transform((value) => (value === undefined ? undefined : value || null)),
    isActive: z.boolean().optional(),
    note: noteSchema,
  })
  .refine((value) => Object.keys(value).length > 0, "No changes provided");

export const previewRateSchema = z.object({
  workerId: z.string().min(1, "Worker is required"),
  designId: z.string().min(1, "Design is required"),
  sizeId: z.string().min(1, "Size is required"),
  colorId: z.string().min(1, "Color is required"),
  productType: z.enum(["PLAIN", "DECORATED"]).default("PLAIN"),
  stageId: z.string().min(1, "Stage is required"),
  date: z.string().optional(),
});

export const payoutSchema = z.object({
  workerId: z.string().min(1, "Worker is required"),
  kind: z.enum(["PAY", "ADVANCE"]).default("PAY"),
  method: z.enum(["CASH", "UPI", "BANK"]).default("CASH"),
  amount: z.coerce.number().positive("Amount must be more than zero"),
  recoverAdvance: z.boolean().optional().default(false),
  occurredAt: z.string().optional(),
  note: noteSchema,
});

export type WageRateInput = z.infer<typeof wageRateSchema>;
export type UpdateWageRateInput = z.infer<typeof updateWageRateSchema>;
export type PreviewRateInput = z.infer<typeof previewRateSchema>;
export type PayoutInput = z.infer<typeof payoutSchema>;
