import { useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";
import { AiField } from "./AiAssist";

type Purpose = "announcement" | "opening" | "links";

export function TextEditDialog({
  open,
  onOpenChange,
  title,
  value,
  onChange,
  onSave,
  saveLabel,
  saving,
  saveDisabled,
  onDiscard,
  purpose,
  allowOriginal,
  originalContext,
  controls,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  value: string;
  onChange: (next: string) => void;
  onSave: () => void;
  saveLabel: string;
  saving?: boolean;
  saveDisabled?: boolean;
  onDiscard?: () => void;
  purpose: Purpose;
  allowOriginal?: boolean;
  originalContext?: string;
  controls?: ReactNode;
}) {
  const { t } = useI18n();
  const changed = saveDisabled === false;

  function requestClose() {
    if (changed && !window.confirm(t("discardEdits"))) return;
    if (changed) onDiscard?.();
    onOpenChange(false);
  }

  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") requestClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, changed, onOpenChange, onDiscard, t]);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <>
      <button type="button" aria-label={t("closeSuggestions")} className="fixed inset-0 z-[60] bg-black/50" onClick={requestClose} />
      <section
        role="dialog"
        aria-modal
        aria-label={title}
        className="fixed inset-3 z-[60] flex flex-col gap-3 overflow-hidden rounded-xl border bg-background p-4 shadow-lg md:inset-6"
      >
        <div className="flex shrink-0 items-center justify-between gap-2">
          <h2 className="font-display text-2xl">{title}</h2>
          <Button type="button" variant="outline" size="sm" onClick={requestClose}>
            {t("closeSuggestions")}
          </Button>
        </div>
        {controls && <div className="flex shrink-0 flex-wrap gap-2">{controls}</div>}
        <AiField
          docked
          multiline
          className="min-h-0 flex-1"
          value={value}
          onChange={onChange}
          purpose={purpose}
          ariaLabel={title}
          {...(allowOriginal ? { allowOriginal: true } : {})}
          {...(originalContext ? { originalContext } : {})}
        />
        <div className="flex shrink-0 justify-end">
          <Button type="button" onClick={onSave} disabled={saving || saveDisabled}>
            {saveLabel}
          </Button>
        </div>
      </section>
    </>,
    document.body,
  );
}
