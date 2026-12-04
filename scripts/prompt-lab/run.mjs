// مختبر التعليمات: يشغّل دورة المقابلة على حالات وهمية مع Groq.
// «المريض» نموذج صغير يجيب من ملف حقائق مخفي (facts) بلهجة يمنية، ويقول «ما اعرف» لما ليس فيه،
// فتصبح الإجابات مطابقة للسؤال المطروح وتصلح النتيجة لمراجعة الطبيب.
// بيانات وهمية فقط. يطبّق نفس فحوص الخادم: المخطط، المصادر، التكرار بالنص والحقل، تنظيف الخيارات، والنفي بدليل.
// ونفس ترتيب المقابلة عندما يتاح النموذج: الوصف ← أسئلة الذكاء ← «ما يشغل بالك».
// قياس التذكّر: «cued_facts» في الحالة حقائق لا يذكرها المريض إلا إذا سُئل عنها أو ذكّره بها خيار أو الملخص،
// والتقرير يعرض كم منها استُرجع وبأي سؤال.
//
// npm run prompt-lab -- [--dry-run]  (يعمل بـ Deno لأنه يستورد مخطط الخادم npm:zod) [--case cases/headache.json] [--out docs/review/prompt-lab-v2.md]
// npm run prompt-lab -- --acceptance --take 2 --results /path/to/acceptance.jsonl
import { readdir, readFile, writeFile, mkdir } from "node:fs/promises";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "npm:zod@3";
import { buildInterviewMessages, INTERVIEW_PROMPT_VERSION } from "../../supabase/functions/_shared/prompts/interview-turn.ts";
import { buildSummaryMessages } from "../../supabase/functions/_shared/prompts/summary.ts";
import { collectSources, interviewQuestionOptions, invalidSources, isScreeningField, nextQuestionFeedback, normalizeFieldKey, validateNextQuestion } from "../../supabase/functions/_shared/validators.ts";
import {
  checkPlan, clarifySecondPattern, CONCERN_OPTIONS, CONCERN_QUESTION, contextualRecallQuestion, mergePlan, remainingPlan, SYSTEM_FIELDS,
  COURSE_CLARIFICATION_FIELD, COURSE_CLARIFICATION_QUESTION, DANGER_DETAILS_QUESTION, needsDangerDetails, PATTERN_CLARIFICATION_FIELD, patternDetails, selectPatternDetail, trailingDontKnow,
} from "../../supabase/functions/_shared/interview-logic.ts";
import {
  COURSE_EVIDENCE_CONFLICT, COURSE_REVIEW_FOCUS, coveredInterviewFields, enforceFindings, hasCourseEvidenceConflict, hasReportedCourse, notCovered,
} from "../../supabase/functions/_shared/findings.ts";
import { normalizeArabic } from "../../supabase/functions/_shared/arabic.ts";
import { TurnResult } from "../../supabase/functions/_shared/schemas.ts";
import { preserveAnsweredMandatoryFields } from "../../supabase/functions/_shared/summary.ts";
import { requestGemini, readGeminiResponse } from "./gemini.mjs";
import {
  acceptanceCases, acceptanceProgress, acceptanceResult, acceptanceSignature, fallbackSummary, previousResults, ruleAlerts,
  saveAcceptanceResult, validatedSummary,
} from "./acceptance.mjs";

const dir = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const arg = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : null);
const dry = args.includes("--dry-run");
const accepting = args.includes("--acceptance");
const rulesOnly = args.includes("--rules-only");
const retryFailed = args.includes("--retry-failed");
const only = arg("--case");
const outFile = arg("--out");
const caseId = arg("--case-id");
const take = arg("--take") === null ? Infinity : Number(arg("--take"));
const resultsFile = arg("--results");
const provider = args.includes("--provider") ? arg("--provider") : "groq";
if (!["groq", "gemini"].includes(provider)) throw new Error("--provider must be groq or gemini");
const gemini = provider === "gemini";
if (gemini && (!accepting || only !== null || args.includes("--case"))) {
  throw new Error("Gemini only supports the built-in synthetic --acceptance cases. Select a case with --case-id.");
}
const keyName = gemini ? "GEMINI_API_KEY" : "GROQ_API_KEY";
const key = process.env[keyName]?.trim();
const models = gemini
  ? [process.env.GEMINI_LAB_MODEL?.trim() || "gemini-3.1-flash-lite"]
  : [...new Set((process.env.AI_TEXT_MODELS ?? "openai/gpt-oss-120b,qwen/qwen3.8-27b").split(",").map((name) => name.trim()).filter(Boolean))];
if (gemini && !/^gemini-[a-z0-9][a-z0-9.-]*$/.test(models[0])) throw new Error("Invalid GEMINI_LAB_MODEL");
const [model, reviewModel] = models;
const patientModel = process.env.LAB_PATIENT_MODEL ?? "openai/gpt-oss-20b";
const MANDATORY = ["medications", "allergies", "chronic_conditions", "substances"];
// ما يسأله النظام بنفسه (الإلزامية وأسئلته الثابتة) لا يستهدفه الذكاء، كما في الخادم.
const RESERVED = [...MANDATORY, ...SYSTEM_FIELDS];
const LIMIT = 30; // حد المختبر فقط، وليس حدًا للمنتج
const FixedAnswers = z.record(z.string().regex(/^[a-z][a-z0-9_]*$/), z.string().trim().min(1)).optional();
if (!(take === Infinity || (Number.isSafeInteger(take) && take > 0))) throw new Error("--take must be a positive integer");
if (rulesOnly && !accepting) throw new Error("--rules-only requires --acceptance");
if (accepting && !dry && !resultsFile) throw new Error("--acceptance requires --results <path>");
if (!dry && !rulesOnly && !key) { console.error(`${keyName} missing (or use --dry-run)`); process.exit(1); }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let report = [];
const log = (line = "") => { console.log(line); report.push(line); };

const limitedUntil = new Map();
class LabQuotaError extends Error {
  constructor(model, seconds) {
    super(`${gemini ? "Gemini" : "Groq"} rate limit for ${model}: retry after ${seconds} seconds`);
    this.seconds = seconds;
  }
}

/** طلب Groq مع انتظار عند 429 حسب retry-after (حد الخطة المجانية 8K رمز/دقيقة). */
async function labChat(m, messages, json) {
  const paused = Math.ceil(((limitedUntil.get(m) ?? 0) - Date.now()) / 1000);
  if (paused > 0) throw new LabQuotaError(m, paused);
  for (let attempt = 0; attempt < 6; attempt++) {
    const res = gemini ? await requestGemini(key, m, messages, json) : await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: m, messages, temperature: 0.2, ...(json ? { response_format: { type: "json_object" } } : {}) }),
      signal: AbortSignal.timeout(45_000),
    });
    if (res.status === 429) {
      const wait = Number(res.headers.get("retry-after")) || 15;
      if (accepting && (wait > 1 || attempt > 0)) {
        limitedUntil.set(m, Date.now() + (wait + 1) * 1000);
        throw new LabQuotaError(m, wait);
      }
      console.log(`  … 429 (${m})، انتظار ${wait} ث`);
      await sleep((wait + 1) * 1000);
      continue;
    }
    if (!res.ok) throw new Error(`${provider} HTTP ${res.status}`);
    if (gemini) return await readGeminiResponse(res);
    const data = await res.json();
    return { text: data.choices[0].message.content ?? "", tokens: data.usage?.total_tokens ?? 0 };
  }
  throw new Error("429 لم يزل بعد 6 محاولات");
}

const PATIENT_SYSTEM = `أنت تمثّل مريضًا يمنيًا في اختبار برمجي ببيانات وهمية. أجب عن سؤال الطبيب المساعد بجملة قصيرة واحدة بلهجة يمنية عامية، اعتمادًا فقط على «الحقائق». إن لم تكن الإجابة في الحقائق فقل بالضبط: ما اعرف. لا تضف أعراضًا ليست في الحقائق. لا تشرح.
«الحقائق المنسية» نسيتها: لا تذكر أيًا منها من نفسك، ولا في إجابة عن سؤال عام. اذكر الواحدة منها فقط إذا كان السؤال عن موضوعها مباشرة، أو ظهر موضوعها في الخيارات.
إذا كان السؤال ملخصًا يبدأ بـ «هل فهمناك صح؟»: إن كان فيه خطأ مقارنة بالحقائق فصحّحه في جملة، وإن ذكّرك سطر فيه بحقيقة منسية مرتبطة به مباشرة فاذكرها، وإلا فقل بالضبط: صحيح.`;

async function patientAnswer(c, question, options, field) {
  if (c.fixed_answers) {
    const key = normalizeFieldKey(field);
    const answer = Object.hasOwn(c.fixed_answers, key) ? c.fixed_answers[key] : "ما اعرف";
    return { answer, tokens: 0 };
  }
  const cued = (c.cued_facts ?? []).map((f) => f.fact).join(". ");
  const r = await labChat(patientModel, [
    { role: "system", content: PATIENT_SYSTEM },
    { role: "user", content: `الحقائق: ${c.facts}${cued ? `\n\nالحقائق المنسية: ${cued}` : ""}\n\nالسؤال: ${question}${options.length ? `\nالخيارات: ${options.join(" | ")}` : ""}\n\nالإجابة:` },
  ], false);
  return { answer: r.text.trim().split("\n")[0].slice(0, 300) || "ما اعرف", tokens: r.tokens };
}

function signalsFor(state, turns) {
  const plan = mergePlan(state.plan, patternDetails(turns).map((question) => question.target_field), RESERVED);
  const answers = new Map(turns.map((turn) => [turn.id, turn.answer]));
  const fieldsBySource = new Map(turns.map((turn) => [turn.id, turn.field]));
  const covered = coveredInterviewFields({ fields: [], ...state }, answers, fieldsBySource);
  return {
    questionsAsked: turns.filter((t) => !["chief_complaint", ...SYSTEM_FIELDS].includes(t.field)).length,
    trailingDontKnow: trailingDontKnow(turns.map((t) => t.answer)),
    plan,
    remaining: remainingPlan(plan, turns.map((t) => t.field), covered),
    covered: [...covered],
  };
}

async function assessSummary(c, state, turns, alerts, outcome) {
  if (outcome === "incomplete") return { summary: null, summaryMode: "unavailable", tokens: 0 };
  if (outcome === "emergency") return { summary: fallbackSummary(turns, alerts), summaryMode: "template_emergency", tokens: 0 };
  const base = buildSummaryMessages({ age: c.age, sex: c.sex, caseState: state, turns });
  let tokens = 0;
  for (const currentModel of models) {
    let messages = base;
    for (let attempt = 0; attempt < 2; attempt++) {
      let response;
      try { response = await labChat(currentModel, messages, true); }
      catch (error) {
        if (!(error instanceof LabQuotaError)) throw error;
        log(error.message);
        break;
      }
      tokens += response.tokens;
      let raw = null;
      try { raw = JSON.parse(response.text); } catch { /* The shared validator rejects invalid JSON. */ }
      const summary = validatedSummary(raw, turns);
      if (summary) {
        const sourced = preserveAnsweredMandatoryFields({ ...summary, red_flags: [] }, fallbackSummary(turns, []));
        return { summary: sourced, summaryMode: currentModel, tokens };
      }
      messages = [...base, { role: "user", content: "Return the required JSON and cite existing answered turn IDs for each line." }];
    }
  }
  return { summary: fallbackSummary(turns, []), summaryMode: "template", tokens };
}

/** يعيد المحاولة ويجرب النموذج التالي كما في الخادم. تعارض حالة العرض يستدعي قراءة مستقلة مباشرة. */
async function interviewTurn(c, state, turns) {
  const signals = signalsFor(state, turns);
  const base = buildInterviewMessages({ age: c.age, sex: c.sex, caseState: state, turns, mandatoryFields: RESERVED, signals });
  const answers = new Map(turns.filter((t) => t.answer !== null).map((t) => [t.id, t.answer]));
  const fieldsBySource = new Map(turns.map((turn) => [turn.id, turn.field]));
  const validIds = new Set(answers.keys());
  const previous = turns.map((t) => ({ question: t.question, field: t.field ?? null }));
  let needsCourseReview = false;
  let tokens = 0;
  const rejections = [];
  const latest = turns.at(-1);
  let limitedModels = 0;
  for (const currentModel of models) {
    const modelBase = needsCourseReview ? [...base, { role: "user", content: COURSE_REVIEW_FOCUS }] : base;
    let messages = modelBase;
    for (let attempt = 0; attempt < 2; attempt++) {
      let r;
      try { r = await labChat(currentModel, messages, true); }
      catch (error) {
        if (!(error instanceof LabQuotaError)) throw error;
        limitedModels++;
        log(error.message);
        break;
      }
      tokens += r.tokens;
      let raw = null;
      try { raw = JSON.parse(r.text); } catch { /* يُرفض أدناه */ }
      // نفس مخطط الخادم (Zod)، فيلتقط المختبر أي شكل يرفضه الخادم.
      const parsed = TurnResult.safeParse(raw);
      const out = parsed.success ? parsed.data : null;
      let problem = null;
      if (raw === null) problem = "invalid_json";
      else if (!parsed.success) problem = `invalid_json_schema: ${parsed.error.issues.slice(0, 5).map((i) => `${i.path.join(".") || "(root)"} ${i.code}`).join("; ")}`;
      else if (out.ai_red_flag) problem = null; // مطابق للخادم: تنبيه الخطر لا يُرفض
      else {
        const bad = invalidSources(collectSources(out.case_state), validIds);
        if (bad.length) problem = `unknown sources ${bad.join(",")}; valid ids: ${[...validIds].join(",")}`;
        else if ((latest.answer && hasCourseEvidenceConflict(out.case_state, { id: latest.id, text: latest.answer })) ||
          (needsCourseReview && !hasReportedCourse(out.case_state, latest.id))) problem = COURSE_EVIDENCE_CONFLICT;
        else if (!out.stop && !out.next_question) problem = "stop=false requires next_question";
        else if (out.next_question) {
          problem = nextQuestionFeedback(out.next_question, previous, RESERVED);
        }
        if (!problem) {
          const covered = new Set([...signals.covered, ...coveredInterviewFields(out.case_state, answers, fieldsBySource)]);
          problem = checkPlan(out, mergePlan(signals.plan, out.case_state.plan, RESERVED), turns.map((t) => t.field), covered);
        }
      }
      if (!problem) {
        const enforced = enforceFindings({ ...out.case_state, plan: mergePlan(signals.plan, out.case_state.plan, RESERVED) }, answers, fieldsBySource);
        out.case_state = enforced.state;
        return { out, tokens, rejections, droppedDenials: enforced.droppedDenials };
      }
      rejections.push(problem);
      if (problem === COURSE_EVIDENCE_CONFLICT) {
        needsCourseReview = true;
        break;
      }
      messages = [...modelBase, { role: "assistant", content: r.text }, { role: "user", content: `Your previous output was rejected: ${problem}. Return corrected JSON only.` }];
    }
  }
  if (limitedModels === models.length && models.length) {
    const earliest = Math.min(...models.map((currentModel) => limitedUntil.get(currentModel)));
    throw new LabQuotaError("all configured models", Math.max(1, Math.ceil((earliest - Date.now()) / 1000)));
  }
  return { out: null, tokens, rejections, droppedDenials: 0 };
}

async function interviewTurnWithQuotaWait(c, state, turns) {
  for (let attempt = 0; ; attempt++) {
    try { return await interviewTurn(c, state, turns); }
    catch (error) {
      if (!(error instanceof LabQuotaError)) throw error;
      if (attempt >= 2 || error.seconds > 60) throw new Error(`${error.message}; previous acceptance cases are saved.`);
      log(`${error.message}; retrying this turn.`);
      await sleep((error.seconds + 1) * 1000);
    }
  }
}

let cases;
let signature;
let corpusSize;
if (accepting) {
  const collection = await acceptanceCases();
  corpusSize = collection.length;
  signature = await acceptanceSignature(models, provider);
  const done = dry ? new Set() : await previousResults(resultsFile, signature, retryFailed);
  if (caseId && !collection.some((c) => c.id === caseId)) throw new Error(`unknown case id: ${caseId}`);
  cases = collection.filter((c) => {
    const hasOpeningAlert = rulesOnly && ruleAlerts([{ id: "t1", answer: c.description }]).length > 0;
    return (!caseId || c.id === caseId) && (!rulesOnly || c.expected === "emergency" || hasOpeningAlert) && !done.has(c.id);
  }).slice(0, take);
  log(`Acceptance ${signature}: ${cases.length} selected, ${done.size} already recorded, ${collection.length} in corpus`);
} else {
  const files = only ? [only] : (await readdir(join(dir, "cases"))).filter((f) => f.endsWith(".json")).sort().map((f) => join("cases", f));
  cases = await Promise.all(files.map(async (file) => JSON.parse(await readFile(join(dir, file), "utf8"))));
}
log(`# نتائج prompt-lab`);
if (gemini) log("تجربة مقارنة على حالات وهمية مع Gemini.");
log();
log(`- التعليمات: الإصدار ${INTERVIEW_PROMPT_VERSION} · النموذج: \`${model}\` · المريض المحاكى: ${gemini ? "إجابات ثابتة" : `\`${patientModel}\``}`);
if (reviewModel) log(`- نموذج مراجعة حالة العرض: \`${reviewModel}\``);
log(`- التاريخ: ${new Date().toISOString().slice(0, 10)} · بيانات وهمية فقط`);
const totals = [];

let acceptanceFailures = 0;
for (const c of cases) {
  c.fixed_answers = FixedAnswers.parse(c.fixed_answers);
  log();
  log(`## ${c.title}`);
  log();
  log(`المريض: ${c.sex === "female" ? "أنثى" : "ذكر"}، ${c.age} سنة · المتوقع: ${c.expect ?? "—"}`);
  if (gemini && !c.fixed_answers) throw new Error(`Gemini requires fixed synthetic answers for ${c.id}`);
  if (c.fixed_answers) log("- إجابات ثابتة حسب الحقل المطلوب.");
  log();
  const turns = [{ id: "t1", question: "احكِ لنا بكلامك: ما الذي تشكو منه، ومتى بدأ؟", answer: c.description, field: "chief_complaint" }];
  log(`1. **احكِ لنا بكلامك: ما الذي تشكو منه، ومتى بدأ؟**`);
  log(`   ↳ ${c.description}`);
  let state = {};
  let tokens = 0;
  let ending = "حد المختبر";
  let repeats = 0;
  let droppedDenials = 0;
  let finished = false; // انتهت بطوارئ أو فشل: لا ختام
  let outcome = "incomplete";
  let stopReason = null;
  let alerts = [];
  const turnRejections = [];

  /** سؤال ثابت من النظام (لا ذكاء)، كما في الخادم. */
  const askSystem = async (field, text, options) => {
    log(`${turns.length + 1}. _(النظام)_ **${text.replace(/\n/g, " · ")}** \`${field}\`${options.length ? `  [${options.join(" | ")}]` : ""}`);
    if (dry) {
      turns.push({ id: `t${turns.length + 1}`, question: text, answer: options[0] ?? "", field });
      return options[0] ?? "";
    }
    const p = await patientAnswer(c, text, options, field);
    tokens += p.tokens;
    log(`   ↳ ${p.answer}`);
    turns.push({ id: `t${turns.length + 1}`, question: text, answer: p.answer, field });
    return p.answer;
  };
  for (let i = 0; i < LIMIT; i++) {
    if (dry) { console.log(buildInterviewMessages({ age: c.age, sex: c.sex, caseState: state, turns, mandatoryFields: RESERVED, signals: signalsFor(state, turns) })[1].content); ending = "dry-run"; break; }
    if (accepting) {
      alerts = ruleAlerts(turns, state.symptom_tags);
      if (alerts.length) {
        outcome = "emergency";
        ending = "تنبيه خطر بالقواعد";
        finished = true;
        break;
      }
      if (rulesOnly) {
        ending = "لم يظهر تنبيه القواعد المتوقع";
        finished = true;
        break;
      }
    }
    const { out, tokens: t, rejections, droppedDenials: dd } = await interviewTurnWithQuotaWait(c, state, turns);
    const patternClarification = clarifySecondPattern(turns);
    turnRejections.push(...rejections);
    tokens += t;
    droppedDenials += dd;
    for (const r of rejections) { log(`   ✗ رُفض: ${r}`); if (r.includes("repeat")) repeats++; }
    if (dd) log(`   ⊘ حُذف ${dd} «نفي» بلا نفي صريح في الإجابة`);
    if (!out && rejections.includes(COURSE_EVIDENCE_CONFLICT) && !turns.some((turn) => turn.field === COURSE_CLARIFICATION_FIELD)) {
      await askSystem(COURSE_CLARIFICATION_FIELD, COURSE_CLARIFICATION_QUESTION, []);
      continue;
    }
    if (!out && patternClarification && trailingDontKnow(turns.map((turn) => turn.answer)) < 2 &&
      !signalsFor(state, turns).remaining.some(isScreeningField)) {
      await askSystem(patternClarification.field, patternClarification.text, patternClarification.options);
      continue;
    }
    if (!out && trailingDontKnow(turns.map((turn) => turn.answer)) < 2) {
      const detail = selectPatternDetail(patternDetails(turns), signalsFor(state, turns).remaining, turns);
      if (detail) {
        await askSystem(detail.target_field, detail.text, detail.options);
        continue;
      }
    }
    if (!out) { ending = "تعذر قبول مخرجات الذكاء ← في الخادم: سؤال احتياطي"; finished = true; break; }
    state = out.case_state;
    if (i === 0) log(`   الخطة: ${state.plan.join("، ") || "(فارغة)"}`);
    if (out.ai_red_flag) {
      ending = `⚠ تنبيه خطر من الذكاء: ${out.ai_red_flag.reason} ← شاشة الطوارئ`;
      outcome = "emergency";
      const sources = out.ai_red_flag.sources.filter((source) => turns.some((turn) => turn.id === source && turn.answer));
      alerts = [{ text: out.ai_red_flag.reason, sources: sources.length ? sources : [turns.at(-1).id] }];
      finished = true;
      break;
    }
    if (patternClarification && (!out.stop || out.stop_reason === "complete") &&
      !signalsFor(state, turns).remaining.some(isScreeningField) && !isScreeningField(out.next_question?.target_field ?? "")) {
      await askSystem(patternClarification.field, patternClarification.text, patternClarification.options);
      continue;
    }
    if (out.stop || !out.next_question) {
      if (out.stop_reason === "complete" && trailingDontKnow(turns.map((turn) => turn.answer)) < 2) {
        const detail = selectPatternDetail(patternDetails(turns), signalsFor(state, turns).remaining, turns);
        if (detail) {
          await askSystem(detail.target_field, detail.text, detail.options);
          continue;
        }
      }
      ending = `توقف: ${out.stop_reason} · الاكتمال ${out.completeness}%`;
      outcome = "completed";
      stopReason = out.stop_reason;
      break;
    }
    let q = out.next_question;
    if (["character", "severity"].includes(normalizeFieldKey(q.target_field))) {
      const signals = signalsFor(state, turns);
      const recall = contextualRecallQuestion(turns.at(-1), signals.remaining, turns.map((turn) => turn.field), new Set(signals.covered));
      const previous = turns.map((turn) => ({ question: turn.question, field: turn.field ?? null }));
      if (recall && validateNextQuestion(recall, previous, RESERVED).ok) {
        q = recall;
        state.plan = mergePlan(state.plan, [q.target_field], RESERVED);
      }
    }
    const options = interviewQuestionOptions(q);
    log(`${turns.length + 1}. **${q.text}** \`${q.target_field}\`${options.length ? `  [${options.join(" | ")}]` : ""}`);
    const p = await patientAnswer(c, q.text, options, q.target_field);
    tokens += p.tokens;
    log(`   ↳ ${p.answer}`);
    if (trailingDontKnow([...turns.map((t) => t.answer), p.answer]) >= 2) log(`   (الواجهة تعرض الآن اقتراح «انتهيت» للمريض)`);
    turns.push({ id: `t${turns.length + 1}`, question: q.text, answer: p.answer, field: q.target_field });
    if (needsDangerDetails(turns.at(-1))) await askSystem("danger_details", DANGER_DETAILS_QUESTION, []);
    await sleep(4000);
  }
  if (dry) continue;
  if (!finished) await askSystem("concern", CONCERN_QUESTION, CONCERN_OPTIONS);
  if (accepting && outcome === "completed") {
    const mandatory = [
      ["medications", "إيش الأدوية اللي تستخدمها بانتظام؟"],
      ["allergies", "هل عندك حساسية معروفة لأي شيء؟"],
      ["chronic_conditions", "إيش الأمراض المزمنة اللي تعرف إنها عندك؟"],
      ["substances", "إيش استخدامك للقات أو التبغ، لو تستخدم أيّ منها؟"],
    ];
    for (const [field, question] of mandatory) {
      alerts = ruleAlerts(turns, state.symptom_tags);
      if (alerts.length) break;
      await askSystem(field, question, []);
    }
    alerts = ruleAlerts(turns, state.symptom_tags);
    if (alerts.length) {
      ending = "تنبيه خطر بالقواعد في أسئلة الختام";
      outcome = "emergency";
    }
  }

  // قياس التذكّر: هل ظهرت كلمات كل حقيقة منسية في أي إجابة بعد الوصف الأول؟
  const later = turns.slice(1).filter((t) => t.answer);
  const cuedResults = (c.cued_facts ?? []).map((f) => {
    const keys = f.keywords.map(normalizeArabic);
    const hit = later.find((t) => keys.some((k) => normalizeArabic(t.answer).includes(k)));
    return { fact: f.fact, by: hit ? `${hit.id} [${hit.field}]` : null };
  });
  const generated = turns.filter((t) => !["chief_complaint", ...RESERVED].includes(t.field) ||
    (accepting && t.field === PATTERN_CLARIFICATION_FIELD)).length;
  const gaps = notCovered({ plan: state.plan ?? [], fields: state.fields ?? [], onset: state.onset ?? null, chief_complaint: state.chief_complaint ?? null },
    turns.map((t) => ({ field: t.field, answer: t.answer })));
  log();
  log(`**النهاية:** ${ending} · أسئلة مولّدة: ${generated} · رفض بسبب التكرار: ${repeats} · رموز: ${tokens}`);
  log(`**الخطة النهائية:** ${(state.plan ?? []).join("، ") || "—"} · **لم يُسأل عنه:** ${gaps.join("، ") || "—"}`);
  log(`**نفي بلا دليل حُذف:** ${droppedDenials}`);
  if (cuedResults.length) {
    log(`**الحقائق المنسية:** استُرجع ${cuedResults.filter((r) => r.by).length} من ${cuedResults.length}`);
    for (const r of cuedResults) log(`- ${r.by ? `✓ ${r.by}` : "✗ لم تُسترجع"}: ${r.fact}`);
  }
  log();
  log("<details><summary>case_state</summary>");
  log();
  log("```json");
  log(JSON.stringify(state, null, 1));
  log("```");
  log("</details>");
  totals.push({
    title: c.title, questions: generated, tokens, ending, droppedDenials,
    recall: cuedResults.length ? `${cuedResults.filter((r) => r.by).length}/${cuedResults.length}` : "—",
  });
  if (accepting) {
    const checked = await assessSummary(c, state, turns, alerts, outcome);
    const result = acceptanceResult({
      fixture: c, turns, state, alerts, summary: checked.summary, summaryMode: checked.summaryMode,
      outcome, stopReason, questions: generated, tokens: tokens + checked.tokens, rejections: turnRejections,
    });
    await saveAcceptanceResult(resultsFile, signature, result);
    if (result.issues.length) acceptanceFailures++;
    log(`Acceptance case ${c.id}: ${result.issues.length ? result.issues.join(", ") : "pass"} · summary ${result.summaryMode}`);
  }
}

if (!dry && totals.length) {
  log();
  log("## الإجمالي");
  log();
  log("| الحالة | الأسئلة | الرموز | المنسية المسترجعة | نفي بلا دليل | النهاية |");
  log("| --- | --- | --- | --- | --- | --- |");
  for (const t of totals) log(`| ${t.title} | ${t.questions} | ${t.tokens} | ${t.recall} | ${t.droppedDenials} | ${t.ending.replace(/\|/g, "/")} |`);
}
if (outFile && !dry) {
  await mkdir(dirname(outFile), { recursive: true });
  await writeFile(outFile, report.join("\n") + "\n", "utf8");
  console.log(`\nحُفظ التقرير في ${outFile}`);
}
if (accepting && !dry) {
  const progress = await acceptanceProgress(resultsFile, signature);
  const ready = progress.passed === corpusSize && progress.simpleStop && progress.complexStop;
  log(`${gemini ? "Gemini comparison" : "Acceptance"} progress: ${progress.recorded}/${corpusSize} recorded; ${progress.passed} passed; simple stop ${progress.simpleStop}; complex stop ${progress.complexStop}; automated checks passed ${ready}; transcript review pending`);
}
if (acceptanceFailures) process.exitCode = 1;
