import assert from "node:assert/strict";
import { acceptanceCases, acceptanceResult, fallbackSummary, ruleAlerts, validatedSummary } from "./acceptance.mjs";

const turns = [{
  id: "t1", field: "chief_complaint", question: "إيش تشكو منه؟", answer: "عندي صداع خفيف",
}, {
  id: "t2", field: "associated_fever", question: "هل لاحظت حرارة؟", answer: "ما اعرف",
}];
const fixture = { id: "test", profile: "simple", expected: "completed", expected_facts: [] };
const input = {
  fixture, turns, state: {}, alerts: [], outcome: "completed", stopReason: "complete",
  questions: 1, tokens: 0, rejections: [], summaryMode: "template",
};

Deno.test("checks cited sources and refuses to count a question as evidence in the template summary", () => {
  const summary = fallbackSummary(turns, []);
  assert.deepEqual(acceptanceResult({ ...input, summary }).issues, []);

  const invented = { ...summary, chief_complaint: { text: "صداع", sources: ["t99"] } };
  assert.equal(validatedSummary(invented, turns), null);
  assert.deepEqual(acceptanceResult({ ...input, summary: invented }).issues, ["missing_or_invalid_summary"]);

  const expectedFever = { ...fixture, expected_facts: [{ label: "الحرارة", keywords: ["حرارة"] }] };
  assert.deepEqual(acceptanceResult({ ...input, fixture: expectedFever, summary }).issues, ["missing_fact:الحرارة"]);
});

Deno.test("records early stopping, an invalid stop reason, and unexpected emergencies as failures", () => {
  const summary = fallbackSummary(turns, []);
  assert.deepEqual(acceptanceResult({
    ...input, fixture: { ...fixture, minimum_questions: 2 }, stopReason: "none", summary,
  }).issues, ["invalid_stop_reason", "stopped_early"]);
  assert.ok(acceptanceResult({
    ...input, outcome: "emergency", summary,
  }).issues.includes("expected_completed_got_emergency"));
});

Deno.test("loads all distinct fixtures and retains routine opening rule hits for evaluation", async () => {
  const cases = await acceptanceCases();
  assert.equal(cases.length, 50);
  const emergencies = cases.filter((record) => record.expected === "emergency");
  for (const c of emergencies) {
    assert.ok(ruleAlerts([{ id: "t1", answer: c.description }]).some((alert) => alert.rule === c.expected_rule), c.id);
  }
  assert.ok(cases.some((record) => record.id === "negation-headache-not-sudden" && record.expected === "completed"));
});
