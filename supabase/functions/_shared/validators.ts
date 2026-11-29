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
  | { ok: false; reason: "empty" | "too_long" | "banned_phrase" | "repeat"; detail?: string }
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
