import { z } from "zod";

export const quantitySchema = z.object({
  toda: z.coerce.number().int().min(0).default(0),
  ganda: z.coerce.number().int().min(0).default(0),
  pieces: z.coerce.number().int().min(0).default(0),
  gandaPerToda: z.coerce.number().int().positive().default(72),
});

const productSelectionSchema = z.object({
  designId: z.string().min(1, "Design is required"),
  sizeId: z.string().min(1, "Size is required"),
  colorId: z.string().min(1, "Color is required"),
  productType: z.enum(["PLAIN", "DECORATED"]).default("PLAIN"),
});

const noteSchema = z
  .union([z.string().trim().max(500), z.literal("")])
  .optional();

export const openingSchema = productSelectionSchema.extend({
  quantity: quantitySchema,
  destination: z.enum(["FACTORY", "FINISHED"]).default("FACTORY"),
  note: noteSchema,
});

export const issueSchema = productSelectionSchema.extend({
  workerId: z.string().min(1, "Worker is required"),
  stageId: z.string().min(1, "Stage is required"),
  quantity: quantitySchema,
  note: noteSchema,
});

export const receiveSchema = productSelectionSchema.extend({
  workerId: z.string().min(1, "Worker is required"),
  stageId: z.string().min(1, "Stage is required"),
  good: quantitySchema,
  reject: quantitySchema,
  note: noteSchema,
});

const conversionProductSchema = z.object({
  designId: z.string().min(1, "Design is required"),
  sizeId: z.string().min(1, "Size is required"),
  colorId: z.string().min(1, "Color is required"),
});

export const conversionSchema = z.object({
  inputProduct: conversionProductSchema,
  outputProduct: conversionProductSchema,
  inputQuantity: quantitySchema,
  outputQuantity: quantitySchema,
  note: noteSchema,
});

export type QuantityInput = z.infer<typeof quantitySchema>;
export type OpeningInput = z.infer<typeof openingSchema>;
export type IssueInput = z.infer<typeof issueSchema>;
export type ReceiveInput = z.infer<typeof receiveSchema>;
export type ConversionInput = z.infer<typeof conversionSchema>;
