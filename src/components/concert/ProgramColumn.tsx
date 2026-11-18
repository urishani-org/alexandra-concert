import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, ChevronsDownUp, ChevronsUpDown, Coffee, Maximize2, Minimize2, Pencil, Sparkles, WandSparkles, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { Piece, ProgramItem, Profile, Settings } from "@/lib/data";
import { clockAt, computeTimeline, fmtDuration, parseDuration } from "@/lib/timeline";
import { suggestProgramOrder } from "@/lib/ai.functions";
import { writeProgram } from "@/lib/concert.functions";
import { useI18n } from "@/lib/i18n";
import { fill, programPieceCount } from "@/lib/messages";
import { canChangeOpeningPhase, canEditOpening, publishedOpening, type OpeningRecord } from "@/lib/opening";
import { isPermutation } from "@/lib/roles";
import { markAiOff, useAiReady } from "./AiAssist";
import { TextEditDialog } from "./TextEditDialog";
import { PieceDetails } from "./PieceDetails";
import { ProgramVersionBar } from "./ProgramVersionBar";
import type { OpeningVersionFile, VersionFile, VersionIndex } from "@/lib/program-versions";

type Props = {
  items: ProgramItem[];
  pieces: Map<string, Piece>;
  profiles: Map<string, Profile>;
  settings: Settings;
  canManage: boolean;
  canAnnounce: boolean;
  roles?: string[];
  hovered: string | null;
  setHovered: (id: string | null) => void;
  refresh: (...k: string[]) => void;
  onItems?: ((next: ProgramItem[]) => Promise<void>) | undefined;
  opening?: OpeningRecord;
  onSaveOpening?: ((next: OpeningRecord) => Promise<void>) | undefined;
  versions?: VersionIndex;
  activeVersion?: VersionFile | null;
  userId?: string;
  isAdmin?: boolean;
  onCreateVersion?: (name: string) => Promise<void>;
  onSelectVersion?: (id: string) => Promise<void>;
  onRenameVersion?: (name: string) => Promise<void>;
  onDiscardVersion?: (id: string) => Promise<void>;
  openingVersions?: VersionIndex;
  activeOpeningVersion?: OpeningVersionFile | null;
  onCreateOpeningVersion?: (name: string) => Promise<void>;
  onSelectOpeningVersion?: (id: string) => Promise<void>;
  onRenameOpeningVersion?: (name: string) => Promise<void>;
  onDiscardOpeningVersion?: (id: string) => Promise<void>;
  serverWrites?: boolean;
  onSettings?: (patch: Partial<Settings>) => void;
};

export function ProgramColumn({
  items,
  pieces,
  profiles,
  settings,
  canManage,
  canAnnounce,
  roles = [],
  hovered,
  setHovered,
  refresh,
  onItems,
  opening,
  onSaveOpening,
  versions,
  activeVersion,
  userId,
  isAdmin,
  onCreateVersion,
  onSelectVersion,
  onRenameVersion,
  onDiscardVersion,
  openingVersions,
  activeOpeningVersion,
  onCreateOpeningVersion,
  onSelectOpeningVersion,
  onRenameOpeningVersion,
  onDiscardOpeningVersion,
  serverWrites,
  onSettings,
}: Props) {
  const { lang, t } = useI18n();
  const aiReady = useAiReady();
  const [expanded, setExpanded] = useState(false);
  const [openingExpanded, setOpeningExpanded] = useState(false);
  const [editingOpening, setEditingOpening] = useState(false);
  const openingRecord: OpeningRecord = opening ?? {
    text: settings.opening_announcement,
    phase: settings.opening_announcement ? "final" : "draft",
    visible: Boolean(settings.opening_announcement),
    multiEdit: false,
    authorId: "",
  };
  const [openingDraft, setOpeningDraft] = useState(openingRecord.text);
  const [suggestion, setSuggestion] = useState<{ order: string[]; reason: string } | null>(null);
  const [suggesting, setSuggesting] = useState(false);
  useEffect(() => {
    if (!editingOpening) setOpeningDraft(openingRecord.text);
  }, [openingRecord.text, editingOpening]);

  const { rows, totalSec } = computeTimeline(items, pieces, settings.opening_sec, settings.changeover_sec);
  const rowById = new Map(rows.map((row) => [row.itemId, row]));

  async function updateSettings(patch: Partial<Settings>) {
    if (serverWrites) {
      const { id: _id, ...rest } = patch;
      try {
        await writeProgram({ data: { kind: "settings", patch: rest } });
      } catch (error) {
        toast.error(error instanceof Error ? error.message : t("couldNotSave"));
      }
      refresh("settings");
      return;
    }
    const { error } = await supabase.from("concert_settings").update(patch).eq("id", 1);
    if (error) toast.error(error.message);
    refresh("settings");
  }

  async function persist(next: ProgramItem[]) {
    if (onItems) {
      await onItems(next);
      return;
    }
    const nextIds = new Set(next.map((item) => item.id));
    const removed = items.filter((item) => !nextIds.has(item.id));
    await Promise.all([
      ...removed.map((item) => supabase.from("program_items").delete().eq("id", item.id)),
      ...next.map((item, index) =>
        items.some((current) => current.id === item.id)
          ? supabase.from("program_items").update({ position: index, break_minutes: item.break_minutes }).eq("id", item.id)
          : supabase.from("program_items").insert({
              kind: item.kind,
              piece_id: item.piece_id,
              break_minutes: item.break_minutes,
              position: index,
            }),
      ),
    ]);
    refresh("program");
  }

  async function move(idx: number, dir: -1 | 1) {
    const j = idx + dir;
    if (j < 0 || j >= items.length) return;
    const next = [...items];
    [next[idx], next[j]] = [next[j]!, next[idx]!];
    await persist(next);
  }

  async function remove(id: string) {
    await persist(items.filter((item) => item.id !== id));
  }

  async function addBreak() {
    const item: ProgramItem = {
      id: crypto.randomUUID(),
      position: items.length,
      kind: "break",
      piece_id: null,
      break_minutes: 15,
      created_at: new Date().toISOString(),
    };
    await persist([...items, item]);
  }

  async function setBreak(id: string, minutes: number) {
    await persist(items.map((item) => (item.id === id ? { ...item, break_minutes: minutes } : item)));
  }

  async function saveOpening(next: OpeningRecord, closeEditor = false) {
    const text = editingOpening ? openingDraft : next.text;
    const record = { ...next, text, authorId: next.authorId || userId || "" };
    if (onSaveOpening) await onSaveOpening(record);
    else await updateSettings({ opening_announcement: publishedOpening(record) });
    if (closeEditor) setEditingOpening(false);
  }

  const mayEditOpening = userId ? canEditOpening(roles, userId, openingRecord) : false;
  const mayChangePhase = canChangeOpeningPhase(roles);
  const shownOpening = mayEditOpening ? openingRecord.text : publishedOpening(openingRecord);
  const authorName = openingRecord.authorId ? profiles.get(openingRecord.authorId)?.display_name : "";

  async function suggest() {
    if (aiReady === false) {
      toast.message(t("aiCredits"));
      return;
    }
    const playable = items.filter((item) => item.kind === "break" || item.piece_id);
    if (playable.length < 2) return;
    setSuggesting(true);
    setSuggestion(null);
    try {
      const result = await suggestProgramOrder({
        data: {
          language: lang,
          items: playable.map((item) => {
            const piece = item.piece_id ? pieces.get(item.piece_id) : undefined;
            return {
              id: item.id,
              kind: item.kind === "break" ? "break" as const : "piece" as const,
              title: piece?.title,
              composer: piece?.composer,
              minutes: item.kind === "break" ? item.break_minutes : piece ? Math.round(piece.duration_sec / 60) : 0,
              taughtByAlexandra: piece?.taught_by_alexandra,
              performer: piece ? profiles.get(piece.owner_id)?.display_name ?? undefined : undefined,
            };
          }),
        },
      });
      if (!result.ok) {
        if (result.credits) markAiOff();
        toast.error(result.credits ? t("aiCredits") : result.error);
        return;
      }
      if (!isPermutation(playable.map((item) => item.id), result.order)) {
        toast.error(t("aiEmpty"));
        return;
      }
      setSuggestion(result);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("aiUnavailable"));
    } finally {
      setSuggesting(false);
    }
  }

  let pieceNo = 0;
  const pieceCount = items.filter((item) => item.kind !== "break").length;

  return (
    <section className="relative z-20 rounded-2xl border-2 border-primary/15 bg-paper p-5 shadow-soft">
      <header className="text-center">
        <p className="text-[11px] uppercase tracking-[0.3em] text-muted-foreground">{t("theProgram")}</p>
        <h2 className="text-3xl">{t("programTitle")}</h2>
        <div className="mx-auto mt-3 h-px w-16 bg-gold" />
      </header>

      <div className="mt-4 grid grid-cols-3 gap-2 text-xs">
        <Setting label={t("startsAt")} value={settings.start_time} editable={canManage} onSave={(value) => /^\d{1,2}:\d{2}$/.test(value) && (onSettings ? onSettings({ start_time: value }) : updateSettings({ start_time: value }))} />
        <Setting label={t("changeover")} value={fmtDuration(settings.changeover_sec)} editable={canManage} onSave={(value) => { const seconds = parseDuration(value); if (seconds === null) return; if (onSettings) onSettings({ changeover_sec: seconds }); else updateSettings({ changeover_sec: seconds }); }} />
        <div className="rounded-lg bg-primary px-2 py-1.5 text-center text-primary-foreground">
          <div className="text-[10px] uppercase tracking-wider opacity-75">{t("total")}</div>
          <div className="text-base font-semibold tabular-nums">{fmtDuration(totalSec)}</div>
          <div className="text-[10px] opacity-75">{fill(t("endsAt"), { time: clockAt(settings.start_time, totalSec) })}</div>
        </div>
      </div>

      <div className="mt-4 rounded-xl bg-muted p-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-baseline gap-2">
            <span className="tabular-nums text-xs text-muted-foreground">{settings.start_time}</span>
            <span className="font-display text-lg">{t("openingWords")}</span>
          </div>
          <div className="flex items-center gap-1">
            <Setting compact label="" value={fmtDuration(settings.opening_sec)} editable={canManage || canAnnounce} onSave={(value) => { const seconds = parseDuration(value); if (seconds === null) return; if (onSettings) onSettings({ opening_sec: seconds }); else updateSettings({ opening_sec: seconds }); }} />
            {!editingOpening && (
              <Button
                variant="ghost"
                size="icon"
                className="size-7"
                title={openingExpanded ? t("contractFrame") : t("expand")}
                onClick={() => setOpeningExpanded((value) => !value)}
              >
                {openingExpanded ? <Minimize2 /> : <Maximize2 />}
              </Button>
            )}
            {mayEditOpening && (
              <Button variant="ghost" size="icon" className="size-7" title={t("editOpening")} onClick={() => { setOpeningExpanded(true); setEditingOpening(true); }}>
                <Pencil />
              </Button>
            )}
          </div>
        </div>
        {mayEditOpening && (
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
            <span className="rounded-md bg-background px-2 py-0.5">{openingRecord.phase === "final" ? t("openingFinal") : t("openingDraft")}</span>
            {!openingRecord.visible && <span>{t("openingHiddenNote")}</span>}
            {authorName && openingRecord.phase === "draft" && <span>{fill(t("openingBy"), { name: authorName })}</span>}
          </div>
        )}
        <p
          className={cn(
            "mt-1 text-sm italic text-muted-foreground",
            openingExpanded ? "max-h-[40vh] overflow-y-auto whitespace-pre-wrap" : "truncate",
          )}
        >
          {shownOpening || (mayEditOpening ? t("openingEmpty") : openingRecord.text ? t("openingHiddenBody") : t("openingEmpty"))}
        </p>
        {mayEditOpening && (
          <TextEditDialog
            open={editingOpening}
            onOpenChange={setEditingOpening}
            title={t("openingWords")}
            value={openingDraft}
            onChange={setOpeningDraft}
            purpose="opening"
            allowOriginal
            saveLabel={t("saveOpeningWords")}
            saveDisabled={openingDraft === openingRecord.text}
            onSave={() => saveOpening({
              ...openingRecord,
              phase: "draft",
              visible: openingRecord.phase === "final" ? false : openingRecord.visible,
              authorId: openingRecord.phase === "final" ? (userId || "") : openingRecord.authorId,
            }, true)}
            controls={
              <>
                {mayChangePhase && openingRecord.phase === "draft" && (
                  <Button size="sm" variant="outline" onClick={() => saveOpening({ ...openingRecord, phase: "final" })}>{t("markFinal")}</Button>
                )}
                {mayChangePhase && openingRecord.phase === "final" && (
                  <Button size="sm" variant="outline" onClick={() => saveOpening({ ...openingRecord, phase: "draft", visible: false, authorId: userId || openingRecord.authorId })}>{t("returnToDraft")}</Button>
                )}
                {isAdmin && !openingRecord.visible && (
                  <Button size="sm" variant="outline" onClick={() => saveOpening({ ...openingRecord, visible: true })}>{t("makeVisible")}</Button>
                )}
                {isAdmin && openingRecord.visible && (
                  <Button size="sm" variant="outline" onClick={() => saveOpening({ ...openingRecord, visible: false })}>{t("hideOpening")}</Button>
                )}
                {(isAdmin || !openingRecord.authorId || openingRecord.authorId === userId) && (
                  <Button size="sm" variant="ghost" onClick={() => saveOpening({ ...openingRecord, multiEdit: !openingRecord.multiEdit })}>
                    {openingRecord.multiEdit ? t("onlyAnnouncerEdits") : t("letOthersEdit")}
                  </Button>
                )}
              </>
            }
          />
        )}
        {openingVersions && userId && onCreateOpeningVersion && onSelectOpeningVersion && onRenameOpeningVersion && onDiscardOpeningVersion && (
          <ProgramVersionBar
            className="mt-3"
            index={openingVersions}
            active={activeOpeningVersion ?? null}
            profiles={profiles}
            userId={userId}
            isAdmin={!!isAdmin}
            canManage={mayEditOpening}
            heading={t("openingVersions")}
            emptyText={t("unsavedOpeningVersion")}
            namePlaceholder={t("openingVersionPlaceholder")}
            onCreate={onCreateOpeningVersion}
            onSelect={onSelectOpeningVersion}
            onRename={onRenameOpeningVersion}
            onDiscard={onDiscardOpeningVersion}
          />
        )}
      </div>

      {versions && userId && onCreateVersion && onSelectVersion && onRenameVersion && onDiscardVersion && (
        <ProgramVersionBar
          index={versions}
          active={activeVersion ?? null}
          profiles={profiles}
          userId={userId}
          isAdmin={!!isAdmin}
          canManage={canManage}
          onCreate={onCreateVersion}
          onSelect={onSelectVersion}
          onRename={onRenameVersion}
          onDiscard={onDiscardVersion}
        />
      )}

      <div className="mt-4 flex items-center justify-between gap-2">
        <span className="text-xs text-muted-foreground">{programPieceCount(lang, pieceCount)}</span>
        <div className="flex flex-wrap justify-end gap-1">
          <Button variant="ghost" size="sm" onClick={() => setExpanded((value) => !value)}>
            {expanded ? <ChevronsDownUp /> : <ChevronsUpDown />} {expanded ? t("collapse") : t("expand")}
          </Button>
          {canManage && (
            <Button
              variant="outline"
              size="sm"
              className={cn(aiReady === false && "opacity-50")}
              aria-disabled={aiReady === false}
              onClick={suggest}
              disabled={aiReady !== false && (suggesting || items.length < 2)}
            >
              <WandSparkles /> {suggesting ? t("suggesting") : t("suggestOrder")}
            </Button>
          )}
          {canManage && (
            <Button variant="outline" size="sm" onClick={addBreak}>
              <Coffee /> {t("addBreak")}
            </Button>
          )}
        </div>
      </div>

      {suggestion && (
        <div className="mt-3 rounded-xl border border-gold/40 bg-gold/10 p-3 text-sm">
          <p>{suggestion.reason}</p>
          <div className="mt-2 flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setSuggestion(null)}>{t("dismiss")}</Button>
            <Button
              size="sm"
              onClick={async () => {
                const byId = new Map(items.map((item) => [item.id, item]));
                const next = suggestion.order.map((id) => byId.get(id)).filter((item): item is ProgramItem => !!item);
                setSuggestion(null);
                await persist(next);
              }}
            >
              {t("applyOrder")}
            </Button>
          </div>
        </div>
      )}

      {items.length === 0 && (
        <p className="mt-3 rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
          {canManage ? t("programEmptyManage") : t("programEmptyWait")}
        </p>
      )}

      <ol className="mt-3 space-y-2">
        {items.map((it, idx) => {
          const row = rowById.get(it.id);
          if (!row) return null;
          const time = clockAt(settings.start_time, row.startSec);
          const controls = canManage && (
            <div className="flex shrink-0">
              <Button variant="ghost" size="icon" className="size-6" disabled={idx === 0} onClick={() => move(idx, -1)} title={t("moveUp")}><ArrowUp /></Button>
              <Button variant="ghost" size="icon" className="size-6" disabled={idx === items.length - 1} onClick={() => move(idx, 1)} title={t("moveDown")}><ArrowDown /></Button>
              <Button variant="ghost" size="icon" className="size-6" onClick={() => remove(it.id)} title={t("remove")}><X /></Button>
            </div>
          );
          if (it.kind === "break") {
            return (
              <li key={it.id} className={cn("flex items-center gap-2 rounded-xl border border-dashed border-gold bg-gold/10 px-3 py-2", hovered && "opacity-45")}>
                <span className="w-11 shrink-0 tabular-nums text-xs text-muted-foreground">{time}</span>
                <Coffee className="size-4 text-gold-foreground" />
                <span className="flex-1 font-display text-lg">{t("intermission")}</span>
                {canManage ? (
                  <Input
                    className="h-7 w-14 text-center text-xs"
                    defaultValue={it.break_minutes}
                    onBlur={(event) => { const minutes = Number(event.target.value); if (minutes >= 0 && minutes !== it.break_minutes) setBreak(it.id, minutes); }}
                  />
                ) : null}
                <span className="text-xs text-muted-foreground">{canManage ? t("minutes") : `${it.break_minutes} ${t("minutes")}`}</span>
                {controls}
              </li>
            );
          }
          const piece = it.piece_id ? pieces.get(it.piece_id) : undefined;
          if (!piece) return null;
          pieceNo += 1;
          const performer = profiles.get(piece.owner_id);
          const dim = hovered !== null && hovered !== piece.id;
          return (
            <li
              key={it.id}
              data-dst-item={it.id}
              data-dst-piece={piece.id}
              onMouseEnter={() => setHovered(piece.id)}
              onMouseLeave={() => setHovered(null)}
              className={cn(
                "rounded-xl border bg-card px-3 py-2 transition-all",
                hovered === piece.id && "border-gold ring-1 ring-gold",
                dim && "opacity-45",
              )}
            >
              <div className="flex items-center gap-2">
                <span className="w-11 shrink-0 tabular-nums text-xs text-muted-foreground">{time}</span>
                <span className="font-display text-lg text-muted-foreground">{pieceNo}.</span>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">
                    {piece.title}
                    {piece.taught_by_alexandra && <Sparkles className="ms-1 inline size-3.5 text-gold" aria-label={t("taughtBy")} />}
                  </div>
                  <div className="truncate text-xs text-muted-foreground">
                    {[piece.composer, performer?.display_name].filter(Boolean).join(" · ")}
                  </div>
                </div>
                <span className="shrink-0 text-sm tabular-nums text-muted-foreground">{fmtDuration(piece.duration_sec)}</span>
                {controls}
              </div>
              {expanded && <PieceDetails piece={piece} />}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function Setting({ label, value, editable, onSave, compact }: { label: string; value: string; editable: boolean; onSave: (value: string) => void; compact?: boolean }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  return (
    <div className={cn(!compact && "rounded-lg border bg-background px-2 py-1.5 text-center")}>
      {label && <div className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</div>}
      {editable ? (
        <input
          className={cn("w-full bg-transparent text-center font-semibold tabular-nums outline-none focus:text-primary", compact ? "w-14 text-xs" : "text-base")}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={() => draft !== value && onSave(draft)}
          onKeyDown={(event) => event.key === "Enter" && (event.target as HTMLInputElement).blur()}
        />
      ) : (
        <div className={cn("font-semibold tabular-nums", compact ? "text-xs" : "text-base")}>{value}</div>
      )}
    </div>
  );
}
