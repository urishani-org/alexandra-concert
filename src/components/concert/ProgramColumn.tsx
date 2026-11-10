import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, ChevronsDownUp, ChevronsUpDown, Coffee, Pencil, Sparkles, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import type { Piece, ProgramItem, Profile, Settings } from "@/lib/data";
import { clockAt, computeTimeline, fmtDuration, parseDuration } from "@/lib/timeline";
import { PieceDetails } from "./PieceDetails";

type Props = {
  items: ProgramItem[];
  pieces: Map<string, Piece>;
  profiles: Map<string, Profile>;
  settings: Settings;
  canManage: boolean;
  canAnnounce: boolean;
  hovered: string | null;
  setHovered: (id: string | null) => void;
  refresh: (...k: string[]) => void;
};

export function ProgramColumn({ items, pieces, profiles, settings, canManage, canAnnounce, hovered, setHovered, refresh }: Props) {
  const [expanded, setExpanded] = useState(false);
  const [editingOpening, setEditingOpening] = useState(false);
  const [opening, setOpening] = useState(settings.opening_announcement);
  useEffect(() => setOpening(settings.opening_announcement), [settings.opening_announcement]);

  const { rows, totalSec } = computeTimeline(items, pieces, settings.opening_sec, settings.changeover_sec);
  const rowById = new Map(rows.map((r) => [r.itemId, r]));

  async function updateSettings(patch: Partial<Settings>) {
    const { error } = await supabase.from("concert_settings").update(patch).eq("id", 1);
    if (error) toast.error(error.message);
    refresh("settings");
  }

  async function move(idx: number, dir: -1 | 1) {
    const j = idx + dir;
    if (j < 0 || j >= items.length) return;
    const next = [...items];
    [next[idx], next[j]] = [next[j]!, next[idx]!];
    await Promise.all(next.map((it, i) => supabase.from("program_items").update({ position: i }).eq("id", it.id)));
    refresh("program");
  }

  async function remove(id: string) {
    await supabase.from("program_items").delete().eq("id", id);
    refresh("program");
  }

  async function addBreak() {
    await supabase.from("program_items").insert({ kind: "break", break_minutes: 15, position: items.length });
    refresh("program");
  }

  async function setBreak(id: string, minutes: number) {
    await supabase.from("program_items").update({ break_minutes: minutes }).eq("id", id);
    refresh("program");
  }

  let pieceNo = 0;

  return (
    <section className="relative z-20 rounded-2xl border-2 border-primary/15 bg-paper p-5 shadow-soft">
      <header className="text-center">
        <p className="text-[11px] uppercase tracking-[0.3em] text-muted-foreground">The Program</p>
        <h2 className="text-3xl">Annual Concert in Memory of Alexandra</h2>
        <div className="mx-auto mt-3 h-px w-16 bg-gold" />
      </header>

      <div className="mt-4 grid grid-cols-3 gap-2 text-xs">
        <Setting label="Starts at" value={settings.start_time} editable={canManage} onSave={(v) => /^\d{1,2}:\d{2}$/.test(v) && updateSettings({ start_time: v })} />
        <Setting label="Changeover" value={fmtDuration(settings.changeover_sec)} editable={canManage} onSave={(v) => { const s = parseDuration(v); if (s !== null) updateSettings({ changeover_sec: s }); }} />
        <div className="rounded-lg bg-primary px-2 py-1.5 text-center text-primary-foreground">
          <div className="text-[10px] uppercase tracking-wider opacity-75">Total</div>
          <div className="text-base font-semibold tabular-nums">{fmtDuration(totalSec)}</div>
          <div className="text-[10px] opacity-75">ends ~{clockAt(settings.start_time, totalSec)}</div>
        </div>
      </div>

      <div className="mt-4 rounded-xl bg-muted p-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-baseline gap-2">
            <span className="tabular-nums text-xs text-muted-foreground">{settings.start_time}</span>
            <span className="font-display text-lg">Opening words</span>
          </div>
          <div className="flex items-center gap-1">
            <Setting compact label="" value={fmtDuration(settings.opening_sec)} editable={canManage || canAnnounce} onSave={(v) => { const s = parseDuration(v); if (s !== null) updateSettings({ opening_sec: s }); }} />
            {(canManage || canAnnounce) && (
              <Button variant="ghost" size="icon" className="size-7" title="Edit opening text" onClick={() => setEditingOpening((v) => !v)}>
                <Pencil />
              </Button>
            )}
          </div>
        </div>
        {editingOpening ? (
          <div className="mt-2 space-y-2">
            <Textarea rows={5} value={opening} onChange={(e) => setOpening(e.target.value)} />
            <div className="flex justify-end">
              <Button size="sm" onClick={async () => { await updateSettings({ opening_announcement: opening }); setEditingOpening(false); }}>Save</Button>
            </div>
          </div>
        ) : (
          <p className="mt-1 whitespace-pre-wrap text-sm italic text-muted-foreground">
            {settings.opening_announcement || "The announcer’s opening text will appear here."}
          </p>
        )}
      </div>

      <div className="mt-4 flex items-center justify-between">
        <span className="text-xs text-muted-foreground">{items.filter((i) => i.kind !== "break").length} pieces</span>
        <div className="flex gap-1">
          <Button variant="ghost" size="sm" onClick={() => setExpanded((v) => !v)}>
            {expanded ? <ChevronsDownUp /> : <ChevronsUpDown />} {expanded ? "Collapse" : "Expand"}
          </Button>
          {canManage && (
            <Button variant="outline" size="sm" onClick={addBreak}>
              <Coffee /> Add break
            </Button>
          )}
        </div>
      </div>

      {items.length === 0 && (
        <p className="mt-3 rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
          {canManage ? "Use the arrow button on any piece to place it in the program." : "The program is still being prepared."}
        </p>
      )}

      <ol className="mt-3 space-y-2">
        {items.map((it, idx) => {
          const row = rowById.get(it.id)!;
          const time = clockAt(settings.start_time, row.startSec);
          const controls = canManage && (
            <div className="flex shrink-0">
              <Button variant="ghost" size="icon" className="size-6" disabled={idx === 0} onClick={() => move(idx, -1)} title="Move up"><ArrowUp /></Button>
              <Button variant="ghost" size="icon" className="size-6" disabled={idx === items.length - 1} onClick={() => move(idx, 1)} title="Move down"><ArrowDown /></Button>
              <Button variant="ghost" size="icon" className="size-6" onClick={() => remove(it.id)} title="Remove"><X /></Button>
            </div>
          );
          if (it.kind === "break") {
            return (
              <li key={it.id} className={cn("flex items-center gap-2 rounded-xl border border-dashed border-gold bg-gold/10 px-3 py-2", hovered && "opacity-45")}>
                <span className="w-11 shrink-0 tabular-nums text-xs text-muted-foreground">{time}</span>
                <Coffee className="size-4 text-gold-foreground" />
                <span className="flex-1 font-display text-lg">Intermission</span>
                {canManage ? (
                  <Input
                    className="h-7 w-14 text-center text-xs"
                    defaultValue={it.break_minutes}
                    onBlur={(e) => { const n = Number(e.target.value); if (n >= 0 && n !== it.break_minutes) setBreak(it.id, n); }}
                  />
                ) : null}
                <span className="text-xs text-muted-foreground">{canManage ? "min" : `${it.break_minutes} min`}</span>
                {controls}
              </li>
            );
          }
          const p = it.piece_id ? pieces.get(it.piece_id) : undefined;
          if (!p) return null;
          pieceNo += 1;
          const performer = profiles.get(p.owner_id);
          const dim = hovered !== null && hovered !== p.id;
          return (
            <li
              key={it.id}
              data-dst-item={it.id}
              data-dst-piece={p.id}
              onMouseEnter={() => setHovered(p.id)}
              onMouseLeave={() => setHovered(null)}
              className={cn(
                "rounded-xl border bg-card px-3 py-2 transition-all",
                hovered === p.id && "border-gold ring-1 ring-gold",
                dim && "opacity-45",
              )}
            >
              <div className="flex items-center gap-2">
                <span className="w-11 shrink-0 tabular-nums text-xs text-muted-foreground">{time}</span>
                <span className="font-display text-lg text-muted-foreground">{pieceNo}.</span>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">
                    {p.title}
                    {p.taught_by_alexandra && <Sparkles className="ml-1 inline size-3.5 text-gold" aria-label="Taught by Alexandra" />}
                  </div>
                  <div className="truncate text-xs text-muted-foreground">
                    {[p.composer, performer?.display_name].filter(Boolean).join(" · ")}
                  </div>
                </div>
                <span className="shrink-0 text-sm tabular-nums text-muted-foreground">{fmtDuration(p.duration_sec)}</span>
                {controls}
              </div>
              {expanded && <PieceDetails piece={p} />}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function Setting({ label, value, editable, onSave, compact }: { label: string; value: string; editable: boolean; onSave: (v: string) => void; compact?: boolean }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return (
    <div className={cn(!compact && "rounded-lg border bg-background px-2 py-1.5 text-center")}>
      {label && <div className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</div>}
      {editable ? (
        <input
          className={cn("w-full bg-transparent text-center font-semibold tabular-nums outline-none focus:text-primary", compact ? "w-14 text-xs" : "text-base")}
          value={v}
          onChange={(e) => setV(e.target.value)}
          onBlur={() => v !== value && onSave(v)}
          onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
        />
      ) : (
        <div className={cn("font-semibold tabular-nums", compact ? "text-xs" : "text-base")}>{value}</div>
      )}
    </div>
  );
}
