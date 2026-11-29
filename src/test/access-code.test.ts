import { describe, expect, it } from "vitest";
import { accessSignInUrl, generateAccessCode, isAccessCode } from "@/lib/access-code";

describe("access codes", () => {
  it("creates 8–10 character alphanumeric codes", () => {
    const codes = Array.from({ length: 40 }, (_, index) =>
      generateAccessCode(() => (index % 10) / 10),
    );
    for (const code of codes) {
      expect(code.length).toBeGreaterThanOrEqual(8);
      expect(code.length).toBeLessThanOrEqual(10);
      expect(isAccessCode(code)).toBe(true);
    }
  });

  it("builds an auth URL with the id parameter", () => {
    expect(accessSignInUrl("https://concert.example", "Ab12Cd34")).toBe(
      "https://concert.example/auth?id=Ab12Cd34",
    );
  });
});
