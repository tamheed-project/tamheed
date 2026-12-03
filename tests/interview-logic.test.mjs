import { test } from "node:test";
import assert from "node:assert/strict";
import { checkPlan, isDontKnow, mergePlan, remainingPlan, trailingDontKnow } from "../supabase/functions/_shared/interview-logic.ts";

test("isDontKnow recognizes short dialect answers only", () => {
  for (const a of ["ما اعرف", "ما أعرف.", "مدري", "والله ما ادري", "مش عارف", "لا أعرف", "غير معروف"]) {
    assert.ok(isDontKnow(a), a);
  }
  assert.ok(!isDontKnow("لا"));
  assert.ok(!isDontKnow("ثابت"));
  assert.ok(!isDontKnow("ما اعرف اسم الدواء بس هو حبة بيضاء آخذها كل يوم الصبح من سنة"));
  assert.ok(!isDontKnow(null));
});

test("trailingDontKnow counts only the tail", () => {
  assert.equal(trailingDontKnow(["من شهر", "ما اعرف", "مدري"]), 2);
  assert.equal(trailingDontKnow(["ما اعرف", "ثابت"]), 0);
  assert.equal(trailingDontKnow(["ما اعرف", "ما اعرف", null]), 2);
  assert.equal(trailingDontKnow([]), 0);
});

test("mergePlan keeps old items, adds new, drops reserved and duplicates", () => {
  assert.deepEqual(mergePlan(["severity", "course"], ["course", "Associated Fever", "medications"], ["medications"]),
    ["severity", "course", "associated_fever"]);
  assert.deepEqual(mergePlan(undefined, ["a", 3, "", "a"]), ["a"]);
  assert.deepEqual(mergePlan(["severity"], null), ["severity"]);
});

test("remainingPlan and checkPlan", () => {
  const plan = ["severity", "course"];
  assert.deepEqual(remainingPlan(plan, ["chief_complaint", "Severity"]), ["course"]);
  assert.equal(checkPlan({ stop: false, next_question: { target_field: "course" } }, plan, ["severity"]), null);
  assert.match(checkPlan({ stop: false, next_question: { target_field: "timing" } }, plan, ["severity"]), /not a remaining plan item/);
  assert.match(checkPlan({ stop: false, next_question: { target_field: "x" } }, plan, ["severity", "course"]), /no remaining items/);
  assert.equal(checkPlan({ stop: true, next_question: null }, plan, []), null);
});

import { aiPhaseActive, closingStep, isConfirmation, wantsWhyNow } from "../supabase/functions/_shared/interview-logic.ts";

const T = (kind, field, answer = "x") => ({ kind, field, answer });

test("isConfirmation accepts short confirmations only", () => {
  for (const a of ["صحيح", "صح", "ايوه", "نعم", "تمام", "صحيح والله"]) assert.ok(isConfirmation(a), a);
  for (const a of ["صحيح بس الألم من أسبوع مش 3 أيام", "لا", "", null]) assert.ok(!isConfirmation(a), String(a));
});

test("flow: why_now right after the description, once", () => {
  assert.ok(wantsWhyNow([T("free_description", "chief_complaint")], false));
  assert.ok(!wantsWhyNow([T("free_description", "chief_complaint")], true), "finish skips it");
  assert.ok(!wantsWhyNow([T("free_description", "chief_complaint", null)], false), "not before the description is answered");
  assert.ok(!wantsWhyNow([T("free_description", "chief_complaint"), T("system", "why_now")], false));
});

test("flow: recap once, correction reopens AI, then concern, then mandatory", () => {
  const base = [T("free_description", "chief_complaint"), T("system", "why_now"), T("generated", "severity")];
  assert.ok(aiPhaseActive(base, false));
  assert.equal(closingStep(base, false, true), "recap");
  assert.equal(closingStep(base, false, false), "concern", "no recap when there is nothing to show");

  const confirmed = [...base, T("recap", "recap", "صحيح")];
  assert.ok(!aiPhaseActive(confirmed, false));
  assert.equal(closingStep(confirmed, false, true), "concern");

  const corrected = [...base, T("recap", "recap", "الألم من أسبوع مش من 3 أيام")];
  assert.ok(aiPhaseActive(corrected, false), "a correction gets one more AI pass");
  assert.equal(closingStep(corrected, false, true), "concern", "recap is never shown twice");

  const withConcern = [...confirmed, T("system", "concern")];
  assert.ok(!aiPhaseActive(withConcern, false));
  assert.equal(closingStep(withConcern, false, true), null);

  assert.ok(!aiPhaseActive(base, true));
  assert.equal(closingStep(base, true, true), null, "finish goes straight to mandatory questions");
  assert.equal(closingStep([...base, T("mandatory", "medications")], false, true), null);
});
