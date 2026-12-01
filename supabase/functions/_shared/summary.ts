import { callJson } from "./ai/router.ts";
import { serviceClient } from "./db.ts";
import { ageFrom, loadTurns, type TurnRow } from "./patient.ts";
import { buildSummaryMessages } from "./prompts/summary.ts";
import { type CaseState, Summary } from "./schemas.ts";
import { collectSources, invalidSources } from "./validators.ts";
import { redFlagSources } from "./redflag-sources.ts";

const tid = (t: TurnRow) => `t${t.seq}`;

/** ملخص من قالب بلا ذكاء: كل إجابة سطر بمصدرها. */
export function templateSummary(turns: TurnRow[], redFlags: { text: string; sources: string[] }[]): Summary {
  const answered = turns.filter((t) => t.answer_text);
  const byField = (f: string) => {
    const t = answered.find((x) => x.field === f);
    return t ? { text: t.answer_text!, sources: [tid(t)] } : null;
  };
  const first = answered[0];
  return {
    chief_complaint: first ? { text: first.answer_text!, sources: [tid(first)] } : { text: "لم يصف المريض الشكوى", sources: ["t1"] },
    history: answered.slice(1)
      .filter((t) => !["medications", "allergies", "chronic_conditions"].includes(t.field ?? ""))
      .map((t) => ({ text: `${t.question_text} ← ${t.answer_text}`, sources: [tid(t)] })),
    medications: byField("medications"),
    allergies: byField("allergies"),
    chronic_conditions: byField("chronic_conditions"),
    red_flags: redFlags,
    unclear: [],
    patient_concern: byField("concern"),
  };
}

export async function generateSummary(appointmentId: string): Promise<void> {
  const db = serviceClient();
  const { data: appt } = await db.from("appointments").select("clinic_id, birth_year, sex").eq("id", appointmentId).single();
  if (!appt) return;
  const turns = await loadTurns(appointmentId);
  const { data: cs } = await db.from("case_states").select("state").eq("appointment_id", appointmentId).maybeSingle();
  const { data: events } = await db.from("red_flag_events").select("detail, source, turn_seqs").eq("appointment_id", appointmentId).order("id");
  const valid = new Set(turns.filter((t) => t.answer_text).map(tid));

  const ai = await callJson({
    clinicId: appt.clinic_id,
    purpose: "summary",
    schema: Summary,
    messages: buildSummaryMessages({
      age: ageFrom(appt.birth_year), sex: appt.sex, caseState: (cs?.state ?? {}) as CaseState,
      turns: turns.map((t) => ({ id: tid(t), question: t.question_text, answer: t.answer_text })),
    }),
    check: (s) => {
      const bad = invalidSources(collectSources(s), valid);
      return bad.length ? `unknown sources: ${bad.join(",")}` : null;
    },
  });

  const content = ai?.value ?? templateSummary(turns, redFlagSources(events ?? [], turns));
  await db.from("summaries").upsert({
    appointment_id: appointmentId,
    content,
    model: ai?.model ?? "template",
    status: "draft",
    updated_at: new Date().toISOString(),
  });
}
