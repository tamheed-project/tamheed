// منطق المقابلة النقي: بلا شبكة ولا Deno، يستورده الخادم وprompt-lab والاختبارات.
import { containsPhrase, normalizeArabic, words } from "./arabic.ts";
import { normalizeFieldKey } from "./validators.ts";

/** عبارات «لا أعرف» الشائعة باللهجة اليمنية والفصحى. */
export const DONT_KNOW_PHRASES = [
  "ما اعرف", "ما اعرفش", "مااعرف", "لا اعرف", "ما ادري", "لا ادري", "مدري", "ما دري",
  "مش عارف", "مش عارفه", "ما عارف", "مو عارف", "غير معروف", "ما اتذكر", "مش متذكر", "ما ادري والله",
];

/** إجابة قصيرة معناها «لا أعرف». الإجابة الطويلة التي فيها العبارة ضمن معلومة أخرى لا تُحسب. */
export function isDontKnow(answer: string | null | undefined): boolean {
  if (!answer) return false;
  const n = normalizeArabic(answer);
  if (!n || words(n).length > 6) return false;
  return DONT_KNOW_PHRASES.some((p) => containsPhrase(n, p));
}

/** عدد إجابات «لا أعرف» المتتالية في آخر المحادثة (الإجابات المكتملة فقط). */
export function trailingDontKnow(answers: (string | null | undefined)[]): number {
  let n = 0;
  for (let i = answers.length - 1; i >= 0; i--) {
    const a = answers[i];
    if (a === null || a === undefined) continue;
    if (!isDontKnow(a)) break;
    n++;
  }
  return n;
}

/**
 * يدمج خطة الأسئلة: البنود السابقة لا تُحذف أبدًا (حتى لا يختفي بند لم يُسأل بصمت)،
 * وتُضاف الجديدة بترتيبها. الحقول التي يسألها النظام بنفسه (الإلزامية) تُستبعد.
 */
export function mergePlan(previous: unknown, next: unknown, reserved: string[] = []): string[] {
  const skip = new Set(reserved.map(normalizeFieldKey));
  const out: string[] = [];
  const seen = new Set<string>();
  for (const list of [previous, next]) {
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      if (typeof item !== "string") continue;
      const k = normalizeFieldKey(item);
      if (!k || skip.has(k) || seen.has(k)) continue;
      seen.add(k);
      out.push(k);
    }
  }
  return out;
}

/** بنود الخطة التي لم يُسأل عنها بعد. */
export function remainingPlan(plan: string[], askedFields: (string | null | undefined)[]): string[] {
  const asked = new Set(askedFields.map(normalizeFieldKey).filter(Boolean));
  return plan.filter((p) => !asked.has(normalizeFieldKey(p)));
}

/**
 * فحص قرار الدورة مقابل الخطة. يرجع سبب الرفض أو null.
 * - السؤال التالي يجب أن يستهدف بندًا باقيًا في الخطة.
 * - إن لم يبقَ شيء في الخطة ولم يتوقف الذكاء: يُطلب منه التوقف أو إضافة بند جديد مبرَّر.
 */
export function checkPlan(
  out: { stop: boolean; next_question: { target_field: string } | null },
  plan: string[],
  askedFields: (string | null | undefined)[],
): string | null {
  if (out.stop || !out.next_question) return null;
  const remaining = remainingPlan(plan, askedFields);
  if (remaining.length === 0) {
    return "the plan has no remaining items: set stop=true (complete), or first add a new essential item to case_state.plan and target it";
  }
  const f = normalizeFieldKey(out.next_question.target_field);
  if (!remaining.includes(f)) {
    return `target_field "${f}" is not a remaining plan item; remaining: ${remaining.join(", ")}`;
  }
  return null;
}
