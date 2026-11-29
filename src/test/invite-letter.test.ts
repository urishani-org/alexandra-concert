import { describe, expect, it, vi } from "vitest";
import {
  gmailComposeUrl,
  inviteLetter,
  inviteMailto,
  landingPageUrl,
  openExternalUrl,
  resolveConcertInviter,
} from "@/lib/invite-letter";

const inviter = {
  name: "Uri Shani",
  email: "uri.shani@gmail.com",
  phone: "+972 54 697 6282",
};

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
      inviter,
      accessCode: "Ab12Cd34",
      accessUrl: "https://concert.example/auth?id=Ab12Cd34",
    });
    expect(letter.text).toContain("Hello Noa <script>,");
    expect(letter.text).toContain(
      "This is an invitation to participate in the organization and performance of the upcoming concert in memory of Alexandra.",
    );
    expect(letter.text).toContain("You are authorized for: Performer, Announcer.");
    expect(letter.text).toContain(landingUrl);
    expect(letter.text).toContain("Your personal access code is: Ab12Cd34");
    expect(letter.text).toContain("https://concert.example/auth?id=Ab12Cd34");
    expect(letter.text).toContain(
      "You can also sign in with Google, Microsoft, or Apple using noa@example.com, then enter the program section.",
    );
    expect(letter.text).toContain("You were invited by Uri Shani");
    expect(letter.text).toContain("uri.shani@gmail.com");
    expect(letter.text).toContain("+972 54 697 6282");
    expect(letter.html).toContain(`dir="ltr"`);
    expect(letter.html).toContain(`<a href="${landingUrl}" dir="ltr" style="unicode-bidi:isolate">${landingUrl}</a>`);
    expect(letter.html).toContain("Noa &lt;script&gt;");
    expect(letter.html).not.toContain("<script>");
  });

  it("writes the Hebrew letter as an RTL HTML message", () => {
    const landingUrl = "https://concert.example/";
    const letter = inviteLetter({
      name: "נעה",
      email: "noa@example.com",
      roles: ["manager"],
      landingUrl,
      language: "he",
      inviter,
      accessCode: "He12Ab34",
      accessUrl: "https://concert.example/auth?id=He12Ab34",
    });
    expect(letter.subject).toContain("הזמנה");
    expect(letter.text).toContain("שלום נעה,");
    expect(letter.text).toContain("זוהי הזמנה להשתתף בהכנת ניהול וביצוע הקונצרט המתוכנן לזכרה של אלכסנדרה.");
    expect(letter.text).toContain("ההרשאות שלך: מנהל תוכנית.");
    expect(letter.text).toContain(landingUrl);
    expect(letter.text).toContain("קוד הגישה האישי שלך: He12Ab34");
    expect(letter.text).toContain("https://concert.example/auth?id=He12Ab34");
    expect(letter.text).toContain("הוזמנת על ידי Uri Shani");
    expect(letter.html.startsWith('<div dir="rtl" lang="he"')).toBe(true);
    expect(letter.html).toContain('direction:rtl');
    expect(letter.html).toContain("text-align:right");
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

  it("fills the Gmail compose body from the app, with RLM for Hebrew", () => {
    const href = gmailComposeUrl({
      to: "noa@example.com",
      cc: "uri.shani@gmail.com",
      subject: "הזמנה",
      body: "שלום נעה,\nשורה שנייה",
      rtl: true,
    });
    expect(href.startsWith("https://mail.google.com/mail/?")).toBe(true);
    expect(href).toContain("view=cm");
    expect(href).toContain("to=noa%40example.com");
    expect(href).toContain("su=");
    expect(href).toContain("cc=uri.shani%40gmail.com");
    // Leading RLM (\u200F) then the letter text — URLSearchParams encodes it.
    expect(href).toContain("body=%E2%80%8F");
    expect(decodeURIComponent(new URL(href).searchParams.get("body")!)).toBe(
      "\u200Fשלום נעה,\nשורה שנייה",
    );
  });

  it("opens external URLs without replacing the current page location", () => {
    const clicks: string[] = [];
    const original = document.createElement.bind(document);
    const created: HTMLAnchorElement[] = [];
    vi.spyOn(document, "createElement").mockImplementation((tag: string) => {
      const el = original(tag);
      if (tag === "a") {
        created.push(el as HTMLAnchorElement);
        el.click = () => {
          clicks.push((el as HTMLAnchorElement).href);
        };
      }
      return el;
    });
    expect(openExternalUrl("mailto:noa%40example.com?subject=Hi")).toBe(true);
    expect(openExternalUrl("https://mail.google.com/mail/?view=cm")).toBe(true);
    expect(created[0]?.target).toBe("_blank");
    expect(clicks.length).toBe(2);
  });
});

describe("concert inviter", () => {
  const people = [
    { id: "a1", display_name: "Admin Person", email: "admin@example.com" },
    { id: "m1", display_name: "Maya Manager", email: "maya@example.com" },
  ];

  it("prefers a manager over the admin", () => {
    expect(
      resolveConcertInviter(people, [
        { user_id: "a1", role: "admin" },
        { user_id: "m1", role: "manager" },
      ]),
    ).toEqual({ name: "Maya Manager", email: "maya@example.com", phone: undefined });
  });

  it("falls back to the admin when there is no manager", () => {
    expect(
      resolveConcertInviter(people, [{ user_id: "a1", role: "admin" }]),
    ).toEqual({ name: "Admin Person", email: "admin@example.com", phone: undefined });
  });
});
