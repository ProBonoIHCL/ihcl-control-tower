import type { Database } from "./authorization";
export async function workClock(db: Database) {
  const [row] = await db.$queryRaw<
    { now: Date }[]
  >`SELECT clock_timestamp() AS now`;
  return row.now;
}
