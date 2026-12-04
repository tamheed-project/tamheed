import type { Summary, SummaryLine } from "./types";

/** أقسام القوائم التي يجوز للطبيب حذف أسطرها. علامات الخطر ليست منها (القاعدة 2). */
export const DELETABLE_LISTS = ["history", "unclear"] as const;
/** الأقسام المفردة التي يجوز تفريغها. الشكوى الرئيسية ليست منها. */
export const CLEARABLE_SINGLES = ["medications", "allergies", "chronic_conditions", "patient_concern"] as const;

export type EditResult = { ok: true; summary: Summary } | { ok: false; reason: "empty_complaint" | "bad_sources" };

/**
 * ينظّف تعديل الطبيب قبل حفظه في summaries.edited_content:
 * - يقصّ المسافات، ويحذف أسطر القوائم القابلة للحذف إذا فُرّغ نصها.
 * - علامة الخطر لا تُحذف: إن فُرّغ نصها يرجع نصها الأصلي.
 * - كل سطر يبقى بمصادره، ويجب أن تكون كلها إجابات موجودة (القاعدة 9).
 */
export function cleanEditedSummary(draft: Summary, original: Summary, validSources: Set<string>): EditResult {
  // الحالة والمصدر (status/origin) تبقى مع السطر: التعديل يمس النص فقط.
  const t = (l: SummaryLine): SummaryLine => ({ ...l, text: l.text.trim(), sources: l.sources });
  const single = (l: SummaryLine | null) => (l && l.text.trim() ? t(l) : null);

  const complaint = t(draft.chief_complaint);
  if (!complaint.text) return { ok: false, reason: "empty_complaint" };

  // علامات الخطر: نفس العدد والترتيب دائمًا؛ النص الفارغ يرجع للأصل.
  const redFlags = original.red_flags.map((o, i) => {
    const d = draft.red_flags[i];
    const text = d?.text.trim();
    return { ...o, text: text || o.text, sources: o.sources };
  });

  const summary: Summary = {
    chief_complaint: complaint,
    history: draft.history.map(t).filter((l) => l.text),
    medications: single(draft.medications),
    allergies: single(draft.allergies),
    chronic_conditions: single(draft.chronic_conditions),
    red_flags: redFlags,
    unclear: draft.unclear.map(t).filter((l) => l.text),
    patient_concern: single(draft.patient_concern),
    ...(original.not_covered ? { not_covered: original.not_covered } : {}),
  };

  const lines = [summary.chief_complaint, ...summary.history, summary.medications, summary.allergies,
    summary.chronic_conditions, ...summary.red_flags, ...summary.unclear, summary.patient_concern]
    .filter((l): l is SummaryLine => !!l);
  if (lines.some((l) => l.sources.length === 0 || l.sources.some((s) => !validSources.has(s)))) {
    return { ok: false, reason: "bad_sources" };
  }
  return { ok: true, summary };
}
