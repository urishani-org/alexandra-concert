export type TimedPiece = {
  id: string;
  duration_sec: number;
  announce_sec: number;
  applause_sec: number;
};

export type TimedItem = {
  id: string;
  kind: string; // "piece" | "break"
  piece_id: string | null;
  break_minutes: number;
};

export type TimelineRow = {
  itemId: string;
  startSec: number; // offset from concert start
  lengthSec: number;
};

export function fmtDuration(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  const ss = String(r).padStart(2, "0");
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${ss}`;
  return `${m}:${ss}`;
}

/** Parses "m:ss", "mm", or "h:mm:ss" into seconds. Returns null when invalid. */
export function parseDuration(text: string): number | null {
  const t = text.trim();
  if (!t) return 0;
  if (!/^\d+(:\d{1,2}){0,2}$/.test(t)) return null;
  const parts = t.split(":").map(Number) as [number, number, number];
  if (parts.length === 1) return parts[0] * 60;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0] * 3600 + parts[1] * 60 + parts[2];
}

export function clockAt(start: string, offsetSec: number): string {
  const m = /^(\d{1,2}):(\d{2})$/.exec(start.trim());
  const base = m ? Number(m[1]) * 60 + Number(m[2]) : 0;
  const total = Math.floor(base + offsetSec / 60);
  const hh = Math.floor(total / 60) % 24;
  const mm = total % 60;
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}

/**
 * Concert timeline: opening announcement first, then each item.
 * A piece takes announcement + playing + applause. A changeover is added
 * between two consecutive pieces (not before/after a break).
 */
export function computeTimeline(
  items: TimedItem[],
  pieces: Map<string, TimedPiece>,
  openingSec: number,
  changeoverSec: number,
): { rows: TimelineRow[]; totalSec: number } {
  let t = openingSec;
  const rows: TimelineRow[] = [];
  items.forEach((it, i) => {
    let len = 0;
    if (it.kind === "break") {
      len = it.break_minutes * 60;
    } else {
      const p = it.piece_id ? pieces.get(it.piece_id) : undefined;
      if (p) len = p.announce_sec + p.duration_sec + p.applause_sec;
    }
    rows.push({ itemId: it.id, startSec: t, lengthSec: len });
    t += len;
    const next = items[i + 1];
    if (it.kind !== "break" && next && next.kind !== "break") t += changeoverSec;
  });
  return { rows, totalSec: t };
}
