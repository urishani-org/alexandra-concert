import { useState } from "react";
import { WandSparkles } from "lucide-react";
import { toast } from "sonner";
import { assistText, checkMusicName } from "@/lib/ai.functions";
import { useI18n } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

type Level = "words" | "syntax" | "style";
type Purpose = "piece" | "composer" | "announcement" | "links" | "opening" | "person" | "version";

const LEVELS: Level[] = ["words", "syntax", "style"];

export function AiAssist({
  value,
  onChange,
  purpose,
  lookup,
  lookupHint,
}: {
  value: string;
  onChange: (next: string) => void;
  purpose: Purpose;
  lookup?: "piece" | "composer";
  lookupHint?: string;
}) {
  const { lang, t } = useI18n();
  const [open, setOpen] = useState(false);
  const [level, setLevel] = useState<Level>("style");
  const [draft, setDraft] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState<"rewrite" | "lookup" | null>(null);

  const hints: Record<Level, string> = {
    words: t("wordsHint"),
    syntax: t("syntaxHint"),
    style: t("styleHint"),
  };

  async function rewrite() {
    if (!value.trim()) {
      toast.message(t("writeFirst"));
      return;
    }
    setBusy("rewrite");
    setDraft(null);
    try {
      const result = await assistText({ data: { text: value, level, purpose, language: lang } });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      setDraft(result.text);
      setNote(null);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("aiUnavailable"));
    } finally {
      setBusy(null);
    }
  }

  async function lookUp() {
    if (!lookup) return;
    if (!value.trim()) {
      toast.message(t("writeFirst"));
      return;
    }
    setBusy("lookup");
    setNote(null);
    try {
      const result = await checkMusicName({
        data: { kind: lookup, text: value.trim(), hint: lookupHint, language: lang },
      });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      setNote(result.note);
      if (result.found && result.canonical) setDraft(result.canonical);
      else setDraft(null);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("aiUnavailable"));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button type="button" variant="ghost" size="icon" className="size-7" title={t("aiAssist")} aria-label={t("aiAssist")}>
          <WandSparkles />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(22rem,calc(100vw-2rem))] space-y-3">
        <p className="text-sm font-medium">{t("assistChoose")}</p>
        <div className="grid grid-cols-3 gap-1">
          {LEVELS.map((item) => (
            <button
              key={item}
              type="button"
              className={cn(
                "rounded-md border px-2 py-1.5 text-xs",
                level === item ? "border-primary bg-primary text-primary-foreground" : "bg-background",
              )}
              onClick={() => setLevel(item)}
            >
              {t(item)}
            </button>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">{hints[level]}</p>
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" onClick={rewrite} disabled={busy !== null}>
            {busy === "rewrite" ? t("working") : t("rewrite")}
          </Button>
          {lookup && (
            <Button type="button" size="sm" variant="outline" onClick={lookUp} disabled={busy !== null}>
              {busy === "lookup" ? t("lookupWorking") : t("lookUp")}
            </Button>
          )}
        </div>
        {note && <p className="text-sm">{note}</p>}
        {draft && (
          <div className="space-y-2 rounded-md bg-muted p-2">
            <p className="whitespace-pre-wrap text-sm">{draft}</p>
            <Button
              type="button"
              size="sm"
              onClick={() => {
                onChange(draft);
                setOpen(false);
                setDraft(null);
                setNote(null);
              }}
            >
              {t("useThis")}
            </Button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
