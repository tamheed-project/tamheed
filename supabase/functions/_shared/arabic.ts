// تطبيع النص العربي للمطابقة: لا يُستخدم للعرض.
const DIACRITICS = /[ؐ-ًؚ-ٰٟۖ-ۭ]/g;
const TATWEEL = /ـ/g;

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
