import { test } from "node:test";
import assert from "node:assert/strict";
import { containsPhrase, normalizeArabic } from "../supabase/functions/_shared/arabic.ts";

test("removes diacritics and tatweel, unifies letters", () => {
  assert.equal(normalizeArabic("أَلَمٌ فــي المَعِدَة"), "الم في المعده");
  assert.equal(normalizeArabic("إسهال، ومستشفى!"), "اسهال ومستشفي");
  assert.equal(normalizeArabic("مسؤول وشيئ"), "مسوول وشيي");
});

test("converts Arabic-Indic digits", () => {
  assert.equal(normalizeArabic("من ٣ أيام"), "من 3 ايام");
});

test("containsPhrase matches whole words only", () => {
  const t = normalizeArabic("عندي ضيق في النفس من امس");
  assert.ok(containsPhrase(t, "ضيق في النَّفَس"));
  assert.ok(!containsPhrase(t, "ضيق في النفسيه"));
  assert.ok(!containsPhrase(t, "يق في"));
});

test("containsPhrase accepts attached proclitics", () => {
  assert.ok(containsPhrase(normalizeArabic("وما اقدر اتنفس"), "ما اقدر اتنفس"));
  assert.ok(containsPhrase(normalizeArabic("وضيق نفس"), "ضيق نفس"));
});
