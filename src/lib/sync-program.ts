import { supabase } from "@/integrations/supabase/client";
import { writeProgram } from "@/lib/concert.functions";
import type { ProgramItem } from "@/lib/data";
import { broadcastLiveProgramChange } from "@/lib/live-planning";

function rowsOf(items: ProgramItem[]) {
  return items.map((item, position) => ({
    kind: item.kind === "break" ? ("break" as const) : ("piece" as const),
    piece_id: item.kind === "break" ? null : item.piece_id,
    break_minutes: item.break_minutes,
    position,
  }));
}

async function writeItemsDirect(items: ProgramItem[]) {
  const rows = rowsOf(items);
  const { data: existing, error } = await supabase.from("program_items").select("id");
  if (error) throw new Error(error.message);
  if (existing?.length) {
    const removed = await supabase.from("program_items").delete().in(
      "id",
      existing.map((row) => row.id),
    );
    if (removed.error) throw new Error(removed.error.message);
  }
  if (!rows.length) return;
  const inserted = await supabase.from("program_items").insert(rows);
  if (inserted.error) throw new Error(inserted.error.message);
}

export async function syncProgramItems(items: ProgramItem[], viaServer: boolean, live = false) {
  if (viaServer || live) {
    try {
      await writeProgram({ data: { kind: "items", items: rowsOf(items) } });
      if (live) await broadcastLiveProgramChange();
      return;
    } catch {
      // Managers can still write directly when the server key is absent.
      if (live) throw new Error("Live planning needs the server to publish each change.");
    }
  }
  await writeItemsDirect(items);
  if (live) await broadcastLiveProgramChange();
}

export async function syncOpening(text: string, viaServer: boolean, live = false) {
  if (viaServer || live) {
    try {
      await writeProgram({ data: { kind: "settings", patch: { opening_announcement: text } } });
      if (live) await broadcastLiveProgramChange();
      return;
    } catch {
      // Announcers and managers can write the opening directly.
      if (live) throw new Error("Live planning needs the server to publish each change.");
    }
  }
  const { error } = await supabase.from("concert_settings").update({ opening_announcement: text }).eq("id", 1);
  if (error) throw new Error(error.message);
  if (live) await broadcastLiveProgramChange();
}
