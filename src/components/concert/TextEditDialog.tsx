import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Maximize2, Minimize2, PanelLeft, PanelLeftClose } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { AiField } from "./AiAssist";

type Purpose = "announcement" | "opening" | "links";
type Frame = "expanded" | "contracted" | "left" | "folded";

const FRAME_CLASS: Record<Frame, string> = {
  expanded: "inset-3 md:inset-6",
  contracted: "left-1/2 top-1/2 h-[min(70vh,40rem)] w-[min(92vw,40rem)] -translate-x-1/2 -translate-y-1/2",
  left: "inset-y-0 left-0 w-[min(100vw,36rem)]",
  folded: "bottom-4 left-4 h-auto w-[min(100vw-2rem,22rem)]",
};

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
  purpose: Purpose;
  allowOriginal?: boolean;
  originalContext?: string;
  controls?: ReactNode;
}) {
  const { t } = useI18n();
  const [frame, setFrame] = useState<Frame>("expanded");
  const covers = frame === "expanded" || frame === "contracted";

  useEffect(() => {
    if (!open) setFrame("expanded");
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onOpenChange(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onOpenChange]);

  if (!open || typeof document === "undefined") return null;

  const frameButton = (next: Frame, label: string, icon: ReactNode) => (
    <Button type="button" variant={frame === next ? "default" : "outline"} size="sm" title={label} onClick={() => setFrame(next)}>
      {icon}
      <span className="sr-only">{label}</span>
    </Button>
  );

  return createPortal(
    <>
      {covers && <button type="button" aria-label={t("closeSuggestions")} className="fixed inset-0 z-50 bg-black/50" onClick={() => onOpenChange(false)} />}
      <section
        role="dialog"
        aria-modal={covers}
        aria-label={title}
        className={cn(
          "fixed z-50 flex flex-col gap-3 overflow-hidden border bg-background p-4 shadow-lg",
          covers ? "rounded-xl" : "rounded-none",
          frame === "folded" && "rounded-xl p-3",
          FRAME_CLASS[frame],
        )}
      >
        <div className="flex shrink-0 items-start justify-between gap-2">
          <h2 className="font-display text-2xl">{title}</h2>
          <div className="flex shrink-0 flex-wrap justify-end gap-1">
            {frameButton("expanded", t("expand"), <Maximize2 />)}
            {frameButton("contracted", t("contractFrame"), <Minimize2 />)}
            {frameButton("left", t("dockLeft"), <PanelLeft />)}
            {frameButton("folded", t("foldFrame"), <PanelLeftClose />)}
          </div>
        </div>
        <div className={cn("flex min-h-0 flex-1 flex-col gap-3", frame === "folded" && "hidden")}>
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
        </div>
      </section>
    </>,
    document.body,
  );
}
