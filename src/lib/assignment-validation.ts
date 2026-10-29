import { z } from "zod";
const id = z.string().min(1).max(128),
  version = z.number().int().positive();
export const assignmentSchema = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("assign"),
      version,
      assigneeId: id,
      reviewerId: id.optional(),
      reason: z.string().trim().min(1).max(1000).optional(),
    })
    .strict(),
  z.object({ action: z.literal("reviewer"), version, reviewerId: id }).strict(),
  z.object({ action: z.literal("accept"), version }).strict(),
  z
    .object({
      action: z.literal("reject"),
      version,
      reason: z
        .string()
        .trim()
        .min(1, "Give a reason for rejecting the assignment.")
        .max(1000),
    })
    .strict(),
  z.object({ action: z.literal("return"), version }).strict(),
]);
