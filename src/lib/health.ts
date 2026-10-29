export type HealthResult = { status: "ok" | "unavailable" };

export async function checkHealth(probe: () => Promise<boolean>): Promise<{
  body: HealthResult;
  status: 200 | 503;
}> {
  try {
    if (await probe()) return { body: { status: "ok" }, status: 200 };
  } catch {
    // Connectivity errors can contain credentials or internal hostnames.
    // The health endpoint intentionally returns a minimal, stable response.
  }
  return { body: { status: "unavailable" }, status: 503 };
}
