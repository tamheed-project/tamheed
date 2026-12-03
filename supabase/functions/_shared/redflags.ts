import { containsUnnegatedPhrase, normalizeArabicClauses } from "./arabic.ts";

export interface RedFlagRule {
  id: string;
  label: string;
  patient_message: string;
  groups: string[][];
  tags_all: string[];
  enabled: boolean;
}

export interface RedFlagHit {
  rule_id: string;
  label: string;
  patient_message: string;
  /** مواضع الإجابات (في مصفوفة النصوص المُدخلة) التي طابقت عبارات القاعدة. فارغة لقاعدة الوسوم. */
  answer_indexes: number[];
}

/**
 * قاعدة تنطلق إذا: (كل مجموعة كلمات فيها عبارة واحدة مطابقة على الأقل) أو (كل الوسوم موجودة).
 * القواعد قطعية ولا تعتمد على الذكاء الاصطناعي.
 */
export function evaluateRedFlags(rules: RedFlagRule[], texts: string[], tags: string[] = []): RedFlagHit[] {
  // كل إجابة تُفحص وحدها (فلا يُلغي «لا» في آخر إجابة عبارةً في أول الإجابة التالية)،
  // والمجموعات المختلفة يمكن أن تتحقق من إجابات مختلفة.
  // يُحفظ موضع كل إجابة الأصلي لنعرف أي إجابة أطلقت القاعدة (مصدر الملخص).
  const answers = texts.map((t, i) => ({ i, a: normalizeArabicClauses(t) })).filter((x) => x.a);
  const matchIndexes = (phrase: string) => answers.filter((x) => containsUnnegatedPhrase(x.a, phrase, "clause")).map((x) => x.i);
  const matches = (phrase: string) => matchIndexes(phrase).length > 0;
  const tagSet = new Set(tags);
  const hits: RedFlagHit[] = [];
  for (const r of rules) {
    if (!r.enabled) continue;
    const byWords = r.groups.length > 0 &&
      r.groups.every((g) => g.some(matches));
    const byTags = r.tags_all.length > 0 && r.tags_all.every((t) => tagSet.has(t));
    if (!byWords && !byTags) continue;
    const idx = byWords ? [...new Set(r.groups.flat().flatMap(matchIndexes))].sort((a, b) => a - b) : [];
    hits.push({ rule_id: r.id, label: r.label, patient_message: r.patient_message, answer_indexes: idx });
  }
  return hits;
}
