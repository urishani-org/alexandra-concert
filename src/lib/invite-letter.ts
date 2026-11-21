import { en, fill, he, type Lang } from "@/lib/messages";
import { ASSIGNABLE_ROLES, type AssignableRole } from "@/lib/roles";

const ROLE_KEY = {
  performer: "rolePerformer",
  manager: "roleManager",
  announcer: "roleAnnouncer",
} as const;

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
  };
  const subject = fill(messages.inviteSubject, values);
  const text = fill(messages.inviteBody, values);
  const escaped = escapeHtml(text);
  const escapedUrl = escapeHtml(input.landingUrl);
  const linked = escaped.replace(
    escapedUrl,
    `<a href="${escapedUrl}" dir="ltr">${escapedUrl}</a>`,
  );
  const dir = input.language === "he" ? "rtl" : "ltr";
  return {
    subject,
    text,
    html: `<div dir="${dir}" style="direction:${dir};text-align:${dir === "rtl" ? "right" : "left"}">${linked.replace(/\n/g, "<br>")}</div>`,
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

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
