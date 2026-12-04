import assert from "node:assert/strict";
import { test } from "node:test";
import * as interview from "../supabase/functions/_shared/interview-logic.ts";
import * as findings from "../supabase/functions/_shared/findings.ts";
import * as validators from "../supabase/functions/_shared/validators.ts";
import { buildInterviewMessages } from "../supabase/functions/_shared/prompts/interview-turn.ts";

test("rejects follow-ups about facts volunteered while answering a different question", () => {
  const plan = ["location", "duration", "impact"];
  const asked = ["chief_complaint", "severity"];
  const covered = new Set(["location", "duration"]);

  assert.match(interview.checkPlan({ stop: false, next_question: { target_field: "duration" } }, plan, asked, covered), /already answered/);
  assert.equal(interview.checkPlan({ stop: false, next_question: { target_field: "impact" } }, plan, asked, covered), null);
});

test("a model stop cannot close the interview while its safety screening is pending", () => {
  const stop = { stop: true, next_question: null };
  const plan = ["danger_signs_headache", "duration"];
  assert.match(interview.checkPlan(stop, plan, ["chief_complaint"]), /safety screening/);
  assert.equal(interview.checkPlan(stop, plan, ["chief_complaint", "danger_signs_headache"]), null);
});

test("an opaque affirmative to a danger screen requires explicit details before AI or fallback", () => {
  assert.equal(interview.needsDangerDetails({ field: "danger_signs_headache", answer: "نعم" }), true);
  assert.equal(interview.needsDangerDetails({ field: "danger_signs_headache", answer: "ما أعرف" }), false);
  assert.equal(interview.needsDangerDetails({ field: "pregnancy", answer: "نعم" }), false);
  assert.equal(interview.needsDangerDetails({ field: "danger_details", answer: "نعم" }), false);
});

test("gives the model the latest answer and distinguishes already documented facts from remaining gaps", () => {
  const [, user] = buildInterviewMessages({
    age: 29,
    sex: null,
    caseState: {},
    turns: [
      { id: "t1", question: "ما الذي تشكو منه؟", answer: "ركبتي اليمين توجعني من أسبوع", field: "chief_complaint" },
      { id: "t2", question: "متى يزيد الوجع؟", answer: "لما أطلع الدرج، وأمس خليت مشواري", field: "triggers" },
    ],
    mandatoryFields: [],
    signals: { questionsAsked: 1, trailingDontKnow: 0, plan: ["onset", "course"], remaining: ["course"], covered: ["onset", "impact"] },
  });

  assert.match(user.content, /Already documented[^\n]*onset, impact/);
  assert.match(user.content, /Remaining plan items: course/);
  assert.match(user.content, /Latest answered turn: t2 \[triggers\]/);
  assert.match(user.content, /أمس خليت مشواري/);
});

test("retrieves only relevant reference gaps and updates them from later patient answers", () => {
  const input = {
    age: 29, sex: null, caseState: {}, mandatoryFields: [],
    turns: [{ id: "t1", question: "ما شكواك؟", field: "chief_complaint", answer: "راسي يوجعني، ما عندي دوخة" }],
    signals: { questionsAsked: 0, trailingDontKnow: 0, plan: [], remaining: [], covered: ["severity", "duration"] },
  };
  const referenceLines = (value) => buildInterviewMessages(value)[1].content.split("\n").filter((line) => line.startsWith("- NICE "));
  assert.deepEqual(referenceLines(input).map((line) => line.match(/NICE (\w+)/)[1]), ["CG150"]);
  assert.match(referenceLines(input)[0], /t1.*frequency/);
  assert.doesNotMatch(referenceLines(input)[0], /severity|duration/);
  input.turns.push({ id: "t2", question: "إيش لاحظت بعده؟", field: "associated_symptoms", answer: "والآن أدوخ لما ألتفت" });
  assert.match(referenceLines(input)[0], /NG127.*t2.*triggers/);
  input.turns.push({ id: "t3", question: "وضح لي أكثر", field: "clarification", answer: "أقصد ما عندي دوار" });
  assert.deepEqual(referenceLines(input).map((line) => line.match(/NICE (\w+)/)[1]), ["CG150"]);
  assert.deepEqual(referenceLines({ ...input, turns: [{ ...input.turns[0], answer: "أمي تشكي من صداع" }] }), []);
  assert.deepEqual(referenceLines({ ...input, turns: [{ ...input.turns[0], answer: "ركبتي توجعني" }] }), []);
});

test("only sourced patient-described facts remove an unasked detail from the plan", () => {
  const answers = new Map([
    ["t1", "ركبتي اليمين توجعني من أسبوع"],
    ["t2", "ما أتذكر"],
  ]);
  const state = {
    onset: { value: "من أسبوع", sources: ["t1"] },
    fields: [
      { key: "Location", value: "الركبة اليمنى", sources: ["t1"], status: "reported", origin: "patient" },
      { key: "duration", value: "غير معروف", sources: ["t2"], status: "unknown", origin: "patient" },
      { key: "severity", value: "شديد", sources: ["t1"], status: "reported", origin: "system" },
      { key: "course", value: "ما تغير", sources: ["t99"], status: "reported", origin: "patient" },
      { key: "associated_fever", value: "لا توجد حرارة", sources: ["t1"], status: "denied", origin: "patient" },
    ],
  };

  assert.deepEqual(findings.coveredInterviewFields?.(state, answers), new Set(["onset", "location"]));
});

test("prefers an unanswered detail from the active plan when using the clinic's backup questions", () => {
  const bank = [{ field: "location" }, { field: "impact" }, { field: "duration" }, { field: "severity" }];

  assert.deepEqual(interview.chooseFallbackQuestion?.(bank, ["duration", "severity"], ["duration"], new Set(["location"])), { field: "severity" });
  assert.deepEqual(interview.chooseFallbackQuestion?.(bank, [], [], new Set(["location"])), { field: "impact" });
  assert.deepEqual(interview.chooseFallbackQuestion([{ field: "tried" }, { field: "duration" }], [], ["tried_treatment"], new Set()), { field: "duration" });
});

test("keeps ordinary generated questions open and filters banned text from screening options", () => {
  assert.deepEqual(validators.interviewQuestionOptions?.({ target_field: "character", options: ["صداع نصفي"] }), []);
  assert.deepEqual(validators.interviewQuestionOptions?.({ target_field: "danger_signs_headache", options: ["نعم", "لا تقلق", "لا شيء"] }), ["نعم", "لا شيء"]);
});

test("uses a newly established persistent timeframe to ask about what the patient has tried", () => {
  const latest = { field: "duration", answer: "من حوالي ثلاثة أسابيع" };
  const selected = interview.contextualRecallQuestion?.(latest, ["severity"], ["duration"], new Set());

  assert.equal(selected?.target_field, "tried_treatment");
  assert.match(selected.text, /الفترة اللي ذكرتها/);
  assert.deepEqual(selected.options, []);
  assert.equal(interview.contextualRecallQuestion(latest, ["danger_signs_cough"], ["duration"], new Set()), null);
  assert.equal(interview.contextualRecallQuestion(latest, ["severity"], ["duration"], new Set(["tried_treatment"])), null);
  assert.equal(interview.contextualRecallQuestion({ ...latest, answer: "مش أسبوع، من أمس" }, [], ["duration"], new Set()), null);
  assert.equal(interview.contextualRecallQuestion({ ...latest, field: "precise_onset" }, [], ["precise_onset"], new Set())?.target_field, "tried_treatment");
});

test("selects only missing details after the patient describes a distinct second pattern", () => {
  const clarification = { field: interview.PATTERN_CLARIFICATION_FIELD, answer: "التغيم يجيني لما أقوم." };
  const details = interview.patternDetails([clarification]);
  assert.deepEqual(interview.patternDetails([{ ...clarification, answer: "ما أعرف" }]), []);
  assert.deepEqual(interview.patternDetails([{ ...clarification, answer: "نفس الإحساس الأول" }]), []);
  assert.deepEqual(interview.patternDetails([{ ...clarification, answer: "نعم" }]), []);
  assert.deepEqual(interview.patternDetails([{ ...clarification, answer: "هو نفس الإحساس الأول" }]), []);
  assert.deepEqual(interview.patternDetails([{ ...clarification, answer: "ما أقدر أوصفه" }]), []);
  assert.equal(interview.selectPatternDetail(details, ["danger_signs_dizziness", "second_pattern_duration"], []), null);
  assert.equal(interview.selectPatternDetail(details, ["second_pattern_duration"], [])?.target_field, "second_pattern_duration");
  assert.equal(interview.selectPatternDetail(details, [], []), null);
});
