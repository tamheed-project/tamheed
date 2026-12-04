// Exercise the production interview handler with a synthetic conversation and mocked services.
import assert from "node:assert/strict";

Deno.env.set("SUPABASE_URL", "https://db.fixture.invalid");
Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "fixture");
Deno.env.set("GROQ_API_KEY", "fixture");
Deno.env.set("AI_TEXT_MODELS", "fixture-model");
Deno.env.set("MAX_TURNS_GUARD", "50");

const originalPlan = ["location", "onset", "severity", "character", "impact"];
const turns = [
  ["chief_complaint", "ما الذي تشكو منه؟", "ركبتي توجعني"],
  ["location", "وين تحس بالوجع؟", "من قدام الركبة"],
  ["onset", "متى بدأ الوجع؟", "من أمس"],
  ["severity", "قديش كان الوجع؟", "متوسط"],
  ["character", "كيف توصف الوجع؟", "كأنه شد"],
  ["impact", "إيش أثر الوجع على مشيك؟", null],
].map(([field, question_text, answer_text], i) => ({
  id: i + 1, seq: i + 1, field, question_text, answer_text, options: [],
  kind: i === 0 ? "free_description" : "generated",
}));
const generated = [
  { text: "إيش يزيد وجع الركبة لما تتحرك؟", target_field: "triggers", options: [] },
  { text: "إيش يخفف وجع الركبة بعد طلوع الدرج؟", target_field: "relieving", options: [] },
];
const receivedPrompts = [];
let state = { plan: originalPlan };
let handler;
Deno.serve = (callback) => { handler = callback; };
const empty = () => new Response(null, { status: 204 });

globalThis.fetch = async (input, init) => {
  const request = new Request(input, init);
  const url = new URL(request.url);
  if (url.host === "api.groq.com") {
    const { messages } = await request.json();
    const next_question = generated[receivedPrompts.length];
    receivedPrompts.push(messages);
    return Response.json({ choices: [{ message: { content: JSON.stringify({
      case_state: { plan: [...state.plan, next_question.target_field] },
      completeness: 50, stop: false, stop_reason: "none", next_question,
    }) } }] });
  }

  assert.equal(url.host, "db.fixture.invalid");
  const resource = url.pathname.split("/").at(-1);
  const method = request.method;
  if (resource === "appointments" && method === "GET") return Response.json([{
    id: "fixture", clinic_id: "fixture-clinic", birth_year: 1990, sex: null,
    link_expires_at: "2099-01-01", failed_attempts: 0, verified_at: "2026-01-01", status: "in_progress",
  }]);
  if (resource === "turns" && method === "GET") return Response.json(turns);
  if (resource === "turns" && method === "PATCH") {
    Object.assign(turns.find((turn) => turn.answer_text === null), await request.json());
    return empty();
  }
  if (resource === "turns" && method === "POST") {
    const row = { ...(await request.json()), id: turns.length + 1, answer_text: null };
    turns.push(row);
    return Response.json(row, { status: 201 });
  }
  if (resource === "case_states" && method === "GET") return Response.json([{ state }]);
  if (resource === "case_states" && method === "POST") {
    state = (await request.json()).state;
    return empty();
  }
  if (resource === "mandatory_questions" || resource === "red_flag_rules") return Response.json([]);
  if (resource === "clinics") return Response.json({ ai_notes: null });
  if (resource === "ai_usage") return empty();
  throw new Error(`Unexpected fixture request: ${method} ${resource}`);
};

await import("../../supabase/functions/interview-turn/index.ts");
for (const [index, answer] of ["صرت أمشي ببطء", "يزيد مع طلوع الدرج"].entries()) {
  const response = await handler(new Request("https://fixture.invalid/interview-turn", {
    method: "POST",
    body: JSON.stringify({ token: "a".repeat(48), answer, input_mode: "text" }),
  }));
  const result = await response.json();
  assert.equal(response.status, 200, JSON.stringify(result));
  assert.equal(result.status, "in_progress");
  assert.equal(result.question.seq, 7 + index);
  assert.equal(result.question.text, generated[index].text);
  assert.equal(turns.at(-2).answer_text, answer);
}
assert.equal(receivedPrompts.length, 2);
for (const [system, user] of receivedPrompts) {
  assert.ok(!/At most 5 items|3-6 questions/.test(system.content), "the model still receives a numeric stopping cue");
  assert.ok(!/none \(stop now\)|Questions asked so far/.test(user.content), "exhausting the old plan still triggers a stopping cue");
  assert.match(user.content, /none in the previous plan/);
}
console.log("Interview continued with grounded questions 7 and 8 after the original plan was exhausted.");
