import { describe, expect, it } from "vitest";
import { clockAt, computeTimeline, fmtDuration, parseDuration } from "@/lib/timeline";

const pieces = new Map([
  ["a", { id: "a", duration_sec: 300, announce_sec: 30, applause_sec: 20 }],
  ["b", { id: "b", duration_sec: 240, announce_sec: 30, applause_sec: 20 }],
]);

describe("timeline", () => {
  it("adds announcement, playing and applause per piece, plus changeover between pieces", () => {
    const { rows, totalSec } = computeTimeline(
      [
        { id: "1", kind: "piece", piece_id: "a", break_minutes: 0 },
        { id: "2", kind: "piece", piece_id: "b", break_minutes: 0 },
      ],
      pieces,
      120,
      45,
    );
    expect(rows[0]!.startSec).toBe(120);
    expect(rows[1]!.startSec).toBe(120 + 350 + 45);
    expect(totalSec).toBe(120 + 350 + 45 + 290);
  });

  it("a break adds its minutes and no changeover around it", () => {
    const { totalSec } = computeTimeline(
      [
        { id: "1", kind: "piece", piece_id: "a", break_minutes: 0 },
        { id: "2", kind: "break", piece_id: null, break_minutes: 15 },
        { id: "3", kind: "piece", piece_id: "b", break_minutes: 0 },
      ],
      pieces,
      0,
      45,
    );
    expect(totalSec).toBe(350 + 900 + 290);
  });

  it("formats and parses minutes:seconds", () => {
    expect(fmtDuration(125)).toBe("2:05");
    expect(parseDuration("2:05")).toBe(125);
    expect(parseDuration("abc")).toBeNull();
    expect(clockAt("19:00", 3720)).toBe("20:02");
  });
});
