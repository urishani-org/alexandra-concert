import { useState } from "react";
import { ChevronLeft, ChevronRight, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AiField } from "@/components/concert/AiAssist";
import { useI18n } from "@/lib/i18n";
import { fill } from "@/lib/messages";
import { canDiscardVersion } from "@/lib/roles";
import { cn } from "@/lib/utils";
import type { Profile } from "@/lib/data";
import type { VersionIndex } from "@/lib/program-versions";

export function ProgramVersionBar({
  index,
  active,
  profiles,
  userId,
  isAdmin,
  canManage,
  onCreate,
  onSelect,
  onRename,
  onDiscard,
  heading,
  emptyText,
  namePlaceholder,
  className,
}: {
  index: VersionIndex;
  active: { id: string; name: string; ownerId: string; updatedBy: string } | null;
  profiles: Map<string, Profile>;
  userId: string;
  isAdmin: boolean;
  canManage: boolean;
  onCreate: (name: string) => Promise<void>;
  onSelect: (id: string) => Promise<void>;
  onRename: (name: string) => Promise<void>;
  onDiscard: (id: string) => Promise<void>;
  heading?: string;
  emptyText?: string;
  namePlaceholder?: string;
  className?: string;
}) {
  const { t } = useI18n();
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [renaming, setRenaming] = useState(false);
  const [busy, setBusy] = useState(false);
  const versions = index.versions;
  const place = active ? versions.findIndex((version) => version.id === active.id) : -1;
  const saver = active ? profiles.get(active.updatedBy) : undefined;
  const saverName = saver?.display_name || saver?.email || "";
  const mayDiscard = active ? canDiscardVersion(active.ownerId, userId, isAdmin) : false;

  async function create() {
    if (!name.trim()) return;
    setBusy(true);
    try {
      await onCreate(name.trim());
      setName("");
      setCreating(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={cn("mt-4 rounded-xl border bg-background px-3 py-3", className)}>
      <p className="text-center text-[10px] uppercase tracking-[0.2em] text-muted-foreground">{heading ?? t("versions")}</p>
      {versions.length === 0 || !active ? (
        <p className="mt-2 text-center text-sm text-muted-foreground">{emptyText ?? t("unsavedVersion")}</p>
      ) : (
        <div className="mt-2 flex items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-8"
            title={t("previousVersion")}
            disabled={!canManage || place <= 0 || busy}
            onClick={() => versions[place - 1] && onSelect(versions[place - 1]!.id)}
          >
            <ChevronLeft className="rtl:rotate-180" />
          </Button>
          <div className="min-w-0 flex-1 text-center">
            {renaming ? (
              <Input
                autoFocus
                value={name}
                aria-label={t("versionName")}
                onChange={(event) => setName(event.target.value)}
                onBlur={() => {
                  const next = name.trim();
                  setRenaming(false);
                  if (next && next !== active.name) void onRename(next);
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") (event.target as HTMLInputElement).blur();
                }}
              />
            ) : (
              <button
                type="button"
                className="w-full truncate font-medium"
                disabled={!canManage}
                onClick={() => {
                  setName(active.name);
                  setRenaming(true);
                }}
              >
                {active.name}
              </button>
            )}
            <p className="truncate text-[11px] text-muted-foreground">
              {saverName ? fill(t("lastSavedBy"), { name: saverName }) : t("notSavedYet")}
              {versions.length > 1 ? ` · ${fill(t("versionCount"), { current: String(place + 1), total: String(versions.length) })}` : ""}
            </p>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-8"
            title={t("nextVersion")}
            disabled={!canManage || place < 0 || place >= versions.length - 1 || busy}
            onClick={() => versions[place + 1] && onSelect(versions[place + 1]!.id)}
          >
            <ChevronRight className="rtl:rotate-180" />
          </Button>
        </div>
      )}

      {creating ? (
        <div className="mt-3 flex items-start gap-2">
          <AiField
            className="min-w-0 flex-1"
            value={name}
            placeholder={namePlaceholder ?? t("versionPlaceholder")}
            ariaLabel={t("versionName")}
            purpose="version"
            onChange={setName}
            onKeyDown={(event) => {
              if (event.key === "Enter") void create();
            }}
          />
          <Button type="button" size="sm" disabled={busy || !name.trim()} onClick={create}>
            {t("createVersion")}
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setCreating(false)}>
            {t("cancel")}
          </Button>
        </div>
      ) : (
        <div className="mt-3 flex items-center justify-center gap-2">
          {canManage && (
            <Button type="button" size="sm" variant="outline" onClick={() => { setName(""); setCreating(true); }}>
              {versions.length === 0 ? t("saveAsVersion") : t("newVersion")}
            </Button>
          )}
          {active && mayDiscard && (
            <Button type="button" size="sm" variant="ghost" className="text-destructive" onClick={() => onDiscard(active.id)}>
              <Trash2 /> {t("discard")}
            </Button>
          )}
        </div>
      )}
      {active && canManage && !mayDiscard && (
        <p className="mt-2 text-center text-[11px] text-muted-foreground">{t("onlyOwnerDeletes")}</p>
      )}
    </div>
  );
}
