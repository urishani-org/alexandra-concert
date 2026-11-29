import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { isPermutation } from "@/lib/roles";

const language = z.enum(["en", "he"]);

const AssistInput = z.object({
  text: z.string().min(1).max(8000),
  level: z.enum(["spelling", "syntax", "style"]),
  purpose: z.enum(["announcement", "links", "opening", "person", "version"]),
  language,
});

const DraftInput = z.object({
  purpose: z.enum(["announcement", "opening"]),
  notes: z.string().max(8000),
  context: z.string().max(400).optional(),
  language,
});

const NameInput = z.object({
  kind: z.enum(["piece", "composer"]),
  text: z.string().trim().min(1).max(300),
  hint: z.string().trim().max(300).optional(),
  language,
});

const OrderItem = z.object({
  id: z.string().min(1).max(80),
  kind: z.enum(["piece", "break"]),
  title: z.string().max(300).optional(),
  composer: z.string().max(300).optional(),
  minutes: z.number().optional(),
  taughtByAlexandra: z.boolean().optional(),
  performer: z.string().max(200).optional(),
});

const OrderInput = z.object({
  items: z.array(OrderItem).min(2).max(80),
  language,
});

export type AssistResult =
  | { ok: true; edits: { start: number; end: number; replacement: string }[] }
  | { ok: false; error: string; credits?: boolean };
export type DraftResult = { ok: true; text: string } | { ok: false; error: string; credits?: boolean };
export type NameResult =
  | { ok: true; found: boolean; canonical: string | null; suggestions: string[]; note: string }
  | { ok: false; error: string; credits?: boolean };
export type OrderResult = { ok: true; order: string[]; reason: string } | { ok: false; error: string; credits?: boolean };

function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const parsed = schema.safeParse(input);
  if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? "Invalid request");
  return parsed.data;
}

function friendlyStatus(status: number): "busy" | "credits" | "unavailable" {
  if (status === 402) return "credits";
  if (status === 429) return "busy";
  return "unavailable";
}

async function complete(system: string, user: string, temperature: number): Promise<{ text: string } | { error: "busy" | "credits" | "unavailable" | "empty" | "unconfigured" | "unmarked" }> {
  const key = process.env["LOVABLE_API_KEY"];
  if (!key) return { error: "unconfigured" };
  const response = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: "google/gemini-3.8-flash",
      temperature,
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
    }),
  });
  if (!response.ok) return { error: friendlyStatus(response.status) };
  const data = (await response.json()) as { choices?: { message?: { content?: unknown } }[] };
  const text = data.choices?.[0]?.message?.content;
  if (typeof text !== "string" || !text.trim()) return { error: "empty" };
  return { text: text.trim() };
}

type AiError = "busy" | "credits" | "unavailable" | "empty" | "unconfigured" | "unmarked";

function errorText(kind: AiError, language: "en" | "he"): string {
  const he = language === "he";
  if (kind === "busy") return he ? "העוזר עמוס. נסו שוב בעוד רגע." : "The assistant is busy. Try again in a moment.";
  if (kind === "empty") return he ? "העוזר החזיר תשובה ריקה." : "The assistant returned an empty answer.";
  if (kind === "credits" || kind === "unconfigured") {
    return he
      ? "התמיכה בבינה מושבתת מחוסר קרדיטים. יש להמתין לחידושם."
      : "Writing help is off because the credits have run out. Wait until they are renewed.";
  }
  if (kind === "unmarked") return he ? "לא הצלחנו לסמן את השינויים. נסו שוב." : "The changes could not be marked. Try again.";
  return he ? "עזרת הכתיבה אינה זמינה כרגע." : "Writing help is unavailable right now.";
}

function fail(kind: AiError, language: "en" | "he"): { ok: false; error: string; credits?: true } {
  const credits = kind === "credits" || kind === "unconfigured";
  return { ok: false, error: errorText(kind, language), ...(credits ? { credits: true as const } : {}) };
}

export const writingHelpStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async () => ({ available: Boolean(process.env["LOVABLE_API_KEY"]) }));

const LEVEL: Record<"spelling" | "syntax" | "style", string> = {
  spelling: "Fix only spelling mistakes and typos. Do not change wording, grammar, or style.",
  syntax: "Fix only grammar, agreement, and sentence structure. Do not restyle, do not report spelling-only fixes, and do not change wording that is already grammatical.",
  style: "Rewrite only passages whose tone could be warmer and clearer for a spoken concert text. Keep every fact. Do not invent names, works, or dates. Leave suitable sentences unchanged. Do not report changes that only fix spelling or grammar.",
};

const PURPOSE: Record<z.infer<typeof AssistInput>["purpose"], string> = {
  announcement: "This is the text spoken before one piece.",
  links: "These are recording links, one per line. Do not invent or alter URLs. You may mark only the words around a link.",
  opening: "This is the announcer's opening speech for the whole concert.",
  person: "This is a person's name. Do not replace them with a different person.",
  version: "This is a short name for one version of the concert program.",
};

function languageName(language: "en" | "he"): string {
  return language === "he" ? "Hebrew" : "English";
}

function readJson(text: string): unknown {
  const trimmed = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/```$/, "").trim();
  return JSON.parse(trimmed);
}

export const assistText = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => parse(AssistInput, input))
  .handler(async ({ data }): Promise<AssistResult> => {
    const spelling = data.level === "spelling";
    const result = await complete(
      [
        spelling
          ? "You list spelling mistakes in text for a concert program."
          : "You list short exact corrections in text for a concert program.",
        LEVEL[data.level],
        PURPOSE[data.purpose],
        spelling
          ? "Return JSON only: {\"changes\":[{\"from\":\"misspelled\",\"to\":\"corrected\"}]}. Each from and each to is one word, with no spaces. Copy from exactly from the user's text. Do not rewrite a sentence or a paragraph."
          : "Return JSON only: {\"changes\":[{\"from\":\"exact excerpt\",\"to\":\"replacement\"}]}. Each from is a short exact copy from the user's text, not the whole text.",
        "If nothing should change, return {\"changes\":[]}. No explanation.",
      ].join(" "),
      data.text,
      data.level === "style" ? 0.3 : 0.1,
    );
    if ("error" in result) return fail(result.error, data.language);
    const { excerptEdits, spellingEdits } = await import("@/lib/text-edits");
    try {
      const parsed = z.object({
        changes: z.array(z.object({ from: z.string(), to: z.string() })).max(40),
      }).parse(readJson(result.text));
      const edits = excerptEdits(data.text, parsed.changes, spelling ? "word" : "passage");
      return { ok: true, edits: edits.map(({ start, end, replacement }) => ({ start, end, replacement })) };
    } catch {
      if (!spelling) return fail("empty", data.language);
      const revised = result.text.trim().replace(/^```[a-z]*\n?/i, "").replace(/\n?```$/, "").trim();
      const edits = spellingEdits(data.text, revised);
      return { ok: true, edits: edits.map(({ start, end, replacement }) => ({ start, end, replacement })) };
    }
  });

export const draftSpokenText = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => parse(DraftInput, input))
  .handler(async ({ data }): Promise<DraftResult> => {
    const result = await complete(
      [
        data.purpose === "opening"
          ? "Write original opening words for a memorial concert."
          : "Write the words an announcer speaks before this one piece. The context names the piece. Mention that piece and its composer when they are given.",
        "The words should be warm, short, and speakable. Do not invent biographical facts, dates, or quotations.",
        "If notes are provided, you may draw on them, but write speakable words rather than copying them.",
        `Write in ${languageName(data.language)}.`,
        "Return only the speech. No title and no explanation.",
      ].join(" "),
      JSON.stringify({ notes: data.notes, context: data.context ?? "" }),
      0.6,
    );
    if ("error" in result) return fail(result.error, data.language);
    return { ok: true, text: result.text.replace(/^["«]|["»]$/g, "").trim() };
  });

export const checkMusicName = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => parse(NameInput, input))
  .handler(async ({ data }): Promise<NameResult> => {
    const result = await complete(
      [
        "You check names for a concert program that may include classical works, songs, and original pieces.",
        data.kind === "piece"
          ? "Decide whether the text is the known title of a published musical work."
          : "Decide whether the text is the name of a real composer.",
        "Return JSON only, with keys found (boolean), canonical (string or null), suggestions (string array), and note (string).",
        "Set found to true only when you are confident. canonical is the usual concert-program spelling.",
        "If the typed name is already the usual spelling, found is true and canonical equals that spelling.",
        "If it may be an original piece, a student work, a nickname, or you are not sure, set found to false and canonical to null.",
        "When the typed name is incomplete or ambiguous, put up to 5 plausible exact completions in suggestions (usual concert spelling).",
        "When found is true, suggestions may still list close alternate spellings or related works; omit duplicates of canonical.",
        "Do not replace the text with a famous work merely because a few words are similar.",
        `note is one sentence in ${languageName(data.language)}. When found is false, say that no reliable match was found so the typed name should stay, unless suggestions are offered.`,
      ].join(" "),
      JSON.stringify({ text: data.text, hint: data.hint ?? "" }),
      0.2,
    );
    if ("error" in result) return fail(result.error, data.language);
    try {
      const parsed = z
        .object({
          found: z.boolean(),
          canonical: z.string().nullable(),
          suggestions: z.array(z.string()).max(8).optional(),
          note: z.string(),
        })
        .parse(readJson(result.text));
      const typed = data.text.trim();
      const canonical = parsed.found ? parsed.canonical?.trim() || typed : null;
      const suggestions = [...new Set((parsed.suggestions ?? []).map((item) => item.trim()).filter(Boolean))]
        .filter((item) => item.toLocaleLowerCase() !== typed.toLocaleLowerCase())
        .filter((item) => !canonical || item.toLocaleLowerCase() !== canonical.toLocaleLowerCase())
        .slice(0, 5);
      if (!parsed.found) return { ok: true, found: false, canonical: null, suggestions, note: parsed.note };
      return { ok: true, found: true, canonical: canonical ?? typed, suggestions, note: parsed.note };
    } catch {
      return fail("empty", data.language);
    }
  });

export const suggestProgramOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => parse(OrderInput, input))
  .handler(async ({ data }): Promise<OrderResult> => {
    const result = await complete(
      [
        "You propose a more interesting order for a memorial concert.",
        "Vary mood and length. Start gently. End with something that can hold the room. If there is a break, place it near the middle.",
        "Do not drop, add, or rename ids.",
        "Return JSON only: {\"order\": string[], \"reason\": string}.",
        `reason is one or two plain sentences in ${languageName(data.language)} for the planners.`,
      ].join(" "),
      JSON.stringify(data.items),
      0.4,
    );
    if ("error" in result) return fail(result.error, data.language);
    try {
      const parsed = z
        .object({
          order: z.array(z.string()),
          reason: z.string().min(1),
        })
        .parse(readJson(result.text));
      const current = data.items.map((item) => item.id);
      if (!isPermutation(current, parsed.order)) {
        return {
          ok: false,
          error: data.language === "he" ? "ההצעה לא שמרה על כל היצירות." : "The suggestion did not keep every piece.",
        };
      }
      return { ok: true, order: parsed.order, reason: parsed.reason };
    } catch {
      return fail("empty", data.language);
    }
  });
