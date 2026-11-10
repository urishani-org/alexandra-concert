import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ArrowLeft, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { LanguageToggle } from "@/components/concert/LanguageToggle";
import { AiAssist } from "@/components/concert/AiAssist";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { sendInvite } from "@/lib/concert.functions";
import { must, useInvalidate, useProfiles, useRoles, type AppRole } from "@/lib/data";
import { useI18n } from "@/lib/i18n";
import { fill, type MessageKey } from "@/lib/messages";
import { ASSIGNABLE_ROLES, type AssignableRole } from "@/lib/roles";

export const Route = createFileRoute("/_authenticated/admin")({
  head: () => ({
    meta: [
      { title: "People — Concert in Memory of Alexandra" },
      { name: "description", content: "Invite the people who plan the concert." },
      { property: "og:title", content: "People — Concert in Memory of Alexandra" },
      { property: "og:description", content: "Invite the people who plan the concert." },
    ],
  }),
  component: AdminPage,
});

const ROLE_LABEL: Record<AssignableRole, MessageKey> = {
  performer: "rolePerformer",
  manager: "roleManager",
  announcer: "roleAnnouncer",
};

function AdminPage() {
  const { user } = Route.useRouteContext();
  const { t } = useI18n();
  const refresh = useInvalidate();
  const roles = useRoles();
  const profiles = useProfiles();
  const invites = useQuery({
    queryKey: ["invites"],
    queryFn: () => must<{ email: string; role: AppRole }[]>(supabase.from("invites").select("email, role").order("created_at")),
  });
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [picked, setPicked] = useState<AssignableRole[]>(["performer"]);
  const [sending, setSending] = useState(false);

  const isAdmin = (roles.data ?? []).some((role) => role.user_id === user.id && role.role === "admin");
  if (roles.isLoading) return null;
  if (!isAdmin) return <p className="p-10 text-center text-muted-foreground">{t("onlyAdmin")}</p>;

  function toggleRole(role: AssignableRole) {
    setPicked((current) => (current.includes(role) ? current.filter((item) => item !== role) : [...current, role]));
  }

  async function invite() {
    const address = email.trim().toLowerCase();
    if (!name.trim()) { toast.error(t("needPersonName")); return; }
    if (!/^\S+@\S+\.\S+$/.test(address)) { toast.error(t("badEmail")); return; }
    if (picked.length === 0) { toast.error(t("needRole")); return; }
    setSending(true);
    try {
      const result = await sendInvite({
        data: { email: address, name: name.trim(), roles: picked, origin: window.location.origin },
      });
      const key = result.status === "invited" ? "invited" : result.status === "updated" ? "inviteUpdated" : "inviteNoEmail";
      toast.success(fill(t(key), { email: address }));
      setEmail("");
      setName("");
      refresh("invites", "roles", "profiles");
    } catch (error) {
      const primary = picked.includes("performer") ? "performer" : picked[0]!;
      const { error: fallback } = await supabase.from("invites").upsert({ email: address, role: primary });
      if (fallback) toast.error(error instanceof Error ? error.message : t("inviteFailed"));
      else {
        toast.message(t("inviteNoEmail"));
        setEmail("");
        setName("");
        refresh("invites");
      }
    } finally {
      setSending(false);
    }
  }

  async function removeRole(id: string) {
    await supabase.from("user_roles").delete().eq("id", id);
    refresh("roles");
  }
  async function addRole(userId: string, role: AssignableRole) {
    const { error } = await supabase.from("user_roles").insert({ user_id: userId, role });
    if (error) toast.error(error.message);
    refresh("roles");
  }
  async function removeInvite(address: string) {
    await supabase.from("invites").delete().eq("email", address);
    refresh("invites");
  }

  const knownEmails = new Set((profiles.data ?? []).map((profile) => profile.email?.toLowerCase()).filter(Boolean));
  const pending = (invites.data ?? []).filter((invite) => !knownEmails.has(invite.email.toLowerCase()));

  return (
    <main className="mx-auto max-w-3xl px-4 py-8">
      <div className="flex items-center justify-between gap-3">
        <Button asChild variant="ghost" size="sm"><Link to="/concert"><ArrowLeft className="rtl:rotate-180" /> {t("back")}</Link></Button>
        <LanguageToggle />
      </div>
      <h1 className="mt-4 text-3xl">{t("peopleTitle")}</h1>

      <section className="mt-6 rounded-2xl border bg-paper p-5 shadow-soft">
        <h2 className="text-xl">{t("inviteTitle")}</h2>
        <p className="text-sm text-muted-foreground">{t("inviteHelp")}</p>
        <div className="mt-3 grid gap-2">
          <div className="flex items-center gap-2">
            <Input className="min-w-0 flex-1" placeholder={t("personPlaceholder")} aria-label={t("personName")} value={name} onChange={(event) => setName(event.target.value)} />
            <AiAssist value={name} onChange={setName} purpose="person" />
          </div>
          <Input placeholder={t("emailPlaceholder")} value={email} onChange={(event) => setEmail(event.target.value)} />
          <div className="flex flex-wrap gap-3">
            {ASSIGNABLE_ROLES.map((role) => (
              <label key={role} className="flex items-center gap-2 text-sm">
                <Checkbox checked={picked.includes(role)} onCheckedChange={() => toggleRole(role)} />
                {t(ROLE_LABEL[role])}
              </label>
            ))}
          </div>
          <div>
            <Button onClick={invite} disabled={sending}>{sending ? t("inviting") : t("invite")}</Button>
          </div>
        </div>
        <p className="mt-3 text-xs text-muted-foreground">{t("roleHint")}</p>
        {pending.length > 0 && (
          <ul className="mt-4 divide-y text-sm">
            <li className="pb-1 text-xs uppercase tracking-wider text-muted-foreground">{t("pending")}</li>
            {pending.map((invite) => (
              <li key={invite.email} className="flex items-center justify-between py-2">
                <span>{invite.email} <span className="text-muted-foreground">· {t(invite.role === "admin" ? "roleAdmin" : ROLE_LABEL[invite.role])}</span></span>
                <Button variant="ghost" size="icon" className="size-7" title={t("removeInvite")} onClick={() => removeInvite(invite.email)}><Trash2 /></Button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-6 rounded-2xl border bg-paper p-5 shadow-soft">
        <h2 className="text-xl">{t("signedIn")}</h2>
        <ul className="mt-3 divide-y">
          {(profiles.data ?? []).map((profile) => {
            const mine = (roles.data ?? []).filter((role) => role.user_id === profile.id);
            const admin = mine.some((role) => role.role === "admin");
            return (
              <li key={profile.id} className="py-3">
                <div className="font-medium">{profile.display_name} <span className="text-sm font-normal text-muted-foreground">{profile.email}</span></div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {admin && <span className="rounded-md bg-primary px-3 py-1 text-xs text-primary-foreground">{t("roleAdmin")}</span>}
                  {ASSIGNABLE_ROLES.map((role) => {
                    const row = mine.find((item) => item.role === role);
                    return (
                      <Button key={role} size="sm" variant={row ? "default" : "outline"} onClick={() => (row ? removeRole(row.id) : addRole(profile.id, role))}>
                        {t(ROLE_LABEL[role])}
                      </Button>
                    );
                  })}
                </div>
              </li>
            );
          })}
        </ul>
        <p className="mt-3 text-xs text-muted-foreground">{t("accessHint")}</p>
      </section>
    </main>
  );
}
