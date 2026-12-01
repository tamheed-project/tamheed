import { test } from "node:test";
import assert from "node:assert/strict";
import { evaluateRedFlags } from "../supabase/functions/_shared/redflags.ts";
import { redFlagSources } from "../supabase/functions/_shared/redflag-sources.ts";

const chest = {
  id: "r1", label: "chest", patient_message: "x", enabled: true, tags_all: [],
  groups: [["ألم في الصدر", "صدري يوجعني"], ["ضيق نفس", "ما اقدر اتنفس"]],
};
const byTags = { id: "r2", label: "tags", patient_message: "x", enabled: true, groups: [], tags_all: ["a"] };

test("hit reports the answers that matched, not the first answer", () => {
  const texts = ["عندي صداع من يومين", "لا", "صدري يوجعني", "", "وما اقدر اتنفس زين"];
  const [hit] = evaluateRedFlags([chest], texts);
  assert.deepEqual(hit.answer_indexes, [2, 4]);
});

test("negated answer is not reported as a source", () => {
  const [hit] = evaluateRedFlags([chest], ["ما عندي ضيق نفس", "صدري يوجعني", "ضيق نفس"]);
  assert.deepEqual(hit.answer_indexes, [1, 2]);
});

test("tag-only hit has no answer indexes", () => {
  const [hit] = evaluateRedFlags([byTags], ["صداع"], ["a"]);
  assert.deepEqual(hit.answer_indexes, []);
});

const turns = [
  { seq: 1, answer_text: "صداع" },
  { seq: 2, answer_text: "صدري يوجعني" },
  { seq: 3, answer_text: "ضيق نفس" },
  { seq: 4, answer_text: null },
];

test("sources come from turn_seqs", () => {
  assert.deepEqual(redFlagSources([{ detail: "chest", turn_seqs: [2, 3] }], turns),
    [{ text: "chest", sources: ["t2", "t3"] }]);
});

test("unknown or unanswered seqs are dropped; empty falls back to last answer", () => {
  assert.deepEqual(redFlagSources([{ detail: "x", turn_seqs: [4, 9] }], turns)[0].sources, ["t3"]);
  assert.deepEqual(redFlagSources([{ detail: "old event", turn_seqs: null }], turns)[0].sources, ["t3"]);
});

test("an alert is never dropped", () => {
  const out = redFlagSources([{ detail: null, turn_seqs: [] }], []);
  assert.equal(out.length, 1);
  assert.equal(out[0].text, "علامة خطر");
});
