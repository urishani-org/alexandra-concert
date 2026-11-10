export const ASSIGNABLE_ROLES = ["performer", "manager", "announcer"] as const;
export type AssignableRole = (typeof ASSIGNABLE_ROLES)[number];

export function isAssignableRole(value: string): value is AssignableRole {
  return (ASSIGNABLE_ROLES as readonly string[]).includes(value);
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
