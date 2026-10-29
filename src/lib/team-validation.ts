import { z } from "zod";
import { applicationRoles } from "./roles";

const name = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .transform((value) => value.replace(/\s+/g, " "));
export const teamSchema = z
  .object({
    name,
    description: z.string().trim().max(1000).default(""),
    active: z.boolean().default(true),
  })
  .strict();
export const membershipSchema = z
  .object({
    action: z.enum(["add", "remove"]),
    userId: z.string().min(1).max(128),
  })
  .strict();
export const roleChangeSchema = z
  .object({ role: z.enum(applicationRoles) })
  .strict();
