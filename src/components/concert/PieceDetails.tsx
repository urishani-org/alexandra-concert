import { ExternalLink, Youtube } from "lucide-react";
import type { Piece } from "@/lib/data";
import { useI18n } from "@/lib/i18n";
import { fmtDuration } from "@/lib/timeline";
import { AudioPlayer } from "./AudioPlayer";

export function PieceDetails({ piece }: { piece: Piece }) {
  const { t } = useI18n();
  return (
    <div className="mt-3 space-y-3 border-t pt-3 text-sm">
      {piece.composer && (
        <p className="text-muted-foreground">
          <span className="font-semibold text-foreground">{t("composer")}:</span> {piece.composer}
        </p>
      )}
      <div className="grid grid-cols-3 gap-2 text-xs">
        <Stat label={t("playingStat")} value={fmtDuration(piece.duration_sec)} />
        <Stat label={t("announceStat")} value={fmtDuration(piece.announce_sec)} />
        <Stat label={t("applauseStat")} value={fmtDuration(piece.applause_sec)} />
      </div>
      {piece.announcement && (
        <blockquote className="rounded-md bg-muted px-3 py-2 italic text-foreground">
          {piece.announcement}
        </blockquote>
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
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border bg-background px-2 py-1 text-center">
      <div className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className="font-semibold tabular-nums">{value}</div>
    </div>
  );
}
