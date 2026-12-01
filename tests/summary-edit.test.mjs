import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanEditedSummary } from "../apps/web/src/lib/summaryEdit.ts";

const original = {
  chief_complaint: { text: "صداع من يومين", sources: ["t1"] },
  history: [{ text: "يزيد مع الضوء", sources: ["t2"] }, { text: "بدون حرارة", sources: ["t3"] }],
  medications: { text: "بنادول", sources: ["t4"] },
  allergies: null,
  chronic_conditions: null,
  red_flags: [{ text: "إغماء أمس", sources: ["t2"] }],
  unclear: [],
  patient_concern: null,
};
const valid = new Set(["t1", "t2", "t3", "t4"]);
const copy = () => structuredClone(original);

test("edits text, trims, keeps sources", () => {
  const d = copy();
  d.history[0].text = "  يزيد مع الضوء والإزعاج ";
  const r = cleanEditedSummary(d, original, valid);
  assert.equal(r.ok, true);
  assert.deepEqual(r.summary.history[0], { text: "يزيد مع الضوء والإزعاج", sources: ["t2"] });
});

test("emptied history line and single section are removed", () => {
  const d = copy();
  d.history[1].text = "";
  d.medications.text = "   ";
  const r = cleanEditedSummary(d, original, valid);
  assert.equal(r.summary.history.length, 1);
  assert.equal(r.summary.medications, null);
});

test("a red flag is never removed: emptied text returns to the original", () => {
  const d = copy();
  d.red_flags[0].text = "";
  const r = cleanEditedSummary(d, original, valid);
  assert.deepEqual(r.summary.red_flags, original.red_flags);
  const gone = copy(); gone.red_flags = [];
  assert.deepEqual(cleanEditedSummary(gone, original, valid).summary.red_flags, original.red_flags);
});

test("red flag text can be reworded but keeps its sources", () => {
  const d = copy();
  d.red_flags[0] = { text: "إغماء مرة أمس في البيت", sources: [] };
  const r = cleanEditedSummary(d, original, valid);
  assert.deepEqual(r.summary.red_flags[0], { text: "إغماء مرة أمس في البيت", sources: ["t2"] });
});

test("empty chief complaint is rejected", () => {
  const d = copy();
  d.chief_complaint.text = " ";
  assert.deepEqual(cleanEditedSummary(d, original, valid), { ok: false, reason: "empty_complaint" });
});

test("a line with unknown or missing sources is rejected", () => {
  const d = copy();
  d.history[0].sources = ["t9"];
  assert.equal(cleanEditedSummary(d, original, valid).reason, "bad_sources");
  const e = copy();
  e.history[0].sources = [];
  assert.equal(cleanEditedSummary(e, original, valid).reason, "bad_sources");
});
