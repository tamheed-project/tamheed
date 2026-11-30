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
