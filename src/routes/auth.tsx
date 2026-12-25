import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { lovable } from "@/integrations/lovable/index";
import { supabase } from "@/integrations/supabase/client";
import { LanguageToggle } from "@/components/concert/LanguageToggle";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { isAccessCode } from "@/lib/access-code";
import { redeemAccessCode } from "@/lib/concert.functions";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/auth")({
  validateSearch: (search: Record<string, unknown>): { denied?: boolean; id?: string | undefined } => ({
    denied: search["denied"] === true || search["denied"] === "true" || search["denied"] === "1",
    id: typeof search["id"] === "string" ? search["id"].trim() : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Sign in — Alexandra Memorial Concert" },
      { name: "description", content: "Sign in to plan the Alexandra Memorial Concert program." },
      { property: "og:title", content: "Sign in — Alexandra Memorial Concert" },
      { property: "og:description", content: "Sign in to plan the Alexandra Memorial Concert program." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AuthPage,
});

type Provider = "google" | "microsoft" | "apple";

function GoogleLogo() {
  return (
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"/><path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"/><path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"/><path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"/></svg>
  );
}

function MicrosoftLogo() {
  return (
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 21 21"><rect x="1" y="1" width="9" height="9" fill="#f25022"/><rect x="11" y="1" width="9" height="9" fill="#7fba00"/><rect x="1" y="11" width="9" height="9" fill="#00a4ef"/><rect x="11" y="11" width="9" height="9" fill="#ffb900"/></svg>
  );
}

function AuthPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const { denied, id: idFromUrl } = Route.useSearch();
  const [busy, setBusy] = useState<Provider | "code" | null>(null);
  const [accessCode, setAccessCode] = useState(idFromUrl ?? "");
  const [signInError, setSignInError] = useState<string | null>(null);

  function showSignInError(error: unknown, fallback: string) {
    const message = error instanceof Error && error.message ? error.message : fallback;
    setSignInError(message);
    toast.error(message);
  }

  useEffect(() => {
    if (denied) toast.error(t("signInDenied"));
  }, [denied, t]);

  useEffect(() => {
    supabase.auth.getSession().then(({ data, error }) => {
      if (error) throw error;
      if (data.session && !idFromUrl) void navigate({ to: "/concert", replace: true });
    }).catch((error: unknown) => showSignInError(error, t("signInFailed")));
  }, [navigate, idFromUrl]);

  useEffect(() => {
    if (!idFromUrl || !isAccessCode(idFromUrl)) return;
    void signInWithAccessCode(idFromUrl);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once for URL id
  }, [idFromUrl]);

  async function signInWithAccessCode(code: string) {
    if (busy) return;
    setSignInError(null);
    const trimmed = code.trim();
    if (!isAccessCode(trimmed)) {
      showSignInError(null, t("accessCodeFailed"));
      return;
    }
    setBusy("code");
    try {
      const redeemed = await redeemAccessCode({ data: { id: trimmed } });
      const { error } = await supabase.auth.signInWithPassword({
        email: redeemed.email,
        password: redeemed.id,
      });
      if (error) {
        throw error;
      }
      await navigate({ to: "/concert", replace: true });
    } catch (error) {
      showSignInError(error, t("accessCodeFailed"));
    } finally {
      setBusy(null);
    }
  }

  async function signIn(p: Provider) {
    if (busy) return;
    setSignInError(null);
    setBusy(p);
    // OAuth email is unknown until return; uninvited accounts are removed in claimRoles.
    try {
      const result = await lovable.auth.signInWithOAuth(p, {
        redirect_uri: window.location.origin + "/auth",
      });
      if (result.error) throw result.error;
      if (result.redirected) return;
      // The broker wrapper can resolve even when setSession returned an error.
      // Confirm that the browser actually has a session before entering the board.
      const { data, error } = await supabase.auth.getSession();
      if (error) throw error;
      if (!data.session) throw new Error(t("signInFailed"));
      await navigate({ to: "/concert", replace: true });
    } catch (error) {
      showSignInError(error, t("signInFailed"));
    } finally {
      setBusy(null);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm rounded-2xl border bg-paper p-8 text-center shadow-soft">
        <LanguageToggle className="mx-auto" />
        <p className="mt-6 text-xs uppercase tracking-[0.3em] text-muted-foreground">{t("authEyebrow")}</p>
        <h1 className="mt-2 text-3xl text-foreground">{t("authTitle")}</h1>
        <p className="mt-3 text-sm text-muted-foreground">{t("inviteOnlyHelp")}</p>
        <div className="mx-auto my-6 h-px w-16 bg-gold" />
        {busy && <p role="status" className="mb-4 text-sm text-muted-foreground">{t("accessCodeSigningIn")}</p>}
        {signInError && <p role="alert" className="mb-4 text-sm text-destructive">{signInError}</p>}
        <div className="flex flex-col gap-3">
          <Button variant="provider" size="provider" disabled={!!busy} onClick={() => signIn("google")}>
            <GoogleLogo /> {t("continueGoogle")}
          </Button>
          <Button variant="provider" size="provider" disabled={!!busy} onClick={() => signIn("microsoft")}>
            <MicrosoftLogo /> {t("continueMicrosoft")}
          </Button>
          <Button variant="apple" size="provider" disabled={!!busy} onClick={() => signIn("apple")}>
            {t("continueApple")}
          </Button>
        </div>
        <p className="my-4 text-xs uppercase tracking-[0.2em] text-muted-foreground">{t("accessCodeSignIn")}</p>
        <div className="flex flex-col gap-2">
          <Input
            value={accessCode}
            onChange={(event) => setAccessCode(event.target.value)}
            placeholder={t("accessCodePlaceholder")}
            autoComplete="one-time-code"
            spellCheck={false}
            onKeyDown={(event) => {
              if (event.key === "Enter") void signInWithAccessCode(accessCode);
            }}
          />
          <Button
            variant="outline"
            disabled={!!busy}
            onClick={() => void signInWithAccessCode(accessCode)}
          >
            {busy === "code" ? t("accessCodeSigningIn") : t("accessCodeSignIn")}
          </Button>
        </div>
      </div>
    </main>
  );
}
