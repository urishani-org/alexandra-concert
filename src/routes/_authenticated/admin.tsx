import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ArrowLeft, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { must, useInvalidate, useProfiles, useRoles, type AppRole } from "@/lib/data";

export const Route = createFileRoute("/_authenticated/admin")({
  head: () => ({
    meta: [
      { title: "People — Concert in Memory of Alexandra" },
      { name: "description", content: "Add and remove the people who plan the concert." },
      { property: "og:title", content: "People — Concert in Memory of Alexandra" },
      { property: "og:description", content: "Add and remove the people who plan the concert." },
    ],
  }),
  component: AdminPage,
});

const ROLES: AppRole[] = ["performer", "manager", "announcer", "admin"];

function AdminPage() {
  const { user } = Route.useRouteContext();
  const refresh = useInvalidate();
  const roles = useRoles();
  const profiles = useProfiles();
  const invites = useQuery({
    queryKey: ["invites"],
    queryFn: () => must<{ email: string; role: AppRole }[]>(supabase.from("invites").select("email, role").order("created_at")),
  });
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<AppRole>("performer");

  const isAdmin = (roles.data ?? []).some((r) => r.user_id === user.id && r.role === "admin");
  if (roles.isLoading) return null;
  if (!isAdmin) return <p className="p-10 text-center text-muted-foreground">Only the admin can manage people.</p>;

  async function invite() {
    const e = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(e)) { toast.error("Enter a valid email"); return; }
    const { error } = await supabase.from("invites").upsert({ email: e, role });
    if (error) { toast.error(error.message); return; }
    setEmail("");
    refresh("invites", "roles");
  }

  async function removeRole(id: string) {
    await supabase.from("user_roles").delete().eq("id", id);
    refresh("roles");
  }
  async function addRole(userId: string, r: AppRole) {
    const { error } = await supabase.from("user_roles").insert({ user_id: userId, role: r });
    if (error) toast.error(error.message);
    refresh("roles");
  }
  async function removeInvite(e: string) {
    await supabase.from("invites").delete().eq("email", e);
    refresh("invites");
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-8">
      <Button asChild variant="ghost" size="sm"><Link to="/concert"><ArrowLeft /> Back to the program</Link></Button>
      <h1 className="mt-4 text-3xl">People</h1>

      <section className="mt-6 rounded-2xl border bg-paper p-5 shadow-soft">
        <h2 className="text-xl">Invite someone</h2>
        <p className="text-sm text-muted-foreground">They get access as soon as they sign in with this email.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Input className="min-w-56 flex-1" placeholder="name@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
          <select className="h-9 rounded-md border bg-background px-2 text-sm" value={role} onChange={(e) => setRole(e.target.value as AppRole)}>
            {ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
          <Button onClick={invite}>Invite</Button>
        </div>
        {(invites.data ?? []).length > 0 && (
          <ul className="mt-4 divide-y text-sm">
            {invites.data!.map((i) => (
              <li key={i.email} className="flex items-center justify-between py-2">
                <span>{i.email} <span className="text-muted-foreground">· {i.role}</span></span>
                <Button variant="ghost" size="icon" className="size-7" onClick={() => removeInvite(i.email)}><Trash2 /></Button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-6 rounded-2xl border bg-paper p-5 shadow-soft">
        <h2 className="text-xl">Signed-in people</h2>
        <ul className="mt-3 divide-y">
          {(profiles.data ?? []).map((p) => {
            const mine = (roles.data ?? []).filter((r) => r.user_id === p.id);
            return (
              <li key={p.id} className="py-3">
                <div className="font-medium">{p.display_name} <span className="text-sm font-normal text-muted-foreground">{p.email}</span></div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {ROLES.map((r) => {
                    const row = mine.find((m) => m.role === r);
                    return (
                      <Button key={r} size="sm" variant={row ? "default" : "outline"} disabled={p.id === user.id && r === "admin"}
                        onClick={() => (row ? removeRole(row.id) : addRole(p.id, r))}>
                        {r}
                      </Button>
                    );
                  })}
                </div>
              </li>
            );
          })}
        </ul>
        <p className="mt-3 text-xs text-muted-foreground">Turning off every role removes the person’s access.</p>
      </section>
    </main>
  );
}
