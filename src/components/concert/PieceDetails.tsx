import { useEffect, useState } from "react";
import { ExternalLink, Youtube } from "lucide-react";
import type { Piece } from "@/lib/data";
import { useI18n } from "@/lib/i18n";
import { loadPieceExtras, signedPieceFileUrl } from "@/lib/piece-extras";
import { fmtDuration } from "@/lib/timeline";
import { AudioPlayer } from "./AudioPlayer";

export function PieceFullView({ piece }: { piece: Piece }) {
  const { t } = useI18n();
  const extras = usePieceExtras(piece.id);
  return (
    <div className="grid gap-3 text-sm">
      <Readout label={t("pieceName")} value={piece.title || t("untitled")} />
      <Readout label={t("composer")} value={piece.composer} />
      <div className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-3">
        <Stat label={t("playingStat")} value={fmtDuration(piece.duration_sec)} />
        <Stat label={t("announceStat")} value={fmtDuration(piece.announce_sec)} />
        <Stat label={t("applauseStat")} value={fmtDuration(piece.applause_sec)} />
      </div>
      <Readout label={t("announceText")} value={piece.announcement} />
      {extras.notes && <Readout label={t("pieceNotes")} value={extras.notes} />}
      {piece.links.length > 0 && (
        <div className="grid gap-1">
          <p className="text-xs text-muted-foreground">{t("links")}</p>
          <ul className="space-y-1">
            {piece.links.map((link) => (
              <li key={link} className="break-all">
                <a href={link} target="_blank" rel="noreferrer" className="text-primary underline-offset-2 hover:underline">{link}</a>
              </li>
            ))}
          </ul>
        </div>
      )}
      {piece.audio_path && (
        <div className="grid gap-1">
          <p className="text-xs text-muted-foreground">{t("audio")}</p>
          <AudioPlayer path={piece.audio_path} />
        </div>
      )}
      {extras.scoreUrl && (
        <div className="grid gap-1">
          <p className="text-xs text-muted-foreground">{t("pieceScore")}</p>
          <a href={extras.scoreUrl} target="_blank" rel="noreferrer" className="text-primary underline-offset-2 hover:underline">
            {t("openScorePdf")}
          </a>
        </div>
      )}
      {piece.taught_by_alexandra && <p className="text-sm font-medium text-gold-foreground">✦ {t("taughtBy")}</p>}
    </div>
  );
}

function Readout({ label, value }: { label: string; value: string }) {
  if (!value.trim()) return null;
  return (
    <div className="grid gap-1">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="whitespace-pre-wrap break-words">{value}</p>
    </div>
  );
}

export function PieceDetails({ piece }: { piece: Piece }) {
  const { t } = useI18n();
  const extras = usePieceExtras(piece.id);
  return (
    <div className="mt-3 space-y-3 border-t pt-3 text-sm">
      {piece.composer && (
        <p className="text-muted-foreground">
          <span className="font-semibold text-foreground">{t("composer")}:</span> {piece.composer}
        </p>
      )}
      <div className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-3">
        <Stat label={t("playingStat")} value={fmtDuration(piece.duration_sec)} />
        <Stat label={t("announceStat")} value={fmtDuration(piece.announce_sec)} />
        <Stat label={t("applauseStat")} value={fmtDuration(piece.applause_sec)} />
      </div>
      {piece.announcement && (
        <blockquote className="rounded-md bg-muted px-3 py-2 italic text-foreground">
          {piece.announcement}
        </blockquote>
      )}
      {extras.notes && (
        <div className="rounded-md border bg-background px-3 py-2 whitespace-pre-wrap text-foreground">
          <p className="mb-1 text-xs uppercase tracking-wider text-muted-foreground">{t("pieceNotes")}</p>
          {extras.notes}
        </div>
      )}
      {piece.links.length > 0 && (
        <ul className="space-y-1">
          {piece.links.map((l) => (
            <li key={l}>
              <a
                href={l}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-primary underline-offset-2 hover:underline"
              >
                {/youtu/.test(l) ? <Youtube className="size-4" /> : <ExternalLink className="size-4" />}
                <span className="truncate">{l.replace(/^https?:\/\//, "")}</span>
              </a>
            </li>
          ))}
        </ul>
      )}
      {piece.audio_path && <AudioPlayer path={piece.audio_path} />}
      {extras.scoreUrl && (
        <a href={extras.scoreUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-primary underline-offset-2 hover:underline">
          <ExternalLink className="size-4" />
          {t("openScorePdf")}
        </a>
      )}
    </div>
  );
}

function usePieceExtras(pieceId: string) {
  const [notes, setNotes] = useState("");
  const [scoreUrl, setScoreUrl] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    void loadPieceExtras(pieceId)
      .then(async (extras) => {
        if (!alive) return;
        setNotes(extras.notes);
        setScoreUrl(extras.score_path ? await signedPieceFileUrl(extras.score_path) : null);
      })
      .catch(() => {
        if (!alive) return;
        setNotes("");
        setScoreUrl(null);
      });
    return () => {
      alive = false;
    };
  }, [pieceId]);
  return { notes, scoreUrl };
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border bg-background px-2 py-1 text-center">
      <div className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className="font-semibold tabular-nums">{value}</div>
    </div>
  );
}
