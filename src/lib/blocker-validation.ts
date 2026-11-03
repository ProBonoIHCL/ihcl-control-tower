import { z } from "zod";
import { blockerTypes } from "./blocker-rules";
const version = z.number().int().positive();
const id = z.string().min(1).max(128);
const reason = z
  .string()
  .trim()
  .min(1, "Give a meaningful reason or note.")
  .max(3000);
export const blockerSchema = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("report"),
      version,
      type: z.enum(blockerTypes),
      reason,
      resolverId: id,
    })
    .strict(),
  z
    .object({
      action: z.literal("resolve"),
      version,
      blockerId: id,
      note: reason,
      overrideReason: reason.optional(),
    })
    .strict(),
  z
    .object({
      action: z.literal("reassign"),
      version,
      blockerId: id,
      resolverId: id,
      reason,
    })
    .strict(),
]);
