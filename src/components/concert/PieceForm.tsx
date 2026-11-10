import { useEffect, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import type { Piece } from "@/lib/data";
import { fmtDuration, parseDuration } from "@/lib/timeline";

type Props = {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  ownerId: string;
  piece?: Piece | null;
  onSaved: () => void;
};

export function PieceForm({ open, onOpenChange, ownerId, piece, onSaved }: Props) {
  const [title, setTitle] = useState("");
  const [composer, setComposer] = useState("");
  const [duration, setDuration] = useState("0:00");
  const [announceT, setAnnounceT] = useState("0:30");
  const [applause, setApplause] = useState("0:20");
  const [announcement, setAnnouncement] = useState("");
  const [links, setLinks] = useState("");
  const [taught, setTaught] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [removeAudio, setRemoveAudio] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTitle(piece?.title ?? "");
    setComposer(piece?.composer ?? "");
    setDuration(fmtDuration(piece?.duration_sec ?? 0));
    setAnnounceT(fmtDuration(piece?.announce_sec ?? 30));
    setApplause(fmtDuration(piece?.applause_sec ?? 20));
    setAnnouncement(piece?.announcement ?? "");
    setLinks((piece?.links ?? []).join("\n"));
    setTaught(piece?.taught_by_alexandra ?? false);
    setFile(null);
    setRemoveAudio(false);
  }, [open, piece]);

  async function save() {
    const d = parseDuration(duration);
    const a = parseDuration(announceT);
    const ap = parseDuration(applause);
    if (!title.trim()) { toast.error("Please give the piece a name."); return; }
    if (d === null || a === null || ap === null) { toast.error("Times must look like 4:30."); return; }
    setSaving(true);
    try {
      let audio_path = removeAudio ? null : (piece?.audio_path ?? null);
      if (file) {
        const path = `${ownerId}/${crypto.randomUUID()}-${file.name.replace(/[^\w.-]/g, "_")}`;
        const { error } = await supabase.storage.from("audio").upload(path, file, { contentType: file.type });
        if (error) throw error;
        audio_path = path;
      }
      const row = {
        title: title.trim(),
        composer: composer.trim(),
        duration_sec: d,
        announce_sec: a,
        applause_sec: ap,
        announcement,
        links: links.split("\n").map((l) => l.trim()).filter(Boolean),
        taught_by_alexandra: taught,
        audio_path,
      };
      const { error } = piece
        ? await supabase.from("pieces").update(row).eq("id", piece.id)
        : await supabase.from("pieces").insert({ ...row, owner_id: ownerId, position: Date.now() % 1e9 });
      if (error) throw error;
      onSaved();
      onOpenChange(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">{piece ? "Edit piece" : "New piece"}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-4">
          <Field label="Name of the piece">
            <Input value={title} onChange={(e) => setTitle(e.target.value)} />
          </Field>
          <Field label="Composer">
            <Input value={composer} onChange={(e) => setComposer(e.target.value)} />
          </Field>
          <div className="grid grid-cols-3 gap-3">
            <Field label="Playing (m:ss)">
              <Input value={duration} onChange={(e) => setDuration(e.target.value)} />
            </Field>
            <Field label="Announce (m:ss)">
              <Input value={announceT} onChange={(e) => setAnnounceT(e.target.value)} />
            </Field>
            <Field label="Applause (m:ss)">
              <Input value={applause} onChange={(e) => setApplause(e.target.value)} />
            </Field>
          </div>
          <Field label="Text to announce before the piece">
            <Textarea rows={4} value={announcement} onChange={(e) => setAnnouncement(e.target.value)} />
          </Field>
          <Field label="Recording links (one per line)">
            <Textarea rows={3} placeholder="https://youtube.com/…" value={links} onChange={(e) => setLinks(e.target.value)} />
          </Field>
          <Field label="Audio file">
            <Input type="file" accept="audio/*,.wav,.mp3,.m4a" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            {piece?.audio_path && !file && (
              <label className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
                <input type="checkbox" checked={removeAudio} onChange={(e) => setRemoveAudio(e.target.checked)} />
                Remove the current audio file
              </label>
            )}
          </Field>
          <label className="flex items-center justify-between rounded-md border px-3 py-2">
            <span className="text-sm">Taught by Alexandra</span>
            <Switch checked={taught} onCheckedChange={setTaught} />
          </label>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={save} disabled={saving}>{saving ? "Saving…" : "Save"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <Label className="text-xs text-muted-foreground">{label}</Label>
      {children}
    </div>
  );
}
