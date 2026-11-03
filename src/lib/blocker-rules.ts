export const blockerTypes = [
  "information",
  "clarification",
  "another_person",
  "external_dependency",
  "other",
] as const;
export const blockerTypeLabels: Record<string, string> = {
  information: "Waiting for Information",
  clarification: "Waiting for Review/Clarification",
  another_person: "Waiting for Another Person",
  external_dependency: "External Dependency",
  other: "Other",
};
export const blockerActions = {
  blocker_reported: "Blocker reported",
  blocker_resolver_changed: "Blocker resolver changed",
  blocker_resolved: "Blocker resolved",
  blocker_resolver_unavailable:
    "Blocker resolver unavailable — Manager action required",
};
