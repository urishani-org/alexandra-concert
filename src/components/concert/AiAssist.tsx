import { useEffect, useState, type KeyboardEvent } from "react";
import { WandSparkles } from "lucide-react";
import { toast } from "sonner";
import { assistText, checkMusicName, draftSpokenText, writingHelpStatus } from "@/lib/ai.functions";
import { useI18n } from "@/lib/i18n";
import { applyRemainingEdits, applyTextEdit, dropTextEdit, textSegments, type TextEdit } from "@/lib/text-edits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

type Level = "spelling" | "syntax" | "style";
type Purpose = "piece" | "composer" | "announcement" | "links" | "opening" | "person" | "version";

const LEVELS: Level[] = ["spelling", "syntax", "style"];

let aiReady: boolean | null = null;
let aiCheck: Promise<void> | null = null;
const aiWatchers = new Set<(ready: boolean | null) => void>();

function publishAiReady(ready: boolean | null) {
  aiReady = ready;
  aiWatchers.forEach((watch) => watch(ready));
}

export function markAiOff() {
  publishAiReady(false);
}

export function useAiReady(): boolean | null {
  const [ready, setReady] = useState(aiReady);
  useEffect(() => {
    aiWatchers.add(setReady);
    if (aiReady === null && !aiCheck) {
      aiCheck = writingHelpStatus()
        .then((result) => publishAiReady(result.available))
        .catch(() => publishAiReady(false))
        .finally(() => {
          aiCheck = null;
        });
    }
    return () => {
      aiWatchers.delete(setReady);
    };
  }, []);
  return ready;
}

export function AiField({
  value,
  onChange,
  purpose,
  lookup,
  lookupHint,
  allowOriginal,
  originalContext,
  multiline,
  rows = 4,
  placeholder,
  ariaLabel,
  onKeyDown,
  className,
  docked,
}: {
  value: string;
  onChange: (next: string) => void;
  purpose: Purpose;
  lookup?: "piece" | "composer";
  lookupHint?: string;
  allowOriginal?: boolean;
  originalContext?: string;
  multiline?: boolean;
  rows?: number;
  placeholder?: string;
  ariaLabel?: string;
  onKeyDown?: (event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => void;
  className?: string;
  /** Keeps the AI controls above the text instead of covering it. */
  docked?: boolean;
}) {
  const { lang, t } = useI18n();
  const ready = useAiReady();
  const [open, setOpen] = useState(false);
  const [level, setLevel] = useState<Level>("spelling");
  const [edits, setEdits] = useState<TextEdit[] | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<string[] | null>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState<"run" | "lookup" | "draft" | null>(null);
  const nameOnly = lookup !== undefined;

  const hints: Record<Level, string> = {
    spelling: t("spellingHint"),
    syntax: t("syntaxHint"),
    style: t("styleHint"),
  };

  function clearMarks() {
    setEdits(null);
    setNote(null);
    setSuggestions(null);
  }

  function acceptPending() {
    if (draft) onChange(draft);
    else if (edits?.length) onChange(applyRemainingEdits(value, edits));
    clearMarks();
    setDraft(null);
  }

  function explainCredits() {
    toast.message(t("aiCredits"));
  }

  function toggleAssistant() {
    if (open) {
      setOpen(false);
      return;
    }
    if (ready === false) explainCredits();
    setOpen(true);
  }

  async function run(next: Level) {
    if (ready === false) {
      explainCredits();
      return;
    }
    if (purpose === "piece" || purpose === "composer") return;
    setLevel(next);
    if (!value.trim()) {
      toast.message(t("writeFirst"));
      return;
    }
    setBusy("run");
    setDraft(null);
    try {
      const result = await assistText({
        data: { text: value, level: next, purpose, language: lang },
      });
      if (!result.ok) {
        if (result.credits) markAiOff();
        toast.error(result.credits ? t("aiCredits") : result.error);
        return;
      }
      if (result.edits.length === 0) {
        clearMarks();
        toast.message(t("noEdits"));
        return;
      }
      setEdits(result.edits.map((edit, index) => ({ ...edit, id: `${edit.start}-${index}` })));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("aiUnavailable"));
    } finally {
      setBusy(null);
    }
  }

  async function lookUp() {
    if (ready === false) {
      explainCredits();
      return;
    }
    if (!lookup) return;
    if (!value.trim()) {
      toast.message(t("writeFirst"));
      return;
    }
    setBusy("lookup");
    setDraft(null);
    try {
      const result = await checkMusicName({
        data: { kind: lookup, text: value.trim(), hint: lookupHint, language: lang },
      });
      if (!result.ok) {
        if (result.credits) markAiOff();
        toast.error(result.credits ? t("aiCredits") : result.error);
        return;
      }
      setNote(result.note);
      const options = result.suggestions ?? [];
      if (options.length > 0) {
        setSuggestions(options);
        setEdits(
          result.found && result.canonical && result.canonical.trim().toLocaleLowerCase() !== value.trim().toLocaleLowerCase()
            ? [{ id: "name", start: 0, end: value.length, replacement: result.canonical }]
            : null,
        );
        setOpen(true);
      } else if (result.found && result.canonical && result.canonical.trim().toLocaleLowerCase() !== value.trim().toLocaleLowerCase()) {
        setSuggestions(null);
        setEdits([{ id: "name", start: 0, end: value.length, replacement: result.canonical }]);
        setOpen(false);
      } else {
        setSuggestions(null);
        setEdits(null);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("aiUnavailable"));
    } finally {
      setBusy(null);
    }
  }

  function pickSuggestion(next: string) {
    onChange(next);
    clearMarks();
    setOpen(false);
  }

  async function prepare() {
    if (ready === false) {
      explainCredits();
      return;
    }
    if (purpose !== "announcement" && purpose !== "opening") return;
    setBusy("draft");
    setEdits(null);
    try {
      const result = await draftSpokenText({
        data: {
          purpose,
          notes: value,
          language: lang,
          ...(originalContext ? { context: originalContext } : {}),
        },
      });
      if (!result.ok) {
        if (result.credits) markAiOff();
        toast.error(result.credits ? t("aiCredits") : result.error);
        return;
      }
      setDraft(result.text);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("aiUnavailable"));
    } finally {
      setBusy(null);
    }
  }

  function accept(id: string) {
    if (!edits) return;
    const next = applyTextEdit(value, edits, id);
    onChange(next.text);
    setEdits(next.edits.length ? next.edits : null);
    if (next.edits.length === 0) setNote(null);
  }

  const reviewing = edits !== null && edits.length > 0;
  const fieldClass = "border-0 bg-transparent shadow-none focus-visible:ring-0";

  const assistantButton = (
    <div className="flex shrink-0 justify-end border-t px-2 py-1.5">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className={cn("h-7 px-2", ready === false && "opacity-50")}
        aria-label={t("digitalAssistant")}
        aria-expanded={open}
        aria-disabled={ready === false}
        title={ready === false ? t("aiCredits") : t("digitalAssistant")}
        onClick={toggleAssistant}
      >
        <WandSparkles />
        {t("digitalAssistant")}
      </Button>
    </div>
  );

  const assistantActions = open && (
    <div className="flex shrink-0 flex-wrap gap-1 border-t px-2 py-1.5">
      {nameOnly ? (
        <Button type="button" size="sm" className={cn("h-7", ready === false && "opacity-50")} aria-disabled={ready === false} onClick={() => void lookUp()} disabled={ready !== false && busy !== null}>
          {busy === "lookup" ? t("working") : t("lookUp")}
        </Button>
      ) : (
        LEVELS.map((item) => (
          <Button
            key={item}
            type="button"
            size="sm"
            className={cn("h-7", ready === false && "opacity-50")}
            variant="outline"
            title={ready === false ? t("aiCredits") : hints[item]}
            aria-disabled={ready === false}
            disabled={ready !== false && busy !== null}
            onClick={() => void run(item)}
          >
            {busy === "run" && level === item ? t("working") : t(item)}
          </Button>
        ))
      )}
      {!nameOnly && allowOriginal && (
        <Button type="button" size="sm" variant="outline" className={cn("h-7", ready === false && "opacity-50")} aria-disabled={ready === false} onClick={() => void prepare()} disabled={ready !== false && busy !== null}>
          {busy === "draft" ? t("working") : purpose === "announcement" ? t("suggestSpeech") : t("prepareOriginal")}
        </Button>
      )}
      <Button type="button" size="sm" variant="ghost" className="h-7" title={t("closeSuggestions")} onClick={() => setOpen(false)}>
        {t("closeSuggestions")}
      </Button>
    </div>
  );

  function editReplacement(id: string, replacement: string) {
    setEdits((current) => current?.map((item) => (item.id === id ? { ...item, replacement } : item)) ?? null);
  }

  const markedText = reviewing ? (
    <div className="whitespace-pre-wrap px-3 py-2 text-sm leading-loose">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <p className="text-xs text-muted-foreground">{t("reviewingDiff")}</p>
        <Button type="button" size="sm" className="h-7" onClick={acceptPending}>{t("acceptAll")}</Button>
        <Button type="button" size="sm" variant="ghost" className="h-7" onClick={clearMarks}>{t("doneReview")}</Button>
      </div>
      {textSegments(value, edits).map((part, index) =>
        part.edit ? (
          <span key={part.edit.id} className="mx-0.5 inline-flex flex-wrap items-center gap-1 rounded bg-gold/25 px-1 align-baseline">
            <span className="text-destructive line-through decoration-2">{part.text}</span>
            <input
              value={part.edit.replacement}
              aria-label={t("applyChange")}
              size={Math.max(3, part.edit.replacement.length + 1)}
              className="rounded border border-input bg-background px-1 text-sm"
              onChange={(event) => editReplacement(part.edit!.id, event.target.value)}
            />
            <button type="button" className="text-xs font-medium text-primary" onClick={() => accept(part.edit!.id)}>
              {t("applyChange")}
            </button>
            <button type="button" className="text-xs text-muted-foreground" onClick={() => setEdits(dropTextEdit(edits, part.edit!.id))}>
              {t("ignoreChange")}
            </button>
          </span>
        ) : (
          <span key={`${index}-${part.text.slice(0, 12)}`}>{part.text}</span>
        ),
      )}
    </div>
  ) : null;

  if (docked && !nameOnly) {
    return (
      <div className={cn("flex h-full min-h-0 flex-col rounded-md border border-input bg-background", className)}>
        <div className="min-h-0 flex-1 overflow-hidden">
          {draft ? (
            <div className="flex h-full min-h-0 flex-col">
              <div className="min-h-0 flex-1 overflow-auto px-3 py-2">
                <p className="mb-2 text-xs text-muted-foreground">{t("suggestedSpeech")}</p>
                <p className="whitespace-pre-wrap text-sm leading-relaxed">{draft}</p>
              </div>
              <div className="flex shrink-0 gap-2 border-t px-3 py-2">
                <Button type="button" size="sm" onClick={() => { onChange(draft); setDraft(null); clearMarks(); }}>
                  {t("useThis")}
                </Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => setDraft(null)}>
                  {t("ignoreChange")}
                </Button>
              </div>
            </div>
          ) : reviewing ? (
            <div className="h-full overflow-auto">{markedText}</div>
          ) : (
            <Textarea
              value={value}
              placeholder={placeholder}
              aria-label={ariaLabel}
              className="h-full min-h-0 w-full resize-none overflow-auto border-0 shadow-none focus-visible:ring-0"
              onChange={(event) => {
                clearMarks();
                onChange(event.target.value);
              }}
            />
          )}
        </div>
        {note && <p className="shrink-0 border-t px-3 py-1 text-xs text-muted-foreground">{note}</p>}
        {assistantActions}
        {assistantButton}
      </div>
    );
  }

  const suggestionList = suggestions && suggestions.length > 0 && (
    <div className="space-y-2 border-t px-3 py-2">
      <p className="text-xs text-muted-foreground">{t("nameSuggestions")}</p>
      <div className="flex flex-col gap-1.5">
        {suggestions.map((item) => (
          <Button
            key={item}
            type="button"
            size="sm"
            variant="outline"
            className="h-auto justify-start whitespace-normal px-2 py-1.5 text-start text-sm"
            onClick={() => pickSuggestion(item)}
          >
            {item}
          </Button>
        ))}
      </div>
    </div>
  );

  return (
    <div className={cn("rounded-md border border-input bg-background shadow-sm focus-within:ring-1 focus-within:ring-ring", className)}>
      {note && <p className="px-3 pt-2 text-xs text-muted-foreground">{note}</p>}
      {suggestionList}
      {reviewing ? (
        markedText
      ) : multiline ? (
        <Textarea
          rows={rows}
          value={value}
          placeholder={placeholder}
          aria-label={ariaLabel}
          className={fieldClass}
          onChange={(event) => {
            clearMarks();
            onChange(event.target.value);
          }}
          onKeyDown={onKeyDown}
        />
      ) : (
        <Input
          value={value}
          placeholder={placeholder}
          aria-label={ariaLabel}
          className={fieldClass}
          onChange={(event) => {
            clearMarks();
            onChange(event.target.value);
          }}
          onKeyDown={onKeyDown}
        />
      )}
      {assistantActions}
      {assistantButton}
    </div>
  );
}
