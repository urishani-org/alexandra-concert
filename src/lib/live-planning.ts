import { supabase } from "@/integrations/supabase/client";

export const LIVE_CHANNEL = "concert-live-planning";

/** Tell every open board to refresh the shared program. */
export async function broadcastLiveProgramChange(): Promise<void> {
  const channel = supabase.channel(`${LIVE_CHANNEL}-pulse-${crypto.randomUUID()}`);
  await new Promise<void>((resolve) => {
    const timer = window.setTimeout(() => resolve(), 1500);
    channel.subscribe((status) => {
      if (status === "SUBSCRIBED" || status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        window.clearTimeout(timer);
        resolve();
      }
    });
  });
  await channel.send({
    type: "broadcast",
    event: "program",
    payload: { at: Date.now() },
  });
  await channel.send({
    type: "broadcast",
    event: "live-state",
    payload: { at: Date.now() },
  });
  await supabase.removeChannel(channel);
}

export function subscribeLivePlanning(handlers: {
  onProgram: () => void;
  onLiveState: () => void;
}) {
  const channel = supabase
    .channel(LIVE_CHANNEL)
    .on("broadcast", { event: "program" }, () => handlers.onProgram())
    .on("broadcast", { event: "live-state" }, () => handlers.onLiveState())
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "program_items" },
      () => handlers.onProgram(),
    )
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "concert_settings" },
      () => handlers.onProgram(),
    )
    .subscribe();
  return () => {
    void supabase.removeChannel(channel);
  };
}
