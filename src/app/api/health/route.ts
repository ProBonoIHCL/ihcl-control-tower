import { getDatabase } from "@/lib/db";
import { checkHealth } from "@/lib/health";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const result = await checkHealth(async () => {
    const rows = await getDatabase().$queryRaw<
      Array<{ result: number }>
    >`SELECT 1 AS result`;
    return rows.length === 1 && rows[0].result === 1;
  });
  return Response.json(result.body, {
    status: result.status,
    headers: { "Cache-Control": "no-store" },
  });
}
