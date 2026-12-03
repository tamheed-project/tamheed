// تطبيع النص العربي للمطابقة: لا يُستخدم للعرض.
const DIACRITICS = /[ؐ-ًؚ-ٰٟۖ-ۭ]/g;
const TATWEEL = /ـ/g;
const CLAUSE_BOUNDARY = "\u0000";

export function normalizeArabic(input: string): string {
  return input
    .replace(DIACRITICS, "")
    .replace(TATWEEL, "")
    .replace(/[إأآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export function words(input: string): string[] {
  const n = normalizeArabic(input);
  return n ? n.split(" ") : [];
}

/** يحفظ حدود الجمل كي لا ينتقل النفي اللهجي إلى العبارة التالية. */
export function normalizeArabicClauses(input: string): string {
  return input.split(/[،,؛;.!؟?:…۔\r\n]/u).map(normalizeArabic).filter(Boolean).join(CLAUSE_BOUNDARY);
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * هل تحتوي النصوص المطبّعة على العبارة (كلمات متتالية كاملة)؟
 * تُقبل حروف ملتصقة قبل الكلمة الأولى (و، ف، ب، ل، ك) مثل «وضيق نفس» و«وما اقدر».
 */
export function containsPhrase(normalizedText: string, phrase: string): boolean {
  const p = normalizeArabic(phrase);
  if (!p) return false;
  return new RegExp(`(^| )[وفبلك]{0,2}${escapeRe(p)}( |$)`).test(normalizedText);
}

/**
 * نفي صريح يسبق العبارة مباشرة فيُلغيها: «ما عندي ضيق نفس»، «لا ضيق نفس»، «مش حامل».
 * متعمَّد أن يكون ضيقًا: النفي البعيد أو غير الصريح لا يُلغي («ما نمت من ضيق نفس» تبقى خطرًا).
 * يُقبل حرف «و» ملتصقًا بأوله («وما عندي»، «ولا»).
 */
export const NEGATION_PREFIXES = [
  "لا", "ما عندي", "ماعندي", "ما عنديش", "ماعنديش", "ما فيش", "مافيش", "ما في", "مافي", "ما فيه",
  "بدون", "من غير", "مش", "مو", "ليس", "ليس عندي", "لا يوجد", "ما معي", "ما جاني", "ماجاني",
  "ما جاتني", "ما حصل", "ما فيني", "لست",
];

const negationRe = new RegExp(
  `(^| )و?(${NEGATION_PREFIXES.map((n) => escapeRe(normalizeArabic(n))).join("|")})$`,
);

/** مثل containsPhrase، لكن يتجاهل كل ظهور للعبارة مسبوق مباشرة بنفي صريح. */
export function containsUnnegatedPhrase(normalizedText: string, phrase: string, scope?: "clause"): boolean {
  const p = normalizeArabic(phrase);
  if (!p) return false;
  const separator = scope === "clause" ? "[ \\x00]" : " ";
  const pattern = p.split(" ").map(escapeRe).join(separator);
  const re = new RegExp(`(^|${separator})([وفبلك]{0,2})${pattern}(?=${separator}|$)`, "g");
  for (const m of normalizedText.matchAll(re)) {
    const before = normalizedText.slice(0, m.index! + m[1].length);
    if (negationRe.test(before.replaceAll(CLAUSE_BOUNDARY, " ").trimEnd())) continue;
    // «ما هو» نفي فقط إذا اتصل بالعبارة ولم تفصل بينهما جملة أو وقفة مكتوبة.
    if (scope === "clause" && !m[0].slice(m[1].length).includes(CLAUSE_BOUNDARY) &&
      /(^| )و?ما هو$/.test(before.slice(before.lastIndexOf(CLAUSE_BOUNDARY) + 1).trimEnd())) continue;
    return true;
  }
  return false;
}
