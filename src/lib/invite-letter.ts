import { en, fill, he, type Lang } from "@/lib/messages";
import { ASSIGNABLE_ROLES, type AssignableRole } from "@/lib/roles";

const ROLE_KEY = {
  performer: "rolePerformer",
  manager: "roleManager",
  announcer: "roleAnnouncer",
} as const;

const KNOWN_PHONES: Record<string, string> = {
  "uri.shani@gmail.com": "+972 54 697 6282",
};

export type ConcertInviter = {
  name: string;
  email: string;
  phone?: string;
};

const FALLBACK_INVITER: ConcertInviter = {
  name: "Uri Shani",
  email: "uri.shani@gmail.com",
  phone: "+972 54 697 6282",
};

/** Prefer a concert manager; if none, use the admin. */
export function resolveConcertInviter(
  people: readonly { id: string; display_name: string | null; email: string | null }[],
  roles: readonly { user_id: string; role: string }[],
): ConcertInviter {
  const byId = new Map(people.map((person) => [person.id, person]));
  const pick = (role: string): ConcertInviter | null => {
    for (const row of roles) {
      if (row.role !== role) continue;
      const person = byId.get(row.user_id);
      const email = person?.email?.trim().toLowerCase() ?? "";
      if (!email.includes("@")) continue;
      const name = person?.display_name?.trim() || email;
      return { name, email, phone: KNOWN_PHONES[email] };
    }
    return null;
  };
  return pick("manager") ?? pick("admin") ?? FALLBACK_INVITER;
}

export function landingPageUrl(origin: string): string {
  const url = new URL(origin);
  url.pathname = "/";
  url.search = "";
  url.hash = "";
  return url.toString();
}

export function inviteLetter(input: {
  name: string;
  email: string;
  roles: readonly AssignableRole[];
  landingUrl: string;
  language: Lang;
  inviter: ConcertInviter;
}): { subject: string; text: string; html: string } {
  const messages = input.language === "he" ? he : en;
  const roles = ASSIGNABLE_ROLES.filter((role) => input.roles.includes(role))
    .map((role) => messages[ROLE_KEY[role]])
    .join(", ");
  const values = {
    name: input.name.trim(),
    email: input.email.trim(),
    roles,
    url: input.landingUrl,
    inviter: input.inviter.name.trim(),
    inviterEmail: input.inviter.email.trim(),
    inviterPhone: input.inviter.phone ? `\n${input.inviter.phone.trim()}` : "",
  };
  const subject = fill(messages.inviteSubject, values);
  const text = fill(messages.inviteBody, values);
  const rtl = input.language === "he";
  const escaped = escapeHtml(text);
  const escapedUrl = escapeHtml(input.landingUrl);
  const linked = escaped.replace(
    escapedUrl,
    `<a href="${escapedUrl}" dir="ltr" style="unicode-bidi:isolate">${escapedUrl}</a>`,
  );
  const dir = rtl ? "rtl" : "ltr";
  const lang = rtl ? "he" : "en";
  const align = rtl ? "right" : "left";
  // Outer + inner dir so Gmail paste and browser preview both stay RTL for Hebrew.
  return {
    subject,
    text,
    html: `<div dir="${dir}" lang="${lang}" style="direction:${dir};text-align:${align}"><div dir="${dir}" style="direction:${dir};text-align:${align};unicode-bidi:embed">${linked.replace(/\n/g, "<br>")}</div></div>`,
  };
}

/** Opens the admin's mail app with the invitation letter ready to send. */
export function inviteMailto(input: {
  to: string;
  cc?: string | null;
  subject: string;
  body: string;
}): string {
  const parts = [
    `subject=${encodeURIComponent(input.subject)}`,
    `body=${encodeURIComponent(input.body)}`,
  ];
  const cc = input.cc?.trim();
  if (cc && cc.toLowerCase() !== input.to.trim().toLowerCase()) {
    parts.push(`cc=${encodeURIComponent(cc)}`);
  }
  return `mailto:${encodeURIComponent(input.to.trim())}?${parts.join("&")}`;
}

/** Gmail compose with no body — body must be pasted as RTL HTML. */
export function gmailComposeUrl(input: {
  to: string;
  cc?: string | null;
  subject: string;
}): string {
  const url = new URL("https://mail.google.com/mail/");
  url.searchParams.set("view", "cm");
  url.searchParams.set("fs", "1");
  url.searchParams.set("to", input.to.trim());
  url.searchParams.set("su", input.subject);
  const cc = input.cc?.trim();
  if (cc && cc.toLowerCase() !== input.to.trim().toLowerCase()) {
    url.searchParams.set("cc", cc);
  }
  return url.toString();
}

/** Trigger mailto without navigating away from the current page. */
export function openMailtoInNewTab(href: string): boolean {
  if (typeof document === "undefined") return false;
  const anchor = document.createElement("a");
  anchor.href = href;
  anchor.target = "_blank";
  anchor.rel = "noopener noreferrer";
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  return true;
}

/** Copy an RTL HTML letter so pasting into Gmail keeps right-to-left. */
export async function copyInviteHtml(html: string, plain: string): Promise<boolean> {
  if (typeof navigator === "undefined" || !navigator.clipboard) return false;
  try {
    if (typeof ClipboardItem !== "undefined" && navigator.clipboard.write) {
      await navigator.clipboard.write([
        new ClipboardItem({
          "text/html": new Blob([html], { type: "text/html" }),
          "text/plain": new Blob([plain], { type: "text/plain" }),
        }),
      ]);
      return true;
    }
    await navigator.clipboard.writeText(plain);
    return true;
  } catch {
    return false;
  }
}

/** Open a simple right-to-left email preview page (Hebrew). */
export function openInviteLetterHtmlTab(input: {
  subject: string;
  html: string;
  gmailHref: string;
  openGmailLabel: string;
  pasteHint: string;
}): boolean {
  if (typeof window === "undefined") return false;
  const doc = `<!DOCTYPE html>
<html lang="he" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(input.subject)}</title>
  <style>
    html, body { direction: rtl; text-align: right; }
    body {
      margin: 2rem auto;
      max-width: 42rem;
      padding: 0 1rem 3rem;
      font-family: "Frank Ruhl Libre", "Segoe UI", Arial, sans-serif;
      line-height: 1.6;
      color: #1c1917;
      background: #f5f5f4;
    }
    .preview {
      background: #fff;
      border: 1px solid #d6d3d1;
      border-radius: 0.75rem;
      padding: 1.25rem 1.5rem;
      direction: rtl;
      text-align: right;
    }
    h1 { font-size: 1.35rem; margin: 0 0 1rem; }
    .hint { margin-top: 1rem; color: #57534e; }
    a.mail {
      display: inline-block;
      margin-top: 1rem;
      padding: 0.65rem 1rem;
      border-radius: 0.5rem;
      background: #1c1917;
      color: #fff;
      text-decoration: none;
    }
  </style>
</head>
<body dir="rtl">
  <div class="preview" dir="rtl" lang="he">
    <h1>${escapeHtml(input.subject)}</h1>
    ${input.html}
  </div>
  <p class="hint">${escapeHtml(input.pasteHint)}</p>
  <p><a class="mail" href="${escapeHtml(input.gmailHref)}" target="_blank" rel="noopener noreferrer">${escapeHtml(input.openGmailLabel)}</a></p>
</body>
</html>`;
  const url = URL.createObjectURL(new Blob([doc], { type: "text/html;charset=utf-8" }));
  const opened = window.open(url, "_blank", "noopener,noreferrer");
  if (!opened) {
    URL.revokeObjectURL(url);
    return false;
  }
  window.setTimeout(() => URL.revokeObjectURL(url), 120_000);
  return true;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
