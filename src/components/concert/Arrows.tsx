import { useLayoutEffect, useState, type RefObject } from "react";

type Path = { key: string; d: string; piece: string };

/** Draws curved arrows from each list piece ([data-src]) to its program slot ([data-dst-piece]). */
export function Arrows({ container, hovered, deps }: { container: RefObject<HTMLDivElement | null>; hovered: string | null; deps: unknown }) {
  const [paths, setPaths] = useState<Path[]>([]);
  const [size, setSize] = useState({ w: 0, h: 0 });

  useLayoutEffect(() => {
    const root = container.current;
    if (!root) return;
    let frame = 0;
    const compute = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const base = root.getBoundingClientRect();
        setSize({ w: root.scrollWidth, h: root.scrollHeight });
        if (window.innerWidth < 1024) return setPaths([]);
        const out: Path[] = [];
        root.querySelectorAll<HTMLElement>("[data-dst-item]").forEach((dst) => {
          const pid = dst.dataset["dstPiece"]!;
          const src = root.querySelector<HTMLElement>(`[data-src="${pid}"]`);
          if (!src) return;
          const a = src.getBoundingClientRect();
          const b = dst.getBoundingClientRect();
          const fromLeft = a.left + a.width / 2 < b.left + b.width / 2;
          const sx = (fromLeft ? a.right : a.left) - base.left;
          const sy = a.top + Math.min(20, a.height / 2) - base.top;
          const ex = (fromLeft ? b.left - 6 : b.right + 6) - base.left;
          const ey = b.top + b.height / 2 - base.top;
          const dx = Math.max(40, Math.abs(ex - sx) * 0.5) * (fromLeft ? 1 : -1);
          out.push({
            key: dst.dataset["dstItem"]!,
            piece: pid,
            d: `M ${sx} ${sy} C ${sx + dx} ${sy}, ${ex - dx} ${ey}, ${ex} ${ey}`,
          });
        });
        setPaths(out);
      });
    };
    compute();
    const ro = new ResizeObserver(compute);
    ro.observe(root);
    root.querySelectorAll("section").forEach((s) => ro.observe(s));
    const mo = new MutationObserver(compute);
    mo.observe(root, { childList: true, subtree: true });
    window.addEventListener("resize", compute);
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
      mo.disconnect();
      window.removeEventListener("resize", compute);
    };
  }, [container, deps]);

  return (
    <svg className="pointer-events-none absolute left-0 top-0 z-10 overflow-visible" width={size.w} height={size.h} aria-hidden="true">
      <defs>
        <marker id="arrow-head" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M 1 1 L 8 5 L 1 9" fill="none" stroke="context-stroke" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </marker>
      </defs>
      {paths.map((p) => {
        const active = hovered === p.piece;
        const dim = hovered !== null && !active;
        return (
          <path
            key={p.key}
            d={p.d}
            fill="none"
            strokeLinecap="round"
            markerEnd="url(#arrow-head)"
            className={active ? "stroke-arrow-active" : "stroke-arrow"}
            strokeWidth={active ? 2.5 : 1.5}
            opacity={dim ? 0.15 : 1}
            style={{ transition: "opacity 150ms, stroke-width 150ms" }}
          />
        );
      })}
    </svg>
  );
}
