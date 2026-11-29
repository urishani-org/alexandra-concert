import { describe, expect, it } from "vitest";
import { en, he } from "@/lib/messages";
import { ASSIGNABLE_ROLES, canDiscardVersion, canEditOthersPieces, canManageProgram, isPermutation, rolesGrantedByAdmin } from "@/lib/roles";

describe("roles", () => {
  it("lets performers shape the program and keeps admin off the invite list", () => {
    expect(canManageProgram(["performer"])).toBe(true);
    expect(canManageProgram(["announcer"])).toBe(false);
    expect(canManageProgram(["manager"])).toBe(true);
    expect(ASSIGNABLE_ROLES).not.toContain("admin");
  });

  it("lets admin and manager edit other people’s piece lists", () => {
    expect(canEditOthersPieces(["admin"])).toBe(true);
    expect(canEditOthersPieces(["manager"])).toBe(true);
    expect(canEditOthersPieces(["performer"])).toBe(false);
    expect(canEditOthersPieces(["announcer"])).toBe(false);
  });

  it("grants only roles the admin stored, never admin and never a self-edited list", () => {
    expect(rolesGrantedByAdmin({ roles: ["performer", "admin", "manager"] })).toEqual(["performer", "manager"]);
    expect(rolesGrantedByAdmin({ full_name: "Noa", roles: ["announcer"] })).toEqual(["announcer"]);
    expect(rolesGrantedByAdmin(null)).toEqual([]);
    expect(rolesGrantedByAdmin({ roles: "manager" })).toEqual([]);
  });

  it("lets the original owner or the admin discard a version", () => {
    expect(canDiscardVersion("owner", "owner", false)).toBe(true);
    expect(canDiscardVersion("owner", "other", true)).toBe(true);
    expect(canDiscardVersion("owner", "other", false)).toBe(false);
  });

  it("accepts only a reordering of the same pieces", () => {
    expect(isPermutation(["a", "b", "c"], ["c", "a", "b"])).toBe(true);
    expect(isPermutation(["a", "b"], ["a"])).toBe(false);
    expect(isPermutation(["a", "a"], ["a", "b"])).toBe(false);
  });
});

describe("messages", () => {
  it("has a Hebrew string for every English string", () => {
    expect(Object.keys(he).sort()).toEqual(Object.keys(en).sort());
    for (const key of Object.keys(en) as (keyof typeof en)[]) {
      expect(he[key].length).toBeGreaterThan(0);
    }
  });
});
