import { describe, expect, it } from "vitest";
import { applyRemainingEdits, applyTextEdit, dropTextEdit, parseMarkedText } from "@/lib/text-edits";

describe("parseMarkedText", () => {
  it("keeps the original text and records only the marked spans", () => {
    const source = "thes is a fine evening";
    const edits = parseMarkedText(source, "⟦thes|this⟧ is a fine evening");
    expect(edits).toEqual([{ id: "0-0", start: 0, end: 4, replacement: "this" }]);
  });

  it("rejects a rewrite that changes unmarked text", () => {
    expect(parseMarkedText("hello there", "⟦hello|hi⟧ friend")).toBeNull();
  });
});

describe("apply and ignore", () => {
  it("applies one change and leaves the rest marked", () => {
    const source = "thes cat sit";
    const edits = parseMarkedText(source, "⟦thes|this⟧ cat ⟦sit|sits⟧");
    expect(edits).not.toBeNull();
    const applied = applyTextEdit(source, edits!, edits![0]!.id);
    expect(applied.text).toBe("this cat sit");
    expect(applied.edits).toHaveLength(1);
    expect(applied.text.slice(applied.edits[0]!.start, applied.edits[0]!.end)).toBe("sit");
  });

  it("keeps ignored suggestions out and applies the rest", () => {
    const source = "thes cat sit";
    const edits = parseMarkedText(source, "⟦thes|this⟧ cat ⟦sit|sits⟧")!;
    const kept = dropTextEdit(edits, edits[1]!.id);
    expect(applyRemainingEdits(source, kept)).toBe("this cat sit");
  });

  it("drops a suggestion without changing the text", () => {
    const edits = parseMarkedText("thes cat", "⟦thes|this⟧ cat")!;
    expect(dropTextEdit(edits, edits[0]!.id)).toEqual([]);
  });
});
