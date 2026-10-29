import type { Database } from "./authorization";
// Invalidating a pending submission preserves its content and original reviewer.
export async function invalidateSubmission(
  db: Database,
  taskId: string,
  reason: string,
) {
  await db.taskSubmission.updateMany({
    where: { taskId, decision: null, invalidatedAt: null },
    data: { invalidatedAt: new Date(), invalidationReason: reason },
  });
}
