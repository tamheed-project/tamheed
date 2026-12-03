// منطق المقابلة النقي: بلا شبكة ولا Deno، يستورده الخادم وprompt-lab والاختبارات.
import { containsPhrase, normalizeArabic, words } from "./arabic.ts";
import { isScreeningField, normalizeFieldKey, validateNextQuestion, validateQuestion } from "./validators.ts";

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
      if (!/^[a-z][a-z0-9_]{0,63}$/.test(k) || skip.has(k) || seen.has(k)) continue;
      seen.add(k);
      out.push(k);
    }
  }
  return out;
}

/** بنود الخطة التي لم تُسأل ولم تُجب ضمن الوصف أو إجابة أخرى. */
export function remainingPlan(plan: string[], askedFields: (string | null | undefined)[], covered?: ReadonlySet<string>): string[] {
  const asked = new Set(askedFields.map(normalizeFieldKey).filter(Boolean));
  return plan.filter((p) => {
    const field = normalizeFieldKey(p);
    return !asked.has(field) && !covered?.has(field);
  });
}

/** يفضّل بندًا من الخطة الحالية ثم ترتيب أسئلة العيادة إذا تعذّر النموذج. */
export function chooseFallbackQuestion<T extends { field: string }>(
  bank: T[], plan: string[], askedFields: (string | null | undefined)[], covered: ReadonlySet<string>,
): T | undefined {
  const eligible = new Set(remainingPlan(bank.map((question) => normalizeFieldKey(question.field)), askedFields, covered));
  const planned = plan.find((field) => eligible.has(field));
  return bank.find((question) => planned ? normalizeFieldKey(question.field) === planned : eligible.has(normalizeFieldKey(question.field)));
}

/** بعد توضيح مدة تمتد لأسابيع أو أشهر، نستخدم نفس الفترة لتذكّر ما جرّبه المريض. */
export function contextualRecallQuestion(
  latest: { field?: string | null; answer: string | null } | undefined,
  pending: string[],
  asked: (string | null | undefined)[],
  covered: ReadonlySet<string>,
): { target_field: string; text: string; options: string[] } | null {
  const latestField = normalizeFieldKey(latest?.field);
  if (!["duration", "onset", "precise_onset", "latest_episode_duration"].includes(latestField)) return null;
  const answer = normalizeArabic(latest?.answer ?? "");
  if (!answer || isDontKnow(answer)) return null;
  const parts = answer.split(" ");
  if (!parts.some((part) => /^(?:اسبوع|اسبوعين|اسابيع|شهر|شهرين|اشهر|شهور|سنه|سنتين|سنوات)$/.test(part))) return null;
  if (parts.some((part) => /^(?:لا|مش|مو|ليس|ما|ولا)$/.test(part))) return null;
  if (pending.some(isScreeningField)) return null;

  const field = "tried_treatment";
  if (!remainingPlan([field], asked, covered).length) return null;
  return { target_field: field, text: "خلال الفترة اللي ذكرتها، إيش جرّبت للمشكلة، لو جرّبت شيء؟", options: [] };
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
  covered?: ReadonlySet<string>,
): string | null {
  const remaining = remainingPlan(plan, askedFields, covered);
  if (out.stop) {
    return remaining.some(isScreeningField) ? "pending safety screening; ask it before stopping" : null;
  }
  if (!out.next_question) return null;
  const field = normalizeFieldKey(out.next_question.target_field);
  if (covered?.has(field)) {
    return "the proposed target is already answered by the patient; choose a missing item in the plan or stop";
  }
  if (remaining.length === 0) {
    return "the plan has no remaining items: set stop=true (complete), or first add a new essential item to case_state.plan and target it";
  }
  if (!remaining.includes(field)) {
    return "the target is not a remaining plan item; choose a missing item in the plan or add an essential item first";
  }
  return null;
}

/** أسئلة النظام الثابتة (kind = system). خياراتها أسباب لا أعراض، فلا توحي بتشخيص. */
export const WHY_NOW_QUESTION = "إيش اللي خلّاك تحجز موعد الحين بالذات؟";
export const WHY_NOW_OPTIONS = ["زاد عن قبل", "ظهر شي جديد", "طوّل وما تحسّن", "مراجعة أو متابعة"];
export const CONCERN_QUESTION = "في شي ثاني تحب الدكتور يعرفه، أو شي شاغل بالك؟";
export const CONCERN_OPTIONS = ["لا، هذا كل شي"];
export const DANGER_DETAILS_QUESTION = "إيش العلامة اللي لاحظتها؟ صفها بكلامك.";
/** خيار تأكيد الملخص. التصحيح أو الإضافة يُكتب نصًا. */
export const RECAP_OPTIONS = ["صحيح"];

/** حقول يسألها النظام بنفسه بنص ثابت (لا الذكاء): سبب الحجز الآن، الملخص للتأكيد، وما يشغل بال المريض. */
export const COURSE_CLARIFICATION_FIELD = "clarify_current_status";
export const COURSE_CLARIFICATION_QUESTION = "إيش وضع العرض اللي وصفته في آخر إجابة الآن؟";
export const PATTERN_CLARIFICATION_FIELD = "clarify_second_pattern";
const PATTERN_CLARIFICATION_QUESTION = "كيف توصف الإحساس الثاني اللي ذكرت؟";
export const SYSTEM_FIELDS = ["why_now", "recap", "concern", "danger_details", COURSE_CLARIFICATION_FIELD, PATTERN_CLARIFICATION_FIELD] as const;

const unspecifiedPattern = /(?:^| )(?:مرات|احيانا) .{1,120} و?(?:مرات|احيانا) (?:احساس|شعور) (?:ثاني|اخر|مختلف)$/;
const priorPatternQuestion = /(?:^| )(?:الاحساس|الشعور|النمط) (?:الثاني|الاخر|المختلف)(?: |$)/;

export function clarifySecondPattern(turns: { field: string | null; answer: string | null; question: string }[]) {
  if (turns.some((turn) => normalizeFieldKey(turn.field) === PATTERN_CLARIFICATION_FIELD || priorPatternQuestion.test(normalizeArabic(turn.question)))) return null;
  if (!turns.some((turn) => unspecifiedPattern.test(normalizeArabic(turn.answer ?? "")))) return null;
  if (!validateQuestion(PATTERN_CLARIFICATION_QUESTION, turns.map((turn) => turn.question)).ok) return null;
  return { field: PATTERN_CLARIFICATION_FIELD, text: PATTERN_CLARIFICATION_QUESTION, options: [] };
}

const PATTERN_DETAILS = [
  { target_field: "first_pattern_duration", text: "كم يستمر الإحساس الأول في المرة الواحدة؟", options: [] },
  { target_field: "second_pattern_duration", text: "كم يستمر الإحساس الثاني في المرة الواحدة؟", options: [] },
  { target_field: "first_pattern_frequency", text: "كم مرة يجيك الإحساس الأول عادة؟", options: [] },
  { target_field: "second_pattern_frequency", text: "كم مرة يجيك الإحساس الثاني عادة؟", options: [] },
  { target_field: "first_pattern_triggers", text: "إيش يكون حاصل لما يبدأ الإحساس الأول؟", options: [] },
];

export function patternDetails(turns: { field: string | null; answer: string | null }[]) {
  const answer = turns.find((turn) => normalizeFieldKey(turn.field) === PATTERN_CLARIFICATION_FIELD)?.answer;
  if (!answer || words(answer).length < 3 || isDontKnow(answer) || isConfirmation(answer)) return [];
  const normalized = normalizeArabic(answer);
  if (/^(?:لا|ما ?فيش?|نفس|مش|مو|(?:هو|هي) نفس|ما (?:اقدر|قدرت) اوصف\S*)(?: |$)/.test(normalized)) return [];
  return PATTERN_DETAILS;
}

export function selectPatternDetail(
  questions: ReturnType<typeof patternDetails>,
  pending: string[],
  previous: { field: string | null; question: string }[],
) {
  if (pending.some(isScreeningField)) return null;
  return questions.find((question) => pending.includes(question.target_field) && validateNextQuestion(question, previous).ok) ?? null;
}

/** إجابة تؤكد الملخص كما هو («صحيح»، «صح»، «ايوه»...). أي نص آخر يُعامل تصحيحًا أو إضافة. */
const CONFIRMATIONS = ["صحيح", "صح", "ايوه", "ايه", "اي", "نعم", "تمام", "مضبوط", "كله صحيح", "صحيح كله"].map(normalizeArabic);
export function isConfirmation(answer: string | null | undefined): boolean {
  if (!answer) return false;
  return CONFIRMATIONS.includes(normalizeArabic(answer).replace(/ (والله|بس)$/, ""));
}

export function needsDangerDetails(turn: { field?: string | null; answer: string | null } | undefined): boolean {
  return /^danger_signs(?:_|$)/.test(normalizeFieldKey(turn?.field)) && isConfirmation(turn?.answer);
}

export interface FlowTurn { kind: string; field: string | null; answer: string | null }

/**
 * ترتيب المقابلة:
 *   الوصف الحر ← أسئلة الذكاء أو المسار الاحتياطي (لماذا الآن ثم الأسئلة الاحتياطية) ← التأكيد والختام ← الإلزامية.
 * التصحيح على الملخص يعيد الذكاء لدورة أخرى (يحدّث الحالة، وقد يسأل متابعة)، والملخص لا يُعرض مرتين.
 * «انتهيت» يتخطى كل ذلك إلى الإلزامية (القاعدة 3 تبقى: الإلزامية تُسأل دائمًا).
 */
export function wantsWhyNow(turns: FlowTurn[], finish: boolean): boolean {
  return !finish && turns.length === 1 && turns[0].kind === "free_description" && !!turns[0].answer;
}

export function aiPhaseActive(turns: FlowTurn[], finish: boolean): boolean {
  if (finish) return false;
  if (turns.some((t) => t.kind === "mandatory" || t.field === "concern")) return false;
  const recap = turns.find((t) => t.field === "recap");
  return !recap || !isConfirmation(recap.answer);
}

/** بعد انتهاء الأسئلة: الملخص (مرة واحدة، إن توفر) ثم «ما يشغل بالك»، ثم null = الإلزامية. */
export function closingStep(turns: FlowTurn[], finish: boolean, recapAvailable: boolean): "recap" | "concern" | null {
  if (finish) return null;
  const has = (f: string) => turns.some((t) => t.field === f);
  if (!has("recap") && recapAvailable && !turns.some((t) => t.kind === "mandatory")) return "recap";
  if (!has("concern") && !turns.some((t) => t.kind === "mandatory")) return "concern";
  return null;
}
