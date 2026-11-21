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
  const escaped = escapeHtml(text);
  const escapedUrl = escapeHtml(input.landingUrl);
  const linked = escaped.replace(
    escapedUrl,
    `<a href="${escapedUrl}" dir="ltr">${escapedUrl}</a>`,
  );
  const rtl = input.language === "he";
  const dir = rtl ? "rtl" : "ltr";
  const lang = rtl ? "he" : "en";
  return {
    subject,
    text,
    html: `<div lang="${lang}" dir="${dir}" style="direction:${dir};text-align:${rtl ? "right" : "left"};unicode-bidi:embed">${linked.replace(/\n/g, "<br>")}</div>`,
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

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
