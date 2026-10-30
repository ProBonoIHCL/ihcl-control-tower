import { z } from "zod";
const id = z.string().min(1).max(128),
  version = z.number().int().positive();
export const workTimeSchema = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("start"),
      requestId: z.uuid(),
      projectVersion: version,
    })
    .strict(),
  z.object({ action: z.literal("pause"), sessionId: id, version }).strict(),
  z.object({ action: z.literal("resume"), sessionId: id, version }).strict(),
  z.object({ action: z.literal("stop"), sessionId: id, version }).strict(),
  z
    .object({
      action: z.literal("correct"),
      sessionId: id,
      version,
      correctedSeconds: z
        .number()
        .int()
        .nonnegative()
        .max(Math.floor(Number.MAX_SAFE_INTEGER / 1000)),
      reason: z
        .string()
        .trim()
        .min(1, "Give a reason for the correction.")
        .max(1000),
    })
    .strict(),
]);
