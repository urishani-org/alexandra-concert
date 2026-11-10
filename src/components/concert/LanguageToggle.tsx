import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";

export function LanguageToggle({ className }: { className?: string }) {
  const { lang, setLang, t } = useI18n();
  return (
    <div className={cn("inline-flex rounded-md border bg-background p-0.5", className)} role="group" aria-label={t("language")}>
      <button
        type="button"
        className={cn("rounded px-2 py-1 text-xs", lang === "en" ? "bg-primary text-primary-foreground" : "text-muted-foreground")}
        onClick={() => setLang("en")}
        aria-pressed={lang === "en"}
      >
        {t("english")}
      </button>
      <button
        type="button"
        className={cn("rounded px-2 py-1 text-xs", lang === "he" ? "bg-primary text-primary-foreground" : "text-muted-foreground")}
        onClick={() => setLang("he")}
        aria-pressed={lang === "he"}
      >
        {t("hebrew")}
      </button>
    </div>
  );
}
