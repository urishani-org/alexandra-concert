export type OpeningPhase = "draft" | "final";

export type OpeningRecord = {
  text: string;
  phase: OpeningPhase;
  visible: boolean;
  multiEdit: boolean;
  authorId: string;
};

type StoredOpening = {
  openingAnnouncement?: string;
  ownerId?: string;
  opening?: Partial<OpeningRecord> | null;
};

export function legacyOpening(text: string): OpeningRecord {
  const trimmed = text ?? "";
  return {
    text: trimmed,
    phase: trimmed ? "final" : "draft",
    visible: Boolean(trimmed),
    multiEdit: false,
    authorId: "",
  };
}

export function readOpening(file: StoredOpening): OpeningRecord {
  const stored = file.opening;
  if (!stored || typeof stored.text !== "string") return legacyOpening(file.openingAnnouncement ?? "");
  const phase: OpeningPhase = stored.phase === "final" ? "final" : "draft";
  return {
    text: stored.text,
    phase,
    visible: Boolean(stored.visible),
    multiEdit: Boolean(stored.multiEdit),
    authorId: typeof stored.authorId === "string" && stored.authorId ? stored.authorId : (file.ownerId ?? ""),
  };
}

/** What everyone else sees. A draft stays hidden until the admin makes it visible. */
export function publishedOpening(opening: OpeningRecord): string {
  return opening.visible ? opening.text : "";
}

export function canEditOpening(roles: readonly string[], userId: string, opening: OpeningRecord): boolean {
  if (roles.includes("admin") || roles.includes("announcer")) return true;
  if (opening.authorId && opening.authorId === userId) return true;
  return opening.multiEdit && roles.some((role) => role === "manager" || role === "performer");
}

export function canChangeOpeningPhase(roles: readonly string[]): boolean {
  return roles.includes("admin") || roles.includes("announcer");
}
