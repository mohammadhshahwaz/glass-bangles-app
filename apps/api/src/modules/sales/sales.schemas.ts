import { z } from "zod";

import { quantitySchema } from "../inventory/inventory.schemas.js";

const noteSchema = z
  .union([z.string().trim().max(500), z.literal("")])
  .optional();

const productSelectionSchema = z.object({
  designId: z.string().min(1, "Design is required"),
  sizeId: z.string().min(1, "Size is required"),
  colorId: z.string().min(1, "Color is required"),
  productType: z.enum(["PLAIN", "DECORATED"]).default("PLAIN"),
});

export const createSaleSchema = z.object({
  customerId: z.string().min(1, "Customer is required"),
  note: noteSchema,
  lines: z
    .array(
      productSelectionSchema.extend({
        quantity: quantitySchema,
        /** Rate in ₹ per stock toda (tenant gandaPerToda). */
        ratePerToda: z.coerce.number().min(0, "Rate must be zero or more"),
      }),
    )
    .min(1, "Add at least one sale line"),
});

export type CreateSaleInput = z.infer<typeof createSaleSchema>;
