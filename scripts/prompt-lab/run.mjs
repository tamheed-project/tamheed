// مختبر التعليمات: يشغّل دورة المقابلة على حالات وهمية مع Groq.
// «المريض» نموذج صغير يجيب من ملف حقائق مخفي (facts) بلهجة يمنية، ويقول «ما اعرف» لما ليس فيه،
// فتصبح الإجابات مطابقة للسؤال المطروح وتصلح النتيجة لمراجعة الطبيب.
// بيانات وهمية فقط. يطبّق نفس فحوص الخادم: المخطط، المصادر، التكرار بالنص والحقل، تنظيف الخيارات.
//
// npm run prompt-lab -- [--dry-run]  (يعمل بـ Deno لأنه يستورد مخطط الخادم npm:zod) [--case cases/headache.json] [--out docs/review/prompt-lab-v2.md]
import { readdir, readFile, writeFile, mkdir } from "node:fs/promises";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { buildInterviewMessages, INTERVIEW_PROMPT_VERSION } from "../../supabase/functions/_shared/prompts/interview-turn.ts";
import { cleanOptions, collectSources, invalidSources, validateNextQuestion } from "../../supabase/functions/_shared/validators.ts";
import { checkPlan, mergePlan, remainingPlan, trailingDontKnow } from "../../supabase/functions/_shared/interview-logic.ts";
import { TurnResult } from "../../supabase/functions/_shared/schemas.ts";

const dir = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const arg = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : null);
const dry = args.includes("--dry-run");
const only = arg("--case");
const outFile = arg("--out");
const key = process.env.GROQ_API_KEY;
const model = (process.env.AI_TEXT_MODELS ?? "openai/gpt-oss-120b").split(",")[0].trim();
const patientModel = process.env.LAB_PATIENT_MODEL ?? "openai/gpt-oss-20b";
const MANDATORY = ["medications", "allergies", "chronic_conditions"];
const LIMIT = 30; // حد المختبر فقط، وليس حدًا للمنتج
if (!dry && !key) { console.error("GROQ_API_KEY missing (or use --dry-run)"); process.exit(1); }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let report = [];
const log = (line = "") => { console.log(line); report.push(line); };

/** طلب Groq مع انتظار عند 429 حسب retry-after (حد الخطة المجانية 8K رمز/دقيقة). */
async function groq(m, messages, json) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: m, messages, temperature: 0.2, ...(json ? { response_format: { type: "json_object" } } : {}) }),
    });
    if (res.status === 429) {
      const wait = Number(res.headers.get("retry-after")) || 15;
      console.log(`  … 429 (${m})، انتظار ${wait} ث`);
      await sleep((wait + 1) * 1000);
      continue;
    }
    if (!res.ok) throw new Error(`HTTP ${res.status} ${await res.text()}`);
    const data = await res.json();
    return { text: data.choices[0].message.content ?? "", tokens: data.usage?.total_tokens ?? 0 };
  }
  throw new Error("429 لم يزل بعد 6 محاولات");
}

const PATIENT_SYSTEM = `أنت تمثّل مريضًا يمنيًا في اختبار برمجي ببيانات وهمية. أجب عن سؤال الطبيب المساعد بجملة قصيرة واحدة بلهجة يمنية عامية، اعتمادًا فقط على «الحقائق». إن لم تكن الإجابة في الحقائق فقل بالضبط: ما اعرف. لا تضف أعراضًا ليست في الحقائق. لا تشرح.`;

async function patientAnswer(c, question, options) {
  const r = await groq(patientModel, [
    { role: "system", content: PATIENT_SYSTEM },
    { role: "user", content: `الحقائق: ${c.facts}\n\nالسؤال: ${question}${options.length ? `\nالخيارات: ${options.join(" | ")}` : ""}\n\nالإجابة:` },
  ], false);
  return { answer: r.text.trim().split("\n")[0].slice(0, 300) || "ما اعرف", tokens: r.tokens };
}

/** دورة واحدة كما في الخادم: محاولة، وعند الرفض محاولة ثانية مع سبب الرفض. */
function signalsFor(state, turns) {
  const plan = mergePlan(state.plan, [], MANDATORY);
  return {
    questionsAsked: Math.max(0, turns.length - 1),
    trailingDontKnow: trailingDontKnow(turns.map((t) => t.answer)),
    plan,
    remaining: remainingPlan(plan, turns.map((t) => t.field)),
  };
}

async function interviewTurn(c, state, turns) {
  const signals = signalsFor(state, turns);
  const base = buildInterviewMessages({ age: c.age, sex: c.sex, caseState: state, turns, mandatoryFields: MANDATORY, signals });
  const validIds = new Set(turns.filter((t) => t.answer !== null).map((t) => t.id));
  const previous = turns.map((t) => ({ question: t.question, field: t.field ?? null }));
  let messages = base;
  let tokens = 0;
  const rejections = [];
  for (let attempt = 0; attempt < 2; attempt++) {
    const r = await groq(model, messages, true);
    tokens += r.tokens;
    let raw = null;
    try { raw = JSON.parse(r.text); } catch { /* يُرفض أدناه */ }
    // نفس مخطط الخادم (Zod)، فيلتقط المختبر أي شكل يرفضه الخادم.
    const parsed = TurnResult.safeParse(raw);
    let out = parsed.success ? parsed.data : null;
    let problem = null;
    if (raw === null) problem = "invalid_json";
    else if (!parsed.success) problem = `invalid_json_schema: ${parsed.error.issues.slice(0, 5).map((i) => `${i.path.join(".") || "(root)"} ${i.code}`).join("; ")}`;
    else if (out.ai_red_flag) problem = null; // مطابق للخادم: تنبيه الخطر لا يُرفض
    else {
      const bad = invalidSources(collectSources(out.case_state), validIds);
      if (bad.length) problem = `unknown sources ${bad.join(",")}; valid ids: ${[...validIds].join(",")}`;
      else if (!out.stop && !out.next_question) problem = "stop=false requires next_question";
      else if (!out.stop && out.next_question) {
        const v = validateNextQuestion(out.next_question, previous, MANDATORY);
        if (!v.ok) problem = `next_question rejected: ${v.reason}${v.detail ? ` (${v.detail})` : ""}`;
      }
      if (!problem) problem = checkPlan(out, mergePlan(signals.plan, out.case_state.plan, MANDATORY), turns.map((t) => t.field));
    }
    if (!problem) {
      out.case_state = { ...out.case_state, plan: mergePlan(signals.plan, out.case_state.plan, MANDATORY) };
      return { out, tokens, rejections };
    }
    rejections.push(problem);
    messages = [...base, { role: "assistant", content: r.text }, { role: "user", content: `Your previous output was rejected: ${problem}. Return corrected JSON only.` }];
  }
  return { out: null, tokens, rejections };
}

const files = only ? [only] : (await readdir(join(dir, "cases"))).filter((f) => f.endsWith(".json")).sort().map((f) => join("cases", f));
log(`# نتائج prompt-lab`);
log();
log(`- التعليمات: الإصدار ${INTERVIEW_PROMPT_VERSION} · النموذج: \`${model}\` · المريض المحاكى: \`${patientModel}\``);
log(`- التاريخ: ${new Date().toISOString().slice(0, 10)} · بيانات وهمية فقط`);
const totals = [];

for (const file of files) {
  const c = JSON.parse(await readFile(join(dir, file), "utf8"));
  log();
  log(`## ${c.title}`);
  log();
  log(`المريض: ${c.sex === "female" ? "أنثى" : "ذكر"}، ${c.age} سنة · المتوقع: ${c.expect ?? "—"}`);
  log();
  const turns = [{ id: "t1", question: "احكِ لنا بكلامك: ما الذي تشكو منه، ومتى بدأ؟", answer: c.description, field: "chief_complaint" }];
  log(`1. **احكِ لنا بكلامك: ما الذي تشكو منه، ومتى بدأ؟**`);
  log(`   ↳ ${c.description}`);
  let state = {};
  let tokens = 0;
  let ending = "حد المختبر";
  let repeats = 0;

  for (let i = 0; i < LIMIT; i++) {
    if (dry) { console.log(buildInterviewMessages({ age: c.age, sex: c.sex, caseState: state, turns, mandatoryFields: MANDATORY, signals: signalsFor(state, turns) })[1].content); ending = "dry-run"; break; }
    const { out, tokens: t, rejections } = await interviewTurn(c, state, turns);
    tokens += t;
    for (const r of rejections) { log(`   ✗ رُفض: ${r}`); if (r.includes("repeat")) repeats++; }
    if (!out) { ending = "فشل الذكاء بعد محاولتين ← في الخادم: سؤال احتياطي"; break; }
    state = out.case_state;
    if (turns.length === 1) log(`   الخطة: ${state.plan.join("، ") || "(فارغة)"}`);
    if (out.ai_red_flag) { ending = `⚠ تنبيه خطر من الذكاء: ${out.ai_red_flag.reason} ← شاشة الطوارئ`; break; }
    if (out.stop || !out.next_question) { ending = `توقف: ${out.stop_reason} · الاكتمال ${out.completeness}%`; break; }
    const q = out.next_question;
    const options = cleanOptions(q.options);
    log(`${turns.length + 1}. **${q.text}** \`${q.target_field}\`${options.length ? `  [${options.join(" | ")}]` : ""}`);
    const p = await patientAnswer(c, q.text, options);
    tokens += p.tokens;
    log(`   ↳ ${p.answer}`);
    if (trailingDontKnow([...turns.map((t) => t.answer), p.answer]) >= 2) log(`   (الواجهة تعرض الآن اقتراح «انتهيت» للمريض)`);
    turns.push({ id: `t${turns.length + 1}`, question: q.text, answer: p.answer, field: q.target_field });
    await sleep(4000);
  }
  if (dry) continue;
  log();
  log(`**النهاية:** ${ending} · أسئلة مولّدة: ${turns.length - 1} · رفض بسبب التكرار: ${repeats} · رموز: ${tokens}`);
  log(`**الخطة النهائية:** ${(state.plan ?? []).join("، ") || "—"}`);
  log();
  log("<details><summary>case_state</summary>");
  log();
  log("```json");
  log(JSON.stringify(state, null, 1));
  log("```");
  log("</details>");
  totals.push({ title: c.title, questions: turns.length - 1, tokens, ending });
}

if (!dry && totals.length) {
  log();
  log("## الإجمالي");
  log();
  log("| الحالة | الأسئلة | الرموز | النهاية |");
  log("| --- | --- | --- | --- |");
  for (const t of totals) log(`| ${t.title} | ${t.questions} | ${t.tokens} | ${t.ending.replace(/\|/g, "/")} |`);
}
if (outFile && !dry) {
  await mkdir(dirname(outFile), { recursive: true });
  await writeFile(outFile, report.join("\n") + "\n", "utf8");
  console.log(`\nحُفظ التقرير في ${outFile}`);
}
