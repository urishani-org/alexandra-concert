import { supabase } from "@/integrations/supabase/client";
import type { ProgramItem } from "@/lib/data";
import { publishedOpening, type OpeningRecord } from "@/lib/opening";

const FILE_PREFIX = "program-versions/files";
const INDEX_PREFIX = "program-versions/indexes";
const OPENING_PREFIX = "program-versions/opening";
const OPENING_FILE_PREFIX = "program-versions/opening-files";
const OPENING_INDEX_PREFIX = "program-versions/opening-indexes";

export type VersionItem = {
  id: string;
  kind: "piece" | "break";
  pieceId: string | null;
  breakMinutes: number;
};

export type VersionFile = {
  id: string;
  name: string;
  ownerId: string;
  updatedBy: string;
  updatedAt: string;
  openingAnnouncement: string;
  opening?: OpeningRecord;
  items: VersionItem[];
};

export type VersionMeta = Pick<VersionFile, "id" | "name" | "ownerId" | "updatedBy" | "updatedAt"> & {
  path: string;
};

export type VersionIndex = {
  activeId: string | null;
  versions: VersionMeta[];
};

export type OpeningVersionFile = {
  id: string;
  name: string;
  ownerId: string;
  updatedBy: string;
  updatedAt: string;
  opening: OpeningRecord;
};

const EMPTY_INDEX: VersionIndex = { activeId: null, versions: [] };

function missing(error: { message?: string } | null): boolean {
  if (!error) return false;
  return /not found|404/i.test(error.message ?? "");
}

async function readJson<T>(path: string): Promise<T | null> {
  const { data, error } = await supabase.storage.from("audio").download(path);
  if (error) {
    if (missing(error)) return null;
    throw new Error(error.message);
  }
  return JSON.parse(await data.text()) as T;
}

async function insertJson(path: string, value: unknown): Promise<void> {
  const body = new Blob([JSON.stringify(value)], { type: "application/json" });
  const { error } = await supabase.storage.from("audio").upload(path, body, {
    contentType: "application/json",
    cacheControl: "0",
    upsert: false,
  });
  if (error) throw new Error(error.message);
}

function stamp(): string {
  return `${String(Date.now()).padStart(16, "0")}-${crypto.randomUUID()}`;
}

async function listJson(prefix: string): Promise<string[]> {
  const { data, error } = await supabase.storage.from("audio").list(prefix, { limit: 100 });
  if (error) {
    if (missing(error)) return [];
    throw new Error(error.message);
  }
  return (data ?? []).map((file) => file.name).filter((name) => name.endsWith(".json")).sort();
}

export function snapshotItems(items: ProgramItem[]): VersionItem[] {
  return items.map((item) => ({
    id: item.id,
    kind: item.kind === "break" ? "break" : "piece",
    pieceId: item.piece_id,
    breakMinutes: item.break_minutes,
  }));
}

export function toProgramItems(items: VersionItem[]): ProgramItem[] {
  return items.map((item, position) => ({
    id: item.id,
    position,
    kind: item.kind,
    piece_id: item.pieceId,
    break_minutes: item.breakMinutes,
    created_at: item.id,
  }));
}

async function readIndexAt(prefix: string): Promise<VersionIndex> {
  const names = await listJson(prefix);
  const newest = names.at(-1);
  if (!newest) return EMPTY_INDEX;
  return (await readJson<VersionIndex>(`${prefix}/${newest}`)) ?? EMPTY_INDEX;
}

async function writeIndexAt(prefix: string, index: VersionIndex): Promise<void> {
  const name = `${stamp()}.json`;
  await insertJson(`${prefix}/${name}`, index);
  const names = await listJson(prefix);
  const older = names.filter((item) => item < name);
  if (older.length) {
    await supabase.storage.from("audio").remove(older.map((item) => `${prefix}/${item}`));
  }
}

export async function readIndex(): Promise<VersionIndex> {
  return readIndexAt(INDEX_PREFIX);
}

async function writeIndex(index: VersionIndex): Promise<void> {
  await writeIndexAt(INDEX_PREFIX, index);
}

async function activateAt(prefix: string, id: string): Promise<void> {
  const index = await readIndexAt(prefix);
  if (!index.versions.some((version) => version.id === id)) throw new Error("That version is no longer here.");
  await writeIndexAt(prefix, { ...index, activeId: id });
}

async function discardAt(prefix: string, id: string, userId: string, isAdmin: boolean): Promise<VersionIndex> {
  const index = await readIndexAt(prefix);
  const version = index.versions.find((item) => item.id === id);
  if (!version) return index;
  if (!isAdmin && version.ownerId !== userId) throw new Error("Only the owner or the admin can discard this version.");
  const versions = index.versions.filter((item) => item.id !== id);
  const activeId = index.activeId === id ? (versions[0]?.id ?? null) : index.activeId;
  const next = { activeId, versions };
  await writeIndexAt(prefix, next);
  await supabase.storage.from("audio").remove([version.path]);
  return next;
}

export async function readVersion(id: string): Promise<VersionFile | null> {
  const index = await readIndex();
  const meta = index.versions.find((version) => version.id === id);
  if (!meta) return null;
  return readJson<VersionFile>(meta.path);
}

export async function loadVersions(): Promise<{ index: VersionIndex; active: VersionFile | null }> {
  const index = await readIndex();
  const meta = index.versions.find((version) => version.id === index.activeId);
  const active = meta ? await readJson<VersionFile>(meta.path) : null;
  return { index, active };
}

function metaOf(file: Pick<VersionFile, "id" | "name" | "ownerId" | "updatedBy" | "updatedAt">, path: string): VersionMeta {
  return {
    id: file.id,
    name: file.name,
    ownerId: file.ownerId,
    updatedBy: file.updatedBy,
    updatedAt: file.updatedAt,
    path,
  };
}

export async function createVersion(input: {
  name: string;
  ownerId: string;
  openingAnnouncement: string;
  opening?: OpeningRecord;
  items: VersionItem[];
}): Promise<VersionFile> {
  const index = await readIndex();
  const now = new Date().toISOString();
  const file: VersionFile = {
    id: crypto.randomUUID(),
    name: input.name.trim(),
    ownerId: input.ownerId,
    updatedBy: input.ownerId,
    updatedAt: now,
    openingAnnouncement: input.opening ? publishedOpening(input.opening) : input.openingAnnouncement,
    items: input.items,
    ...(input.opening ? { opening: input.opening } : {}),
  };
  const path = `${FILE_PREFIX}/${file.id}-${crypto.randomUUID()}.json`;
  await insertJson(path, file);
  await writeIndex({
    activeId: file.id,
    versions: [...index.versions, metaOf(file, path)],
  });
  return file;
}

export async function updateVersion(
  id: string,
  patch: Partial<Pick<VersionFile, "name" | "openingAnnouncement" | "opening" | "items">> & { updatedBy: string },
): Promise<VersionFile> {
  const index = await readIndex();
  const currentMeta = index.versions.find((version) => version.id === id);
  if (!currentMeta) throw new Error("That version is no longer here.");
  const current = await readJson<VersionFile>(currentMeta.path);
  if (!current) throw new Error("That version is no longer here.");
  const next: VersionFile = {
    ...current,
    ...patch,
    id: current.id,
    ownerId: current.ownerId,
    updatedAt: new Date().toISOString(),
  };
  const path = `${FILE_PREFIX}/${id}-${crypto.randomUUID()}.json`;
  await insertJson(path, next);
  await writeIndex({
    activeId: index.activeId,
    versions: index.versions.map((version) => (version.id === id ? metaOf(next, path) : version)),
  });
  await supabase.storage.from("audio").remove([currentMeta.path]);
  return next;
}

export async function activateVersion(id: string): Promise<void> {
  await activateAt(INDEX_PREFIX, id);
}

export async function discardVersion(id: string, userId: string, isAdmin: boolean): Promise<VersionIndex> {
  return discardAt(INDEX_PREFIX, id, userId, isAdmin);
}

export async function loadOpeningVersions(): Promise<{ index: VersionIndex; active: OpeningVersionFile | null }> {
  const index = await readIndexAt(OPENING_INDEX_PREFIX);
  const meta = index.versions.find((version) => version.id === index.activeId);
  const active = meta ? await readJson<OpeningVersionFile>(meta.path) : null;
  return { index, active };
}

export async function readOpeningVersion(id: string): Promise<OpeningVersionFile | null> {
  const index = await readIndexAt(OPENING_INDEX_PREFIX);
  const meta = index.versions.find((version) => version.id === id);
  if (!meta) return null;
  return readJson<OpeningVersionFile>(meta.path);
}

export async function createOpeningVersion(input: {
  name: string;
  ownerId: string;
  opening: OpeningRecord;
}): Promise<OpeningVersionFile> {
  const index = await readIndexAt(OPENING_INDEX_PREFIX);
  const now = new Date().toISOString();
  const file: OpeningVersionFile = {
    id: crypto.randomUUID(),
    name: input.name.trim(),
    ownerId: input.ownerId,
    updatedBy: input.ownerId,
    updatedAt: now,
    opening: input.opening,
  };
  const path = `${OPENING_FILE_PREFIX}/${file.id}-${crypto.randomUUID()}.json`;
  await insertJson(path, file);
  await writeIndexAt(OPENING_INDEX_PREFIX, {
    activeId: file.id,
    versions: [...index.versions, metaOf(file, path)],
  });
  return file;
}

export async function updateOpeningVersion(
  id: string,
  patch: Partial<Pick<OpeningVersionFile, "name" | "opening">> & { updatedBy: string },
): Promise<OpeningVersionFile> {
  const index = await readIndexAt(OPENING_INDEX_PREFIX);
  const currentMeta = index.versions.find((version) => version.id === id);
  if (!currentMeta) throw new Error("That version is no longer here.");
  const current = await readJson<OpeningVersionFile>(currentMeta.path);
  if (!current) throw new Error("That version is no longer here.");
  const next: OpeningVersionFile = {
    ...current,
    ...patch,
    id: current.id,
    ownerId: current.ownerId,
    updatedAt: new Date().toISOString(),
  };
  const path = `${OPENING_FILE_PREFIX}/${id}-${crypto.randomUUID()}.json`;
  await insertJson(path, next);
  await writeIndexAt(OPENING_INDEX_PREFIX, {
    activeId: index.activeId,
    versions: index.versions.map((version) => (version.id === id ? metaOf(next, path) : version)),
  });
  await supabase.storage.from("audio").remove([currentMeta.path]);
  return next;
}

export async function activateOpeningVersion(id: string): Promise<void> {
  await activateAt(OPENING_INDEX_PREFIX, id);
}

export async function discardOpeningVersion(id: string, userId: string, isAdmin: boolean): Promise<VersionIndex> {
  return discardAt(OPENING_INDEX_PREFIX, id, userId, isAdmin);
}

export async function loadLooseOpening(): Promise<OpeningRecord | null> {
  const names = await listJson(OPENING_PREFIX);
  const newest = names.at(-1);
  if (!newest) return null;
  return readJson<OpeningRecord>(`${OPENING_PREFIX}/${newest}`);
}

export async function saveLooseOpening(record: OpeningRecord): Promise<void> {
  const name = `${stamp()}.json`;
  await insertJson(`${OPENING_PREFIX}/${name}`, record);
  const names = await listJson(OPENING_PREFIX);
  const older = names.filter((item) => item < name);
  if (older.length) {
    await supabase.storage.from("audio").remove(older.map((item) => `${OPENING_PREFIX}/${item}`));
  }
}
