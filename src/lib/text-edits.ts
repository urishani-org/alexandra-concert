export type TextEdit = {
  id: string;
  start: number;
  end: number;
  replacement: string;
};

const OPEN = "⟦";
const CLOSE = "⟧";

/** Reads ⟦original|replacement⟧ marks. Returns null when the unmarked text is not the source. */
export function parseMarkedText(source: string, marked: string): TextEdit[] | null {
  const edits: TextEdit[] = [];
  let rebuilt = "";
  let cursor = 0;
  while (cursor < marked.length) {
    const open = marked.indexOf(OPEN, cursor);
    if (open === -1) {
      rebuilt += marked.slice(cursor);
      break;
    }
    rebuilt += marked.slice(cursor, open);
    const bar = marked.indexOf("|", open + OPEN.length);
    const close = marked.indexOf(CLOSE, open + OPEN.length);
    if (bar === -1 || close === -1 || bar > close) return null;
    const original = marked.slice(open + OPEN.length, bar);
    const replacement = marked.slice(bar + 1, close);
    const start = rebuilt.length;
    rebuilt += original;
    if (original.length > 0 && original !== replacement) {
      edits.push({
        id: `${start}-${edits.length}`,
        start,
        end: rebuilt.length,
        replacement,
      });
    }
    cursor = close + CLOSE.length;
  }
  if (rebuilt !== source) return null;
  return edits;
}

export function applyTextEdit(text: string, edits: TextEdit[], id: string): { text: string; edits: TextEdit[] } {
  const edit = edits.find((item) => item.id === id);
  if (!edit) return { text, edits };
  const next = text.slice(0, edit.start) + edit.replacement + text.slice(edit.end);
  const delta = edit.replacement.length - (edit.end - edit.start);
  return {
    text: next,
    edits: edits
      .filter((item) => item.id !== id)
      .map((item) => (item.start >= edit.end ? { ...item, start: item.start + delta, end: item.end + delta } : item)),
  };
}

/** Applies every suggestion that was not ignored. Later edits keep their place. */
export function applyRemainingEdits(text: string, edits: TextEdit[]): string {
  const sorted = [...edits].sort((left, right) => right.start - left.start);
  let next = text;
  for (const edit of sorted) {
    if (edit.start < 0 || edit.end > next.length || edit.start > edit.end) continue;
    next = next.slice(0, edit.start) + edit.replacement + next.slice(edit.end);
  }
  return next;
}

export function dropTextEdit(edits: TextEdit[], id: string): TextEdit[] {
  return edits.filter((item) => item.id !== id);
}

export function textSegments(text: string, edits: TextEdit[]): Array<{ text: string; edit?: TextEdit }> {
  const sorted = [...edits].sort((a, b) => a.start - b.start);
  const parts: Array<{ text: string; edit?: TextEdit }> = [];
  let cursor = 0;
  for (const edit of sorted) {
    if (edit.start < cursor || edit.end > text.length) continue;
    if (edit.start > cursor) parts.push({ text: text.slice(cursor, edit.start) });
    parts.push({ text: text.slice(edit.start, edit.end), edit });
    cursor = edit.end;
  }
  if (cursor < text.length) parts.push({ text: text.slice(cursor) });
  return parts;
}
