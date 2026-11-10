import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useMemo, useRef, useState } from "react";
import { LogOut, Users } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { usePieces, useProfiles, useProgram, useRoles, useSettings, useInvalidate, type Piece } from "@/lib/data";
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
  const navigate = useNavigate();
  const qc = useQueryClient();
  const refresh = useInvalidate();
  const roles = useRoles();
  const profiles = useProfiles();
  const pieces = usePieces();
  const program = useProgram();
  const settings = useSettings();
  const [hovered, setHovered] = useState<string | null>(null);
  const [form, setForm] = useState<{ owner: string; piece: Piece | null } | null>(null);
  const boardRef = useRef<HTMLDivElement>(null);

  const myRoles = (roles.data ?? []).filter((r) => r.user_id === user.id).map((r) => r.role);
  const isAdmin = myRoles.includes("admin");
  const canManage = isAdmin || myRoles.includes("manager");
  const canAnnounce = myRoles.includes("announcer");

  const pieceMap = useMemo(() => new Map((pieces.data ?? []).map((p) => [p.id, p])), [pieces.data]);
  const profileMap = useMemo(() => new Map((profiles.data ?? []).map((p) => [p.id, p])), [profiles.data]);
  const performers = useMemo(() => {
    const ids = new Set((roles.data ?? []).filter((r) => r.role === "performer").map((r) => r.user_id));
    (pieces.data ?? []).forEach((p) => ids.add(p.owner_id));
    return (profiles.data ?? []).filter((p) => ids.has(p.id));
  }, [roles.data, pieces.data, profiles.data]);
  const usedIds = new Set((program.data ?? []).map((i) => i.piece_id).filter(Boolean) as string[]);

  async function signOut() {
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  if (roles.isLoading) return <div className="p-10 text-center text-muted-foreground">Loading…</div>;
  if (myRoles.length === 0) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-4 px-6 text-center">
        <h1 className="text-3xl">Waiting for access</h1>
        <p className="max-w-sm text-muted-foreground">You are signed in as {user.email}. The organizer will add you to the program soon.</p>
        <Button variant="outline" onClick={signOut}><LogOut /> Sign out</Button>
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
      pieces={(pieces.data ?? []).filter((p) => p.owner_id === perf.id)}
      canEdit={perf.id === user.id || canManage}
      canProgram={canManage}
      usedIds={usedIds}
      hovered={hovered}
      setHovered={setHovered}
      onAdd={() => setForm({ owner: perf.id, piece: null })}
      onEdit={(p) => setForm({ owner: p.owner_id, piece: p })}
      onDelete={async (p) => {
        if (!confirm(`Remove "${p.title}"?`)) return;
        const { error } = await supabase.from("pieces").delete().eq("id", p.id);
        if (error) toast.error(error.message);
        refresh("pieces", "program");
      }}
      onToProgram={async (p) => {
        const { error } = await supabase.from("program_items").insert({ kind: "piece", piece_id: p.id, position: (program.data ?? []).length });
        if (error) toast.error(error.message);
        refresh("program");
      }}
    />
  );

  const meIsListed = performers.some((p) => p.id === user.id);

  return (
    <main className="min-h-screen px-4 py-6 lg:px-8">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[11px] uppercase tracking-[0.3em] text-muted-foreground">Planning board</p>
          <h1 className="text-2xl">Concert in Memory of Alexandra</h1>
        </div>
        <div className="flex items-center gap-2">
          {!meIsListed && (
            <Button variant="outline" size="sm" onClick={() => setForm({ owner: user.id, piece: null })}>Start my list</Button>
          )}
          {isAdmin && (
            <Button asChild variant="ghost" size="sm"><Link to="/admin"><Users /> People</Link></Button>
          )}
          <span className="hidden text-sm text-muted-foreground sm:inline">{user.email}</span>
          <Button variant="ghost" size="icon" title="Sign out" onClick={signOut}><LogOut /></Button>
        </div>
      </header>

      <div ref={boardRef} className="relative grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)_minmax(0,1fr)] lg:gap-16">
        <div className="space-y-6">{left.map(listFor)}</div>
        <div className="lg:order-none">
          {settings.data && (
            <ProgramColumn
              items={program.data ?? []}
              pieces={pieceMap}
              profiles={profileMap}
              settings={settings.data}
              canManage={canManage}
              canAnnounce={canAnnounce}
              hovered={hovered}
              setHovered={setHovered}
              refresh={refresh}
            />
          )}
        </div>
        <div className="space-y-6">{right.map(listFor)}</div>
        <Arrows container={boardRef} hovered={hovered} deps={[pieces.data, program.data, performers.length]} />
      </div>

      {form && (
        <PieceForm
          open
          onOpenChange={(v) => !v && setForm(null)}
          ownerId={form.owner}
          piece={form.piece}
          onSaved={() => refresh("pieces", "roles")}
        />
      )}
    </main>
  );
}
