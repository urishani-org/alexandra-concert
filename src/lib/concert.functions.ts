import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  accessCodeWasEmailed,
  accessSignInUrl,
  generateAccessCode,
  isAccessCode,
  readAccessCode,
  readLastAppEntryAt,
} from "@/lib/access-code";
import { inviteLetter, landingPageUrl, resolveConcertInviter } from "@/lib/invite-letter";
import { isAssignableRole, rolesGrantedByAdmin, type AssignableRole } from "@/lib/roles";

const InviteInput = z.object({
  email: z.string().trim().toLowerCase().email(),
  name: z.string().trim().min(1).max(80),
  roles: z.array(z.enum(["performer", "manager", "announcer"])).min(1).max(3),
  origin: z.string().url(),
  language: z.enum(["en", "he"]),
  testMode: z.boolean().optional(),
  letterOnly: z.boolean().optional(),
  /** When true, the browser opens a mailto: draft; the server skips Lovable Email. */
  useMailto: z.boolean().optional(),
  /** Set when the invitation letter that includes the access code was opened for sending. */
  markAccessCodeEmailed: z.boolean().optional(),
});

const PrepareInviteInput = z.object({
  email: z.string().trim().toLowerCase().email(),
  name: z.string().trim().min(1).max(80),
  roles: z.array(z.enum(["performer", "manager", "announcer"])).min(1).max(3),
  origin: z.string().url(),
  testMode: z.boolean().optional(),
});

const AccessCodeInput = z.object({
  id: z.string().trim().min(8).max(10),
});

export type InviteStep =
  | { code: "sender"; ok: true; from: string }
  | { code: "emailConfigMissing"; ok: false }
  | { code: "testMode"; ok: true; admin: string; invitee: string }
  | { code: "accountCreated"; ok: true; email: string }
  | { code: "accountUpdated"; ok: true; email: string }
  | { code: "accountSaved"; ok: true; email: string }
  | { code: "accountSkippedTest"; ok: true }
  | { code: "signinSent"; ok: boolean; email: string }
  | { code: "signinSkippedTest"; ok: true }
  | { code: "letterSent"; ok: true; email: string }
  | { code: "letterFailed"; ok: false; email: string }
  | { code: "copySent"; ok: true; email: string }
  | { code: "copyFailed"; ok: false; email: string }
  | { code: "copySkippedSame"; ok: true }
  | { code: "copySkippedTest"; ok: true }
  | { code: "mailtoOpened"; ok: true; email: string; cc?: string }
  | { code: "mailtoFailed"; ok: false; email: string }
  | { code: "letterTabOpened"; ok: true };

const ItemInput = z.object({
  kind: z.enum(["piece", "break"]),
  piece_id: z.string().uuid().nullable(),
  break_minutes: z.number().int().min(0).max(240),
  position: z.number().int().min(0).max(500),
});

const RoleChangeInput = z.object({
  userId: z.string().uuid(),
  role: z.enum(["performer", "manager", "announcer"]),
  grant: z.boolean(),
});

const RemoveInviteInput = z.object({
  email: z.string().trim().toLowerCase().email(),
});

const RemovePersonInput = z.object({
  userId: z.string().uuid(),
});

const SignInEmailInput = z.object({
  email: z.string().trim().toLowerCase().email(),
});

/** Same bootstrap admin as public.handle_new_user — always allowed to sign in. */
const BOOTSTRAP_ADMIN_EMAIL = "uri.shani@gmail.com";

async function emailIsAllowed(email: string): Promise<boolean> {
  const normalized = email.trim().toLowerCase();
  if (!normalized.includes("@")) return false;
  if (normalized === BOOTSTRAP_ADMIN_EMAIL) return true;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const invite = await supabaseAdmin.from("invites").select("email").ilike("email", normalized).maybeSingle();
  if (invite.data) return true;
  const { data: profile } = await supabaseAdmin.from("profiles").select("id").ilike("email", normalized).maybeSingle();
  if (!profile) return false;
  const roles = await rolesFor(profile.id);
  return roles.size > 0;
}

async function deleteAuthUser(userId: string, email?: string | null) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const address = email?.trim().toLowerCase();
  if (address?.includes("@")) {
    await supabaseAdmin.from("invites").delete().eq("email", address);
  }
  const removed = await supabaseAdmin.auth.admin.deleteUser(userId);
  if (removed.error) throw new Error(removed.error.message);
}

async function listAllAuthUsers() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const users: {
    id: string;
    email?: string | undefined;
    last_sign_in_at?: string | null;
    app_metadata?: Record<string, unknown> | undefined;
  }[] = [];
  for (let page = 1; page <= 20; page += 1) {
    const listed = await supabaseAdmin.auth.admin.listUsers({ page, perPage: 200 });
    if (listed.error) throw new Error(listed.error.message);
    for (const user of listed.data.users) {
      users.push({
        id: user.id,
        email: user.email,
        last_sign_in_at: user.last_sign_in_at ?? null,
        app_metadata: user.app_metadata as Record<string, unknown> | undefined,
      });
    }
    if (listed.data.users.length < 200) break;
  }
  return users;
}

/** Record that a member successfully entered the app (throttled to limit auth writes). */
async function touchLastAppEntry(userId: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const current = await supabaseAdmin.auth.admin.getUserById(userId);
  if (current.error || !current.data.user) return;
  const meta = (current.data.user.app_metadata ?? {}) as Record<string, unknown>;
  const prev = readLastAppEntryAt(meta);
  const prevMs = prev ? Date.parse(prev) : NaN;
  const now = Date.now();
  if (Number.isFinite(prevMs) && now - prevMs < 5 * 60 * 1000) return;
  const { error } = await supabaseAdmin.auth.admin.updateUserById(userId, {
    app_metadata: { ...meta, last_app_entry_at: new Date(now).toISOString() },
  });
  if (error) throw new Error(error.message);
}

async function ensureAccessCode(userId: string): Promise<string> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const current = await supabaseAdmin.auth.admin.getUserById(userId);
  if (current.error || !current.data.user) throw new Error(current.error?.message ?? "User not found.");
  const user = current.data.user;
  const existing = readAccessCode(user.app_metadata as Record<string, unknown>);
  if (existing) {
    const synced = await supabaseAdmin.auth.admin.updateUserById(userId, { password: existing });
    if (synced.error) throw new Error(synced.error.message);
    return existing;
  }
  const taken = new Set(
    (await listAllAuthUsers())
      .map((row) => readAccessCode(row.app_metadata))
      .filter((code): code is string => Boolean(code)),
  );
  let code = generateAccessCode();
  for (let attempt = 0; attempt < 12 && taken.has(code); attempt += 1) {
    code = generateAccessCode();
  }
  if (taken.has(code)) throw new Error("Could not allocate a unique access code.");
  const updated = await supabaseAdmin.auth.admin.updateUserById(userId, {
    password: code,
    app_metadata: {
      ...(user.app_metadata ?? {}),
      access_code: code,
      access_code_emailed_at: null,
    },
  });
  if (updated.error) throw new Error(updated.error.message);
  return code;
}

async function markAccessCodeEmailed(userId: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const current = await supabaseAdmin.auth.admin.getUserById(userId);
  if (current.error || !current.data.user) throw new Error(current.error?.message ?? "User not found.");
  const updated = await supabaseAdmin.auth.admin.updateUserById(userId, {
    app_metadata: {
      ...(current.data.user.app_metadata ?? {}),
      access_code_emailed_at: new Date().toISOString(),
    },
  });
  if (updated.error) throw new Error(updated.error.message);
}

async function findOrCreateInviteUser(input: {
  email: string;
  name: string;
  roles: AssignableRole[];
}): Promise<{ userId: string; created: boolean }> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: profile } = await supabaseAdmin.from("profiles").select("id").ilike("email", input.email).maybeSingle();
  if (profile) return { userId: profile.id, created: false };

  const users = await listAllAuthUsers();
  const existing = users.find((user) => user.email?.trim().toLowerCase() === input.email);
  if (existing) return { userId: existing.id, created: false };

  const code = generateAccessCode();
  const created = await supabaseAdmin.auth.admin.createUser({
    email: input.email,
    password: code,
    email_confirm: true,
    user_metadata: { full_name: input.name },
    app_metadata: {
      roles: input.roles,
      access_code: code,
      access_code_emailed_at: null,
    },
  });
  if (created.error || !created.data.user) throw new Error(created.error?.message ?? "Could not create account.");
  await supabaseAdmin.from("profiles").upsert({
    id: created.data.user.id,
    email: input.email,
    display_name: input.name,
  });
  return { userId: created.data.user.id, created: true };
}

const WriteInput = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("items"),
    items: z.array(ItemInput).max(200),
  }),
  z.object({
    kind: z.literal("settings"),
    patch: z
      .object({
        opening_announcement: z.string().max(8000).optional(),
        opening_sec: z.number().int().min(0).max(3600).optional(),
        changeover_sec: z.number().int().min(0).max(3600).optional(),
        start_time: z.string().regex(/^\d{1,2}:\d{2}$/).optional(),
      })
      .strict(),
  }),
]);

function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const parsed = schema.safeParse(input);
  if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? "Invalid request");
  return parsed.data;
}

function originOf(value: string): string {
  const url = new URL(value);
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("Invalid address");
  return url.origin;
}

type RoleName = "admin" | AssignableRole;

async function rolesFor(userId: string): Promise<Set<RoleName>> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin.from("user_roles").select("role").eq("user_id", userId);
  if (error) throw new Error(error.message);
  return new Set((data ?? []).map((row) => row.role));
}

async function requireAdmin(userId: string) {
  const roles = await rolesFor(userId);
  if (!roles.has("admin")) throw new Error("Only the admin can manage people.");
}

async function rememberRoles(userId: string, roles: AssignableRole[], name?: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const current = await supabaseAdmin.auth.admin.getUserById(userId);
  const user = current.data.user;
  const userMetadata = { ...(user?.user_metadata ?? {}) };
  delete userMetadata["roles"];
  if (name) userMetadata["full_name"] = name;
  const { error } = await supabaseAdmin.auth.admin.updateUserById(userId, {
    user_metadata: userMetadata,
    app_metadata: { ...(user?.app_metadata ?? {}), roles },
  });
  if (error) throw new Error(error.message);
}

async function grantRoles(userId: string, roles: AssignableRole[]) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  for (const role of roles) {
    const { error } = await supabaseAdmin.from("user_roles").insert({ user_id: userId, role });
    if (error && !/duplicate|unique/i.test(error.message)) throw new Error(error.message);
  }
}

export const claimRoles = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data, error } = await supabaseAdmin.auth.admin.getUserById(context.userId);
      if (error || !data.user) return { ok: false as const, allowed: false as const };
      let roles = rolesGrantedByAdmin(data.user.app_metadata);
      if (!roles.length && data.user.email) {
        const invite = await supabaseAdmin.from("invites").select("role").ilike("email", data.user.email).maybeSingle();
        if (invite.data && isAssignableRole(invite.data.role)) roles = [invite.data.role];
      }
      if (roles.length) await grantRoles(context.userId, roles);
      const metadata = data.user.user_metadata ?? {};
      const fullName = metadata["full_name"];
      const name = typeof fullName === "string" ? fullName.trim() : "";
      if (name) {
        await supabaseAdmin.from("profiles").update({ display_name: name }).eq("id", context.userId);
      }
      const held = await rolesFor(context.userId);
      if (held.size > 0) {
        // Members always have an access code (alternate sign-in for people who struggle with OAuth).
        await ensureAccessCode(context.userId);
        await touchLastAppEntry(context.userId);
        return { ok: true as const, allowed: true as const };
      }
      // No invite and no role — remove the account so strangers cannot stay signed in.
      await deleteAuthUser(context.userId, data.user.email);
      return { ok: true as const, allowed: false as const };
    } catch {
      // Transient failures must not eject invited members (including the admin).
      return { ok: false as const, allowed: true as const };
    }
  });

/** Public check before magic-link: only invited people (or existing members) may request sign-in. */
export const canRequestSignIn = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => parse(SignInEmailInput, input))
  .handler(async ({ data }) => {
    const allowed = await emailIsAllowed(data.email);
    return { allowed };
  });

/** Ensure invitee has an account + access code before the invitation letter is composed. */
export const prepareInviteAccess = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => parse(PrepareInviteInput, input))
  .handler(async ({ data, context }) => {
    await requireAdmin(context.userId);
    const origin = originOf(data.origin);
    const uniqueRoles = [...new Set(data.roles)];
    const primary = uniqueRoles.includes("performer") ? "performer" : uniqueRoles[0]!;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error: inviteRowError } = await supabaseAdmin.from("invites").upsert({ email: data.email, role: primary });
    if (inviteRowError) throw new Error(inviteRowError.message);

    if (data.testMode) {
      const code = generateAccessCode();
      return {
        accessCode: code,
        accessUrl: accessSignInUrl(origin, code),
        userId: null as string | null,
        created: false,
      };
    }

    const { userId, created } = await findOrCreateInviteUser({
      email: data.email,
      name: data.name,
      roles: uniqueRoles,
    });
    await rememberRoles(userId, uniqueRoles, data.name);
    await grantRoles(userId, uniqueRoles);
    await supabaseAdmin.from("profiles").upsert({
      id: userId,
      email: data.email,
      display_name: data.name,
    });
    const accessCode = await ensureAccessCode(userId);
    return {
      accessCode,
      accessUrl: accessSignInUrl(origin, accessCode),
      userId,
      created,
    };
  });

/** Sign in with ?id= access code — returns email+code for client password sign-in. */
export const redeemAccessCode = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => parse(AccessCodeInput, input))
  .handler(async ({ data }) => {
    const code = data.id.trim();
    if (!isAccessCode(code)) throw new Error("Invalid access code.");
    const users = await listAllAuthUsers();
    const match = users.find((user) => readAccessCode(user.app_metadata) === code);
    const email = match?.email?.trim().toLowerCase() ?? "";
    if (!match || !email.includes("@")) throw new Error("This access code is not recognized.");
    const roles = await rolesFor(match.id);
    if (roles.size === 0) {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const invite = await supabaseAdmin.from("invites").select("email").ilike("email", email).maybeSingle();
      if (!invite.data && email !== BOOTSTRAP_ADMIN_EMAIL) {
        throw new Error("This access code is not authorized.");
      }
    }
    // Keep Auth password aligned with the published code.
    await ensureAccessCode(match.id);
    return { email, id: code };
  });

/** Admin view: access codes, letter status, and whether each person has entered the app. */
export const listAccessCodeStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireAdmin(context.userId);
    const users = await listAllAuthUsers();
    return users.map((user) => {
      const accessCode = readAccessCode(user.app_metadata);
      const lastAppEntryAt = readLastAppEntryAt(user.app_metadata);
      const lastSignInAt = user.last_sign_in_at ?? null;
      const lastEnteredAt = lastAppEntryAt ?? lastSignInAt;
      return {
        userId: user.id,
        email: user.email?.trim().toLowerCase() ?? null,
        accessCode,
        emailed: accessCode ? accessCodeWasEmailed(user.app_metadata) : false,
        hasEntered: Boolean(lastEnteredAt),
        lastEnteredAt,
      };
    });
  });

export const sendInvite = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => parse(InviteInput, input))
  .handler(async ({ data, context }) => {
    await requireAdmin(context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const redirectTo = `${originOf(data.origin)}/auth`;
    const uniqueRoles = [...new Set(data.roles)];
    const primary = uniqueRoles.includes("performer") ? "performer" : uniqueRoles[0]!;
    const testMode = Boolean(data.testMode);
    const letterOnly = Boolean(data.letterOnly);
    const steps: InviteStep[] = [];
    const admin = await adminEmail(context.userId, context.claims);

    if (testMode && admin) {
      steps.push({ code: "testMode", ok: true, admin, invitee: data.email });
    }

    const { error: inviteRowError } = await supabaseAdmin.from("invites").upsert({ email: data.email, role: primary });
    if (inviteRowError) throw new Error(inviteRowError.message);

    let userId: string | null = null;
    let created = false;
    let emailed = false;
    let accessCode: string | null = null;

    if (testMode) {
      steps.push({ code: "accountSkippedTest", ok: true });
      steps.push({ code: "signinSkippedTest", ok: true });
      accessCode = generateAccessCode();
    } else if (letterOnly) {
      const found = await findOrCreateInviteUser({
        email: data.email,
        name: data.name,
        roles: uniqueRoles,
      });
      userId = found.userId;
      created = found.created;
      steps.push({ code: "accountUpdated", ok: true, email: data.email });
      // Mailto resend only opens the letter in the browser — skip OTP so rate limits
      // do not hang or block the "send letter again" button.
      if (!data.useMailto) {
        const otp = await supabaseAdmin.auth.signInWithOtp({
          email: data.email,
          options: { emailRedirectTo: redirectTo },
        });
        emailed = !otp.error;
        steps.push({ code: "signinSent", ok: emailed, email: data.email });
      }
    } else {
      const invited = await supabaseAdmin.auth.admin.inviteUserByEmail(data.email, {
        data: { full_name: data.name },
        redirectTo,
      });
      if (!invited.error && invited.data.user) {
        userId = invited.data.user.id;
        created = true;
        emailed = true;
        steps.push({ code: "accountCreated", ok: true, email: data.email });
        steps.push({ code: "signinSent", ok: true, email: data.email });
      } else {
        const found = await findOrCreateInviteUser({
          email: data.email,
          name: data.name,
          roles: uniqueRoles,
        });
        userId = found.userId;
        created = found.created;
        if (!data.useMailto) {
          const otp = await supabaseAdmin.auth.signInWithOtp({
            email: data.email,
            options: { emailRedirectTo: redirectTo },
          });
          emailed = !otp.error;
          steps.push({ code: "signinSent", ok: emailed, email: data.email });
        }
        steps.push({ code: "accountUpdated", ok: true, email: data.email });
      }
    }

    if (userId && !testMode) {
      await rememberRoles(userId, uniqueRoles, data.name);
      await grantRoles(userId, uniqueRoles);
      await supabaseAdmin.from("profiles").upsert({
        id: userId,
        email: data.email,
        display_name: data.name,
      });
      accessCode = await ensureAccessCode(userId);
      if (data.markAccessCodeEmailed) await markAccessCodeEmailed(userId);
    }

    const status = testMode
      ? ("saved" as const)
      : !userId
        ? ("saved" as const)
        : emailed || (letterOnly && data.useMailto)
          ? created
            ? ("invited" as const)
            : ("updated" as const)
          : ("saved" as const);
    if (data.useMailto) {
      return {
        status,
        steps,
        letterSent: false,
        copySent: false,
        copyTo: admin,
        letterTo: null,
        from: null,
        useMailto: true as const,
        accessCode,
        accessUrl: accessCode ? accessSignInUrl(originOf(data.origin), accessCode) : null,
      };
    }

    const [{ data: profileRows }, { data: roleRows }] = await Promise.all([
      supabaseAdmin.from("profiles").select("id, display_name, email"),
      supabaseAdmin.from("user_roles").select("user_id, role"),
    ]);
    if (!accessCode && userId && !testMode) accessCode = await ensureAccessCode(userId);
    const letter = inviteLetter({
      name: data.name,
      email: data.email,
      roles: uniqueRoles,
      landingUrl: landingPageUrl(originOf(data.origin)),
      language: data.language,
      inviter: resolveConcertInviter(profileRows ?? [], roleRows ?? []),
      accessCode: accessCode ?? undefined,
      accessUrl: accessCode ? accessSignInUrl(originOf(data.origin), accessCode) : undefined,
    });
    const delivery = await sendInvitationLetters({
      to: data.email,
      copyTo: admin,
      subject: letter.subject,
      text: letter.text,
      html: letter.html,
      language: data.language,
      testMode,
    });
    if (userId && !testMode && delivery.letterSent) await markAccessCodeEmailed(userId);
    return {
      status,
      ...delivery,
      useMailto: false as const,
      accessCode,
      accessUrl: accessCode ? accessSignInUrl(originOf(data.origin), accessCode) : null,
    };
  });

async function adminEmail(userId: string, claims: { email?: unknown }): Promise<string | null> {
  const claimed = typeof claims.email === "string" ? claims.email.trim().toLowerCase() : "";
  if (claimed.includes("@")) return claimed;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const adminUser = await supabaseAdmin.auth.admin.getUserById(userId);
  const email = adminUser.data.user?.email?.trim().toLowerCase() ?? "";
  return email.includes("@") ? email : null;
}

async function sendInvitationLetters(input: {
  to: string;
  copyTo: string | null;
  subject: string;
  text: string;
  html: string;
  language: "en" | "he";
  testMode: boolean;
}): Promise<{
  letterSent: boolean;
  copySent: boolean;
  copyTo: string | null;
  letterTo: string | null;
  from: string | null;
  steps: InviteStep[];
}> {
  const key = process.env["LOVABLE_API_KEY"];
  const from = process.env["LOVABLE_EMAIL_FROM"]?.trim() || null;
  const domain = process.env["LOVABLE_SENDER_DOMAIN"]?.trim() || from?.match(/@([^@>\s]+)/)?.[1];
  const steps: InviteStep[] = [];
  const copyTo = input.copyTo && input.copyTo !== input.to ? input.copyTo : null;

  if (from) steps.push({ code: "sender", ok: true, from });
  if (!key || !from || !domain) {
    steps.push({ code: "emailConfigMissing", ok: false });
    return { letterSent: false, copySent: false, copyTo, letterTo: null, from, steps };
  }

  const { sendLovableEmail } = await import("@lovable.dev/email-js");
  const base = {
    from,
    sender_domain: domain,
    html: input.html,
    text: input.text,
    purpose: "transactional" as const,
  };

  if (input.testMode) {
    if (!input.copyTo) {
      steps.push({ code: "letterFailed", ok: false, email: input.to });
      return { letterSent: false, copySent: false, copyTo: null, letterTo: null, from, steps };
    }
    const prefix = input.language === "he" ? "ניסוי: " : "TEST: ";
    try {
      await sendLovableEmail(
        {
          ...base,
          to: input.copyTo,
          subject: `${prefix}${input.subject}`,
          label: "invite-test",
          idempotency_key: `invite-test-${input.copyTo}-${crypto.randomUUID()}`,
        },
        { apiKey: key },
      );
      steps.push({ code: "letterSent", ok: true, email: input.copyTo });
      steps.push({ code: "copySkippedTest", ok: true });
      return { letterSent: true, copySent: false, copyTo: input.copyTo, letterTo: input.copyTo, from, steps };
    } catch (error) {
      console.error(error instanceof Error ? error.message : "Invitation test letter failed");
      steps.push({ code: "letterFailed", ok: false, email: input.copyTo });
      return { letterSent: false, copySent: false, copyTo: input.copyTo, letterTo: null, from, steps };
    }
  }

  let letterSent = false;
  let copySent = false;
  try {
    await sendLovableEmail(
      {
        ...base,
        to: input.to,
        subject: input.subject,
        label: "invite",
        idempotency_key: `invite-${input.to}-${crypto.randomUUID()}`,
      },
      { apiKey: key },
    );
    letterSent = true;
    steps.push({ code: "letterSent", ok: true, email: input.to });
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Invitation letter failed");
    steps.push({ code: "letterFailed", ok: false, email: input.to });
  }

  if (!copyTo) {
    if (input.copyTo && input.copyTo === input.to) steps.push({ code: "copySkippedSame", ok: true });
  } else {
    try {
      const prefix = input.language === "he" ? "עותק: " : "Copy: ";
      await sendLovableEmail(
        {
          ...base,
          to: copyTo,
          subject: `${prefix}${input.subject}`,
          label: "invite-copy",
          idempotency_key: `invite-copy-${copyTo}-${crypto.randomUUID()}`,
        },
        { apiKey: key },
      );
      copySent = true;
      steps.push({ code: "copySent", ok: true, email: copyTo });
    } catch (error) {
      console.error(error instanceof Error ? error.message : "Invitation copy failed");
      steps.push({ code: "copyFailed", ok: false, email: copyTo });
    }
  }

  return { letterSent, copySent, copyTo, letterTo: letterSent ? input.to : null, from, steps };
}

export const setPersonRole = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => parse(RoleChangeInput, input))
  .handler(async ({ data, context }) => {
    await requireAdmin(context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    if (data.grant) {
      const { error } = await supabaseAdmin.from("user_roles").insert({ user_id: data.userId, role: data.role });
      if (error && !/duplicate|unique/i.test(error.message)) throw new Error(error.message);
    } else {
      const removed = await supabaseAdmin.from("user_roles").delete().eq("user_id", data.userId).eq("role", data.role);
      if (removed.error) throw new Error(removed.error.message);
    }
    const listed = await supabaseAdmin.from("user_roles").select("role").eq("user_id", data.userId);
    if (listed.error) throw new Error(listed.error.message);
    const roles = (listed.data ?? []).map((row) => row.role).filter((role): role is AssignableRole => isAssignableRole(role));
    await rememberRoles(data.userId, roles);
    return { ok: true as const };
  });

export const discardInvite = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => parse(RemoveInviteInput, input))
  .handler(async ({ data, context }) => {
    await requireAdmin(context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const removed = await supabaseAdmin.from("invites").delete().eq("email", data.email);
    if (removed.error) throw new Error(removed.error.message);
    return { ok: true as const };
  });

/** Admin removes a signed-in person (and their auth account). Cannot remove the admin. */
export const removePerson = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => parse(RemovePersonInput, input))
  .handler(async ({ data, context }) => {
    await requireAdmin(context.userId);
    if (data.userId === context.userId) throw new Error("You cannot remove yourself.");
    const roles = await rolesFor(data.userId);
    if (roles.has("admin")) throw new Error("The admin cannot be removed.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: profile } = await supabaseAdmin.from("profiles").select("email").eq("id", data.userId).maybeSingle();
    await deleteAuthUser(data.userId, profile?.email);
    return { ok: true as const };
  });

/** Admin deletes every signed-in account that has no role (uninvited or fully revoked). */
export const purgeUninvited = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireAdmin(context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [{ data: profiles, error: profileError }, { data: roleRows, error: roleError }] = await Promise.all([
      supabaseAdmin.from("profiles").select("id, email"),
      supabaseAdmin.from("user_roles").select("user_id, role"),
    ]);
    if (profileError) throw new Error(profileError.message);
    if (roleError) throw new Error(roleError.message);
    const withRoles = new Set((roleRows ?? []).map((row) => row.user_id));
    let removed = 0;
    for (const profile of profiles ?? []) {
      if (profile.id === context.userId) continue;
      if (withRoles.has(profile.id)) continue;
      await deleteAuthUser(profile.id, profile.email);
      removed += 1;
    }
    return { ok: true as const, removed };
  });

export const writeProgram = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => parse(WriteInput, input))
  .handler(async ({ data, context }) => {
    const roles = await rolesFor(context.userId);
    const canManage = roles.has("admin") || roles.has("manager") || roles.has("performer");
    const canAnnounce = canManage || roles.has("announcer");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    if (data.kind === "items") {
      if (!canManage) throw new Error("You cannot change the program.");
      const removed = await supabaseAdmin.from("program_items").delete().not("id", "is", null);
      if (removed.error) throw new Error(removed.error.message);
      if (data.items.length) {
        const inserted = await supabaseAdmin.from("program_items").insert(
          data.items.map((item) => ({
            kind: item.kind,
            piece_id: item.kind === "piece" ? item.piece_id : null,
            break_minutes: item.break_minutes,
            position: item.position,
          })),
        );
        if (inserted.error) throw new Error(inserted.error.message);
      }
      return { ok: true as const };
    }

    const keys = Object.keys(data.patch);
    const openingOnly = keys.every((key) => key === "opening_announcement" || key === "opening_sec");
    if (!(canManage || (canAnnounce && openingOnly))) throw new Error("You cannot change these settings.");
    const patch: {
      opening_announcement?: string;
      opening_sec?: number;
      changeover_sec?: number;
      start_time?: string;
    } = {};
    if (data.patch.opening_announcement !== undefined) patch.opening_announcement = data.patch.opening_announcement;
    if (data.patch.opening_sec !== undefined) patch.opening_sec = data.patch.opening_sec;
    if (data.patch.changeover_sec !== undefined) patch.changeover_sec = data.patch.changeover_sec;
    if (data.patch.start_time !== undefined) patch.start_time = data.patch.start_time;
    const updated = await supabaseAdmin.from("concert_settings").update(patch).eq("id", 1);
    if (updated.error) throw new Error(updated.error.message);
    return { ok: true as const };
  });

const LivePlanningInput = z.object({
  active: z.boolean(),
});

const LIVE_PLANNING_PATH = "live-planning/state.json";

/** Admin turns shared live planning on or off for everyone on the board. */
export const setLivePlanning = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => parse(LivePlanningInput, input))
  .handler(async ({ data, context }) => {
    await requireAdmin(context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const state = data.active
      ? { active: true as const, by: context.userId, at: new Date().toISOString() }
      : { active: false as const, by: null, at: null };
    const body = new Blob([JSON.stringify(state)], { type: "application/json" });
    const { error } = await supabaseAdmin.storage.from("audio").upload(LIVE_PLANNING_PATH, body, {
      contentType: "application/json",
      cacheControl: "0",
      upsert: true,
    });
    if (error) throw new Error(error.message);
    return state;
  });

export const getLivePlanning = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin.storage.from("audio").download(LIVE_PLANNING_PATH);
    if (error) {
      if (/not found|404/i.test(error.message)) return { active: false as const, by: null, at: null };
      throw new Error(error.message);
    }
    try {
      const parsed = JSON.parse(await data.text()) as { active?: boolean; by?: string | null; at?: string | null };
      return {
        active: Boolean(parsed.active),
        by: typeof parsed.by === "string" ? parsed.by : null,
        at: typeof parsed.at === "string" ? parsed.at : null,
      };
    } catch {
      return { active: false as const, by: null, at: null };
    }
  });

const PieceFields = z.object({
  title: z.string().trim().min(1).max(200),
  composer: z.string().trim().max(200),
  duration_sec: z.number().int().min(0).max(24 * 60 * 60),
  announce_sec: z.number().int().min(0).max(60 * 60),
  applause_sec: z.number().int().min(0).max(60 * 60),
  announcement: z.string().max(8000),
  links: z.array(z.string().max(2000)).max(40),
  taught_by_alexandra: z.boolean(),
  audio_path: z.string().nullable(),
});

const SavePieceInput = z.object({
  id: z.string().uuid().nullable(),
  ownerId: z.string().uuid(),
  fields: PieceFields,
});

const DeletePieceInput = z.object({
  id: z.string().uuid(),
});

async function mayEditPiece(userId: string, ownerId: string) {
  if (userId === ownerId) return true;
  const roles = await rolesFor(userId);
  return roles.has("admin") || roles.has("manager");
}

/** Owner, admin, or manager can create/update a piece (admin can try AI name fixes on any list). */
export const savePiece = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => parse(SavePieceInput, input))
  .handler(async ({ data, context }) => {
    if (!(await mayEditPiece(context.userId, data.ownerId))) {
      throw new Error("You cannot edit this piece list.");
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    if (data.id) {
      const existing = await supabaseAdmin.from("pieces").select("id, owner_id").eq("id", data.id).maybeSingle();
      if (existing.error) throw new Error(existing.error.message);
      if (!existing.data) throw new Error("Piece not found.");
      if (existing.data.owner_id !== data.ownerId) throw new Error("Piece owner mismatch.");
      const updated = await supabaseAdmin.from("pieces").update(data.fields).eq("id", data.id);
      if (updated.error) throw new Error(updated.error.message);
      return { id: data.id };
    }
    const inserted = await supabaseAdmin
      .from("pieces")
      .insert({ ...data.fields, owner_id: data.ownerId, position: Date.now() % 1e9 })
      .select("id")
      .single();
    if (inserted.error) throw new Error(inserted.error.message);
    return { id: inserted.data.id as string };
  });

export const deletePiece = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => parse(DeletePieceInput, input))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const existing = await supabaseAdmin.from("pieces").select("id, owner_id").eq("id", data.id).maybeSingle();
    if (existing.error) throw new Error(existing.error.message);
    if (!existing.data) return { ok: true as const };
    if (!(await mayEditPiece(context.userId, existing.data.owner_id))) {
      throw new Error("You cannot remove this piece.");
    }
    const removed = await supabaseAdmin.from("pieces").delete().eq("id", data.id);
    if (removed.error) throw new Error(removed.error.message);
    return { ok: true as const };
  });
