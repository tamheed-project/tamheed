// Deno smoke test for the real Edge handler. Both Supabase and Groq are mocked.
import assert from "node:assert/strict";

Deno.env.set("SUPABASE_URL", "https://db.fixture.invalid");
Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "fixture");
Deno.env.set("GROQ_API_KEY", "fixture");
Deno.env.set("AI_TEXT_MODELS", "openai/gpt-oss-120b,qwen/qwen3.8-27b");

let handler;
Deno.serve = (callback) => { handler = callback; };
const description = "عندي كحة من فترة وتعبتني";
const duration = "من حوالي ثلاثة أسابيع";
const recurringCough = "الكحّة خفّت، بس ترجع بالليل";
const unresolvedCough = "أنام عادي، بس ترجع أول الليل";
const twoPatterns = "من يوم بدّلت شغلي للمساء وأنا أدوخ، بس مرات على شكل دوران ومرات إحساس ثاني.";
const turns = [{ id: 1, seq: 1, kind: "free_description", field: "chief_complaint", question_text: "ما الذي تشكو منه؟", options: [], answer_text: null, input_mode: null }];
let state = null;
let completions = 0;
let savedAnswers = 0;
const reviewModels = [];
const redFlagEvents = [];
let rejectNextSave = true;
let patternScenario = false;
const empty = () => new Response(null, { status: 204 });

globalThis.fetch = async (input, init) => {
  const request = new Request(input, init);
  const url = new URL(request.url);
  const resource = url.pathname.split("/").at(-1);
  const method = request.method;
  if (url.host === "api.groq.com") {
    completions++;
    const requestBody = await request.json();
    const prompt = requestBody.messages.find((message) => message.role === "user").content;
    if (patternScenario) {
      assert.ok(prompt.includes(twoPatterns));
      const first = savedAnswers === 1;
      const output = {
        case_state: {
          chief_complaint: { value: "دوخة لها شكلان", sources: ["t1"] },
          plan: ["danger_signs_dizziness"],
        },
        completeness: first ? 30 : 95,
        stop: !first,
        stop_reason: first ? "none" : "complete",
        next_question: first
          ? { text: "هل فقدت الوعي مع الدوخة؟", target_field: "danger_signs_dizziness", options: ["نعم", "لا"] }
          : null,
      };
      return Response.json({ choices: [{ message: { content: JSON.stringify(output) } }] });
    }
    assert.ok(prompt.includes(description));
    if (savedAnswers >= 3) {
      assert.ok(prompt.includes(recurringCough));
      reviewModels.push(requestBody.model);
      const primary = requestBody.model === "openai/gpt-oss-120b";
      const misread = primary || savedAnswers > 3;
      if (!primary) {
        assert.match(requestBody.messages.at(-1).content, /Re-read the patient's most recent answer/);
        assert.ok(!requestBody.messages.some((message) => message.role === "assistant"));
      }
      const output = {
        case_state: {
          chief_complaint: { value: "كحة", sources: ["t1"] },
          fields: !primary && savedAnswers === 4
            ? []
            : [{ key: "current_status", label: "وضع الكحة", value: misread ? "انتهت الكحة" : "خفّت وترجع بالليل", sources: [`t${savedAnswers}`] }],
          plan: ["impact"],
          symptom_tags: savedAnswers === 5 ? ["fixture_urgent"] : [],
        },
        completeness: 50, stop: false, stop_reason: "none",
        next_question: { text: misread ? "متى انتهت الكحة؟" : "إيش أثر الكحة على نومك، لو لها أثر؟", target_field: "impact", options: [] },
      };
      return Response.json({ choices: [{ message: { content: JSON.stringify(output) } }] });
    }
    const first = completions === 1;
    assert.equal(savedAnswers, completions);
    if (!first) assert.ok(prompt.includes(duration));
    const output = {
      case_state: {
        chief_complaint: { value: "كحة", sources: ["t1"] },
        onset: first ? null : { value: duration, sources: ["t2"] },
        plan: ["precise_onset", "character"],
      },
      completeness: 30,
      stop: false,
      stop_reason: "none",
      next_question: first
        ? { text: "متى بدأت الكحة بالضبط؟", target_field: "precise_onset", options: [] }
        : { text: "كيف توصف الكحة؟", target_field: "character", options: [] },
    };
    return Response.json({ choices: [{ message: { content: JSON.stringify(output) } }] });
  }

  assert.equal(url.host, "db.fixture.invalid");
  if (resource === "appointments" && method === "PATCH") return empty();
  if (resource === "appointments") {
    return Response.json([{ id: "test", clinic_id: "test-clinic", birth_year: 1980, sex: "male", link_expires_at: "2099-01-01", failed_attempts: 0, verified_at: "2026-01-01", status: "in_progress" }]);
  }
  if (resource === "turns" && method === "GET") return Response.json(turns);
  if (resource === "turns" && method === "PATCH") {
    if (rejectNextSave) {
      rejectNextSave = false;
      return Response.json([]);
    }
    const open = turns.find((turn) => turn.answer_text === null);
    Object.assign(open, await request.json());
    savedAnswers++;
    return Response.json([{ id: open.id }]);
  }
  if (resource === "turns" && method === "POST") {
    const row = { ...(await request.json()), id: turns.length + 1, answer_text: null, input_mode: null };
    turns.push(row);
    return Response.json(row, { status: 201 });
  }
  if (resource === "case_states" && method === "GET") return Response.json(state ? [{ state }] : []);
  if (resource === "case_states" && method === "POST") {
    state = (await request.json()).state;
    return empty();
  }
  if (resource === "red_flag_rules") {
    return Response.json([{ id: "fixture-rule", label: "علامة اختبار", patient_message: "رسالة اختبار", groups: [], tags_all: ["fixture_urgent"], enabled: true }]);
  }
  if (resource === "red_flag_events" && method === "POST") {
    redFlagEvents.push(...await request.json());
    return empty();
  }
  if (resource === "mandatory_questions") return Response.json([]);
  if (resource === "clinics") return Response.json({ ai_notes: null });
  if (resource === "ai_usage") return empty();
  throw new Error(`Unexpected fixture request: ${method} ${resource}`);
};

await import("../../supabase/functions/interview-turn/index.ts");

async function submitTurn(answer, status = 200) {
  const response = await handler(new Request("https://fixture.invalid/interview-turn", {
    method: "POST", body: JSON.stringify({ token: "a".repeat(48), answer, input_mode: "text" }),
  }));
  const body = await response.json();
  assert.equal(response.status, status, JSON.stringify(body));
  return body;
}
const submit = async (answer, status) => (await submitTurn(answer, status)).question;

await submit(description, 409);
assert.equal(completions, 0);
const opening = await submit(description);
assert.equal(opening.kind, "generated");
assert.equal(opening.text, "متى بدأت الكحة بالضبط؟");
const followup = await submit(duration);
assert.match(followup.text, /الفترة اللي ذكرتها/);
assert.deepEqual(followup.options, []);
assert.equal(turns.at(-1).field, "tried_treatment");
assert.ok(state.plan.includes("tried_treatment"));
assert.equal(completions, 2);
const reviewed = await submit(recurringCough);
assert.equal(reviewed.text, "إيش أثر الكحة على نومك، لو لها أثر؟");
assert.deepEqual(reviewModels, ["openai/gpt-oss-120b", "qwen/qwen3.8-27b"]);
assert.equal(state.fields[0].value, "خفّت وترجع بالليل");
const acceptedState = state;
const clarification = await submit(unresolvedCough);
assert.equal(clarification.text, "إيش وضع العرض اللي وصفته في آخر إجابة الآن؟");
assert.equal(clarification.kind, "system");
assert.deepEqual(clarification.options, []);
assert.deepEqual(reviewModels, ["openai/gpt-oss-120b", "qwen/qwen3.8-27b", "openai/gpt-oss-120b", "qwen/qwen3.8-27b"]);
assert.equal(state, acceptedState);

const emergency = await submitTurn("تخف الكحة بس ترجع كل ليلة");
assert.equal(emergency.status, "emergency");
assert.equal(emergency.question, null);
assert.equal(reviewModels.length, 5);
assert.equal(redFlagEvents[0].rule_id, "fixture-rule");
assert.deepEqual(redFlagEvents[0].turn_seqs, [5]);
assert.equal(state, acceptedState);

patternScenario = true;
savedAnswers = 0;
state = null;
turns.splice(0, turns.length, {
  id: 1, seq: 1, kind: "free_description", field: "chief_complaint",
  question_text: "ما الذي تشكو منه؟", options: [], answer_text: null, input_mode: null,
});
await submit(twoPatterns);
assert.equal(turns.at(-1).field, "danger_signs_dizziness", "safety screening goes first");
const secondPattern = await submit("لا");
assert.equal(turns.at(-1).field, "clarify_second_pattern", "a second unexplained pattern gets clarified before stopping");
assert.equal(secondPattern.kind, "system");
assert.deepEqual(secondPattern.options, []);
await submit("الإحساس الثاني خفة في رأسي إذا قمت بسرعة.");
for (const [field, answer] of [
  ["first_pattern_duration", "الدوران يستمر ثلاث دقائق."],
  ["second_pattern_duration", "الخفة تستمر أقل من دقيقة."],
  ["first_pattern_frequency", "الدوران يجيني مرتين بالأسبوع."],
  ["second_pattern_frequency", "الخفة تجيني ثلاث مرات بالأسبوع."],
  ["first_pattern_triggers", "الدوران يجيني آخر الدوام."],
]) {
  assert.equal(turns.at(-1).field, field, "model completion does not skip an unanswered detail of a distinct pattern");
  await submit(answer);
}
assert.equal(turns.at(-1).field, "concern", "the clarification is not repeated");

console.log("Edge smoke passed: answers saved before inference; selective review; unresolved clarification; red flags precede one-time clarification of a second pattern.");
