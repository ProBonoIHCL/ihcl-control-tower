import { z } from "zod";

export function readAuthEnvironment(
  source: Record<string, string | undefined>,
) {
  const result = z
    .object({
      BETTER_AUTH_SECRET: z
        .string()
        .min(32)
        .refine((value) => !value.startsWith("replace_with_")),
      BETTER_AUTH_URL: z.url({ protocol: /^https?$/ }),
    })
    .safeParse(source);
  if (!result.success)
    throw new Error(
      "Configure BETTER_AUTH_SECRET (at least 32 characters) and BETTER_AUTH_URL.",
    );
  const url = new URL(result.data.BETTER_AUTH_URL);
  if (
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash ||
    (url.protocol !== "https:" &&
      !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))
  ) {
    throw new Error(
      "BETTER_AUTH_URL must be an HTTPS origin, or a localhost HTTP origin for local development.",
    );
  }
  return { ...result.data, BETTER_AUTH_URL: url.origin };
}
