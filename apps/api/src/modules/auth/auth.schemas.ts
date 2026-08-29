import { z } from "zod";

const phoneSchema = z
  .string()
  .trim()
  .regex(/^\+?[0-9]{6,15}$/, "Enter a valid phone number");

const passwordSchema = z
  .string()
  .min(8, "Password must contain at least 8 characters")
  .max(72, "Password must contain at most 72 characters");

export const registerSchema = z.object({
  businessName: z.string().trim().min(2).max(160),
  ownerName: z.string().trim().min(2).max(120),
  phone: phoneSchema,
  email: z.union([z.email(), z.literal("")]).optional(),
  password: passwordSchema,
});

export const loginSchema = z.object({
  businessSlug: z.string().trim().toLowerCase().min(2).max(80),
  phone: phoneSchema,
  password: passwordSchema,
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
