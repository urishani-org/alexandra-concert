import { createFileRoute, Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Annual Concert in Memory of Alexandra" },
      { name: "description", content: "The planning space for the annual concert in memory of Alexandra." },
      { property: "og:title", content: "Annual Concert in Memory of Alexandra" },
      { property: "og:description", content: "The planning space for the annual concert in memory of Alexandra." },
    ],
  }),
  component: Index,
});

function Index() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center px-6 text-center">
      <p className="text-xs uppercase tracking-[0.35em] text-muted-foreground">Annual Concert</p>
      <h1 className="mt-3 text-5xl text-foreground md:text-6xl">In Memory of Alexandra</h1>
      <div className="mx-auto my-8 h-px w-24 bg-gold" />
      <p className="max-w-md text-muted-foreground">
        Performers gather their pieces, and together we shape the evening’s program.
      </p>
      <Button asChild size="lg" className="mt-10">
        <Link to="/concert">Enter the program</Link>
      </Button>
    </main>
  );
}
