// منطق خالص لحالة المعلومات: النفي بدليل، «لا أعرف»، ما لم يُغطَّ، والملخص الذي يؤكّده المريض.
// بلا شبكة ولا Deno ولا Zod: يستورده الخادم وprompt-lab والاختبارات.
import { containsUnnegatedPhrase, NEGATION_PREFIXES, normalizeArabic } from "./arabic.ts";
import { isConfirmation, isDontKnow, needsDangerDetails } from "./interview-logic.ts";
import type { CaseState, Finding } from "./schemas.ts";
import { findBannedPhrase, isScreeningField, normalizeFieldKey } from "./validators.ts";

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const negationAnywhere = new RegExp(
  `(^| )و?(${[...NEGATION_PREFIXES, "ابدا", "ولا شي", "ولا شيء"].map((n) => escapeRe(normalizeArabic(n))).join("|")})( |$)`,
);

/** هل في الإجابة نفي صريح؟ («لا»، «ما فيش»، «ولا شي منها»، «ما عندي حرارة»...). */
export function hasNegation(answer: string | null | undefined): boolean {
  if (!answer) return false;
  const n = normalizeArabic(answer);
  return !!n && negationAnywhere.test(n);
}

const UNKNOWN_VALUE = normalizeArabic("غير معروف");

export const COURSE_EVIDENCE_CONFLICT = "course_evidence_conflict";
export const COURSE_REVIEW_FOCUS =
  "Re-read the patient's most recent answer for reported symptom course and current status. Keep improvement or recurrence distinct from resolution. Leave unclear details unconfirmed and avoid asking a question that assumes them. Return the complete JSON.";

const COURSE_CONTRAST = /(?:^| )و?(?:بس|لكن(?:ه|ها|ني)?|انما)(?= |$)/;
const COURSE_CONTINUES = /^(?:ال[^ ]+ )?و?(?:ترجع|يرجع|تتكرر|يتكرر|تجي|يجي|تاتي|ياتي|يستمر|تستمر|ما ?زالت?|لسه|باقيه?|عادها)(?: |$)/;
const COURSE_END_WORDS = ["انتهت", "انتهى", "اختفت", "اختفى", "توقفت", "توقف", "زالت", "زال"];

function assertsResolution(text: string): boolean {
  // «ما انتهت» و«ما زالت» لا يدلان على زوال العرض.
  const withoutNegatedEnd = text.replace(/(?:^| )و?ما (?:انته[تي]|اختف[تي]|توقفت?|زالت?)(?= |$)/g, " ").trim();
  return COURSE_END_WORDS.some((word) => containsUnnegatedPhrase(withoutNegatedEnd, word));
}

function isCourseFindingFrom(finding: Finding, source: string): boolean {
  const key = normalizeFieldKey(finding.key);
  return (key === "course" || key === "current_status") && finding.sources.includes(source);
}

export function hasReportedCourse(state: Pick<CaseState, "fields">, source: string): boolean {
  return state.fields.some((finding) => isCourseFindingFrom(finding, source) && finding.origin === "patient" &&
    (finding.status === "reported" || finding.status === "confirmed") && !!finding.value.trim() &&
    normalizeArabic(finding.value) !== UNKNOWN_VALUE && !isDontKnow(finding.value));
}

/** يراجع إسناد زوال العرض في تحديث الحالة إلى نص آخر إجابة، عند وجود صيغة صريحة عن عودته. */
export function hasCourseEvidenceConflict(state: Pick<CaseState, "fields">, latestAnswer: { id: string; text: string }): boolean {
  const answer = normalizeArabic(latestAnswer.text);
  const lastClause = answer.split(COURSE_CONTRAST).at(-1)?.trim() ?? "";
  // إذا جمع الجواب زوالًا وعودة فقد يكون الحديث عن عرضين أو فترتين مختلفتين.
  if (!COURSE_CONTINUES.test(lastClause) || assertsResolution(answer)) return false;

  return state.fields.some((finding) => {
    if (finding.status === "unknown" || !isCourseFindingFrom(finding, latestAnswer.id)) return false;
    const value = normalizeArabic(finding.value);
    const finalClause = value.split(COURSE_CONTRAST).at(-1)?.trim() ?? "";
    return assertsResolution(finalClause) && !COURSE_CONTINUES.test(finalClause);
  });
}

function hasScopedDenial(
  finding: Finding,
  answers: ReadonlyMap<string, string | null>,
  fieldsBySource?: ReadonlyMap<string, string | null | undefined>,
): boolean {
  const field = normalizeFieldKey(finding.key);
  return !!field && finding.sources.some((id) => {
    if (normalizeFieldKey(fieldsBySource?.get(id)) !== field) return false;
    const text = normalizeArabic(answers.get(id) ?? "");
    return /^(?:لا|كلا|ابدا|ولا شي|ولا شي منها|ولا شيء|مافيش|ما فيش|لا ما فيش)$/.test(text);
  });
}

/**
 * يفرض قواعد الحالة على ما كتبه الذكاء، دون طلب إعادة:
 * - «منفي» بلا إجابة فيها نفي صريح يُحذف: غياب الذكر ليس نفيًا، والبند يبقى «لم يُغطَّ».
 * - قيمة «غير معروف» أو مصادر كلها «لا أعرف» ← الحالة unknown.
 */
export function enforceFindings(
  state: CaseState,
  answers: Map<string, string | null>,
  fieldsBySource?: ReadonlyMap<string, string | null | undefined>,
): { state: CaseState; droppedDenials: number } {
  let droppedDenials = 0;
  const fields: Finding[] = [];
  for (const f of state.fields) {
    const texts = f.sources.map((s) => answers.get(s) ?? null);
    if (f.status === "denied" && !hasScopedDenial(f, answers, fieldsBySource)) { droppedDenials++; continue; }
    const unknown = normalizeArabic(f.value) === UNKNOWN_VALUE || (texts.length > 0 && texts.every((t) => isDontKnow(t)));
    fields.push(unknown && f.status !== "denied" ? { ...f, status: "unknown" } : f);
  }
  return { state: { ...state, fields }, droppedDenials };
}

/** المعلومات الموثقة قد تأتي في أي إجابة، بما فيها الوصف الحر. */
export function coveredInterviewFields(
  state: Pick<CaseState, "chief_complaint" | "onset" | "medications" | "allergies" | "chronic_conditions" | "fields">,
  answers: ReadonlyMap<string, string | null>,
  fieldsBySource?: ReadonlyMap<string, string | null | undefined>,
): Set<string> {
  const hasAnswer = (finding: { value: string; sources: string[] } | null | undefined) =>
    !!finding?.value.trim() && !isDontKnow(finding.value) && !!finding.sources.length &&
    finding.sources.every((id) => !!answers.get(id)?.trim()) &&
    finding.sources.some((id) => !isDontKnow(answers.get(id)));

  const covered = new Set<string>();
  for (const field of ["chief_complaint", "onset", "medications", "allergies", "chronic_conditions"] as const) {
    if (hasAnswer(state[field])) covered.add(field);
  }
  for (const finding of state.fields) {
    const field = normalizeFieldKey(finding.key);
    if (!field || isScreeningField(field) || finding.status === "unknown" || finding.origin === "system" || !hasAnswer(finding)) continue;
    if (finding.status === "denied" && !hasScopedDenial(finding, answers, fieldsBySource)) continue;
    covered.add(field);
  }
  return covered;
}

/** أسماء عربية لمفاتيح الخطة الشائعة، لعرضها للطبيب. */
const LABELS: Record<string, string> = {
  onset: "البداية", location: "المكان", character: "طبيعة العرض", severity: "الشدة", course: "التطور مع الوقت",
  timing: "التوقيت", frequency: "التكرار", duration: "المدة", triggers: "ما يزيده", relieving: "ما يخففه",
  associated: "أعراض مصاحبة", tried_treatment: "ما جرّبه", impact: "الأثر على الحياة اليومية",
  exposure: "التعرّض أو المخالطة", pregnancy: "احتمال الحمل", radiation: "الانتشار", pattern: "النمط",
  latest_episode_duration: "مدة آخر مرة ظهر فيها العرض", current_status: "وضع العرض الآن",
};

export function fieldLabel(key: string): string {
  const k = normalizeFieldKey(key);
  if (LABELS[k]) return LABELS[k];
  if (k.startsWith("danger_signs")) return "علامات الخطر الخاصة بالشكوى";
  if (k.startsWith("associated_")) return `عرض مصاحب: ${k.slice("associated_".length).replace(/_/g, " ")}`;
  return k.replace(/_/g, " ");
}

/**
 * بنود الخطة التي لم تُغطَّ: لا معلومة مسجّلة لها ولا سؤال أُجيب عنها.
 * تُعرض للطبيب «لم يُسأل» بدل أن تختفي (غياب الذكر ليس نفيًا).
 */
export function notCovered(
  state: Pick<CaseState, "plan" | "fields" | "onset" | "chief_complaint">,
  turns: { field: string | null; answer: string | null }[],
): string[] {
  const have = new Set(state.fields.map((f) => normalizeFieldKey(f.key)).filter((key) => !isScreeningField(key)));
  if (state.onset) have.add("onset");
  if (state.chief_complaint) have.add("chief_complaint");
  for (const [index, turn] of turns.entries()) {
    if (!turn.answer?.trim() || !turn.field) continue;
    if (isScreeningField(turn.field) && isDontKnow(turn.answer)) continue;
    if (needsDangerDetails(turn)) {
      const detail = turns[index + 1];
      if (detail?.field !== "danger_details" || !detail.answer?.trim() || isDontKnow(detail.answer) || isConfirmation(detail.answer)) continue;
    }
    have.add(normalizeFieldKey(turn.field));
  }
  return state.plan.filter((p) => !have.has(normalizeFieldKey(p))).map(fieldLabel);
}

export const RECAP_HEADER = "هل فهمناك صح؟";
const MAX_RECAP_LINES = 6;
const MAX_LINE_CHARS = 90;

/**
 * سطور «فهمنا منك» من case_state بقالب ثابت (لا نص حر من الذكاء).
 * يُستبعد «لا أعرف»، وأي سطر فيه عبارة ممنوعة. يرجع null إن لم يكن فيه ما يستحق العرض.
 */
export function buildRecapLines(state: CaseState): string[] | null {
  const clip = (s: string) => (s.length > MAX_LINE_CHARS ? `${s.slice(0, MAX_LINE_CHARS - 1)}…` : s);
  const lines: string[] = [];
  if (state.chief_complaint?.value) lines.push(clip(state.chief_complaint.value));
  if (state.onset?.value) lines.push(clip(`البداية: ${state.onset.value}`));
  for (const f of state.fields) {
    if (f.status === "unknown" || !f.value.trim()) continue;
    lines.push(clip(`${f.label}: ${f.value}`));
  }
  const safe = lines.filter((l) => !findBannedPhrase(l)).slice(0, MAX_RECAP_LINES);
  return safe.length >= 2 ? safe : null;
}

/** نص سؤال الملخص كما يُحفظ في turns.question_text: العنوان ثم سطر لكل معلومة. */
export function recapQuestionText(lines: string[]): string {
  return [RECAP_HEADER, ...lines].join("\n");
}
