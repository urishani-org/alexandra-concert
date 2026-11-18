import { describe, expect, it } from "vitest";
import { applyRemainingEdits, applyTextEdit, diffVersions, dropTextEdit, excerptEdits, parseMarkedText, spellingEdits } from "@/lib/text-edits";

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

describe("diffVersions", () => {
  it("turns a Hebrew spelling fix into one controllable change", () => {
    const source = "היילד הלך לבית הספר";
    const revised = "הילד הלך לבית הספר";
    const edits = diffVersions(source, revised);
    expect(edits).toEqual([{ id: "0-0", start: 0, end: 5, replacement: "הילד" }]);
    expect(applyRemainingEdits(source, edits)).toBe(revised);
  });

  it("keeps two Hebrew corrections separate", () => {
    const source = "היילד הלך לבית הספר";
    const revised = "הילד הלך הביתה";
    const edits = diffVersions(source, revised);
    expect(edits).toHaveLength(2);
    expect(source.slice(edits[0]!.start, edits[0]!.end)).toBe("היילד");
    expect(edits[0]!.replacement).toBe("הילד");
    expect(source.slice(edits[1]!.start, edits[1]!.end)).toBe("לבית הספר");
    expect(edits[1]!.replacement).toBe("הביתה");
    const applied = applyTextEdit(source, edits, edits[0]!.id);
    expect(applied.text.startsWith("הילד הלך")).toBe(true);
    expect(applied.edits).toHaveLength(1);
    expect(applyRemainingEdits(source, edits)).toBe(revised);
  });

  it("returns no changes when the revised version is the same text", () => {
    expect(diffVersions("שלום עולם", "שלום עולם")).toEqual([]);
  });

  it("keeps a Hebrew spelling fix on one word and drops a rewritten paragraph", () => {
    const source = "היילד הלך לבית הספר ופגש את החברים שלו שם";
    const edits = excerptEdits(source, [
      { from: "היילד", to: "הילד" },
      { from: "הלך לבית הספר ופגש את החברים שלו שם", to: "הלך בשמחה לבית הספר" },
    ], "word");
    expect(edits).toEqual([{ id: "0-0", start: 0, end: 5, replacement: "הילד" }]);
    expect(applyRemainingEdits(source, edits)).toBe("הילד הלך לבית הספר ופגש את החברים שלו שם");
  });

  it("drops a whole-paragraph spelling rewrite", () => {
    const source = "היילד הלך לבית הספר";
    const revised = "הילד הלך בשמחה אל בית הספר ושמח";
    const edits = spellingEdits(source, revised);
    expect(edits.every((edit) => !/\s/u.test(source.slice(edit.start, edit.end)))).toBe(true);
    expect(edits.every((edit) => !/\s/u.test(edit.replacement))).toBe(true);
  });

  it("shows an added Hebrew phrase as its own change", () => {
    const source = "שלום";
    const revised = "שלום לכולם";
    expect(diffVersions(source, revised)).toEqual([{ id: "4-0", start: 4, end: 4, replacement: " לכולם" }]);
    expect(applyRemainingEdits(source, diffVersions(source, revised))).toBe(revised);
  });
});
