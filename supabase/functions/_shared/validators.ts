import { normalizeArabic, words } from "./arabic.ts";

/** عبارات تشخيص أو نصيحة أو طمأنة ممنوعة في أي نص يراه المريض. لا تُخفَّف دون موافقة الطبيب. */
export const BANNED_PHRASES = [
  "قد يكون لديك", "ربما لديك", "يبدو انك مصاب", "انت مصاب", "تشخيص", "التشخيص",
  "انصحك", "ننصحك", "يجب عليك", "عليك ان تاخذ", "خذ دواء", "استخدم دواء",
  "هذا يعني انك", "لا تقلق", "لا داعي للقلق", "حالتك بسيطه", "ليس خطيرا", "مش خطير",
];

export const MAX_QUESTION_WORDS = 30;
export const MAX_QUESTION_CHARS = 200;

export type Rejection =
  | { ok: false; reason: "empty" | "too_long" | "banned_phrase" | "repeat" | "repeat_field" | "multiple_questions" | "forced_choice"; detail?: string }
  | { ok: true };

export function findBannedPhrase(text: string): string | null {
  const n = ` ${normalizeArabic(text)} `;
  for (const p of BANNED_PHRASES) {
    if (n.includes(` ${normalizeArabic(p)} `)) return p;
  }
  return null;
}

export function jaccard(a: string, b: string): number {
  const A = new Set(words(a));
  const B = new Set(words(b));
  if (A.size === 0 && B.size === 0) return 1;
  let inter = 0;
  for (const w of A) if (B.has(w)) inter++;
  return inter / (A.size + B.size - inter);
}

export function isRepeat(question: string, previous: string[], threshold = 0.8): boolean {
  const nq = normalizeArabic(question);
  return previous.some((p) => normalizeArabic(p) === nq || jaccard(question, p) >= threshold);
}

export function validateQuestion(text: string, previous: string[]): Rejection {
  const t = text.trim();
  if (!t) return { ok: false, reason: "empty" };
  if (t.length > MAX_QUESTION_CHARS || words(t).length > MAX_QUESTION_WORDS) return { ok: false, reason: "too_long" };
  const banned = findBannedPhrase(t);
  if (banned) return { ok: false, reason: "banned_phrase", detail: banned };
  if (isRepeat(t, previous)) return { ok: false, reason: "repeat" };
  return { ok: true };
}

/** توحيد مفتاح الحقل للمقارنة: severity و Severity و "pain severity" واحد. */
export function normalizeFieldKey(field: string | null | undefined): string {
  const key = (field ?? "").trim().toLowerCase().replace(/[\s-]+/g, "_");
  return key === "tried" ? "tried_treatment" : key;
}

/**
 * فحص السؤال المولّد كاملًا: النص (validateQuestion) ثم الحقل المستهدف.
 * الحقل الذي سُئل عنه مرة لا يُسأل ثانية، حتى لو أجاب المريض «ما اعرف» وحتى لو تغيّرت الصياغة.
 * هذا ما يلتقط إعادة الصياغة التي يفوتها فحص الكلمات.
 */
export function validateNextQuestion(
  q: { text: string; target_field: string },
  previous: { question: string; field: string | null }[],
  reservedFields: string[] = [],
): Rejection {
  const v = validateQuestion(q.text, previous.map((p) => p.question));
  if (!v.ok) return v;
  if (/[؟?][^\p{L}\p{N}]*[\p{L}\p{N}]/u.test(q.text)) return { ok: false, reason: "multiple_questions" };
  const f = normalizeFieldKey(q.target_field);
  if (!f) return { ok: false, reason: "repeat_field", detail: "target_field is empty" };
  if (!isScreeningField(f) && /^هل .+ (?:ام|او|ولا) .+/.test(normalizeArabic(q.text))) {
    return { ok: false, reason: "forced_choice" };
  }
  const asked = new Set(previous.map((p) => normalizeFieldKey(p.field)).filter(Boolean));
  if (asked.has(f)) return { ok: false, reason: "repeat_field", detail: f };
  if (reservedFields.map(normalizeFieldKey).includes(f)) return { ok: false, reason: "repeat_field", detail: `${f} is asked by the system` };
  return { ok: true };
}

export function nextQuestionFeedback(
  question: Parameters<typeof validateNextQuestion>[0],
  previous: Parameters<typeof validateNextQuestion>[1],
  reserved: string[] = [],
): string | null {
  const result = validateNextQuestion(question, previous, reserved);
  if (result.ok) return null;
  const guidance: Record<typeof result.reason, string> = {
    empty: "Write one complete question in everyday Arabic.",
    too_long: "Shorten the question to one sentence with at most 20 words.",
    banned_phrase: "Rewrite as a neutral question about what the patient noticed. Omit diagnosis, advice and reassurance.",
    repeat: "Select a different unanswered detail from the plan. Do not rephrase the previous question.",
    repeat_field: "Select a different unanswered field. The text and target_field must ask for the same detail.",
    multiple_questions: "Ask about one missing detail. Put one question mark at the end. Use a short cue from the patient's own description if relevant, and omit every other question.",
    forced_choice: "Ask an open question about the same missing detail without suggesting answers.",
  };
  return `next_question rejected: ${result.reason}. ${guidance[result.reason]}`;
}

/** خيارات «أخرى/نص حر» زائدة لأن الكتابة الحرة متاحة دائمًا في الواجهة. */
const FILLER_OPTIONS = new Set(["اخري", "اخر", "غير ذلك", "شي ثاني", "شيء ثاني", "نص حر", "other", "اكتب", "اكتب المده"].map(normalizeArabic));

/** ينظف خيارات الإجابة: يحذف الفارغ والقوالب مثل [] و[نص حر] و«أخرى» والمكرر، ويحد بستة. */
export function cleanOptions(options: unknown): string[] {
  if (!Array.isArray(options)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const o of options) {
    if (typeof o !== "string") continue;
    const t = o.trim();
    if (!t || /[\[\]{}]/.test(t)) continue;
    const n = normalizeArabic(t);
    if (!n || FILLER_OPTIONS.has(n) || seen.has(n)) continue;
    seen.add(n);
    out.push(t);
    if (out.length === 6) break;
  }
  return out;
}

/** المتابعة العادية مفتوحة. خيارات الفحص تُعرض بعد فحص النص. */
export function interviewQuestionOptions(question: { target_field: string; options: unknown }): string[] {
  if (!isScreeningField(question.target_field)) return [];
  return cleanOptions(question.options).filter((option) => validateQuestion(option, []).ok);
}

export function isScreeningField(field: string): boolean {
  return /^(?:danger_signs(?:_|$)|pregnancy$)/.test(normalizeFieldKey(field));
}

/** يرجع قائمة المصادر غير الموجودة (مثل t9 وليس عندنا إلا t1..t5). */
export function invalidSources(sources: string[], validIds: Set<string>): string[] {
  return sources.filter((s) => !validIds.has(s));
}

/** يجمع كل مصفوفات sources في أي كائن JSON متداخل. */
export function collectSources(value: unknown, out: string[] = []): string[] {
  if (Array.isArray(value)) {
    for (const v of value) collectSources(v, out);
  } else if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (k === "sources" && Array.isArray(v)) out.push(...v.filter((x): x is string => typeof x === "string"));
      else collectSources(v, out);
    }
  }
  return out;
}
