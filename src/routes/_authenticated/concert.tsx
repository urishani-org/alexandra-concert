import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useRef, useState } from "react";
import { LogOut, Users } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { LanguageToggle } from "@/components/concert/LanguageToggle";
import { usePieces, useProfiles, useProgram, useRoles, useSettings, useInvalidate, type Piece, type ProgramItem } from "@/lib/data";
import { useI18n } from "@/lib/i18n";
import { fill } from "@/lib/messages";
import { canEditOthersPieces, canManageProgram } from "@/lib/roles";
import { legacyOpening, publishedOpening, readOpening, type OpeningRecord } from "@/lib/opening";
import {
  activateVersion,
  createVersion,
  discardVersion,
  loadLooseOpening,
  loadVersions,
  readVersion,
  saveLooseOpening,
  snapshotItems,
  toProgramItems,
  updateVersion,
} from "@/lib/program-versions";
import { syncOpening, syncProgramItems } from "@/lib/sync-program";
import { PerformerList } from "@/components/concert/PerformerList";
import { ProgramColumn } from "@/components/concert/ProgramColumn";
import { PieceForm } from "@/components/concert/PieceForm";
import { Arrows } from "@/components/concert/Arrows";

export const Route = createFileRoute("/_authenticated/concert")({
  head: () => ({
    meta: [
      { title: "Program board — Concert in Memory of Alexandra" },
      { name: "description", content: "Performers' pieces and the concert program with its timeline." },
      { property: "og:title", content: "Program board — Concert in Memory of Alexandra" },
      { property: "og:description", content: "Performers' pieces and the concert program with its timeline." },
    ],
  }),
  component: ConcertPage,
});

function ConcertPage() {
  const { user } = Route.useRouteContext();
  const { t } = useI18n();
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
  const looseOpening = useQuery({
    queryKey: ["opening-state"],
    queryFn: loadLooseOpening,
    enabled: versions.isSuccess && !versions.data?.active,
  });
  const [hovered, setHovered] = useState<string | null>(null);
  const [form, setForm] = useState<{ owner: string; piece: Piece | null } | null>(null);
  const boardRef = useRef<HTMLDivElement>(null);

  const myRoles = (roles.data ?? []).filter((role) => role.user_id === user.id).map((role) => role.role);
  const isAdmin = myRoles.includes("admin");
  const canManage = canManageProgram(myRoles);
  const canEditAnyPiece = canEditOthersPieces(myRoles);
  const canAnnounce = myRoles.includes("announcer");
  const viaServer = canManage && !isAdmin && !myRoles.includes("manager");
  const active = versions.data?.active ?? null;
  const displayed = active ? toProgramItems(active.items) : (program.data ?? []);

  const pieceMap = useMemo(() => new Map((pieces.data ?? []).map((piece) => [piece.id, piece])), [pieces.data]);
  const profileMap = useMemo(() => new Map((profiles.data ?? []).map((profile) => [profile.id, profile])), [profiles.data]);
  const performers = useMemo(() => {
    const ids = new Set((roles.data ?? []).filter((role) => role.role === "performer").map((role) => role.user_id));
    (pieces.data ?? []).forEach((piece) => ids.add(piece.owner_id));
    return (profiles.data ?? []).filter((profile) => ids.has(profile.id));
  }, [roles.data, pieces.data, profiles.data]);
  const usedIds = new Set(displayed.map((item) => item.piece_id).filter(Boolean) as string[]);

  async function signOut() {
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  async function mirror(items: ProgramItem[], opening?: string) {
    try {
      await syncProgramItems(items, viaServer);
      if (opening !== undefined) await syncOpening(opening, viaServer);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("couldNotSaveVersion"));
    }
    refresh("program-versions", "program", "settings");
  }

  async function saveItems(next: ProgramItem[]) {
    if (!active) return;
    try {
      await updateVersion(active.id, {
        items: snapshotItems(next),
        openingAnnouncement: publishedOpening(readOpening(active)),
        updatedBy: user.id,
      });
      await mirror(next);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("couldNotSaveVersion"));
    }
  }

  async function saveOpening(next: OpeningRecord) {
    const published = publishedOpening(next);
    if (active) {
      try {
        await updateVersion(active.id, {
          opening: next,
          openingAnnouncement: published,
          items: active.items,
          updatedBy: user.id,
        });
      } catch (error) {
        toast.error(error instanceof Error ? error.message : t("couldNotSaveVersion"));
      }
    } else {
      try {
        await saveLooseOpening(next);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : t("couldNotSave"));
      }
    }
    try {
      await syncOpening(published, viaServer);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("couldNotSave"));
    }
    refresh("program-versions", "opening-state", "settings");
  }

  async function createNamedVersion(name: string) {
    try {
      const currentOpening = active
        ? readOpening(active)
        : (looseOpening.data ?? legacyOpening(settings.data?.opening_announcement ?? ""));
      await createVersion({
        name,
        ownerId: user.id,
        openingAnnouncement: publishedOpening(currentOpening),
        opening: currentOpening,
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
          openingAnnouncement: publishedOpening(readOpening(active)),
          updatedBy: user.id,
        });
      }
      await activateVersion(id);
      const next = await readVersion(id);
      if (next) await mirror(toProgramItems(next.items), publishedOpening(readOpening(next)));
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
          await mirror(toProgramItems(next.items), publishedOpening(readOpening(next)));
          return;
        }
      }
      refresh("program-versions", "program", "settings");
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

  const half = Math.ceil(performers.length / 2);
  const left = performers.slice(0, half);
  const right = performers.slice(half);

  const listFor = (perf: (typeof performers)[number]) => (
    <PerformerList
      key={perf.id}
      performer={perf}
      pieces={(pieces.data ?? []).filter((piece) => piece.owner_id === perf.id)}
      canEdit={perf.id === user.id || canEditAnyPiece}
      canProgram={canManage}
      usedIds={usedIds}
      hovered={hovered}
      setHovered={setHovered}
      onAdd={() => setForm({ owner: perf.id, piece: null })}
      onEdit={(piece) => setForm({ owner: piece.owner_id, piece })}
      onDelete={async (piece) => {
        if (!confirm(fill(t("removePieceConfirm"), { title: piece.title }))) return;
        const { error } = await supabase.from("pieces").delete().eq("id", piece.id);
        if (error) toast.error(error.message);
        refresh("pieces", "program");
      }}
      onToProgram={async (piece) => {
        if (active) {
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

  return (
    <main className="min-h-screen px-4 py-6 lg:px-8">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[11px] uppercase tracking-[0.3em] text-muted-foreground">{t("planning")}</p>
          <h1 className="text-2xl">{t("concertTitle")}</h1>
        </div>
        <div className="flex items-center gap-2">
          <LanguageToggle />
          {!meIsListed && (
            <Button variant="outline" size="sm" onClick={() => setForm({ owner: user.id, piece: null })}>{t("startMyList")}</Button>
          )}
          {isAdmin && (
            <Button asChild variant="ghost" size="sm"><Link to="/admin"><Users /> {t("people")}</Link></Button>
          )}
          <span className="hidden text-sm text-muted-foreground sm:inline">{user.email}</span>
          <Button variant="ghost" size="icon" title={t("signOut")} onClick={signOut}><LogOut /></Button>
        </div>
      </header>

      <div ref={boardRef} className="relative grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)_minmax(0,1fr)] lg:gap-16">
        <div className="space-y-6">{left.map(listFor)}</div>
        <div className="lg:order-none">
          {settings.data && (
            <ProgramColumn
              items={displayed}
              pieces={pieceMap}
              profiles={profileMap}
              settings={settings.data}
              canManage={canManage}
              canAnnounce={canAnnounce}
              roles={myRoles}
              hovered={hovered}
              setHovered={setHovered}
              refresh={refresh}
              onItems={active ? saveItems : undefined}
              opening={active ? readOpening(active) : (looseOpening.data ?? legacyOpening(settings.data?.opening_announcement ?? ""))}
              onSaveOpening={versions.isSuccess ? saveOpening : undefined}
              versions={versions.data?.index ?? { activeId: null, versions: [] }}
              activeVersion={active}
              userId={user.id}
              isAdmin={isAdmin}
              onCreateVersion={createNamedVersion}
              onSelectVersion={selectVersion}
              onRenameVersion={renameVersion}
              onDiscardVersion={removeVersion}
              serverWrites={viaServer}
            />
          )}
        </div>
        <div className="space-y-6">{right.map(listFor)}</div>
        <Arrows container={boardRef} hovered={hovered} deps={[pieces.data, displayed, performers.length]} />
      </div>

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
