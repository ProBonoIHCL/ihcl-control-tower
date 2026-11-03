import { z } from "zod";
export const commentSchema = z
  .object({
    text: z
      .string()
      .trim()
      .min(1, "Enter a comment.")
      .max(3000, "Comments may contain up to 3,000 characters."),
    requestId: z.uuid(),
  })
  .strict();
