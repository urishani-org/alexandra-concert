import { createFileRoute, Link } from "@tanstack/react-router";
import { LanguageToggle } from "@/components/concert/LanguageToggle";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Annual Concert in Memory of Alexandra" },
      { name: "description", content: "The planning space for the annual concert in memory of Alexandra." },
      { property: "og:title", content: "Annual Concert in Memory of Alexandra" },
      { property: "og:description", content: "The planning space for the annual concert in memory of Alexandra." },
    ],
  }),
  component: Index,
});

function Index() {
  const { t } = useI18n();
  return (
    <main className="flex min-h-screen flex-col items-center justify-center px-6 text-center">
      <LanguageToggle />
      <p className="mt-6 text-xs uppercase tracking-[0.35em] text-muted-foreground">{t("landingEyebrow")}</p>
      <h1 className="mt-3 text-5xl text-foreground md:text-6xl">{t("landingTitle")}</h1>
      <div className="mx-auto my-8 h-px w-24 bg-gold" />
      <p className="max-w-md text-muted-foreground">{t("landingIntro")}</p>
      <Button asChild size="lg" className="mt-10">
        <Link to="/concert">{t("enter")}</Link>
      </Button>
    </main>
  );
}
