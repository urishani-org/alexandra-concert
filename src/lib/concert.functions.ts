import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { isAssignableRole, type AssignableRole } from "@/lib/roles";

const InviteInput = z.object({
  email: z.string().trim().toLowerCase().email(),
  name: z.string().trim().min(1).max(80),
  roles: z.array(z.enum(["performer", "manager", "announcer"])).min(1).max(3),
  origin: z.string().url(),
});

const ItemInput = z.object({
  kind: z.enum(["piece", "break"]),
  piece_id: z.string().uuid().nullable(),
  break_minutes: z.number().int().min(0).max(240),
  position: z.number().int().min(0).max(500),
});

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
      if (error || !data.user) return { ok: false as const };
      const metadata = data.user.user_metadata ?? {};
      const listed = metadata["roles"];
      const roles = Array.isArray(listed) ? listed.filter((role): role is AssignableRole => typeof role === "string" && isAssignableRole(role)) : [];
      if (roles.length) await grantRoles(context.userId, roles);
      const fullName = metadata["full_name"];
      const name = typeof fullName === "string" ? fullName.trim() : "";
      if (name) {
        await supabaseAdmin.from("profiles").update({ display_name: name }).eq("id", context.userId);
      }
      return { ok: true as const };
    } catch {
      return { ok: false as const };
    }
  });

export const sendInvite = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => parse(InviteInput, input))
  .handler(async ({ data, context }) => {
    const roles = await rolesFor(context.userId);
    if (!roles.has("admin")) throw new Error("Only the admin can invite.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const redirectTo = `${originOf(data.origin)}/auth`;
    const uniqueRoles = [...new Set(data.roles)];
    const primary = uniqueRoles.includes("performer") ? "performer" : uniqueRoles[0]!;

    const { error: inviteRowError } = await supabaseAdmin.from("invites").upsert({ email: data.email, role: primary });
    if (inviteRowError) throw new Error(inviteRowError.message);

    let userId: string | null = null;
    let created = false;
    let emailed = false;

    const invited = await supabaseAdmin.auth.admin.inviteUserByEmail(data.email, {
      data: { full_name: data.name, roles: uniqueRoles },
      redirectTo,
    });
    if (!invited.error && invited.data.user) {
      userId = invited.data.user.id;
      created = true;
      emailed = true;
    } else {
      const { data: profile } = await supabaseAdmin.from("profiles").select("id").ilike("email", data.email).maybeSingle();
      if (profile) {
        userId = profile.id;
        await supabaseAdmin.auth.admin.updateUserById(userId, {
          user_metadata: { full_name: data.name, roles: uniqueRoles },
        });
        const otp = await supabaseAdmin.auth.signInWithOtp({
          email: data.email,
          options: { emailRedirectTo: redirectTo },
        });
        emailed = !otp.error;
      }
    }

    if (userId) {
      await grantRoles(userId, uniqueRoles);
      await supabaseAdmin.from("profiles").upsert({
        id: userId,
        email: data.email,
        display_name: data.name,
      });
    }

    const status = !userId ? "saved" : emailed ? (created ? "invited" : "updated") : "saved";
    return { status } as const;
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
