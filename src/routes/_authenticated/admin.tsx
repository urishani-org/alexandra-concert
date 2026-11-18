import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ArrowLeft, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { LanguageToggle } from "@/components/concert/LanguageToggle";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { discardInvite, sendInvite, setPersonRole } from "@/lib/concert.functions";
import { must, useInvalidate, useProfiles, useRoles, type AppRole } from "@/lib/data";
import { useI18n } from "@/lib/i18n";
import { inviteLetter, landingPageUrl } from "@/lib/invite-letter";
import { fill, type Lang, type MessageKey } from "@/lib/messages";
import { ASSIGNABLE_ROLES, type AssignableRole } from "@/lib/roles";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/admin")({
  beforeLoad: async () => {
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) throw redirect({ to: "/auth" });
    const { data } = await supabase.from("user_roles").select("role").eq("user_id", auth.user.id).eq("role", "admin").maybeSingle();
    if (!data) throw redirect({ to: "/concert" });
  },
  head: () => ({
    meta: [
      { title: "People — Alexandra Memorial Concert" },
      { name: "description", content: "Invite the people who plan the concert." },
      { property: "og:title", content: "People — Alexandra Memorial Concert" },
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

function InvitationPreview({
  name,
  email,
  roles,
  language,
  sending,
  onCancel,
  onSend,
  previewLabel,
  cancelLabel,
  sendLabel,
}: {
  name: string;
  email: string;
  roles: AssignableRole[];
  language: Lang;
  sending: boolean;
  onCancel: () => void;
  onSend: () => void;
  previewLabel: string;
  cancelLabel: string;
  sendLabel: string;
}) {
  const landingUrl = landingPageUrl(window.location.origin);
  const letter = inviteLetter({ name, email, roles, landingUrl, language });
  const splitAt = letter.text.indexOf(landingUrl);
  const before = splitAt >= 0 ? letter.text.slice(0, splitAt) : letter.text;
  const after = splitAt >= 0 ? letter.text.slice(splitAt + landingUrl.length) : "";
  return (
    <div className="rounded-xl border bg-background p-4" dir={language === "he" ? "rtl" : "ltr"}>
      <p className="text-sm text-muted-foreground">{previewLabel}</p>
      <p className="mt-3 text-sm font-medium">{letter.subject}</p>
      <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed">
        {before}
        {splitAt >= 0 && (
          <a className="underline" dir="ltr" href={landingUrl}>
            {landingUrl}
          </a>
        )}
        {after}
      </p>
      <div className="mt-4 flex gap-2">
        <Button type="button" variant="ghost" onClick={onCancel} disabled={sending}>
          {cancelLabel}
        </Button>
        <Button type="button" onClick={onSend} disabled={sending}>
          {sendLabel}
        </Button>
      </div>
    </div>
  );
}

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
  const [letterLang, setLetterLang] = useState<Lang>("he");
  const [sending, setSending] = useState(false);
  const [reviewing, setReviewing] = useState(false);

  const isAdmin = (roles.data ?? []).some((role) => role.user_id === user.id && role.role === "admin");
  if (roles.isLoading) return null;
  if (!isAdmin) return <p className="p-10 text-center text-muted-foreground">{t("onlyAdmin")}</p>;

  function toggleRole(role: AssignableRole) {
    setPicked((current) => (current.includes(role) ? current.filter((item) => item !== role) : [...current, role]));
  }

  function formReady(): { address: string; person: string } | null {
    const address = email.trim().toLowerCase();
    const person = name.trim();
    if (!person) { toast.error(t("needPersonName")); return null; }
    if (!/^\S+@\S+\.\S+$/.test(address)) { toast.error(t("badEmail")); return null; }
    if (picked.length === 0) { toast.error(t("needRole")); return null; }
    return { address, person };
  }

  function openReview() {
    if (!formReady()) return;
    setReviewing(true);
  }

  async function invite() {
    const ready = formReady();
    if (!ready) return;
    const { address, person } = ready;
    setSending(true);
    try {
      const result = await sendInvite({
        data: { email: address, name: person, roles: picked, origin: window.location.origin, language: letterLang },
      });
      const key = result.status === "invited" ? "invited" : result.status === "updated" ? "inviteUpdated" : "inviteNoEmail";
      toast.success(`${fill(t(key), { email: address })} ${t(result.copied ? "inviteCopied" : "inviteNotCopied")}`);
      setEmail("");
      setName("");
      setReviewing(false);
      refresh("invites", "roles", "profiles");
    } catch (error) {
      const primary = picked.includes("performer") ? "performer" : picked[0]!;
      const { error: fallback } = await supabase.from("invites").upsert({ email: address, role: primary });
      if (fallback) toast.error(error instanceof Error ? error.message : t("inviteFailed"));
      else {
        toast.message(t("inviteNoEmail"));
        setEmail("");
        setName("");
        setReviewing(false);
        refresh("invites");
      }
    } finally {
      setSending(false);
    }
  }

  async function changeRole(userId: string, role: AssignableRole, grant: boolean) {
    try {
      await setPersonRole({ data: { userId, role, grant } });
    } catch (error) {
      const result = grant
        ? await supabase.from("user_roles").insert({ user_id: userId, role })
        : await supabase.from("user_roles").delete().eq("user_id", userId).eq("role", role);
      if (result.error && !/duplicate|unique/i.test(result.error.message)) {
        toast.error(error instanceof Error ? error.message : result.error.message);
      }
    }
    refresh("roles");
  }
  async function removeInvite(address: string) {
    try {
      await discardInvite({ data: { email: address } });
    } catch (error) {
      const { error: fallback } = await supabase.from("invites").delete().eq("email", address);
      if (fallback) toast.error(error instanceof Error ? error.message : fallback.message);
    }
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
          <Input value={name} onChange={(event) => setName(event.target.value)} placeholder={t("personPlaceholder")} aria-label={t("personName")} />
          <Input placeholder={t("emailPlaceholder")} value={email} onChange={(event) => setEmail(event.target.value)} />
          <div className="flex flex-wrap gap-3">
            {ASSIGNABLE_ROLES.map((role) => (
              <label key={role} className="flex items-center gap-2 text-sm">
                <Checkbox checked={picked.includes(role)} onCheckedChange={() => toggleRole(role)} />
                {t(ROLE_LABEL[role])}
              </label>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-muted-foreground">{t("inviteLetterLang")}</span>
            <div className="inline-flex rounded-md border bg-background p-0.5" role="group" aria-label={t("inviteLetterLang")}>
              <button
                type="button"
                className={cn("rounded px-2 py-1 text-xs", letterLang === "he" ? "bg-primary text-primary-foreground" : "text-muted-foreground")}
                onClick={() => setLetterLang("he")}
                aria-pressed={letterLang === "he"}
              >
                {t("hebrew")}
              </button>
              <button
                type="button"
                className={cn("rounded px-2 py-1 text-xs", letterLang === "en" ? "bg-primary text-primary-foreground" : "text-muted-foreground")}
                onClick={() => setLetterLang("en")}
                aria-pressed={letterLang === "en"}
              >
                {t("english")}
              </button>
            </div>
          </div>
          {!reviewing ? (
            <div>
              <Button onClick={openReview} disabled={sending}>{t("invite")}</Button>
            </div>
          ) : (
            <InvitationPreview
              name={name.trim()}
              email={email.trim().toLowerCase()}
              roles={picked}
              language={letterLang}
              sending={sending}
              onCancel={() => setReviewing(false)}
              onSend={invite}
              previewLabel={t("invitePreview")}
              cancelLabel={t("cancel")}
              sendLabel={sending ? t("inviting") : t("sendLetter")}
            />
          )}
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
                      <Button key={role} size="sm" variant={row ? "default" : "outline"} onClick={() => changeRole(profile.id, role, !row)}>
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
