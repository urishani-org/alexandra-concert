import { useState } from "react";
import { ArrowRightToLine, ChevronDown, ChevronsDownUp, ChevronsUpDown, Maximize2, Minimize2, Pencil, Plus, Sparkles, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Piece, Profile } from "@/lib/data";
import { useI18n } from "@/lib/i18n";
import { pieceSummary } from "@/lib/messages";
import { fmtDuration } from "@/lib/timeline";
import { PieceDetails, PieceFullView } from "./PieceDetails";
import { PieceForm } from "./PieceForm";

type Props = {
  performer: Profile;
  pieces: Piece[];
  canEdit: boolean;
  canProgram: boolean;
  usedIds: Set<string>;
  hovered: string | null;
  setHovered: (id: string | null) => void;
  onAdd: () => void;
  onEdit: (p: Piece) => void;
  onDelete: (p: Piece) => void;
  onToProgram: (p: Piece) => void;
  onSaved: () => void;
};

export function PerformerList(props: Props) {
  const { performer, pieces, canEdit, canProgram, usedIds, hovered, setHovered } = props;
  const { lang, t } = useI18n();
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [large, setLarge] = useState<Set<string>>(new Set());
  const allOpen = pieces.length > 0 && pieces.every((p) => open.has(p.id));
  const total = pieces.reduce((s, p) => s + p.duration_sec, 0);

  const toggle = (id: string) =>
    setOpen((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <section className="min-w-0 rounded-2xl border bg-paper p-4 shadow-soft">
      <header className="mb-3 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="truncate text-xl leading-tight">{performer.display_name || performer.email}</h2>
          <p className="text-xs text-muted-foreground">{pieceSummary(lang, pieces.length, fmtDuration(total))}</p>
        </div>
        <div className="flex shrink-0 gap-1">
          <Button
            variant="ghost"
            size="icon"
            title={allOpen ? t("collapseAll") : t("expandAll")}
            onClick={() => setOpen(allOpen ? new Set() : new Set(pieces.map((p) => p.id)))}
          >
            {allOpen ? <ChevronsDownUp /> : <ChevronsUpDown />}
          </Button>
          {canEdit && (
            <Button variant="ghost" size="icon" title={t("addPiece")} onClick={props.onAdd}>
              <Plus />
            </Button>
          )}
        </div>
      </header>
      {pieces.length === 0 && (
        <p className="rounded-lg border border-dashed px-3 py-4 text-center text-xs text-muted-foreground">
          {t("noPieces")}
        </p>
      )}
      <ul className="space-y-2">
        {pieces.map((p) => {
          const isOpen = open.has(p.id);
          const isLarge = large.has(p.id);
          const dim = hovered !== null && hovered !== p.id;
          return (
            <li
              key={p.id}
              data-src={p.id}
              onMouseEnter={() => setHovered(p.id)}
              onMouseLeave={() => setHovered(null)}
              className={cn(
                "rounded-xl border bg-card px-3 py-2 transition-all",
                hovered === p.id && "border-gold ring-1 ring-gold",
                dim && "opacity-45",
                usedIds.has(p.id) && "border-l-4 border-l-sage",
              )}
            >
              <div className="flex items-center gap-2">
                <button
                  className="flex min-w-0 flex-1 items-center gap-2 text-start"
                  onClick={() => toggle(p.id)}
                >
                  <ChevronDown className={cn("size-4 shrink-0 transition-transform", !isOpen && "-rotate-90")} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{p.title || t("untitled")}</span>
                  </span>
                  {p.taught_by_alexandra && (
                    <Sparkles className="size-3.5 shrink-0 text-gold" aria-label={t("taughtBy")} />
                  )}
                  <span className="shrink-0 text-sm tabular-nums text-muted-foreground">{fmtDuration(p.duration_sec)}</span>
                </button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-7"
                  title={isLarge ? t("contractFrame") : t("expand")}
                  aria-expanded={isLarge}
                  onClick={() => setLarge((current) => {
                    const next = new Set(current);
                    if (next.has(p.id)) next.delete(p.id);
                    else next.add(p.id);
                    return next;
                  })}
                >
                  {isLarge ? <Minimize2 /> : <Maximize2 />}
                </Button>
                {canEdit && (
                  <Button variant="ghost" size="icon" className="size-7" title={t("edit")} onClick={() => props.onEdit(p)}>
                    <Pencil />
                  </Button>
                )}
                {canProgram && (
                  <Button variant="ghost" size="icon" className="size-7" title={t("addToProgram")} onClick={() => props.onToProgram(p)}>
                    <ArrowRightToLine className="rtl:rotate-180" />
                  </Button>
                )}
              </div>
              {isLarge && (
                <div className="mt-3 border-t pt-3">
                  {canEdit ? (
                    <PieceForm embedded open ownerId={performer.id} piece={p} onOpenChange={() => undefined} onSaved={props.onSaved} />
                  ) : (
                    <PieceFullView piece={p} />
                  )}
                  {canEdit && (
                    <div className="mt-2 flex justify-end">
                      <Button variant="ghost" size="sm" className="text-destructive" onClick={() => props.onDelete(p)}>
                        <Trash2 /> {t("removePiece")}
                      </Button>
                    </div>
                  )}
                </div>
              )}
              {isOpen && !isLarge && (
                <>
                  <PieceDetails piece={p} />
                  {p.taught_by_alexandra && (
                    <p className="mt-2 text-xs font-medium text-gold-foreground">✦ {t("taughtBy")}</p>
                  )}
                  {canEdit && (
                    <div className="mt-2 flex justify-end">
                      <Button variant="ghost" size="sm" className="text-destructive" onClick={() => props.onDelete(p)}>
                        <Trash2 /> {t("removePiece")}
                      </Button>
                    </div>
                  )}
                </>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
