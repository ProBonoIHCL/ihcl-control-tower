import type { Prisma } from "../generated/prisma/client";
import { eligibleOperationalUser } from "./assignment-rules";
// Eligibility fields stay server-side; publicBlocker deliberately strips them.
export const blockerInclude = {
  resolver: {
    select: {
      id: true,
      name: true,
      role: true,
      operationalRole: true,
      banned: true,
      projectMemberships: {
        where: { removedAt: null },
        select: { projectId: true },
      },
    },
  },
  reportedBy: { select: { id: true, name: true } },
  resolvedBy: { select: { id: true, name: true } },
} as const;
export const openBlockers = {
  blockers: {
    where: { status: "open" as const },
    take: 1,
    include: blockerInclude,
  },
};
export function publicBlocker(
  b: Prisma.TaskBlockerGetPayload<{ include: typeof blockerInclude }>,
  projectId: string,
) {
  const { resolver, ...rest } = b;
  return {
    ...rest,
    resolver: { id: resolver.id, name: resolver.name },
    resolverEligible:
      !b.resolverUnavailableAt &&
      !resolver.banned &&
      eligibleOperationalUser(resolver) &&
      resolver.projectMemberships.some((m) => m.projectId === projectId),
  };
}
export function withBlocker<
  T extends {
    projectId: string;
    blockers: Prisma.TaskBlockerGetPayload<{
      include: typeof blockerInclude;
    }>[];
  },
>(task: T) {
  const { blockers, ...rest } = task;
  return {
    ...rest,
    blocker: blockers[0] ? publicBlocker(blockers[0], task.projectId) : null,
  };
}
