export const ASSIGNABLE_ROLES = ["performer", "manager", "announcer"] as const;
export type AssignableRole = (typeof ASSIGNABLE_ROLES)[number];

export function isAssignableRole(value: string): value is AssignableRole {
  return (ASSIGNABLE_ROLES as readonly string[]).includes(value);
}

/** Roles an admin stored on the account. Ignores anything the person can edit themselves, including admin. */
export function rolesGrantedByAdmin(appMetadata: unknown): AssignableRole[] {
  if (!appMetadata || typeof appMetadata !== "object") return [];
  const listed = (appMetadata as { roles?: unknown }).roles;
  if (!Array.isArray(listed)) return [];
  return listed.filter((role): role is AssignableRole => typeof role === "string" && isAssignableRole(role));
}

export function canManageProgram(roles: readonly string[]): boolean {
  return roles.some((role) => role === "admin" || role === "manager" || role === "performer");
}

export function canEditOthersPieces(roles: readonly string[]): boolean {
  return roles.some((role) => role === "admin" || role === "manager");
}

export function canDiscardVersion(ownerId: string, userId: string, isAdmin: boolean): boolean {
  return isAdmin || ownerId === userId;
}

/** A permutation, including repeated ids, of the current item list. */
export function isPermutation(current: readonly string[], proposed: readonly string[]): boolean {
  if (current.length !== proposed.length) return false;
  const counts = new Map<string, number>();
  for (const id of current) counts.set(id, (counts.get(id) ?? 0) + 1);
  for (const id of proposed) {
    const left = counts.get(id);
    if (!left) return false;
    counts.set(id, left - 1);
  }
  return true;
}
