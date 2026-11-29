import { test } from "node:test";
import assert from "node:assert/strict";
import { evaluateRedFlags } from "../supabase/functions/_shared/redflags.ts";

const chest = {
  id: "r1", label: "chest", patient_message: "اذهب للطوارئ", enabled: true, tags_all: [],
  groups: [["ألم في الصدر", "صدري يوجعني"], ["ضيق نفس", "ما اقدر اتنفس"]],
};
const byTags = { id: "r2", label: "tags", patient_message: "x", enabled: true, groups: [], tags_all: ["chest_pain", "dyspnea"] };

test("fires only when every group matches", () => {
  assert.equal(evaluateRedFlags([chest], ["صدري يوجعني من الصباح"]).length, 0);
  assert.equal(evaluateRedFlags([chest], ["صدري يوجعني", "وما اقدر اتنفس زين"]).length, 1);
});

test("matches dialect with diacritics and hamza variations", () => {
  assert.equal(evaluateRedFlags([chest], ["عندي الَمٌ في الصّدر وضيق نَفَس"]).length, 1);
});

test("tag rule fires when all tags present", () => {
  assert.equal(evaluateRedFlags([byTags], [], ["chest_pain"]).length, 0);
  assert.equal(evaluateRedFlags([byTags], [], ["dyspnea", "chest_pain", "fever"]).length, 1);
});

test("disabled rules never fire", () => {
  assert.equal(evaluateRedFlags([{ ...chest, enabled: false }], ["ألم في الصدر ضيق نفس"]).length, 0);
});
