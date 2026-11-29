import { useEffect, useState, type ReactNode } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { checkMusicName } from "@/lib/ai.functions";
import { savePiece } from "@/lib/concert.functions";
import { useI18n } from "@/lib/i18n";
import {
  loadPieceExtras,
  savePieceExtras,
  signedPieceFileUrl,
  uploadPieceScore,
} from "@/lib/piece-extras";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import type { Piece } from "@/lib/data";
import { fmtDuration, parseDuration } from "@/lib/timeline";
import { AiField, markAiOff, useAiReady } from "./AiAssist";
import { TextEditDialog } from "./TextEditDialog";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  ownerId: string;
  piece?: Piece | null;
  onSaved: () => void;
  embedded?: boolean;
};

type NameHit = { canonical: string; note: string; suggestions: string[] };
type Review = { title: NameHit | null; composer: NameHit | null; misses: string[] };

function sameName(left: string, right: string) {
  return left.trim().toLocaleLowerCase() === right.trim().toLocaleLowerCase();
}

export function PieceForm({ open, onOpenChange, ownerId, piece, onSaved, embedded = false }: Props) {
  const { lang, t } = useI18n();
  const aiReady = useAiReady();
  const [title, setTitle] = useState("");
  const [composer, setComposer] = useState("");
  const [duration, setDuration] = useState("0:00");
  const [announceT, setAnnounceT] = useState("0:30");
  const [applause, setApplause] = useState("0:20");
  const [announcement, setAnnouncement] = useState("");
  const [links, setLinks] = useState("");
  const [notes, setNotes] = useState("");
  const [taught, setTaught] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [scoreFile, setScoreFile] = useState<File | null>(null);
  const [scorePath, setScorePath] = useState<string | null>(null);
  const [scoreUrl, setScoreUrl] = useState<string | null>(null);
  const [removeAudio, setRemoveAudio] = useState(false);
  const [removeScore, setRemoveScore] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editingSpeech, setEditingSpeech] = useState(false);
  const [speechBaseline, setSpeechBaseline] = useState("");
  const [savingSpeech, setSavingSpeech] = useState(false);
  const [review, setReview] = useState<Review | null>(null);
  const [notesOpen, setNotesOpen] = useState(false);
  const [scoreOpen, setScoreOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTitle(piece?.title ?? "");
    setComposer(piece?.composer ?? "");
    setDuration(fmtDuration(piece?.duration_sec ?? 0));
    setAnnounceT(fmtDuration(piece?.announce_sec ?? 30));
    setApplause(fmtDuration(piece?.applause_sec ?? 20));
    setAnnouncement(piece?.announcement ?? "");
    setLinks((piece?.links ?? []).join("\n"));
    setTaught(piece?.taught_by_alexandra ?? false);
    setFile(null);
    setScoreFile(null);
    setRemoveAudio(false);
    setRemoveScore(false);
    setReview(null);
    setEditingSpeech(false);
    setNotesOpen(false);
    setScoreOpen(false);
    setNotes("");
    setScorePath(null);
    setScoreUrl(null);
    if (!piece?.id) return;
    void loadPieceExtras(piece.id)
      .then(async (extras) => {
        setNotes(extras.notes);
        setScorePath(extras.score_path);
        if (extras.score_path) setScoreUrl(await signedPieceFileUrl(extras.score_path));
        if (extras.notes.trim()) setNotesOpen(true);
        if (extras.score_path) setScoreOpen(true);
      })
      .catch(() => undefined);
  }, [open, piece]);

  async function reviewNames(nextTitle: string, nextComposer: string): Promise<Review> {
    const result: Review = { title: null, composer: null, misses: [] };
    const ask = async (kind: "piece" | "composer", text: string, hint: string) => {
      try {
        return await checkMusicName({ data: { kind, text, hint, language: lang } });
      } catch (error) {
        toast.error(error instanceof Error ? error.message : t("aiUnavailable"));
        return null;
      }
    };
    const [titleCheck, composerCheck] = await Promise.all([
      nextTitle ? ask("piece", nextTitle, nextComposer) : null,
      nextComposer ? ask("composer", nextComposer, nextTitle) : null,
    ]);
    if (titleCheck && !titleCheck.ok) {
      if (titleCheck.credits) markAiOff();
      toast.error(titleCheck.credits ? t("aiCredits") : titleCheck.error);
    }
    if (titleCheck?.ok) {
      const suggestions = titleCheck.suggestions ?? [];
      if (titleCheck.found && titleCheck.canonical && !sameName(titleCheck.canonical, nextTitle)) {
        result.title = { canonical: titleCheck.canonical, note: titleCheck.note, suggestions };
      } else if (suggestions.length > 0) {
        result.title = { canonical: suggestions[0]!, note: titleCheck.note, suggestions };
      } else if (!titleCheck.found) {
        result.misses.push(titleCheck.note || t("noMatchKept"));
      }
    }
    if (composerCheck && !composerCheck.ok) {
      if (composerCheck.credits) markAiOff();
      toast.error(composerCheck.credits ? t("aiCredits") : composerCheck.error);
    }
    if (composerCheck?.ok) {
      const suggestions = composerCheck.suggestions ?? [];
      if (composerCheck.found && composerCheck.canonical && !sameName(composerCheck.canonical, nextComposer)) {
        result.composer = { canonical: composerCheck.canonical, note: composerCheck.note, suggestions };
      } else if (suggestions.length > 0) {
        result.composer = { canonical: suggestions[0]!, note: composerCheck.note, suggestions };
      } else if (!composerCheck.found) {
        result.misses.push(composerCheck.note || t("noMatchKept"));
      }
    }
    return result;
  }

  async function persistExtras(pieceId: string) {
    let nextScore = removeScore ? null : scorePath;
    if (scoreFile) {
      nextScore = await uploadPieceScore(ownerId, pieceId, scoreFile);
    }
    await savePieceExtras(pieceId, {
      notes: notes.trim(),
      score_path: nextScore,
    });
  }

  async function commit(nextTitle: string, nextComposer: string) {
    const playing = parseDuration(duration);
    const announce = parseDuration(announceT);
    const clap = parseDuration(applause);
    if (!nextTitle.trim()) {
      toast.error(t("needName"));
      return;
    }
    if (playing === null || announce === null || clap === null) {
      toast.error(t("badTime"));
      return;
    }
    setSaving(true);
    try {
      let audio_path = removeAudio ? null : (piece?.audio_path ?? null);
      if (file) {
        const path = `${ownerId}/${crypto.randomUUID()}-${file.name.replace(/[^\w.-]+/g, "_")}`;
        const { error } = await supabase.storage.from("audio").upload(path, file, { contentType: file.type });
        if (error) throw error;
        audio_path = path;
      }
      const fields = {
        title: nextTitle.trim(),
        composer: nextComposer.trim(),
        duration_sec: playing,
        announce_sec: announce,
        applause_sec: clap,
        announcement,
        links: links.split("\n").map((link) => link.trim()).filter(Boolean),
        taught_by_alexandra: taught,
        audio_path,
      };
      const saved = await savePiece({
        data: {
          id: piece?.id ?? null,
          ownerId,
          fields,
        },
      });
      const pieceId = saved.id;
      if (pieceId) await persistExtras(pieceId);
      onSaved();
      if (!embedded) onOpenChange(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("couldNotSave"));
    } finally {
      setSaving(false);
    }
  }

  async function saveSpeech() {
    if (!piece) {
      setEditingSpeech(false);
      return;
    }
    setSavingSpeech(true);
    try {
      await savePiece({
        data: {
          id: piece.id,
          ownerId,
          fields: {
            title: piece.title,
            composer: piece.composer,
            duration_sec: piece.duration_sec,
            announce_sec: piece.announce_sec,
            applause_sec: piece.applause_sec,
            announcement,
            links: piece.links ?? [],
            taught_by_alexandra: piece.taught_by_alexandra,
            audio_path: piece.audio_path,
          },
        },
      });
      toast.success(t("saveSpokenText"));
      onSaved();
      setEditingSpeech(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("couldNotSave"));
    } finally {
      setSavingSpeech(false);
    }
  }

  async function save(choice?: "suggested" | "typed") {
    const nextTitle = title.trim();
    const nextComposer = composer.trim();
    if (!nextTitle) {
      toast.error(t("needName"));
      return;
    }
    if (parseDuration(duration) === null || parseDuration(announceT) === null || parseDuration(applause) === null) {
      toast.error(t("badTime"));
      return;
    }
    if (choice === "suggested" && review) {
      await commit(review.title?.canonical ?? nextTitle, review.composer?.canonical ?? nextComposer);
      return;
    }
    if (choice === "typed") {
      await commit(nextTitle, nextComposer);
      return;
    }
    if (aiReady === false) {
      await commit(nextTitle, nextComposer);
      return;
    }
    setSaving(true);
    try {
      const checked = await reviewNames(nextTitle, nextComposer);
      if (checked.title || checked.composer) {
        setReview(checked);
        return;
      }
      checked.misses.forEach((miss) => toast.message(miss));
      await commit(nextTitle, nextComposer);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("couldNotSave"));
    } finally {
      setSaving(false);
    }
  }

  const speechContext = [
    title.trim() && `Piece: ${title.trim()}`,
    composer.trim() && `Composer: ${composer.trim()}`,
    duration.trim() && duration.trim() !== "0:00" ? `Length: ${duration.trim()}` : "",
    taught ? "This piece was taught by Alexandra." : "",
  ].filter(Boolean).join(" ");

  const fields = (
        <div className="grid gap-4">
          <Field label={t("pieceName")}>
            <AiField
              value={title}
              onChange={(next) => { setTitle(next); setReview(null); }}
              purpose="piece"
              lookup="piece"
              lookupHint={composer}
              multiline={embedded}
              rows={2}
              ariaLabel={t("pieceName")}
            />
          </Field>
          <Field label={t("composer")}>
            <AiField
              value={composer}
              onChange={(next) => { setComposer(next); setReview(null); }}
              purpose="composer"
              lookup="composer"
              lookupHint={title}
              multiline={embedded}
              rows={2}
              ariaLabel={t("composer")}
            />
          </Field>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Field label={t("playing")}>
              <Input value={duration} onChange={(event) => setDuration(event.target.value)} />
            </Field>
            <Field label={t("announce")}>
              <Input value={announceT} onChange={(event) => setAnnounceT(event.target.value)} />
            </Field>
            <Field label={t("applause")}>
              <Input value={applause} onChange={(event) => setApplause(event.target.value)} />
            </Field>
          </div>
          <Field label={t("announceText")}>
            <p className={embedded ? "whitespace-pre-wrap text-sm" : "line-clamp-4 whitespace-pre-wrap text-sm text-muted-foreground"}>{announcement || t("openingEmpty")}</p>
            <Button type="button" variant="outline" size="sm" onClick={() => { setSpeechBaseline(announcement); setEditingSpeech(true); }}>{t("editSpokenText")}</Button>
          </Field>
          <Field label={t("links")}>
            <AiField multiline rows={3} placeholder={t("linksPlaceholder")} value={links} onChange={setLinks} purpose="links" />
          </Field>
          <Field label={t("audio")}>
            <Input type="file" accept="audio/*,.wav,.mp3,.m4a" onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
            {piece?.audio_path && !file && (
              <label className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
                <input type="checkbox" checked={removeAudio} onChange={(event) => setRemoveAudio(event.target.checked)} />
                {t("removeAudio")}
              </label>
            )}
          </Field>
          <CollapsibleCard
            title={t("pieceNotes")}
            open={notesOpen}
            onToggle={() => setNotesOpen((current) => !current)}
            expandLabel={t("expandCard")}
            collapseLabel={t("collapseCard")}
          >
            <AiField
              multiline
              rows={5}
              value={notes}
              onChange={setNotes}
              purpose="links"
              placeholder={t("pieceNotesPlaceholder")}
              ariaLabel={t("pieceNotes")}
            />
          </CollapsibleCard>
          <CollapsibleCard
            title={t("pieceScore")}
            open={scoreOpen}
            onToggle={() => setScoreOpen((current) => !current)}
            expandLabel={t("expandCard")}
            collapseLabel={t("collapseCard")}
          >
            <Input
              type="file"
              accept="application/pdf,.pdf"
              onChange={(event) => {
                setScoreFile(event.target.files?.[0] ?? null);
                setRemoveScore(false);
              }}
            />
            {scorePath && !scoreFile && (
              <div className="mt-2 space-y-2">
                {scoreUrl ? (
                  <a className="text-sm underline" href={scoreUrl} target="_blank" rel="noreferrer">
                    {t("openScorePdf")}
                  </a>
                ) : (
                  <p className="text-xs text-muted-foreground">{t("scorePdfAttached")}</p>
                )}
                <label className="flex items-center gap-2 text-xs text-muted-foreground">
                  <input type="checkbox" checked={removeScore} onChange={(event) => setRemoveScore(event.target.checked)} />
                  {t("removeScorePdf")}
                </label>
              </div>
            )}
          </CollapsibleCard>
          <label className="flex items-center justify-between rounded-md border px-3 py-2">
            <span className="text-sm">{t("taught")}</span>
            <Switch checked={taught} onCheckedChange={setTaught} />
          </label>
          {review && (review.title || review.composer) && (
            <div className="space-y-3 rounded-xl border border-gold/50 bg-gold/10 p-3 text-sm">
              <p className="font-medium">{t("nameReview")}</p>
              {review.title && (
                <NameReviewBlock
                  label={t("suggestedTitle")}
                  hit={review.title}
                  pickLabel={t("useThis")}
                  onPick={(value) => setTitle(value)}
                />
              )}
              {review.composer && (
                <NameReviewBlock
                  label={t("suggestedComposer")}
                  hit={review.composer}
                  pickLabel={t("useThis")}
                  onPick={(value) => setComposer(value)}
                />
              )}
              {review.misses.map((miss) => (
                <p key={miss} className="text-xs text-muted-foreground">{miss}</p>
              ))}
              <div className="flex flex-wrap justify-end gap-2">
                <Button type="button" size="sm" variant="outline" onClick={() => save("typed")}>{t("keepTyped")}</Button>
                <Button type="button" size="sm" onClick={() => save("suggested")}>{t("useSuggested")}</Button>
              </div>
            </div>
          )}
        </div>
  );
  const actions = (
    <div className="flex flex-wrap justify-end gap-2">
      {!embedded && <Button variant="ghost" onClick={() => onOpenChange(false)}>{t("cancel")}</Button>}
      <Button onClick={() => save()} disabled={saving}>{saving ? (review ? t("saving") : t("checkingNames")) : t("save")}</Button>
    </div>
  );
  const speechEditor = (
    <TextEditDialog
      open={open && editingSpeech}
      onOpenChange={setEditingSpeech}
      title={t("announceText")}
      value={announcement}
      onChange={setAnnouncement}
      purpose="announcement"
      allowOriginal
      {...(speechContext ? { originalContext: speechContext } : {})}
      saveLabel={savingSpeech ? t("working") : t("saveSpokenText")}
      saving={savingSpeech}
      saveDisabled={announcement === speechBaseline}
      onDiscard={() => setAnnouncement(speechBaseline)}
      onSave={saveSpeech}
    />
  );

  if (embedded) {
    if (!open) return null;
    return (
      <div className="grid gap-4">
        {fields}
        {actions}
        {speechEditor}
      </div>
    );
  }

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          className="max-h-[90vh] overflow-y-auto sm:max-w-lg"
          onPointerDownOutside={(event) => { if (editingSpeech) event.preventDefault(); }}
          onInteractOutside={(event) => { if (editingSpeech) event.preventDefault(); }}
          onFocusOutside={(event) => { if (editingSpeech) event.preventDefault(); }}
          onEscapeKeyDown={(event) => { if (editingSpeech) event.preventDefault(); }}
        >
          <DialogHeader>
            <DialogTitle className="font-display text-2xl">{piece ? t("editPiece") : t("newPiece")}</DialogTitle>
          </DialogHeader>
          {fields}
          {actions}
        </DialogContent>
      </Dialog>
      {speechEditor}
    </>
  );
}

function NameReviewBlock({
  label,
  hit,
  pickLabel,
  onPick,
}: {
  label: string;
  hit: NameHit;
  pickLabel: string;
  onPick: (value: string) => void;
}) {
  const options = [hit.canonical, ...hit.suggestions].filter(
    (item, index, all) => item && all.findIndex((entry) => sameName(entry, item)) === index,
  );
  return (
    <div className="space-y-2">
      <p>
        <span className="text-muted-foreground">{label}: </span>
        {hit.canonical}
        <span className="mt-1 block text-xs text-muted-foreground">{hit.note}</span>
      </p>
      {options.length > 1 && (
        <div className="flex flex-col gap-1.5">
          {options.map((item) => (
            <Button
              key={item}
              type="button"
              size="sm"
              variant="outline"
              className="h-auto justify-start whitespace-normal px-2 py-1.5 text-start"
              onClick={() => onPick(item)}
            >
              {pickLabel}: {item}
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}

function CollapsibleCard({
  title,
  open,
  onToggle,
  expandLabel,
  collapseLabel,
  children,
}: {
  title: string;
  open: boolean;
  onToggle: () => void;
  expandLabel: string;
  collapseLabel: string;
  children: ReactNode;
}) {
  return (
    <div className="rounded-xl border bg-background">
      <button
        type="button"
        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-start"
        onClick={onToggle}
        aria-expanded={open}
      >
        <span className="text-sm font-medium">{title}</span>
        <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
          {open ? collapseLabel : expandLabel}
          {open ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
        </span>
      </button>
      {open && <div className="space-y-2 border-t px-3 py-3">{children}</div>}
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <Label className="text-xs text-muted-foreground">{label}</Label>
      {children}
    </div>
  );
}
