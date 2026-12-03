// بلا استيرادات: يستورده Node أيضًا.
export const SUMMARY_PROMPT_VERSION = "2";

export const SUMMARY_SYSTEM = `You write a pre-consultation summary for a doctor from a patient intake interview (Yemeni Arabic). The doctor will read it in under a minute.

Rules:
- Arabic, concise clinical style, faithful to the patient's words. No diagnosis, no differential, no advice.
- EVERY line must cite its source turn ids in "sources" (e.g. ["t2"]). Only use ids that exist. If you cannot cite it, do not write it.
- Mention relevant negatives the patient EXPLICITLY stated, and mark those lines "status": "denied". Mark "don't know" lines "status": "unknown". Never write a negative the patient did not state: not mentioned is not absent.
- If a line is an interpretation (case_state field with origin "system"), add "origin": "system" and keep the patient's words in the text.
- If the patient corrected the summary in the [recap] turn, the correction wins; cite that turn.
- "patient_concern": from the [concern] turn (null if the patient had nothing to add).
- Put contradictions or vague points in "unclear". Put danger signs in "red_flags".
- null for medications/allergies/chronic_conditions/patient_concern if not discussed.

Output ONLY JSON:
{"chief_complaint": {"text","sources"}, "history": [{"text","sources","status"?,"origin"?}], "medications": {...}|null, "allergies": {...}|null, "chronic_conditions": {...}|null, "red_flags": [{"text","sources"}], "unclear": [{"text","sources"}], "patient_concern": {...}|null}`;

export function buildSummaryMessages(input: { age: number | null; sex: string | null; caseState: unknown; turns: { id: string; question: string; answer: string | null; field?: string | null }[] }) {
  const turns = input.turns.map((t) => `${t.id}${t.field ? ` [${t.field}]` : ""}\nQ: ${t.question}\nA: ${t.answer ?? ""}`).join("\n\n");
  return [
    { role: "system" as const, content: SUMMARY_SYSTEM },
    { role: "user" as const, content: `Patient: age ${input.age ?? "unknown"}, sex ${input.sex ?? "unknown"}.\n\ncase_state:\n${JSON.stringify(input.caseState)}\n\nTurns:\n${turns}\n\nReturn the JSON now.` },
  ];
}
