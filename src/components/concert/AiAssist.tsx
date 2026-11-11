import { useState, type KeyboardEvent } from "react";
import { WandSparkles } from "lucide-react";
import { toast } from "sonner";
import { assistText, checkMusicName, draftSpokenText } from "@/lib/ai.functions";
import { useI18n } from "@/lib/i18n";
import { applyRemainingEdits, applyTextEdit, dropTextEdit, textSegments, type TextEdit } from "@/lib/text-edits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

type Level = "spelling" | "syntax" | "style";
type Purpose = "piece" | "composer" | "announcement" | "links" | "opening" | "person" | "version";

const LEVELS: Level[] = ["spelling", "syntax", "style"];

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
  const [open, setOpen] = useState(false);
  const [level, setLevel] = useState<Level>("spelling");
  const [edits, setEdits] = useState<TextEdit[] | null>(null);
  const [note, setNote] = useState<string | null>(null);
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
  }

  function acceptPending() {
    if (draft) onChange(draft);
    else if (edits?.length) onChange(applyRemainingEdits(value, edits));
    clearMarks();
    setDraft(null);
    setOpen(false);
  }

  async function run() {
    if (purpose === "piece" || purpose === "composer") return;
    if (!value.trim()) {
      toast.message(t("writeFirst"));
      return;
    }
    setBusy("run");
    setDraft(null);
    try {
      const result = await assistText({
        data: { text: value, level, purpose, language: lang },
      });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      if (result.edits.length === 0) {
        clearMarks();
        toast.message(t("noEdits"));
        return;
      }
      setEdits(result.edits.map((edit, index) => ({ ...edit, id: `${edit.start}-${index}` })));
      setOpen(false);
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
    setDraft(null);
    try {
      const result = await checkMusicName({
        data: { kind: lookup, text: value.trim(), hint: lookupHint, language: lang },
      });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      setNote(result.note);
      if (result.found && result.canonical && result.canonical.trim().toLocaleLowerCase() !== value.trim().toLocaleLowerCase()) {
        setEdits([{ id: "name", start: 0, end: value.length, replacement: result.canonical }]);
        setOpen(false);
      } else {
        setEdits(null);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("aiUnavailable"));
    } finally {
      setBusy(null);
    }
  }

  async function prepare() {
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
        toast.error(result.error);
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

  const markedText = reviewing ? (
    <div className="whitespace-pre-wrap px-3 py-2 text-sm leading-relaxed">
      {textSegments(value, edits).map((part, index) =>
        part.edit ? (
          <span key={part.edit.id} className="mx-0.5 inline rounded bg-gold/25 px-1">
            <span className="text-muted-foreground line-through">{part.text}</span>{" "}
            <span>{part.edit.replacement}</span>{" "}
            <button type="button" className="text-xs font-medium text-primary" onClick={() => accept(part.edit!.id)}>
              {t("applyChange")}
            </button>{" "}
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
        <div className="shrink-0 space-y-2 border-b px-3 py-2">
          <div className="flex items-center gap-2 text-sm font-medium">
            <WandSparkles className="size-4" />
            AI
          </div>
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
            <Button type="button" size="sm" onClick={run} disabled={busy !== null}>
              {busy === "run" ? t("working") : t("execute")}
            </Button>
            {allowOriginal && (
              <Button type="button" size="sm" variant="outline" onClick={prepare} disabled={busy !== null}>
                {busy === "draft" ? t("working") : t("prepareOriginal")}
              </Button>
            )}
            <Button type="button" size="sm" variant="ghost" onClick={acceptPending}>
              {t("closeSuggestions")}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">{t("aiCloseKeeps")}</p>
          {draft && (
            <div className="max-h-28 space-y-2 overflow-auto rounded-md bg-muted p-2">
              <p className="whitespace-pre-wrap text-sm">{draft}</p>
              <div className="flex gap-2">
                <Button type="button" size="sm" onClick={() => { onChange(draft); setDraft(null); clearMarks(); }}>
                  {t("useThis")}
                </Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => setDraft(null)}>
                  {t("ignoreChange")}
                </Button>
              </div>
            </div>
          )}
          {note && <p className="text-xs text-muted-foreground">{note}</p>}
        </div>
        <div className="min-h-0 flex-1 overflow-auto">
          {markedText ?? (
            <Textarea
              value={value}
              placeholder={placeholder}
              aria-label={ariaLabel}
              className="min-h-[50vh] w-full resize-none border-0 shadow-none focus-visible:ring-0"
              onChange={(event) => {
                clearMarks();
                onChange(event.target.value);
              }}
            />
          )}
        </div>
      </div>
    );
  }

  return (
    <div className={cn("rounded-md border border-input bg-background shadow-sm focus-within:ring-1 focus-within:ring-ring", className)}>
      <div className="flex items-center justify-end gap-1 px-1 pt-1">
        {reviewing && (
          <Button type="button" variant="ghost" size="sm" className="h-7 px-2" onClick={acceptPending}>
            {t("closeSuggestions")}
          </Button>
        )}
        <Popover open={open} onOpenChange={(next) => {
          if (!next && draft) {
            onChange(draft);
            setDraft(null);
          }
          setOpen(next);
        }}>
          <PopoverTrigger asChild>
            <Button type="button" variant="ghost" size="sm" className="h-7 px-2" title={t("aiAssist")} aria-label={t("aiAssist")}>
              <WandSparkles />
              AI
            </Button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-[min(22rem,calc(100vw-2rem))] space-y-3">
            {nameOnly ? (
              <Button type="button" size="sm" onClick={lookUp} disabled={busy !== null}>
                {busy === "lookup" ? t("lookupWorking") : t("lookUp")}
              </Button>
            ) : (
              <>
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
                  <Button type="button" size="sm" onClick={run} disabled={busy !== null}>
                    {busy === "run" ? t("working") : t("execute")}
                  </Button>
                  {allowOriginal && (
                    <Button type="button" size="sm" variant="outline" onClick={prepare} disabled={busy !== null}>
                      {busy === "draft" ? t("working") : t("prepareOriginal")}
                    </Button>
                  )}
                </div>
              </>
            )}
            {draft && (
              <div className="space-y-2 rounded-md bg-muted p-2">
                <p className="whitespace-pre-wrap text-sm">{draft}</p>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      onChange(draft);
                      setDraft(null);
                      clearMarks();
                      setOpen(false);
                    }}
                  >
                    {t("useThis")}
                  </Button>
                  <Button type="button" size="sm" variant="ghost" onClick={() => setDraft(null)}>
                    {t("ignoreChange")}
                  </Button>
                </div>
              </div>
            )}
            <div className="flex justify-end">
              <Button type="button" size="sm" variant="ghost" onClick={acceptPending}>
                {t("closeSuggestions")}
              </Button>
            </div>
          </PopoverContent>
        </Popover>
      </div>
      {note && <p className="px-3 text-xs text-muted-foreground">{note}</p>}
      {reviewing ? (
        <div className="whitespace-pre-wrap px-3 py-2 text-sm">
          {textSegments(value, edits).map((part, index) =>
            part.edit ? (
              <span key={part.edit.id} className="mx-0.5 inline rounded bg-gold/25 px-1">
                <span className="text-muted-foreground line-through">{part.text}</span>{" "}
                <span>{part.edit.replacement}</span>{" "}
                <button type="button" className="text-xs font-medium text-primary" onClick={() => accept(part.edit!.id)}>
                  {t("applyChange")}
                </button>{" "}
                <button type="button" className="text-xs text-muted-foreground" onClick={() => setEdits(dropTextEdit(edits, part.edit!.id))}>
                  {t("ignoreChange")}
                </button>
              </span>
            ) : (
              <span key={`${index}-${part.text.slice(0, 12)}`}>{part.text}</span>
            ),
          )}
        </div>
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
    </div>
  );
}
