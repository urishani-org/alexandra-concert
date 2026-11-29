import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { LogOut, Radio, Sparkles, Users, Volume2, VolumeX } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { LanguageToggle } from "@/components/concert/LanguageToggle";
import { deletePiece, getLivePlanning, setLivePlanning } from "@/lib/concert.functions";
import { usePieces, useProfiles, useProgram, useRoles, useSettings, useInvalidate, type Piece, type ProgramItem, type Settings } from "@/lib/data";
import { useIsPhone } from "@/hooks/use-mobile";
import { useI18n } from "@/lib/i18n";
import { buildDemo, describeDemo, type DemoBoard } from "@/lib/demo-concert";
import { broadcastLiveProgramChange, subscribeLivePlanning } from "@/lib/live-planning";
import { fill } from "@/lib/messages";
import { canEditOthersPieces, canManageProgram } from "@/lib/roles";
import { legacyOpening, publishedOpening, readOpening, type OpeningRecord } from "@/lib/opening";
import {
  activateOpeningVersion,
  activateVersion,
  createOpeningVersion,
  createVersion,
  discardOpeningVersion,
  discardVersion,
  loadLooseOpening,
  loadOpeningVersions,
  loadVersions,
  readOpeningVersion,
  readVersion,
  saveLooseOpening,
  snapshotItems,
  toProgramItems,
  updateOpeningVersion,
  updateVersion,
  type OpeningVersionFile,
  type VersionIndex,
} from "@/lib/program-versions";
import { syncOpening, syncProgramItems } from "@/lib/sync-program";
import { PerformerList } from "@/components/concert/PerformerList";
import { ProgramColumn } from "@/components/concert/ProgramColumn";
import { PieceForm } from "@/components/concert/PieceForm";
import { Arrows } from "@/components/concert/Arrows";

export const Route = createFileRoute("/_authenticated/concert")({
  head: () => ({
    meta: [
      { title: "Program board — Alexandra Memorial Concert" },
      { name: "description", content: "Performers' pieces and the concert program with its timeline." },
      { property: "og:title", content: "Program board — Alexandra Memorial Concert" },
      { property: "og:description", content: "Performers' pieces and the concert program with its timeline." },
    ],
  }),
  component: ConcertPage,
});

function ConcertPage() {
  const { user } = Route.useRouteContext();
  const { lang, t } = useI18n();
  const isPhone = useIsPhone();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const refresh = useInvalidate();
  const roles = useRoles();
  const profiles = useProfiles();
  const pieces = usePieces();
  const program = useProgram();
  const settings = useSettings();
  const versions = useQuery({
    queryKey: ["program-versions"],
    queryFn: loadVersions,
    refetchInterval: 20000,
  });
  const openingVersions = useQuery({
    queryKey: ["opening-versions"],
    queryFn: loadOpeningVersions,
    refetchInterval: 20000,
  });
  const looseOpening = useQuery({
    queryKey: ["opening-state"],
    queryFn: loadLooseOpening,
    enabled: openingVersions.isSuccess && !openingVersions.data?.active,
  });
  const [hovered, setHovered] = useState<string | null>(null);
  const [form, setForm] = useState<{ owner: string; piece: Piece | null } | null>(null);
  const [demo, setDemo] = useState<DemoBoard | null>(null);
  const [speaking, setSpeaking] = useState(false);
  const [spoken, setSpoken] = useState<string | null>(null);
  const [liveBusy, setLiveBusy] = useState(false);
  const boardRef = useRef<HTMLDivElement>(null);
  const livePlanning = useQuery({
    queryKey: ["live-planning"],
    queryFn: () => getLivePlanning(),
    refetchInterval: 8000,
  });
  const liveActive = Boolean(livePlanning.data?.active) && !demo;

  const myRoles = (roles.data ?? []).filter((role) => role.user_id === user.id).map((role) => role.role);
  const isAdmin = myRoles.includes("admin");
  const canManage = canManageProgram(myRoles);
  const canEditAnyPiece = canEditOthersPieces(myRoles);
  const canAnnounce = myRoles.includes("announcer");
  const viaServer = (canManage && !isAdmin && !myRoles.includes("manager")) || liveActive;
  const active = versions.data?.active ?? null;
  const activeOpening = openingVersions.data?.active ?? null;
  const displayed = active ? toProgramItems(active.items) : (program.data ?? []);
  const carriedOpening = useRef<OpeningRecord | null>(null);
  if (!activeOpening && !looseOpening.data && active && carriedOpening.current === null) {
    const record = readOpening(active);
    if (record.text) carriedOpening.current = record;
  }
  const currentOpening: OpeningRecord = activeOpening
    ? activeOpening.opening
    : (looseOpening.data ?? carriedOpening.current ?? legacyOpening(settings.data?.opening_announcement ?? ""));
  const copyingOpening = useRef(false);
  useEffect(() => {
    if (copyingOpening.current || activeOpening || looseOpening.data || !carriedOpening.current) return;
    if (!openingVersions.isSuccess || !looseOpening.isFetched) return;
    copyingOpening.current = true;
    const record = carriedOpening.current;
    void saveLooseOpening(record)
      .then(() => qc.setQueryData(["opening-state"], record))
      .catch(() => {
        copyingOpening.current = false;
      });
  }, [activeOpening, looseOpening.data, looseOpening.isFetched, openingVersions.isSuccess, qc]);

  const pieceMap = useMemo(() => new Map((pieces.data ?? []).map((piece) => [piece.id, piece])), [pieces.data]);
  const profileMap = useMemo(() => new Map((profiles.data ?? []).map((profile) => [profile.id, profile])), [profiles.data]);
  const performers = useMemo(() => {
    const ids = new Set((roles.data ?? []).filter((role) => role.role === "performer").map((role) => role.user_id));
    (pieces.data ?? []).forEach((piece) => ids.add(piece.owner_id));
    return (profiles.data ?? []).filter((profile) => ids.has(profile.id));
  }, [roles.data, pieces.data, profiles.data]);
  useEffect(() => () => window.speechSynthesis?.cancel(), []);

  function stopSpeech() {
    window.speechSynthesis?.cancel();
    setSpeaking(false);
  }

  function stopExplain() {
    stopSpeech();
    setSpoken(null);
  }

  function startSpeech(text: string) {
    if (typeof window === "undefined" || !window.speechSynthesis) {
      setSpeaking(false);
      return;
    }
    window.speechSynthesis.cancel();
    setSpeaking(true);
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = lang === "he" ? "he-IL" : "en-US";
    const voice = window.speechSynthesis.getVoices().find((item) => item.lang.toLowerCase().startsWith(lang === "he" ? "he" : "en"));
    if (voice) utterance.voice = voice;
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => setSpeaking(false);
    window.speechSynthesis.speak(utterance);
  }

  function explain() {
    if (spoken) {
      stopExplain();
      return;
    }
    const text = demo ? describeDemo(lang) : t("explainBody");
    setSpoken(text);
    startSpeech(text);
  }

  async function signOut() {
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  async function mirror(items: ProgramItem[], opening?: string) {
    try {
      await syncProgramItems(items, viaServer, liveActive);
      if (opening !== undefined) await syncOpening(opening, viaServer, liveActive);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("couldNotSaveVersion"));
    }
    refresh("program-versions", "program", "settings");
  }

  async function saveItems(next: ProgramItem[]) {
    if (!active) {
      try {
        await syncProgramItems(next, true, liveActive);
        refresh("program");
      } catch (error) {
        toast.error(error instanceof Error ? error.message : t("couldNotSave"));
      }
      return;
    }
    try {
      await updateVersion(active.id, {
        items: snapshotItems(next),
        updatedBy: user.id,
      });
      await mirror(next);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("couldNotSaveVersion"));
    }
  }

  async function toggleLivePlanning() {
    if (!isAdmin) return;
    setLiveBusy(true);
    try {
      const next = await setLivePlanning({ data: { active: !liveActive } });
      qc.setQueryData(["live-planning"], next);
      await broadcastLiveProgramChange();
      toast.success(next.active ? t("livePlanningOn") : t("livePlanningOff"));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("couldNotSave"));
    } finally {
      setLiveBusy(false);
    }
  }

  useEffect(() => {
    if (!liveActive) return;
    return subscribeLivePlanning({
      onProgram: () => refresh("program", "settings", "pieces"),
      onLiveState: () => refresh("live-planning"),
    });
  }, [liveActive, refresh]);

  async function saveOpening(next: OpeningRecord) {
    const published = publishedOpening(next);
    if (activeOpening) {
      try {
        const saved = await updateOpeningVersion(activeOpening.id, { opening: next, updatedBy: user.id });
        qc.setQueryData(["opening-versions"], (current: { index: VersionIndex; active: OpeningVersionFile | null } | undefined) =>
          current ? { ...current, active: saved } : current,
        );
      } catch (error) {
        toast.error(error instanceof Error ? error.message : t("couldNotSaveVersion"));
      }
    } else {
      try {
        await saveLooseOpening(next);
        qc.setQueryData(["opening-state"], next);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : t("couldNotSave"));
      }
    }
    try {
      await syncOpening(published, viaServer);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("couldNotSave"));
    }
    refresh("opening-versions", "opening-state", "settings");
  }

  async function createNamedVersion(name: string) {
    try {
      await createVersion({
        name,
        ownerId: user.id,
        openingAnnouncement: "",
        items: snapshotItems(displayed),
      });
      toast.success(t("versionSaved"));
      refresh("program-versions");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("couldNotSaveVersion"));
    }
  }

  async function selectVersion(id: string) {
    try {
      if (active) {
        await updateVersion(active.id, {
          items: snapshotItems(displayed),
          updatedBy: user.id,
        });
      }
      await activateVersion(id);
      const next = await readVersion(id);
      if (next) await mirror(toProgramItems(next.items));
      else refresh("program-versions");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("couldNotSaveVersion"));
    }
  }

  async function renameVersion(name: string) {
    if (!active) return;
    try {
      await updateVersion(active.id, { name, updatedBy: user.id });
      refresh("program-versions");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("couldNotSaveVersion"));
    }
  }

  async function removeVersion(id: string) {
    const current = versions.data?.index.versions.find((version) => version.id === id);
    if (!current || !confirm(fill(t("discardConfirm"), { name: current.name }))) return;
    try {
      const nextIndex = await discardVersion(id, user.id, isAdmin);
      toast.success(t("versionDiscarded"));
      if (nextIndex.activeId) {
        const next = await readVersion(nextIndex.activeId);
        if (next) {
          await mirror(toProgramItems(next.items));
          return;
        }
      }
      refresh("program-versions", "program", "settings");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("couldNotSaveVersion"));
    }
  }

  async function createNamedOpening(name: string) {
    try {
      await createOpeningVersion({ name, ownerId: user.id, opening: currentOpening });
      toast.success(t("versionSaved"));
      refresh("opening-versions", "opening-state");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("couldNotSaveVersion"));
    }
  }

  async function selectOpening(id: string) {
    try {
      await activateOpeningVersion(id);
      const next = await readOpeningVersion(id);
      if (next) await syncOpening(publishedOpening(next.opening), viaServer);
      refresh("opening-versions", "opening-state", "settings");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("couldNotSaveVersion"));
    }
  }

  async function renameOpening(name: string) {
    if (!activeOpening) return;
    try {
      await updateOpeningVersion(activeOpening.id, { name, updatedBy: user.id });
      refresh("opening-versions");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("couldNotSaveVersion"));
    }
  }

  async function removeOpening(id: string) {
    const current = openingVersions.data?.index.versions.find((version) => version.id === id);
    if (!current || !confirm(fill(t("discardConfirm"), { name: current.name }))) return;
    try {
      const nextIndex = await discardOpeningVersion(id, user.id, isAdmin);
      toast.success(t("versionDiscarded"));
      if (nextIndex.activeId) {
        const next = await readOpeningVersion(nextIndex.activeId);
        if (next) {
          await syncOpening(publishedOpening(next.opening), viaServer);
          refresh("opening-versions", "opening-state", "settings");
          return;
        }
      }
      const loose = await loadLooseOpening();
      const fallback = loose ?? (active ? readOpening(active) : legacyOpening(settings.data?.opening_announcement ?? ""));
      await syncOpening(publishedOpening(fallback), viaServer);
      refresh("opening-versions", "opening-state", "settings");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("couldNotSaveVersion"));
    }
  }

  if (roles.isLoading) return <div className="p-10 text-center text-muted-foreground">{t("loading")}</div>;
  if (myRoles.length === 0) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-4 px-6 text-center">
        <LanguageToggle />
        <h1 className="text-3xl">{t("waitingTitle")}</h1>
        <p className="max-w-sm text-muted-foreground">{fill(t("waitingBody"), { email: user.email ?? "" })}</p>
        <Button variant="outline" onClick={signOut}><LogOut /> {t("signOut")}</Button>
      </main>
    );
  }

  const boardPerformers = demo ? demo.profiles : performers;
  const boardPieces = demo ? demo.pieces : (pieces.data ?? []);
  const boardItems = demo ? demo.items : displayed;
  const usedIds = new Set(boardItems.map((item) => item.piece_id).filter(Boolean) as string[]);
  const boardPieceMap = demo ? new Map(demo.pieces.map((piece) => [piece.id, piece])) : pieceMap;
  const boardProfiles = demo ? new Map(demo.profiles.map((profile) => [profile.id, profile])) : profileMap;
  const boardSettings = demo ? demo.settings : settings.data;
  const half = Math.ceil(boardPerformers.length / 2);
  const left = boardPerformers.slice(0, half);
  const right = boardPerformers.slice(half);

  const listFor = (perf: (typeof boardPerformers)[number]) => (
    <PerformerList
      key={perf.id}
      performer={perf}
      pieces={boardPieces.filter((piece) => piece.owner_id === perf.id)}
      canEdit={!demo && (perf.id === user.id || canEditAnyPiece)}
      canProgram={Boolean(demo) || canManage}
      usedIds={usedIds}
      hovered={hovered}
      setHovered={setHovered}
      onAdd={() => setForm({ owner: perf.id, piece: null })}
      onEdit={(piece) => setForm({ owner: piece.owner_id, piece })}
      onDelete={async (piece) => {
        if (!confirm(fill(t("removePieceConfirm"), { title: piece.title }))) return;
        if (demo) {
          setDemo((current) => current && {
            ...current,
            pieces: current.pieces.filter((item) => item.id !== piece.id),
            items: current.items.filter((item) => item.piece_id !== piece.id),
          });
          return;
        }
        try {
          await deletePiece({ data: { id: piece.id } });
          refresh("pieces", "program");
        } catch (error) {
          toast.error(error instanceof Error ? error.message : t("couldNotSave"));
        }
      }}
      onSaved={() => refresh("pieces")}
      onToProgram={async (piece) => {
        if (demo) {
          setDemo((current) => {
            if (!current || current.items.some((item) => item.piece_id === piece.id)) return current;
            const next: ProgramItem = {
              id: crypto.randomUUID(),
              position: current.items.length,
              kind: "piece",
              piece_id: piece.id,
              break_minutes: 15,
              created_at: new Date().toISOString(),
            };
            return { ...current, items: [...current.items, next] };
          });
          return;
        }
        if (active || liveActive) {
          const item: ProgramItem = {
            id: crypto.randomUUID(),
            position: displayed.length,
            kind: "piece",
            piece_id: piece.id,
            break_minutes: 15,
            created_at: new Date().toISOString(),
          };
          await saveItems([...displayed, item]);
          return;
        }
        const { error } = await supabase.from("program_items").insert({
          kind: "piece",
          piece_id: piece.id,
          position: (program.data ?? []).length,
        });
        if (error) toast.error(error.message);
        refresh("program");
      }}
    />
  );

  const meIsListed = performers.some((performer) => performer.id === user.id);

  const programColumn = boardSettings && (
    <ProgramColumn
      items={boardItems}
      pieces={boardPieceMap}
      profiles={boardProfiles}
      settings={boardSettings}
      canManage={Boolean(demo) || canManage}
      canAnnounce={Boolean(demo) || canAnnounce}
      roles={myRoles}
      hovered={hovered}
      setHovered={setHovered}
      refresh={refresh}
      onItems={demo ? async (next) => { setDemo((current) => current && { ...current, items: next }); } : active || liveActive ? saveItems : undefined}
      opening={demo ? demo.opening : currentOpening}
      onSaveOpening={demo ? async (next) => { setDemo((current) => current && { ...current, opening: next }); } : openingVersions.isSuccess ? saveOpening : undefined}
      {...(demo ? { onSettings: (patch: Partial<Settings>) => setDemo((current) => current && { ...current, settings: { ...current.settings, ...patch } }) } : {})}
      userId={user.id}
      isAdmin={isAdmin}
      livePlanning={liveActive}
      {...(!demo
        ? {
            versions: versions.data?.index ?? { activeId: null, versions: [] },
            activeVersion: active,
            onCreateVersion: createNamedVersion,
            onSelectVersion: selectVersion,
            onRenameVersion: renameVersion,
            onDiscardVersion: removeVersion,
            ...(openingVersions.isSuccess
              ? {
                  openingVersions: openingVersions.data.index,
                  activeOpeningVersion: activeOpening,
                  onCreateOpeningVersion: createNamedOpening,
                  onSelectOpeningVersion: selectOpening,
                  onRenameOpeningVersion: renameOpening,
                  onDiscardOpeningVersion: removeOpening,
                }
              : {}),
          }
        : {})}
      serverWrites={viaServer}
    />
  );

  return (
    <main className="min-h-screen max-w-[100vw] overflow-x-clip px-3 py-5 sm:px-4 sm:py-6 lg:px-8">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] uppercase tracking-[0.3em] text-muted-foreground">{t("planning")}</p>
          <h1 className="text-2xl">{t("concertTitle")}</h1>
        </div>
        <div className="flex max-w-full flex-wrap items-center gap-2">
          <LanguageToggle />
          <Button
            variant={demo ? "default" : "outline"}
            size="sm"
            onClick={() => {
              stopExplain();
              setDemo((current) => current ? null : buildDemo(lang));
            }}
          >
            <Sparkles /> {demo ? t("demoBack") : t("demo")}
          </Button>
          <Button variant="outline" size="sm" onClick={explain}>
            {spoken ? <VolumeX /> : <Volume2 />} {spoken ? t("explainStop") : t("explain")}
          </Button>
          {!meIsListed && (
            <Button variant="outline" size="sm" onClick={() => setForm({ owner: user.id, piece: null })}>{t("startMyList")}</Button>
          )}
          {isAdmin && !demo && (
            <Button
              variant={liveActive ? "default" : "outline"}
              size="sm"
              disabled={liveBusy}
              onClick={() => void toggleLivePlanning()}
              title={t("livePlanningHelp")}
            >
              <Radio /> {liveActive ? t("livePlanningStop") : t("livePlanningStart")}
            </Button>
          )}
          {isAdmin && (
            <Button asChild variant="ghost" size="sm"><Link to="/admin"><Users /> {t("people")}</Link></Button>
          )}
          <span className="hidden text-sm text-muted-foreground sm:inline">{user.email}</span>
          <Button variant="ghost" size="icon" title={t("signOut")} onClick={signOut}><LogOut /></Button>
        </div>
      </header>

      {liveActive && (
        <div className="mb-4 rounded-xl border border-primary/30 bg-primary/5 px-4 py-3 text-sm">
          <p className="font-medium">{t("livePlanningBanner")}</p>
          <p className="mt-1 text-muted-foreground">{t("livePlanningHelp")}</p>
        </div>
      )}

      {spoken && (
        <div className="mb-4 rounded-xl border bg-paper p-4">
          <div className="mb-2 flex items-center gap-1">
            <Button
              type="button"
              variant={speaking ? "default" : "ghost"}
              size="icon"
              className="size-8"
              title={t("explainSpeak")}
              aria-label={t("explainSpeak")}
              aria-pressed={speaking}
              onClick={() => startSpeech(spoken)}
            >
              <Volume2 />
            </Button>
            <Button
              type="button"
              variant={!speaking ? "default" : "ghost"}
              size="icon"
              className="size-8"
              title={t("explainMute")}
              aria-label={t("explainMute")}
              aria-pressed={!speaking}
              onClick={stopSpeech}
            >
              <VolumeX />
            </Button>
          </div>
          <p className="text-sm leading-relaxed">{spoken}</p>
        </div>
      )}
      {isPhone ? (
        <div ref={boardRef} className="relative grid w-full min-w-0 gap-5">
          <div className="min-w-0">{programColumn}</div>
          <div className="min-w-0 space-y-5">{boardPerformers.map(listFor)}</div>
        </div>
      ) : (
        <div ref={boardRef} className="relative grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)_minmax(0,1fr)] lg:gap-16">
          <div className="min-w-0 space-y-6">{left.map(listFor)}</div>
          <div className="min-w-0 lg:order-none">{programColumn}</div>
          <div className="min-w-0 space-y-6">{right.map(listFor)}</div>
          <Arrows container={boardRef} hovered={hovered} deps={[boardPieces, boardItems, boardPerformers.length]} />
        </div>
      )}

      {form && (
        <PieceForm
          open
          onOpenChange={(open) => !open && setForm(null)}
          ownerId={form.owner}
          piece={form.piece}
          onSaved={() => refresh("pieces", "roles")}
        />
      )}
    </main>
  );
}
