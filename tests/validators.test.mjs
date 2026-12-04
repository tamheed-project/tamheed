import { test } from "node:test";
import assert from "node:assert/strict";
import { collectSources, findBannedPhrase, invalidSources, isRepeat, nextQuestionFeedback, validateNextQuestion, validateQuestion } from "../supabase/functions/_shared/validators.ts";

test("a rejected compound follow-up tells the model how to ask one contextual question", () => {
  const previous = [{ question: "أين تحس بالوجع؟", field: "location" }];
  const compound = { target_field: "character", text: "كيف تحس بالوجع؟ وهل يزيد مع المشي؟" };
  assert.match(nextQuestionFeedback(compound, previous) ?? "", /one missing detail.*one question mark.*patient/s);
  assert.equal(nextQuestionFeedback({ ...compound, text: "كيف توصف الوجع وقت المشي؟" }, previous), null);
});

test("a repeated field tells the model to select a different unresolved detail", () => {
  const previous = [{ question: "أين تحس بالوجع؟", field: "location" }];
  const repeated = { target_field: "location", text: "وين مكان الوجع بالضبط؟" };
  assert.match(nextQuestionFeedback(repeated, previous) ?? "", /different.*unanswered/i);
});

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

test("validateNextQuestion rejects a field already asked, even when reworded", () => {
  const prev = [
    { question: "احكِ لنا بكلامك", field: null },
    { question: "شدة الألم من 1 إلى 10؟", field: "severity" },
  ];
  const r = validateNextQuestion({ text: "كم درجة الوجع عندك؟", target_field: "Severity" }, prev);
  assert.equal(r.ok, false);
  assert.equal(r.reason, "repeat_field");
  assert.deepEqual(validateNextQuestion({ text: "هل الألم ينتشر لمكان ثاني؟", target_field: "radiation" }, prev), { ok: true });
  assert.equal(validateNextQuestion({ text: "هل تاخذ أدوية؟", target_field: "medications" }, prev, ["medications"]).reason, "repeat_field");
  assert.equal(validateNextQuestion({ text: "سؤال جديد تماما هنا؟", target_field: " " }, prev).reason, "repeat_field");
});

test("rejects a generated turn containing two questions while allowing an open follow-up and a single safety screen", () => {
  assert.equal(validateNextQuestion({ text: "كيف توصف الكحة؟ هل هي جافة أم فيها بلغم؟", target_field: "character" }, []).reason, "multiple_questions");
  assert.equal(validateNextQuestion({ text: "When did it start? How long did it last؟", target_field: "onset" }, []).reason, "multiple_questions");
  assert.ok(validateNextQuestion({ text: "كيف توصف الكحة؟", target_field: "character" }, []).ok);
  assert.ok(validateNextQuestion({ text: "هل لاحظت دمًا في البلغم أو صعوبة شديدة في التنفس؟", target_field: "danger_signs_cough" }, []).ok);
});

test("rejects answer alternatives embedded in an ordinary closed question", () => {
  assert.equal(validateNextQuestion({ text: "هل كحتك جافة أم فيها بلغم؟", target_field: "character" }, []).reason, "forced_choice");
  assert.ok(validateNextQuestion({ text: "إيش تلاحظ في الكحة لو تغيّرت عليك؟", target_field: "character" }, []).ok);
  assert.ok(validateNextQuestion({ text: "هل لاحظت دمًا في البلغم أو صعوبة شديدة في التنفس؟", target_field: "danger_signs_cough" }, []).ok);
});

test("cleanOptions drops placeholders, filler and duplicates", async () => {
  const { cleanOptions } = await import("../supabase/functions/_shared/validators.ts");
  assert.deepEqual(cleanOptions(["نعم", "لا", "[]", "[نص حر]", "أخرى", "نعم ", "", 5]), ["نعم", "لا"]);
  assert.deepEqual(cleanOptions(null), []);
  assert.equal(cleanOptions(["1", "2", "3", "4", "5", "6", "7"]).length, 6);
});
