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

type Token = { text: string; start: number; end: number };

function tokenize(text: string, byLine: boolean): Token[] {
  const re = byLine ? /[^\n]*\n|[^\n]+$/g : /\s+|\S+/g;
  const tokens: Token[] = [];
  for (const match of text.matchAll(re)) {
    const value = match[0];
    if (!value) continue;
    const start = match.index ?? 0;
    tokens.push({ text: value, start, end: start + value.length });
  }
  return tokens;
}

function isWordChar(char: string): boolean {
  return /[\p{L}\p{N}]/u.test(char);
}

function isWordEdge(text: string, start: number, end: number): boolean {
  const before = start === 0 || !isWordChar(text[start - 1] ?? "");
  const after = end >= text.length || !isWordChar(text[end] ?? "");
  return before && after;
}

function findWord(text: string, word: string, from: number): { start: number; end: number } | null {
  let at = from;
  while (at < text.length) {
    const start = text.indexOf(word, at);
    if (start < 0) return null;
    const end = start + word.length;
    if (isWordEdge(text, start, end)) return { start, end };
    at = start + 1;
  }
  return null;
}

/** Places exact excerpts from the source. Spelling keeps a single word; other levels keep a short excerpt. */
export function excerptEdits(
  source: string,
  pairs: { from: string; to: string }[],
  mode: "word" | "passage",
): TextEdit[] {
  const edits: TextEdit[] = [];
  let cursor = 0;
  for (const pair of pairs) {
    const from = pair.from.trim();
    const to = pair.to.trim();
    if (!from || from === to || from === source.trim()) continue;
    if (mode === "word") {
      if (/\s/u.test(from) || /\s/u.test(to)) continue;
      const found = findWord(source, from, cursor);
      if (!found) continue;
      edits.push({ id: `${found.start}-${edits.length}`, start: found.start, end: found.end, replacement: to });
      cursor = found.end;
      continue;
    }
    if (from.split(/\s+/u).length > 24) continue;
    const start = source.indexOf(from, cursor);
    if (start < 0) continue;
    const end = start + from.length;
    edits.push({ id: `${start}-${edits.length}`, start, end, replacement: to });
    cursor = end;
  }
  return edits;
}

/** Keeps a full-text comparison down to single-word spelling changes. */
export function spellingEdits(source: string, revised: string): TextEdit[] {
  return diffVersions(source, revised).filter((edit) => {
    const original = source.slice(edit.start, edit.end);
    return !/\s/u.test(original) && !/\s/u.test(edit.replacement) && isWordEdge(source, edit.start, edit.end);
  });
}

/** Difference between the written text and a revised version, as editable spans on the original. */
export function diffVersions(source: string, revised: string): TextEdit[] {
  if (source === revised) return [];
  const byLine = source.length * revised.length > 2_500_000;
  return editsFromTokens(source, tokenize(source, byLine), tokenize(revised, byLine));
}

function editsFromTokens(source: string, sourceTokens: Token[], revisedTokens: Token[]): TextEdit[] {
  const n = sourceTokens.length;
  const m = revisedTokens.length;
  const scores: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) {
    const row = scores[i]!;
    const below = scores[i + 1]!;
    for (let j = m - 1; j >= 0; j--) {
      row[j] = sourceTokens[i]!.text === revisedTokens[j]!.text ? below[j + 1]! + 1 : Math.max(below[j]!, row[j + 1]!);
    }
  }

  const steps: Array<{ kind: "same" | "drop" | "add"; token: Token }> = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (sourceTokens[i]!.text === revisedTokens[j]!.text) {
      steps.push({ kind: "same", token: sourceTokens[i]! });
      i += 1;
      j += 1;
    } else if (scores[i + 1]![j]! > scores[i]![j + 1]!) {
      steps.push({ kind: "drop", token: sourceTokens[i]! });
      i += 1;
    } else {
      steps.push({ kind: "add", token: revisedTokens[j]! });
      j += 1;
    }
  }
  while (i < n) steps.push({ kind: "drop", token: sourceTokens[i++]! });
  while (j < m) steps.push({ kind: "add", token: revisedTokens[j++]! });

  const edits: TextEdit[] = [];
  let cursor = 0;
  let step = 0;
  while (step < steps.length) {
    if (steps[step]!.kind === "same") {
      cursor = steps[step]!.token.end;
      step += 1;
      continue;
    }
    const start = cursor;
    let replacement = "";
    while (step < steps.length && steps[step]!.kind !== "same") {
      const current = steps[step]!;
      if (current.kind === "drop") cursor = current.token.end;
      else replacement += current.token.text;
      step += 1;
    }
    if (source.slice(start, cursor) !== replacement) {
      edits.push({ id: `${start}-${edits.length}`, start, end: cursor, replacement });
    }
  }
  return edits;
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
