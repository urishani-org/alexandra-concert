import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

export function AudioPlayer({ path }: { path: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    supabase.storage
      .from("audio")
      .createSignedUrl(path, 3600)
      .then(({ data }) => alive && setUrl(data?.signedUrl ?? null));
    return () => {
      alive = false;
    };
  }, [path]);
  if (!url) return <p className="text-xs text-muted-foreground">Loading recording…</p>;
  return <audio controls src={url} className="h-9 w-full" />;
}
