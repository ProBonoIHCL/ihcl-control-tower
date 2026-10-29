export const applicationRoles = [
  "employee",
  "manager",
  "department_head",
  "administrator",
] as const;
export type ApplicationRole = (typeof applicationRoles)[number];
export const roleLabels: Record<ApplicationRole, string> = {
  employee: "Employee",
  manager: "Manager",
  department_head: "Department Head",
  administrator: "Administrator",
};
export type RolePrincipal = { role: string | null; operationalRole: string };
export function primaryRole(user: RolePrincipal): ApplicationRole {
  if (user.role === "admin") return "administrator";
  return user.operationalRole === "manager" ||
    user.operationalRole === "department_head"
    ? user.operationalRole
    : "employee";
}
export type Permission =
  | "workspace:view"
  | "accounts:manage"
  | "teams:manage"
  | "memberships:manage"
  | "roles:assign"
  | "directory:all"
  | "activity:read";
// No project or deliverable permissions are implied by these account/directory rules.
export function hasPermission(user: RolePrincipal, permission: Permission) {
  if (permission === "workspace:view") return true;
  if (permission === "directory:all")
    return user.role === "admin" || primaryRole(user) === "department_head";
  return user.role === "admin";
}
