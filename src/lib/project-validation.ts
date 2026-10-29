import { z } from "zod";
import { projectStatuses, milestoneStatuses } from "./project-rules";
export const calendarDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const date = new Date(`${value}T00:00:00Z`);
    return (
      value >= "1900-01-01" &&
      value <= "9999-12-31" &&
      !Number.isNaN(date.valueOf()) &&
      date.toISOString().slice(0, 10) === value
    );
  }, "Use a valid calendar date.");
const id = z.string().min(1).max(128);
const fields = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(5000).default(""),
  startDate: calendarDate.nullable().default(null),
  targetDate: calendarDate,
});
const orderedDates = (data: { startDate: string | null; targetDate: string }) =>
  !data.startDate || data.startDate <= data.targetDate;
export const createProjectSchema = fields
  .extend({ managerId: id.optional() })
  .strict()
  .refine(orderedDates, "Start date must not follow the target date.");
const version = z.number().int().positive();
export const milestoneFields = z
  .object({
    name: z.string().trim().min(1).max(120),
    description: z.string().trim().max(3000).default(""),
    targetDate: calendarDate,
    status: z.enum(milestoneStatuses).default("planned"),
    acceptanceCriteria: z.string().trim().max(5000).default(""),
    required: z.boolean().default(true),
    cancellationReason: z.string().trim().max(1000).nullable().default(null),
  })
  .strict()
  .refine(
    (data) => data.status !== "cancelled" || !!data.cancellationReason,
    "Cancellation requires a reason.",
  );
export const projectMutationSchema = z.discriminatedUnion("action", [
  fields
    .extend({ action: z.literal("edit"), version })
    .strict()
    .refine(orderedDates, "Start date must not follow the target date."),
  z
    .object({
      action: z.literal("status"),
      version,
      status: z.enum(projectStatuses),
    })
    .strict(),
  z.object({ action: z.literal("transfer"), version, managerId: id }).strict(),
  z
    .object({
      action: z.enum(["add_member", "remove_member"]),
      version,
      userId: id,
    })
    .strict(),
  z
    .object({
      action: z.literal("milestone"),
      version,
      milestoneId: id.optional(),
      milestone: milestoneFields,
    })
    .strict(),
  z
    .object({
      action: z.literal("reorder"),
      version,
      milestoneIds: z.array(id).max(1000),
    })
    .strict(),
]);
