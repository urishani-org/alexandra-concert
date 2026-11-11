import { describe, expect, it } from "vitest";
import { canEditOpening, legacyOpening, publishedOpening, readOpening } from "@/lib/opening";

describe("opening words", () => {
  it("keeps an existing announcement visible", () => {
    const opening = readOpening({ openingAnnouncement: "Welcome.", ownerId: "owner" });
    expect(opening.phase).toBe("final");
    expect(publishedOpening(opening)).toBe("Welcome.");
  });

  it("hides a draft until it is made visible", () => {
    const draft = {
      text: "Still writing.",
      phase: "draft" as const,
      visible: false,
      multiEdit: false,
      authorId: "announcer",
    };
    expect(publishedOpening(draft)).toBe("");
    expect(publishedOpening({ ...draft, visible: true })).toBe("Still writing.");
    expect(publishedOpening({ ...draft, phase: "final", visible: false })).toBe("");
  });

  it("lets an announcer edit, and others only after the author opens it", () => {
    const draft = legacyOpening("");
    draft.authorId = "announcer";
    expect(canEditOpening(["announcer"], "announcer", draft)).toBe(true);
    expect(canEditOpening(["admin"], "admin", draft)).toBe(true);
    expect(canEditOpening(["performer"], "player", draft)).toBe(false);
    expect(canEditOpening(["manager"], "manager", { ...draft, multiEdit: true })).toBe(true);
    expect(canEditOpening(["performer"], "announcer", draft)).toBe(true);
  });
});
