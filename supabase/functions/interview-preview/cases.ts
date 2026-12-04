import { z } from "npm:zod@3";
import { FIRST_QUESTION } from "../_shared/patient.ts";
import { buildInterviewMessages } from "../_shared/prompts/interview-turn.ts";
import { emptyCaseState } from "../_shared/schemas.ts";
import { SYSTEM_FIELDS } from "../_shared/interview-logic.ts";
import { intakeReferenceLines } from "../_shared/intake-references.ts";

const PreviewRequest = z.object({ case_id: z.enum(["headache", "dizziness"]) }).strict();
const descriptions = {
  headache: "راسي يوجعني فوق العينين من الصبح، بدأ خفيف وأنا أقرأ.",
  dizziness: "من يوم بدلت شغلي للمساء وأنا أدوخ، وأحيانًا ألفت براسي وأحس الدنيا تدور.",
};

export const previewReservedFields = ["medications", "allergies", "chronic_conditions", "substances", ...SYSTEM_FIELDS];

export function preparePreviewCase(raw: unknown) {
  const parsed = PreviewRequest.safeParse(raw);
  if (!parsed.success) return null;
  const description = descriptions[parsed.data.case_id];
  const turns = [{ id: "t1", question: FIRST_QUESTION, answer: description, field: "chief_complaint" }];
  return {
    description,
    turns,
    references: intakeReferenceLines(turns, [], previewReservedFields),
    messages: buildInterviewMessages({
      age: 35, sex: null, caseState: emptyCaseState(), turns, mandatoryFields: previewReservedFields,
    }),
  };
}
