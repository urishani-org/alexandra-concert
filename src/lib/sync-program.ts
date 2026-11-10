import { supabase } from "@/integrations/supabase/client";
import { writeProgram } from "@/lib/concert.functions";
import type { ProgramItem } from "@/lib/data";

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

export async function syncProgramItems(items: ProgramItem[], viaServer: boolean) {
  if (viaServer) {
    try {
      await writeProgram({ data: { kind: "items", items: rowsOf(items) } });
      return;
    } catch {
      // Managers can still write directly when the server key is absent.
    }
  }
  await writeItemsDirect(items);
}

export async function syncOpening(text: string, viaServer: boolean) {
  if (viaServer) {
    try {
      await writeProgram({ data: { kind: "settings", patch: { opening_announcement: text } } });
      return;
    } catch {
      // Announcers and managers can write the opening directly.
    }
  }
  const { error } = await supabase.from("concert_settings").update({ opening_announcement: text }).eq("id", 1);
  if (error) throw new Error(error.message);
}
