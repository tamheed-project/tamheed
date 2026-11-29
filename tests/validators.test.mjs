import { test } from "node:test";
import assert from "node:assert/strict";
import { collectSources, findBannedPhrase, invalidSources, isRepeat, validateQuestion } from "../supabase/functions/_shared/validators.ts";

test("rejects diagnosis, advice and reassurance", () => {
  assert.equal(findBannedPhrase("قد يكون لديك التهاب، متى بدأ؟"), "قد يكون لديك");
  assert.ok(findBannedPhrase("لا تقلق، هل عندك حرارة؟"));
  assert.ok(findBannedPhrase("أنصحك بالراحة"));
  assert.equal(findBannedPhrase("متى بدأ الألم؟"), null);
});

test("detects repeated questions", () => {
  assert.ok(isRepeat("متى بدأ الألم؟", ["متى بدا الالم"]));
  assert.ok(!isRepeat("أين مكان الألم بالضبط؟", ["متى بدأ الألم؟"]));
});

test("validateQuestion", () => {
  assert.deepEqual(validateQuestion("هل الألم مستمر أم يجي ويروح؟", []), { ok: true });
  assert.equal(validateQuestion("", []).ok, false);
  assert.equal(validateQuestion("كلمة ".repeat(40), []).reason, "too_long");
  assert.equal(validateQuestion("متى بدأ الألم؟", ["متى بدأ الألم؟"]).reason, "repeat");
});

test("sources must exist", () => {
  const summary = { chief_complaint: { text: "x", sources: ["t1"] }, history: [{ text: "y", sources: ["t2", "t9"] }] };
  const all = collectSources(summary);
  assert.deepEqual(all, ["t1", "t2", "t9"]);
  assert.deepEqual(invalidSources(all, new Set(["t1", "t2"])), ["t9"]);
});
