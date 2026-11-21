import { describe, expect, it } from "vitest";
import { inviteLetter, inviteMailto, landingPageUrl } from "@/lib/invite-letter";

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
    expect(letter.text).toContain(
      "This is an invitation to participate in the organization and performance of the upcoming concert in memory of Alexandra.",
    );
    expect(letter.text).toContain("Performer, Announcer");
    expect(letter.text).toContain(landingUrl);
    expect(letter.text).toContain(
      "This email is intended for one person. Please authenticate with your private email ID (noa@example.com).",
    );
    expect(letter.text).toContain("You were invited by Uri Shani");
    expect(letter.text).toContain("uri.shani@gmail.com");
    expect(letter.text).toContain("+972 54 697 6282");
    expect(letter.html).toContain(`dir="ltr"`);
    expect(letter.html).toContain(`<a href="${landingUrl}" dir="ltr">${landingUrl}</a>`);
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
    expect(letter.text).toContain("הזמנה להשתתף בהכנת ניהול וביצוע הקונצרט המתוכנן לזכרה של אלכסנדרה.");
    expect(letter.text).toContain("מנהל תוכנית");
    expect(letter.text).toContain(landingUrl);
    expect(letter.text).toContain("המייל מיועד לאדם אחד. יש להזדהות עם כתובת הדואר הפרטית שלך (noa@example.com).");
    expect(letter.text).toContain("הוזמנת על ידי אורי שני");
    expect(letter.text).toContain("uri.shani@gmail.com");
    expect(letter.text).toContain("+972 54 697 6282");
    expect(letter.html).toContain(`dir="rtl"`);
  });

  it("builds a mailto link with subject, body, and optional cc", () => {
    const href = inviteMailto({
      to: "noa@example.com",
      cc: "uri.shani@gmail.com",
      subject: "Hello",
      body: "Line one\nLine two",
    });
    expect(href.startsWith("mailto:noa%40example.com?")).toBe(true);
    expect(href).toContain("subject=Hello");
    expect(href).toContain("body=Line%20one%0ALine%20two");
    expect(href).toContain("cc=uri.shani%40gmail.com");
  });
});
