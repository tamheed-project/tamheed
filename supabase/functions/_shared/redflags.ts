import { containsPhrase, normalizeArabic } from "./arabic.ts";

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
}

/**
 * قاعدة تنطلق إذا: (كل مجموعة كلمات فيها عبارة واحدة مطابقة على الأقل) أو (كل الوسوم موجودة).
 * القواعد قطعية ولا تعتمد على الذكاء الاصطناعي.
 */
export function evaluateRedFlags(rules: RedFlagRule[], texts: string[], tags: string[] = []): RedFlagHit[] {
  const haystack = normalizeArabic(texts.join(" \n "));
  const tagSet = new Set(tags);
  const hits: RedFlagHit[] = [];
  for (const r of rules) {
    if (!r.enabled) continue;
    const byWords = r.groups.length > 0 &&
      r.groups.every((g) => g.some((phrase) => containsPhrase(haystack, phrase)));
    const byTags = r.tags_all.length > 0 && r.tags_all.every((t) => tagSet.has(t));
    if (byWords || byTags) hits.push({ rule_id: r.id, label: r.label, patient_message: r.patient_message });
  }
  return hits;
}
