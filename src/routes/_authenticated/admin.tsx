import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ArrowLeft, Mail, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { LanguageToggle } from "@/components/concert/LanguageToggle";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  discardInvite,
  listAccessCodeStatus,
  prepareInviteAccess,
  purgeUninvited,
  removePerson,
  sendInvite,
  setPersonRole,
  type InviteStep,
} from "@/lib/concert.functions";
import { must, useInvalidate, useProfiles, useRoles, type AppRole } from "@/lib/data";
import { useI18n } from "@/lib/i18n";
import {
  gmailComposeUrl,
  inviteLetter,
  inviteMailto,
  landingPageUrl,
  openExternalUrl,
  openInviteLetterHtmlTab,
  resolveConcertInviter,
  type ConcertInviter,
} from "@/lib/invite-letter";
import { fill, type Lang, type MessageKey } from "@/lib/messages";
import { ASSIGNABLE_ROLES, isAssignableRole, type AssignableRole } from "@/lib/roles";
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

function describeStep(step: InviteStep, t: (key: MessageKey) => string): string {
  switch (step.code) {
    case "sender":
      return fill(t("inviteStepSender"), { from: step.from });
    case "emailConfigMissing":
      return t("inviteStepConfigMissing");
    case "testMode":
      return fill(t("inviteStepTestMode"), { admin: step.admin, invitee: step.invitee });
    case "accountCreated":
      return fill(t("inviteStepAccountCreated"), { email: step.email });
    case "accountUpdated":
      return fill(t("inviteStepAccountUpdated"), { email: step.email });
    case "accountSaved":
      return fill(t("inviteStepAccountSaved"), { email: step.email });
    case "accountSkippedTest":
      return t("inviteStepAccountSkippedTest");
    case "signinSent":
      return fill(t(step.ok ? "inviteStepSigninSent" : "inviteStepSigninFailed"), { email: step.email });
    case "signinSkippedTest":
      return t("inviteStepSigninSkippedTest");
    case "letterSent":
      return fill(t("inviteStepLetterSent"), { email: step.email });
    case "letterFailed":
      return fill(t("inviteStepLetterFailed"), { email: step.email });
    case "copySent":
      return fill(t("inviteStepCopySent"), { email: step.email });
    case "copyFailed":
      return fill(t("inviteStepCopyFailed"), { email: step.email });
    case "copySkippedSame":
      return t("inviteStepCopySkippedSame");
    case "copySkippedTest":
      return t("inviteStepCopySkippedTest");
    case "mailtoOpened":
      return step.cc
        ? fill(t("inviteStepMailtoOpenedCc"), { email: step.email, cc: step.cc })
        : fill(t("inviteStepMailtoOpened"), { email: step.email });
    case "mailtoFailed":
      return fill(t("inviteStepMailtoFailed"), { email: step.email });
    case "letterTabOpened":
      return t("inviteStepLetterTabOpened");
  }
}

function InvitationPreview({
  name,
  email,
  adminEmail,
  roles,
  language,
  inviter,
  testMode,
  sending,
  accessCode,
  accessUrl,
  onCancel,
  onSend,
  previewLabel,
  cancelLabel,
  sendLabel,
}: {
  name: string;
  email: string;
  adminEmail: string;
  roles: AssignableRole[];
  language: Lang;
  inviter: ConcertInviter;
  testMode: boolean;
  sending: boolean;
  accessCode?: string | undefined;
  accessUrl?: string | undefined;
  onCancel: () => void;
  onSend: () => void;
  previewLabel: string;
  cancelLabel: string;
  sendLabel: string;
}) {
  const landingUrl = landingPageUrl(window.location.origin);
  const letter = inviteLetter({ name, email, roles, landingUrl, language, inviter, accessCode, accessUrl });
  const rtl = language === "he";
  const deliverTo = testMode ? adminEmail || "—" : email;
  const copyLine = testMode ? null : adminEmail || "—";
  return (
    <div
      className="rounded-xl border bg-background p-4"
      dir={rtl ? "rtl" : "ltr"}
      style={{ direction: rtl ? "rtl" : "ltr", textAlign: rtl ? "right" : "left" }}
    >
      <p className="text-sm text-muted-foreground">{previewLabel}</p>
      <p className="mt-1 text-xs text-muted-foreground" dir="ltr" style={{ textAlign: "left" }}>
        {testMode
          ? `mailto → ${deliverTo}`
          : `mailto → ${deliverTo}${copyLine ? ` · cc → ${copyLine}` : ""}`}
      </p>
      <p className="mt-3 text-sm font-medium">{letter.subject}</p>
      <div
        className="mt-2 text-sm leading-relaxed [&_a]:underline"
        dir={rtl ? "rtl" : "ltr"}
        style={{ direction: rtl ? "rtl" : "ltr", textAlign: rtl ? "right" : "left", unicodeBidi: "embed" }}
        dangerouslySetInnerHTML={{ __html: letter.html }}
      />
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
  const { t, lang } = useI18n();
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
  const [testMode, setTestMode] = useState(false);
  const [letterOnly, setLetterOnly] = useState(false);
  const [sending, setSending] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [report, setReport] = useState<InviteStep[] | null>(null);
  const [draftAccess, setDraftAccess] = useState<{ accessCode: string; accessUrl: string } | null>(null);
  const adminAddress = user.email?.trim().toLowerCase() ?? "";
  const concertInviter = resolveConcertInviter(profiles.data ?? [], roles.data ?? []);
  const accessCodes = useQuery({
    queryKey: ["access-codes"],
    queryFn: () => listAccessCodeStatus(),
  });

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

  async function openReview() {
    const ready = formReady();
    if (!ready) return;
    setLetterOnly(false);
    setSending(true);
    try {
      const prep = await prepareInviteAccess({
        data: {
          email: ready.address,
          name: ready.person,
          roles: picked,
          origin: window.location.origin,
          testMode,
        },
      });
      setDraftAccess({ accessCode: prep.accessCode, accessUrl: prep.accessUrl });
      setReviewing(true);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("inviteFailed"));
    } finally {
      setSending(false);
    }
  }

  function openInviteMailto(
    address: string,
    person: string,
    roles: AssignableRole[],
    access?: { accessCode: string; accessUrl: string },
  ): InviteStep {
    if (testMode && !adminAddress) {
      return { code: "mailtoFailed", ok: false, email: address };
    }
    const letter = inviteLetter({
      name: person,
      email: address,
      roles,
      landingUrl: landingPageUrl(window.location.origin),
      language: letterLang,
      inviter: concertInviter,
      accessCode: access?.accessCode,
      accessUrl: access?.accessUrl,
    });
    const prefix = testMode ? (letterLang === "he" ? "ניסוי: " : "TEST: ") : "";
    const to = testMode ? adminAddress : address;
    const cc = testMode || !adminAddress || adminAddress === address ? null : adminAddress;
    const subject = `${prefix}${letter.subject}`;
    try {
      if (letterLang === "he") {
        const gmailHref = gmailComposeUrl({
          to,
          cc,
          subject,
          body: letter.text,
          rtl: true,
        });
        // Use <a> click — window.open(..., "noopener") returns null even on success.
        if (!openExternalUrl(gmailHref)) {
          return { code: "mailtoFailed", ok: false, email: to };
        }
        openInviteLetterHtmlTab({ subject, html: letter.html });
        return { code: "letterTabOpened", ok: true };
      }
      const href = inviteMailto({ to, cc, subject, body: letter.text });
      if (!openExternalUrl(href)) {
        return { code: "mailtoFailed", ok: false, email: to };
      }
      return cc
        ? { code: "mailtoOpened", ok: true, email: to, cc }
        : { code: "mailtoOpened", ok: true, email: to };
    } catch {
      return { code: "mailtoFailed", ok: false, email: to };
    }
  }

  async function deliverInvite(input: {
    address: string;
    person: string;
    roles: AssignableRole[];
    onlyLetter: boolean;
  }) {
    const { address, person, roles, onlyLetter } = input;
    setSending(true);
    try {
      // Need the access code in the letter before opening mail.
      const prep = await prepareInviteAccess({
        data: {
          email: address,
          name: person,
          roles,
          origin: window.location.origin,
          testMode,
        },
      });
      setDraftAccess({ accessCode: prep.accessCode, accessUrl: prep.accessUrl });
      const mailStep = openInviteMailto(address, person, roles, {
        accessCode: prep.accessCode,
        accessUrl: prep.accessUrl,
      });
      if (!mailStep.ok) {
        toast.error(fill(t("inviteStepMailtoFailed"), { email: address }));
        setReport([mailStep]);
        return;
      }

      const result = await sendInvite({
        data: {
          email: address,
          name: person,
          roles,
          origin: window.location.origin,
          language: letterLang,
          testMode,
          letterOnly: onlyLetter,
          useMailto: true,
          markAccessCodeEmailed: true,
        },
      });
      const key = result.status === "invited" ? "invited" : result.status === "updated" ? "inviteUpdated" : "inviteNoEmail";
      setReport([...result.steps, mailStep]);
      toast.success(fill(t(key), { email: address }));
      if (!testMode && !onlyLetter) {
        setEmail("");
        setName("");
      }
      setReviewing(false);
      setLetterOnly(false);
      setDraftAccess(null);
      refresh("invites", "roles", "profiles", "access-codes");
    } catch (error) {
      const primary = roles.includes("performer") ? "performer" : roles[0]!;
      const { error: fallback } = await supabase.from("invites").upsert({ email: address, role: primary });
      if (fallback) toast.error(error instanceof Error ? error.message : t("inviteFailed"));
      else {
        toast.message(t("inviteNoEmail"));
        if (!onlyLetter) {
          setEmail("");
          setName("");
        }
        setReviewing(false);
        setLetterOnly(false);
        refresh("invites");
      }
    } finally {
      setSending(false);
    }
  }

  /** One click: open the letter draft now (no need to scroll up to the invite form). */
  function openResend(person: { email: string; name: string; roles: AssignableRole[] }) {
    const roles = person.roles.length ? person.roles : (["performer"] as AssignableRole[]);
    setEmail(person.email);
    setName(person.name);
    setPicked(roles);
    setLetterOnly(true);
    setReviewing(false);
    setReport(null);
    void deliverInvite({
      address: person.email,
      person: person.name,
      roles,
      onlyLetter: true,
    });
  }

  async function invite() {
    const ready = formReady();
    if (!ready) return;
    await deliverInvite({
      address: ready.address,
      person: ready.person,
      roles: picked,
      onlyLetter: letterOnly,
    });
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

  async function removeSignedIn(person: { id: string; name: string }) {
    if (!window.confirm(fill(t("removePersonConfirm"), { name: person.name }))) return;
    try {
      await removePerson({ data: { userId: person.id } });
      toast.success(fill(t("personRemoved"), { name: person.name }));
      refresh("profiles", "roles", "invites");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("inviteFailed"));
    }
  }

  async function removeEveryoneWithoutAccess() {
    if (!window.confirm(t("purgeUninvitedConfirm"))) return;
    try {
      const result = await purgeUninvited();
      toast.success(fill(t("purgeUninvitedDone"), { count: String(result.removed) }));
      refresh("profiles", "roles", "invites");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("inviteFailed"));
    }
  }

  const knownEmails = new Set((profiles.data ?? []).map((profile) => profile.email?.toLowerCase()).filter(Boolean));
  const pending = (invites.data ?? []).filter((invite) => !knownEmails.has(invite.email.toLowerCase()));
  const signedIn = [...(profiles.data ?? [])].sort((a, b) => {
    const aRoles = (roles.data ?? []).filter((role) => role.user_id === a.id).length;
    const bRoles = (roles.data ?? []).filter((role) => role.user_id === b.id).length;
    // Self-registered (no roles) first so the admin can remove them quickly.
    if ((aRoles === 0) !== (bRoles === 0)) return aRoles === 0 ? -1 : 1;
    return (a.display_name ?? a.email ?? "").localeCompare(b.display_name ?? b.email ?? "", undefined, { sensitivity: "base" });
  });
  const selfRegisteredCount = signedIn.filter(
    (profile) => !(roles.data ?? []).some((role) => role.user_id === profile.id),
  ).length;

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
          <label className="flex items-start gap-2 text-sm">
            <Checkbox checked={testMode} onCheckedChange={(value) => setTestMode(value === true)} className="mt-0.5" />
            <span>
              <span className="block">{t("inviteTestMode")}</span>
              <span className="block text-xs text-muted-foreground">{t("inviteTestModeHelp")}</span>
            </span>
          </label>
          {!reviewing ? (
            <div>
              <Button onClick={openReview} disabled={sending}>{t("invite")}</Button>
            </div>
          ) : (
            <InvitationPreview
              name={name.trim()}
              email={email.trim().toLowerCase()}
              adminEmail={adminAddress}
              roles={picked}
              language={letterLang}
              inviter={concertInviter}
              testMode={testMode}
              sending={sending}
              accessCode={draftAccess?.accessCode}
              accessUrl={draftAccess?.accessUrl}
              onCancel={() => {
                setReviewing(false);
                setLetterOnly(false);
                setDraftAccess(null);
              }}
              onSend={invite}
              previewLabel={fill(t(testMode ? "invitePreviewTest" : "invitePreview"), {
                email: email.trim().toLowerCase(),
                admin: adminAddress || "—",
              })}
              cancelLabel={t("cancel")}
              sendLabel={sending ? t("inviting") : t("sendLetter")}
            />
          )}
        </div>
        {report && report.length > 0 && (
          <div className="mt-4 rounded-xl border bg-background p-4">
            <h3 className="text-sm font-medium">{t("inviteReportTitle")}</h3>
            <ol className="mt-2 list-decimal space-y-1 ps-5 text-sm leading-relaxed">
              {report.map((step, index) => (
                <li key={`${step.code}-${index}`} className={step.ok ? "text-foreground" : "text-destructive"}>
                  {describeStep(step, t)}
                </li>
              ))}
            </ol>
          </div>
        )}
        <p className="mt-3 text-xs text-muted-foreground">{t("roleHint")}</p>
        {pending.length > 0 && (
          <ul className="mt-4 divide-y text-sm">
            <li className="pb-1 text-xs uppercase tracking-wider text-muted-foreground">{t("pending")}</li>
            {pending.map((invite) => (
              <li key={invite.email} className="flex items-center justify-between gap-2 py-2">
                <span>{invite.email} <span className="text-muted-foreground">· {t(invite.role === "admin" ? "roleAdmin" : ROLE_LABEL[invite.role as AssignableRole] ?? "rolePerformer")}</span></span>
                <div className="flex items-center gap-1">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-7"
                    title={t("resendLetter")}
                    disabled={sending}
                    onClick={() => openResend({
                      email: invite.email,
                      name: invite.email.split("@")[0] || invite.email,
                      roles: isAssignableRole(invite.role) ? [invite.role] : ["performer"],
                    })}
                  >
                    <Mail />
                  </Button>
                  <Button variant="ghost" size="icon" className="size-7" title={t("removeInvite")} onClick={() => removeInvite(invite.email)}><Trash2 /></Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-6 rounded-2xl border bg-paper p-5 shadow-soft">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xl">{t("signedIn")}</h2>
          {selfRegisteredCount > 0 && (
            <Button type="button" variant="destructive" size="sm" onClick={() => void removeEveryoneWithoutAccess()}>
              {t("purgeUninvited")}
            </Button>
          )}
        </div>
        <ul className="mt-3 divide-y">
          {signedIn.map((profile) => {
            const mine = (roles.data ?? []).filter((role) => role.user_id === profile.id);
            const admin = mine.some((role) => role.role === "admin");
            const selfRegistered = !admin && mine.length === 0;
            const access = (accessCodes.data ?? []).find((row) => row.userId === profile.id);
            const codePending = Boolean(access?.accessCode && !access.emailed);
            const hasEntered = Boolean(access?.hasEntered);
            const lastEnteredLabel = access?.lastEnteredAt
              ? fill(t("lastEnteredApp"), {
                  when: new Intl.DateTimeFormat(lang === "he" ? "he-IL" : "en-GB", {
                    dateStyle: "medium",
                    timeStyle: "short",
                  }).format(new Date(access.lastEnteredAt)),
                })
              : null;
            const assignable = ASSIGNABLE_ROLES.filter((role) => mine.some((item) => item.role === role));
            const address = profile.email?.trim().toLowerCase() ?? "";
            const label = profile.display_name?.trim() || address || profile.id;
            return (
              <li key={profile.id} className={cn("py-3", selfRegistered && "bg-destructive/5")}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-start gap-2">
                    {codePending && (
                      <button
                        type="button"
                        className="relative mt-0.5 size-7 shrink-0 overflow-hidden rounded-sm border border-amber-500/60 bg-amber-100 text-amber-950"
                        title={t("accessCodePending")}
                        aria-label={t("accessCodePending")}
                        onClick={() => {
                          window.alert(
                            `${t("accessCodePending")}\n${fill(t("accessCodeShow"), { code: access?.accessCode ?? "" })}`,
                          );
                        }}
                      >
                        <span
                          aria-hidden
                          className="pointer-events-none absolute inset-0 bg-[linear-gradient(135deg,transparent_42%,#f59e0b_42%,#f59e0b_58%,transparent_58%)] opacity-80"
                        />
                        <span className="relative text-sm font-bold">!</span>
                      </button>
                    )}
                    <div>
                      <div className="font-medium">{profile.display_name} <span className="text-sm font-normal text-muted-foreground">{profile.email}</span></div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <span
                          className={cn(
                            "rounded-md px-2 py-0.5 text-xs",
                            hasEntered
                              ? "bg-emerald-100 text-emerald-900"
                              : "bg-muted text-muted-foreground",
                          )}
                        >
                          {hasEntered ? t("hasEnteredApp") : t("neverEnteredApp")}
                        </span>
                        {lastEnteredLabel && (
                          <span className="text-xs text-muted-foreground">{lastEnteredLabel}</span>
                        )}
                      </div>
                      {selfRegistered && (
                        <p className="mt-0.5 text-xs text-destructive">{t("selfRegistered")}</p>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {address && !admin && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={sending}
                        onClick={() => openResend({
                          email: address,
                          name: profile.display_name?.trim() || address.split("@")[0] || address,
                          roles: assignable.length ? assignable : ["performer"],
                        })}
                      >
                        <Mail /> {t("resendLetter")}
                      </Button>
                    )}
                    {!admin && (
                      <Button
                        type="button"
                        variant={selfRegistered ? "destructive" : "outline"}
                        size="sm"
                        title={t("removePerson")}
                        onClick={() => void removeSignedIn({ id: profile.id, name: label })}
                      >
                        <Trash2 /> {t("removePerson")}
                      </Button>
                    )}
                  </div>
                </div>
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
      </section>
    </main>
  );
}
