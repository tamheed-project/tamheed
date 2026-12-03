// اختبار القواعد الافتراضية (مسودة الإصدار 2) على صياغات يمنية: ما يجب أن ينطلق، وما يجب ألا ينطلق.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { evaluateRedFlags } from "../supabase/functions/_shared/redflags.ts";
import { DEFAULT_RED_FLAG_RULES } from "../supabase/functions/_shared/default-redflags.ts";

const rules = DEFAULT_RED_FLAG_RULES.map((r, i) => ({ ...r, id: `r${i}`, tags_all: [], enabled: true }));
const fired = (...answers) => evaluateRedFlags(rules, answers).map((h) => h.label);

const MUST_FIRE = [
  ["من ساعة صدري يوجعني وضاغط علي وما اقدر اتنفس زين وعرقان"],
  ["صدري يعورني ونفسي ضايق"],
  ["عندي وجع في صدري ومخنوق ما اقدر اخذ نفس"],
  ["صدري يوجعني", "ويروح للكتف اليسار"],
  ["يدي اليمين ما تتحرك من الصبح"],
  ["فجأة ما قدرت احرك رجلي"],
  ["فمي مايل وكلامي ثقيل"],
  ["استفرغت دم الصبح"],
  ["البراز لونه اسود"],
  ["اغمى علي امس"],
  ["ما عاد اشتي اعيش"],
  ["صداع فجأة أقوى صداع في حياتي"],
  ["حرارة عالية ورقبتي متيبسة"],
  ["انا حامل وعندي نزيف"],
  ["حلقي مقفل وما اقدر ابلع"],
  ["ما نمت من ضيق نفس وصدري يوجعني"],          // نفي بعيد لا يُلغي
  ["لا", "ضيق نفس شديد وصدري يوجعني"],          // «لا» في إجابة سابقة لا تُلغي التالية
  ["عندي صداع بس ما عندي حرارة", "رقبتي متيبسة", "عندي حمى"], // الحرارة مذكورة بلا نفي في إجابة أخرى
];

const MUST_NOT_FIRE = [
  ["صدري يوجعني بس ما عندي ضيق نفس"],
  ["لا ما فيش ضيق نفس ولا عرق"],
  ["عندي صرع من زمان وآخذ دواء"],
  ["عندي تشنج في رجلي بالليل"],
  ["مش حامل", "نزل دم من اللثة"],
  ["ما عندي حرارة ورقبتي متيبسة من النوم"],
  ["صداع خفيف من يومين"],
  ["بطني يوجعني من امس"],
  ["لا"],
];

test("default rules catch Yemeni phrasings of danger signs", () => {
  for (const a of MUST_FIRE) assert.ok(fired(...a).length > 0, `should fire: ${a.join(" | ")}`);
});

test("default rules ignore explicit negation and benign mentions", () => {
  for (const a of MUST_NOT_FIRE) assert.deepEqual(fired(...a), [], `should not fire: ${a.join(" | ")}`);
});

test("the sudden-headache rule ignores an immediately negated dialect phrase", () => {
  assert.deepEqual(fired("عندي وجع راس خفيف من الصبح، ما هو صداع فجأة، بدأ بالتدريج وأنا أقرأ."), []);
  assert.deepEqual(fired("هذا وجع خفيف وما هو صداع فجأة."), []);
});

test("the sudden-headache rule still fires across explicit boundaries and on later affirmation", () => {
  const label = DEFAULT_RED_FLAG_RULES[6].label;
  for (const boundary of ["؟ ", "، ", "؛ ", ". ", "\n"]) {
    assert.ok(fired(`ما هو${boundary}صداع فجأة من ساعة.`).includes(label), boundary);
  }
  assert.ok(fired("ما هو صداع فجأة، لكن بعده جاني صداع فجأة.").includes(label));
  assert.ok(fired("ما هو صداع فجأة ولكن اليوم جاني صداع فجأة.").includes(label));
  assert.ok(fired("جاني صداع، فجأة.").includes(label));
});

test("migration carries exactly the same default rules", () => {
  const sql = readFileSync(new URL("../supabase/migrations/20261201000300_red_flags_v2.sql", import.meta.url), "utf8");
  const json = sql.match(/\$rules\$([\s\S]*?)\$rules\$/)[1];
  assert.deepEqual(JSON.parse(json), DEFAULT_RED_FLAG_RULES);
});
