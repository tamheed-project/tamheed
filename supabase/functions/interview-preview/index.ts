import { callJson } from "../_shared/ai/router.ts";
import { userClient } from "../_shared/db.ts";
import { DEFAULT_RED_FLAG_RULES } from "../_shared/default-redflags.ts";
import { coveredInterviewFields } from "../_shared/findings.ts";
import { fail, json, serve } from "../_shared/http.ts";
import { checkPlan, mergePlan } from "../_shared/interview-logic.ts";
import { INTERVIEW_PROMPT_VERSION } from "../_shared/prompts/interview-turn.ts";
import { evaluateRedFlags } from "../_shared/redflags.ts";
import { TurnResult } from "../_shared/schemas.ts";
import { collectSources, invalidSources, nextQuestionFeedback } from "../_shared/validators.ts";
import { preparePreviewCase, previewReservedFields } from "./cases.ts";

const rules = DEFAULT_RED_FLAG_RULES.map((rule, index) => ({
  ...rule, id: String(index), enabled: true, tags_all: [],
}));

serve(async (req) => {
  if (req.method !== "POST") return fail(405, "method");
  const auth = req.headers.get("Authorization");
  if (!auth) return fail(401, "unauthorized");
  const client = userClient(auth);
  const { data: { user } } = await client.auth.getUser();
  if (!user) return fail(401, "unauthorized");
  const { data: staff, error } = await client.from("staff").select("clinic_id, role").eq("user_id", user.id).maybeSingle();
  if (error) return fail(500, "role_lookup");
  if (staff?.role !== "doctor") return fail(403, "forbidden");

  const fixture = preparePreviewCase(await req.json().catch(() => null));
  if (!fixture) return fail(400, "invalid_preview_case");
  const response = {
    description: fixture.description,
    references: fixture.references,
    version: INTERVIEW_PROMPT_VERSION,
  };
  if (evaluateRedFlags(rules, [fixture.description]).length) return json({ ...response, outcome: "safety_stop" });

  const previous = fixture.turns.map((turn) => ({ question: turn.question, field: turn.field }));
  const asked = fixture.turns.map((turn) => turn.field);
  const answers = new Map([["t1", fixture.description]]);
  const sourceFields = new Map([["t1", "chief_complaint"]]);
  const result = await callJson({
    clinicId: staff.clinic_id,
    purpose: "interview_preview",
    messages: fixture.messages,
    schema: TurnResult,
    check: (turn) => {
      if (turn.ai_red_flag) return null;
      if (invalidSources(collectSources(turn.case_state), new Set(answers.keys())).length) return "only source t1 exists";
      if (!turn.stop && !turn.next_question) return "stop=false requires next_question";
      if (turn.next_question) {
        const feedback = nextQuestionFeedback(turn.next_question, previous, previewReservedFields);
        if (feedback) return feedback;
      }
      const plan = mergePlan([], turn.case_state.plan, previewReservedFields);
      return checkPlan(turn, plan, asked, coveredInterviewFields(turn.case_state, answers, sourceFields));
    },
  });
  if (!result) return fail(503, "model_unavailable");
  if (result.value.ai_red_flag) return json({ ...response, outcome: "safety_stop" });
  return json({
    ...response,
    model: result.model,
    outcome: result.value.stop ? "complete" : "question",
    question: result.value.stop ? null : result.value.next_question?.text,
  });
}, ["https://deploy-preview-8--tamheed-a63t.netlify.app"]);
