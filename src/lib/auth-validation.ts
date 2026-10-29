import { z } from "zod";

export const passwordSchema = z
  .string()
  .min(12, "Use at least 12 characters.")
  .max(128, "Use no more than 128 characters.");
export const loginSchema = z.object({
  email: z
    .email()
    .max(254)
    .transform((value) => value.toLowerCase()),
  password: z.string().min(1).max(128),
});
export const createUserSchema = z
  .object({
    name: z.string().trim().min(1).max(100),
    email: z
      .email()
      .max(254)
      .transform((value) => value.toLowerCase()),
    password: passwordSchema,
  })
  .strict();
export const accountActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("disable") }).strict(),
  z
    .object({
      action: z.literal("emergency-disable"),
      reason: z.string().trim().min(1).max(1000),
      replacementManagerId: z.string().min(1).max(128).optional(),
    })
    .strict(),
  z.object({ action: z.literal("reactivate") }).strict(),
  z
    .object({ action: z.literal("reset-password"), password: passwordSchema })
    .strict(),
]);
