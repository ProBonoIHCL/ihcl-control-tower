import { z } from "zod";
import { calendarDate } from "./project-validation";
import { taskPriorities } from "./task-rules";
const id = z.string().min(1).max(128);
const version = z.number().int().positive();
const fields = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Task title is required.")
    .max(160, "Keep titles within 160 characters."),
  description: z.string().trim().max(5000).default(""),
  priority: z.enum(taskPriorities).default("medium"),
  dueDate: calendarDate.nullable().default(null),
  estimatedHours: z
    .number()
    .finite()
    .positive()
    .max(10000)
    .multipleOf(0.01)
    .nullable()
    .default(null),
  milestoneId: id.nullable().optional(),
});
export const createTaskSchema = fields
  .extend({ version, parentTaskId: id.optional() })
  .strict();
export const updateTaskSchema = z.discriminatedUnion("action", [
  fields.extend({ action: z.literal("edit"), version }).strict(),
  z
    .object({
      action: z.literal("cancel"),
      version,
      reason: z
        .string()
        .trim()
        .min(1, "Provide a cancellation reason.")
        .max(1000),
    })
    .strict(),
]);
