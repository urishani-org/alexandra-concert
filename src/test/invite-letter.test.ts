import { describe, expect, it } from "vitest";
import { inviteLetter, landingPageUrl } from "@/lib/invite-letter";

describe("invite letter", () => {
  it("keeps the landing page address in the letter the admin reviews", () => {
    const landingUrl = landingPageUrl("https://concert.example/admin?x=1#top");
    expect(landingUrl).toBe("https://concert.example/");
    const letter = inviteLetter({
      name: "Noa <script>",
      email: "noa@example.com",
      roles: ["announcer", "performer"],
      landingUrl,
      language: "en",
    });
    expect(letter.text).toContain("Hello Noa <script>,");
    expect(letter.text).toContain("Performer, Announcer");
    expect(letter.text).toContain(landingUrl);
    expect(letter.html).toContain(`<a href="${landingUrl}">${landingUrl}</a>`);
    expect(letter.html).toContain("Noa &lt;script&gt;");
    expect(letter.html).not.toContain("<script>");
  });

  it("writes the Hebrew letter with the same address", () => {
    const landingUrl = "https://concert.example/";
    const letter = inviteLetter({
      name: "נעה",
      email: "noa@example.com",
      roles: ["manager"],
      landingUrl,
      language: "he",
    });
    expect(letter.subject).toContain("הזמנה");
    expect(letter.text).toContain("שלום נעה,");
    expect(letter.text).toContain("מנהל תוכנית");
    expect(letter.text).toContain(landingUrl);
  });
});
