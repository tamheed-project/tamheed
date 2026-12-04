import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildRecapLines, enforceFindings, fieldLabel, hasCourseEvidenceConflict, hasNegation, notCovered, RECAP_HEADER, recapQuestionText,
} from "../supabase/functions/_shared/findings.ts";

const empty = { chief_complaint: null, onset: null, fields: [], medications: null, allergies: null, chronic_conditions: null, symptom_tags: [], unclear: [], plan: [] };
const f = (key, value, sources, status = "reported", origin = "patient") => ({ key, label: key, value, sources, status, origin });

test("hasNegation: explicit negation anywhere, not plain statements", () => {
  for (const a of ["لا", "لأ", "ولا شي منها", "ما فيش حرارة", "الصداع موجود بس ما عندي حرارة", "ابدا", "مافي"]) assert.ok(hasNegation(a), a);
  for (const a of ["ايوه", "عندي حرارة بالليل", "من أسبوع", "", null]) assert.ok(!hasNegation(a), String(a));
});

test("course evidence flags a false end only in a relevant finding that cites the latest answer", () => {
  const text = "الكحّة خفّت، بس ترجع بالليل";
  const conflicts = (finding, answer = text) =>
    hasCourseEvidenceConflict({ fields: [finding] }, { id: "t3", text: answer });
  assert.ok(conflicts(f("current_status", "انتهت الكحة", ["t3"])));
  assert.ok(conflicts(f("course", "اختفى العرض", ["t2", "t3"])));
  assert.ok(conflicts(f("course", "انتهت الكحة", ["t3"]), "الكحة خفّت، لكنها تتكرر كل ليلة"));
  assert.ok(conflicts(f("course", "انتهت الكحة", ["t3"]), "الكحة ترجع بالليل"));
  assert.ok(!conflicts(f("current_status", "خفّت وترجع بالليل", ["t3"])));
  assert.ok(!conflicts(f("current_status", "ما انتهت الكحة", ["t3"])));
  assert.ok(!conflicts(f("current_status", "ما زالت الكحة", ["t3"])));
  assert.ok(!conflicts(f("current_status", "انتهت الكحة", ["t2"])));
  assert.ok(!conflicts(f("severity", "انتهت الكحة", ["t3"])));
  assert.ok(!conflicts(f("current_status", "انتهت الكحة", ["t3"]), "كانت ترجع بالليل لكنها اختفت الآن"));
  assert.ok(!conflicts(f("current_status", "انتهت الكحة", ["t3"]), "الكحة كانت ترجع بالليل"));
  assert.ok(!conflicts(f("current_status", "اختفت الحرارة", ["t3"]), "اختفت الحرارة، بس ترجع الكحة بالليل"));
  assert.ok(!conflicts(f("course", "اختفت الكحة وقت النهار لكنها ترجع بالليل", ["t3"])));
});

test("enforceFindings drops a denial without an explicit negation (absence is not a negative)", () => {
  const answers = new Map([["t1", "عندي صداع من يومين"], ["t2", "لا"], ["t3", "ما اعرف"]]);
  answers.set("t4", "عندي حرارة لكن ما عندي استفراغ");
  answers.set("t5", "ما عندي استفراغ");
  const state = { ...empty, fields: [
    f("associated_fever", "لا توجد حرارة", ["t2"], "denied"),
    f("associated_vomiting", "لا يوجد استفراغ", ["t1"], "denied"), // لم يذكره المريض أصلًا
    f("severity", "غير معروف", ["t3"]),
    f("character", "ضاغط", ["t3"]), // كل مصادره «لا أعرف»
    f("associated_fever", "لا توجد حرارة", ["t4"], "denied"),
    f("associated_fever", "لا توجد حرارة", ["t5"], "denied"),
  ] };
  const { state: out, droppedDenials } = enforceFindings(state, answers, new Map([["t2", "associated_fever"], ["t4", "chief_complaint"], ["t5", "associated_fever"]]));
  assert.equal(droppedDenials, 3);
  assert.deepEqual(out.fields.map((x) => [x.key, x.status]), [
    ["associated_fever", "denied"], ["severity", "unknown"], ["character", "unknown"],
  ]);
});

test("notCovered lists plan items with no finding and no answered turn, in Arabic", () => {
  const state = { ...empty, onset: { value: "يومين", sources: ["t1"] }, plan: ["onset", "severity", "danger_signs_headache", "associated_fever", "relieving"],
    fields: [f("Severity", "متوسط", ["t2"]), f("danger_signs_headache", "لا توجد علامات", ["t1"], "reported")] };
  const turns = [{ field: "chief_complaint", answer: "x" }, { field: "relieving", answer: "ما اعرف" }, { field: "associated_fever", answer: null }];
  assert.deepEqual(notCovered(state, turns), ["علامات الخطر الخاصة بالشكوى", "عرض مصاحب: fever"]);
  assert.equal(fieldLabel("pain_pattern"), "pain pattern");
});

test("keeps an affirmative screen unresolved if the patient cannot describe what they noticed", () => {
  const state = { ...empty, plan: ["danger_signs_headache"] };
  const screen = { field: "danger_signs_headache", answer: "نعم" };
  const detail = { field: "danger_details", answer: "ما أعرف" };
  assert.deepEqual(notCovered(state, [screen, detail]), ["علامات الخطر الخاصة بالشكوى"]);
  assert.deepEqual(notCovered(state, [screen, { ...detail, answer: "صداع مفاجئ شديد" }]), []);
});

test("buildRecapLines: template lines, skips unknown and banned phrases, needs 2+ lines", () => {
  const state = { ...empty,
    chief_complaint: { value: "ألم في البطن", sources: ["t1"] },
    onset: { value: "من 3 أيام", sources: ["t1"] },
    fields: [
      f("severity", "غير معروف", ["t3"], "unknown"),
      f("relieving", "يخف لما يرقد", ["t4"]),
      f("note", "قد يكون لديك التهاب", ["t4"], "reported", "system"),
    ] };
  const lines = buildRecapLines(state);
  assert.deepEqual(lines, ["ألم في البطن", "البداية: من 3 أيام", "relieving: يخف لما يرقد"]);
  assert.equal(recapQuestionText(lines).split("\n")[0], RECAP_HEADER);
  assert.equal(buildRecapLines({ ...empty, chief_complaint: { value: "صداع", sources: ["t1"] } }), null);
});
