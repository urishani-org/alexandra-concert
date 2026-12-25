import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { LanguageToggle } from "@/components/concert/LanguageToggle";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/")({
  validateSearch: (search: Record<string, unknown>): { id?: string | undefined } => ({
    id: typeof search["id"] === "string" ? search["id"].trim() : undefined,
  }),
  beforeLoad: ({ search }) => {
    if (search.id) throw redirect({ to: "/auth", search: { id: search.id } });
  },
  head: () => ({
    meta: [
      { title: "Alexandra Memorial Concert" },
      { name: "description", content: "The planning space for the Alexandra Memorial Concert." },
      { property: "og:title", content: "Alexandra Memorial Concert" },
      { property: "og:description", content: "The planning space for the Alexandra Memorial Concert." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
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
