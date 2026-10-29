import { z } from "zod";
const version = z.number().int().positive();
const note = z
  .string()
  .trim()
  .min(1, "Write a note before continuing.")
  .max(5000);
export const deliverableUrl = z
  .string()
  .trim()
  .max(2048)
  .url()
  .refine((value) => {
    if (!URL.canParse(value)) return false;
    const url = new URL(value);
    return (
      ["http:", "https:"].includes(url.protocol) &&
      !url.username &&
      !url.password
    );
  }, "Use an HTTP or HTTPS link without embedded credentials.");
export const lifecycleSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("start"), version }).strict(),
  z.object({ action: z.literal("resume"), version }).strict(),
  z
    .object({ action: z.literal("progress"), version, note: note.max(3000) })
    .strict(),
  z
    .object({
      action: z.literal("submit"),
      version,
      note,
      deliverableUrl: deliverableUrl.nullable().default(null),
    })
    .strict(),
  z
    .object({
      action: z.literal("approve"),
      version,
      submissionId: z.string().min(1).max(128),
      note: z.string().trim().max(5000).default(""),
    })
    .strict(),
  z
    .object({
      action: z.literal("changes"),
      version,
      submissionId: z.string().min(1).max(128),
      note,
    })
    .strict(),
  z
    .object({
      action: z.literal("reopen"),
      version,
      reason: z.string().trim().min(1, "Provide a reopening reason.").max(1000),
    })
    .strict(),
]);
