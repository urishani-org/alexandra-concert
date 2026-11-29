import { supabase } from "@/integrations/supabase/client";

export type PieceExtras = {
  notes: string;
  score_path: string | null;
};

const PREFIX = "piece-extras";

function extrasPath(pieceId: string) {
  return `${PREFIX}/${pieceId}.json`;
}

function missing(error: { message?: string } | null): boolean {
  if (!error) return false;
  return /not found|404/i.test(error.message ?? "");
}

export async function loadPieceExtras(pieceId: string): Promise<PieceExtras> {
  const { data, error } = await supabase.storage.from("audio").download(extrasPath(pieceId));
  if (error) {
    if (missing(error)) return { notes: "", score_path: null };
    throw new Error(error.message);
  }
  try {
    const parsed = JSON.parse(await data.text()) as Partial<PieceExtras>;
    return {
      notes: typeof parsed.notes === "string" ? parsed.notes : "",
      score_path: typeof parsed.score_path === "string" ? parsed.score_path : null,
    };
  } catch {
    return { notes: "", score_path: null };
  }
}

export async function savePieceExtras(pieceId: string, extras: PieceExtras): Promise<void> {
  const body = new Blob([JSON.stringify(extras)], { type: "application/json" });
  const { error } = await supabase.storage.from("audio").upload(extrasPath(pieceId), body, {
    contentType: "application/json",
    cacheControl: "0",
    upsert: true,
  });
  if (error) throw new Error(error.message);
}

export async function uploadPieceScore(ownerId: string, pieceId: string, file: File): Promise<string> {
  const safe = file.name.replace(/[^\w.-]+/g, "_");
  const path = `${ownerId}/scores/${pieceId}-${safe}`;
  const { error } = await supabase.storage.from("audio").upload(path, file, {
    contentType: file.type || "application/pdf",
    upsert: true,
  });
  if (error) throw new Error(error.message);
  return path;
}

export async function signedPieceFileUrl(path: string): Promise<string | null> {
  const { data, error } = await supabase.storage.from("audio").createSignedUrl(path, 60 * 60);
  if (error) return null;
  return data.signedUrl;
}
