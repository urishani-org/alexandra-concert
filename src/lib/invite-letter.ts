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
  const body = fill(messages.inviteBody, values);
  const rtl = input.language === "he";
  const rtlNote = rtl ? messages.inviteRtlNote : "";
  const text = rtlNote ? `${rtlNote}\n\n${body}` : body;
  const escaped = escapeHtml(body);
  const escapedUrl = escapeHtml(input.landingUrl);
  const linked = escaped.replace(
    escapedUrl,
    `<a href="${escapedUrl}" dir="ltr" style="unicode-bidi:isolate">${escapedUrl}</a>`,
  );
  const dir = rtl ? "rtl" : "ltr";
  const lang = rtl ? "he" : "en";
  const noteHtml = rtlNote
    ? `<p lang="${lang}" dir="${dir}" style="direction:${dir};text-align:${rtl ? "right" : "left"};font-weight:600;margin:0 0 1rem">${escapeHtml(rtlNote)}</p>`
    : "";
  return {
    subject,
    text,
    html: `${noteHtml}<div lang="${lang}" dir="${dir}" style="direction:${dir};text-align:${rtl ? "right" : "left"};unicode-bidi:embed">${linked.replace(/\n/g, "<br>")}</div>`,
  };
}

/** Opens the admin's mail app with the invitation letter ready to send. */
export function inviteMailto(input: {
  to: string;
  cc?: string | null;
  subject: string;
  body: string;
  rtl?: boolean;
}): string {
  // RLE…PDF keeps Hebrew plain-text bodies right-to-left in many mail apps.
  const body = input.rtl ? `\u202B${input.body}\u202C` : input.body;
  const parts = [
    `subject=${encodeURIComponent(input.subject)}`,
    `body=${encodeURIComponent(body)}`,
  ];
  const cc = input.cc?.trim();
  if (cc && cc.toLowerCase() !== input.to.trim().toLowerCase()) {
    parts.push(`cc=${encodeURIComponent(cc)}`);
  }
  return `mailto:${encodeURIComponent(input.to.trim())}?${parts.join("&")}`;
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

/** Open the letter in a new browser tab with real HTML direction (needed for Hebrew RTL). */
export function openInviteLetterHtmlTab(input: {
  subject: string;
  html: string;
  mailtoHref: string;
  rtl: boolean;
  openMailLabel: string;
}): boolean {
  if (typeof window === "undefined" || typeof document === "undefined") return false;
  const dir = input.rtl ? "rtl" : "ltr";
  const lang = input.rtl ? "he" : "en";
  const align = input.rtl ? "right" : "left";
  const doc = `<!DOCTYPE html>
<html lang="${lang}" dir="${dir}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(input.subject)}</title>
  <style>
    body {
      margin: 2rem auto;
      max-width: 42rem;
      padding: 0 1rem;
      font-family: "Frank Ruhl Libre", "Segoe UI", Arial, sans-serif;
      line-height: 1.6;
      direction: ${dir};
      text-align: ${align};
      unicode-bidi: embed;
    }
    h1 { font-size: 1.35rem; margin-bottom: 1rem; }
    a.mail {
      display: inline-block;
      margin-top: 1.5rem;
      padding: 0.65rem 1rem;
      border-radius: 0.5rem;
      background: #1c1917;
      color: #fff;
      text-decoration: none;
    }
  </style>
</head>
<body>
  <h1>${escapeHtml(input.subject)}</h1>
  ${input.html}
  <p><a class="mail" href="${escapeHtml(input.mailtoHref)}">${escapeHtml(input.openMailLabel)}</a></p>
</body>
</html>`;
  const url = URL.createObjectURL(new Blob([doc], { type: "text/html;charset=utf-8" }));
  const opened = window.open(url, "_blank", "noopener,noreferrer");
  if (!opened) {
    URL.revokeObjectURL(url);
    return false;
  }
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return true;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
