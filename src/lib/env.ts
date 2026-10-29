import { z } from "zod";

const environmentSchema = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
});

export function readEnvironment(source: Record<string, string | undefined>) {
  const result = environmentSchema.safeParse(source);
  if (!result.success) {
    // Never include the supplied value or validation diagnostics in the error.
    throw new Error("Set DATABASE_URL to a valid PostgreSQL connection URL.");
  }
  return result.data;
}
