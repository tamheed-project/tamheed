import { callJson } from "./ai/router.ts";
import { serviceClient } from "./db.ts";
import { ageFrom, loadTurns, type TurnRow } from "./patient.ts";
import { buildSummaryMessages } from "./prompts/summary.ts";
import { type CaseState, emptyCaseState, Summary } from "./schemas.ts";
import { collectSources, invalidSources } from "./validators.ts";
import { redFlagSources } from "./redflag-sources.ts";
import { hasNegation, notCovered } from "./findings.ts";
import { words } from "./arabic.ts";
import { CONCERN_OPTIONS, isConfirmation, isDontKnow } from "./interview-logic.ts";

const tid = (t: TurnRow) => `t${t.seq}`;

/** ملخص من قالب بلا ذكاء: كل إجابة سطر بمصدرها. */
export function templateSummary(turns: TurnRow[], redFlags: { text: string; sources: string[] }[]): Summary {
  const answered = turns.filter((t) => t.answer_text);
  const byField = (f: string): Summary["medications"] => {
    const turn = answered.findLast((item) => item.field === f && item.answer_text?.trim());
    const text = turn?.answer_text;
    if (!turn || !text) return null;
    const line = { text, sources: [tid(turn)] };
    return isDontKnow(text) ? { ...line, status: "unknown" } : line;
  };
  const first = answered[0];
  // «لا، هذا كل شي» أو «لا» القصيرة ليست همًّا للمريض.
  const nothingMore = (a: string) => CONCERN_OPTIONS.includes(a.trim()) || (hasNegation(a) && words(a).length <= 4);
  const concern = answered.find((t) => t.field === "concern" && !nothingMore(t.answer_text!));
  const recap = answered.find((t) => t.field === "recap" && !isConfirmation(t.answer_text));
  return {
    chief_complaint: first ? { text: first.answer_text!, sources: [tid(first)] } : { text: "لم يصف المريض الشكوى", sources: ["t1"] },
    history: answered.slice(1)
      .filter((t) => !["medications", "allergies", "chronic_conditions", "recap", "concern"].includes(t.field ?? ""))
      .map((t) => ({ text: `${t.question_text} ← ${t.answer_text}`, sources: [tid(t)] }))
      .concat(recap ? [{ text: `تصحيح أو إضافة من المريض بعد قراءة الملخص: ${recap.answer_text}`, sources: [tid(recap)] }] : []),
    medications: byField("medications"),
    allergies: byField("allergies"),
    chronic_conditions: byField("chronic_conditions"),
    red_flags: redFlags,
    unclear: [],
    patient_concern: concern ? { text: concern.answer_text!, sources: [tid(concern)] } : null,
  };
}

/** يحتفظ بإجابات الحقول الإلزامية ومصادرها إذا تركها نموذج الملخص فارغة. */
export function preserveAnsweredMandatoryFields(summary: Summary, template: Summary): Summary {
  return {
    ...summary,
    medications: summary.medications ?? template.medications,
    allergies: summary.allergies ?? template.allergies,
    chronic_conditions: summary.chronic_conditions ?? template.chronic_conditions,
  };
}

export async function generateSummary(appointmentId: string): Promise<void> {
  const db = serviceClient();
  const { data: appt } = await db.from("appointments").select("clinic_id, birth_year, sex").eq("id", appointmentId).single();
  if (!appt) return;
  const turns = await loadTurns(appointmentId);
  const { data: cs } = await db.from("case_states").select("state").eq("appointment_id", appointmentId).maybeSingle();
  const { data: events, error: eventsError } = await db.from("red_flag_events").select("detail, source, turn_seqs").eq("appointment_id", appointmentId).order("id");
  if (eventsError) throw new Error("red_flag_events_unavailable");
  const redFlags = redFlagSources(events ?? [], turns);
  const valid = new Set(turns.filter((t) => t.answer_text).map(tid));

  const ai = await callJson({
    clinicId: appt.clinic_id,
    purpose: "summary",
    schema: Summary,
    messages: buildSummaryMessages({
      age: ageFrom(appt.birth_year), sex: appt.sex, caseState: (cs?.state ?? {}) as CaseState,
      turns: turns.map((t) => ({ id: tid(t), question: t.question_text, answer: t.answer_text, field: t.field })),
    }),
    check: (s) => {
      const bad = invalidSources(collectSources(s), valid);
      return bad.length ? "unknown summary sources" : null;
    },
  });

  const template = templateSummary(turns, redFlags);
  const base = ai ? preserveAnsweredMandatoryFields(ai.value, template) : template;
  // ما في الخطة ولم يُغطَّ: يحسبه الخادم، فيرى الطبيب «لم يُسأل» بدل أن يظن غياب الذكر نفيًا.
  const state = { ...emptyCaseState(), ...((cs?.state ?? {}) as Partial<CaseState>) };
  const content = { ...base, red_flags: redFlags, not_covered: notCovered(state, turns.map((t) => ({ field: t.field, answer: t.answer_text }))) };
  await db.from("summaries").upsert({
    appointment_id: appointmentId,
    content,
    model: ai?.model ?? "template",
    status: "draft",
    updated_at: new Date().toISOString(),
  });
}
