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
  | { ok: false; error: string };
export type DraftResult = { ok: true; text: string } | { ok: false; error: string };
export type NameResult =
  | { ok: true; found: boolean; canonical: string | null; note: string }
  | { ok: false; error: string };
export type OrderResult = { ok: true; order: string[]; reason: string } | { ok: false; error: string };

function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const parsed = schema.safeParse(input);
  if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? "Invalid request");
  return parsed.data;
}

function friendlyStatus(status: number): "busy" | "unavailable" {
  if (status === 429 || status === 402) return "busy";
  return "unavailable";
}

async function complete(system: string, user: string, temperature: number): Promise<{ text: string } | { error: "busy" | "unavailable" | "empty" | "unconfigured" | "unmarked" }> {
  const key = process.env["LOVABLE_API_KEY"];
  if (!key) return { error: "unconfigured" };
  const response = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: "google/gemini-2.5-flash",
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

function errorText(kind: "busy" | "unavailable" | "empty" | "unconfigured" | "unmarked", language: "en" | "he"): string {
  const he = language === "he";
  if (kind === "busy") return he ? "העוזר עמוס. נסו שוב בעוד רגע." : "The assistant is busy. Try again in a moment.";
  if (kind === "empty") return he ? "העוזר החזיר תשובה ריקה." : "The assistant returned an empty answer.";
  if (kind === "unconfigured") {
    return he
      ? "עזרת הכתיבה עדיין לא מחוברת. צריך את מפתח הבינה של Lovable בשרת."
      : "Writing help is not connected yet. The Lovable AI key is missing on the server.";
  }
  if (kind === "unmarked") return he ? "לא הצלחנו לסמן את השינויים. נסו שוב." : "The changes could not be marked. Try again.";
  return he ? "עזרת הכתיבה אינה זמינה כרגע." : "Writing help is unavailable right now.";
}

const LEVEL: Record<"spelling" | "syntax" | "style", string> = {
  spelling: "Mark only spelling mistakes and typos. Do not change wording, grammar, or style.",
  syntax: "Mark only grammar, agreement, and sentence structure. Do not restyle, and do not change wording that is already grammatical.",
  style: "Mark only passages whose tone could be warmer and clearer for a spoken concert text. Keep every fact. Do not invent names, works, or dates. Leave suitable passages unmarked.",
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
    const result = await complete(
      [
        "You mark small corrections in text for a concert program.",
        LEVEL[data.level],
        PURPOSE[data.purpose],
        "Return the user's text exactly, with nothing added before or after it.",
        "Wrap only a span that should change as ⟦original|replacement⟧.",
        "The original side must be copied character for character from the user, including spaces.",
        "Leave every other character untouched. If nothing should change, return the text with no marks.",
        "Do not rewrite the whole text. Do not add a title, quotes, or an explanation.",
        "Keep the language of the user's text.",
      ].join(" "),
      data.text,
      data.level === "style" ? 0.3 : 0.1,
    );
    if ("error" in result) return { ok: false, error: errorText(result.error, data.language) };
    const { parseMarkedText } = await import("@/lib/text-edits");
    const edits = parseMarkedText(data.text, result.text.trim());
    if (!edits) return { ok: false, error: errorText("unmarked", data.language) };
    return { ok: true, edits: edits.map(({ start, end, replacement }) => ({ start, end, replacement })) };
  });

export const draftSpokenText = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => parse(DraftInput, input))
  .handler(async ({ data }): Promise<DraftResult> => {
    const result = await complete(
      [
        data.purpose === "opening"
          ? "Write original opening words for a memorial concert."
          : "Write original words to speak before one piece in a memorial concert.",
        "The words should be warm, short, and speakable. Do not invent biographical facts, dates, or quotations.",
        "If notes are provided, you may use them, but write original speech rather than copying them.",
        `Write in ${languageName(data.language)}.`,
        "Return only the speech. No title and no explanation.",
      ].join(" "),
      JSON.stringify({ notes: data.notes, context: data.context ?? "" }),
      0.6,
    );
    if ("error" in result) return { ok: false, error: errorText(result.error, data.language) };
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
        "Return JSON only, with keys found (boolean), canonical (string or null), and note (string).",
        "Set found to true only when you are confident. canonical is the usual concert-program spelling.",
        "If the typed name is already the usual spelling, found is true and canonical equals that spelling.",
        "If it may be an original piece, a student work, a nickname, or you are not sure, set found to false and canonical to null.",
        "Do not replace the text with a famous work merely because a few words are similar.",
        `note is one sentence in ${languageName(data.language)}. When found is false, say that no reliable match was found so the typed name should stay.`,
      ].join(" "),
      JSON.stringify({ text: data.text, hint: data.hint ?? "" }),
      0.1,
    );
    if ("error" in result) return { ok: false, error: errorText(result.error, data.language) };
    try {
      const parsed = z
        .object({
          found: z.boolean(),
          canonical: z.string().nullable(),
          note: z.string(),
        })
        .parse(readJson(result.text));
      if (!parsed.found) return { ok: true, found: false, canonical: null, note: parsed.note };
      const canonical = parsed.canonical?.trim() || data.text;
      return { ok: true, found: true, canonical, note: parsed.note };
    } catch {
      return { ok: false, error: errorText("empty", data.language) };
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
    if ("error" in result) return { ok: false, error: errorText(result.error, data.language) };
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
      return { ok: false, error: errorText("empty", data.language) };
    }
  });
