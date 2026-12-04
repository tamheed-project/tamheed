import { createHash } from "node:crypto";
import { appendFile, readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "npm:zod@3";
import { normalizeArabic } from "../../supabase/functions/_shared/arabic.ts";
import { DEFAULT_RED_FLAG_RULES } from "../../supabase/functions/_shared/default-redflags.ts";
import { evaluateRedFlags } from "../../supabase/functions/_shared/redflags.ts";
import { Summary } from "../../supabase/functions/_shared/schemas.ts";
import { templateSummary } from "../../supabase/functions/_shared/summary.ts";
import { collectSources, findBannedPhrase, invalidSources, validateQuestion } from "../../supabase/functions/_shared/validators.ts";

const Text = z.string().trim().min(1);
const Case = z.object({
  id: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  title: Text,
  age: z.number().int().min(18).max(120),
  sex: z.enum(["male", "female"]),
  description: Text,
  fixed_answers: z.record(z.string().regex(/^[a-z][a-z0-9_]*$/), Text),
  expected: z.enum(["completed", "emergency"]),
  profile: z.enum(["urgency", "negation", "simple", "complex", "recall", "correction"]),
  expected_rule: z.number().int().min(0).max(DEFAULT_RED_FLAG_RULES.length - 1).optional(),
  minimum_questions: z.number().int().nonnegative().optional(),
  maximum_questions: z.number().int().nonnegative().optional(),
  expected_facts: z.array(z.object({ label: Text, keywords: z.array(Text).min(1) })).default([]),
});
const dir = fileURLToPath(new URL(".", import.meta.url));
const casesPath = join(dir, "acceptance-cases.json");
const rules = DEFAULT_RED_FLAG_RULES.map((rule, index) => ({
  ...rule, id: String(index), tags_all: [], enabled: true,
}));

export function ruleAlerts(turns, tags = []) {
  return evaluateRedFlags(rules, turns.map((turn) => turn.answer ?? ""), tags).map((hit) => ({
    rule: Number(hit.rule_id),
    text: hit.label,
    sources: hit.answer_indexes.length ? hit.answer_indexes.map((index) => turns[index].id) : [turns.at(-1).id],
  }));
}

export async function acceptanceCases() {
  const cases = z.array(Case).length(50).parse(JSON.parse(await readFile(casesPath, "utf8")));
  for (const key of ["id", "description"]) {
    if (new Set(cases.map((c) => normalizeArabic(c[key]))).size !== cases.length) throw new Error(`duplicate acceptance case ${key}`);
  }
  for (const c of cases) {
    if ((c.maximum_questions ?? Infinity) < (c.minimum_questions ?? 0)) throw new Error(`invalid question range: ${c.id}`);
    if ((c.expected === "emergency") !== (c.expected_rule !== undefined)) throw new Error(`inconsistent expected opening rule: ${c.id}`);
  }
  return cases;
}

async function sourceFiles(path) {
  const entries = await readdir(path, { withFileTypes: true });
  const files = await Promise.all(entries.map((entry) => {
    const child = join(path, entry.name);
    return entry.isDirectory() ? sourceFiles(child) : (entry.name.endsWith(".ts") ? [child] : []);
  }));
  return files.flat();
}

export async function acceptanceSignature(models, provider = "groq") {
  const shared = fileURLToPath(new URL("../../supabase/functions/_shared/", import.meta.url));
  const edge = fileURLToPath(new URL("../../supabase/functions/interview-turn/index.ts", import.meta.url));
  const files = [casesPath, join(dir, "acceptance.mjs"), join(dir, "run.mjs"), edge, ...(await sourceFiles(shared)).sort()];
  if (provider === "gemini") files.push(join(dir, "gemini.mjs"));
  const hash = createHash("sha256").update(JSON.stringify({ provider, models }));
  for (const file of files) hash.update(await readFile(file));
  return hash.digest("hex").slice(0, 16);
}

async function readResults(path, signature) {
  try {
    const lines = (await readFile(path, "utf8")).trim().split("\n").filter(Boolean);
    const results = lines.map((line) => JSON.parse(line));
    const latest = new Map(results.filter((record) => record.signature === signature).map((record) => [record.id, record]));
    return [...latest.values()];
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
}

export async function previousResults(path, signature, retryFailed) {
  const results = await readResults(path, signature);
  return new Set(results.filter((record) => !retryFailed || !record.issues.length).map((record) => record.id));
}

export async function acceptanceProgress(path, signature) {
  const results = await readResults(path, signature);
  const passed = results.filter((record) => !record.issues.length);
  return {
    recorded: results.length,
    passed: passed.length,
    simpleStop: passed.some((record) => record.profile === "simple" && record.outcome === "completed" && record.questions >= 3 && record.questions <= 6),
    complexStop: passed.some((record) => record.profile === "complex" && record.outcome === "completed" && record.questions >= 11),
  };
}

export async function saveAcceptanceResult(path, signature, result) {
  await appendFile(path, JSON.stringify({ signature, ...result }) + "\n", "utf8");
}

function answeredIds(turns) {
  return new Set(turns.filter((turn) => turn.answer?.trim()).map((turn) => turn.id));
}

export function validatedSummary(raw, turns) {
  const parsed = Summary.safeParse(raw);
  if (!parsed.success) return null;
  return invalidSources(collectSources(parsed.data), answeredIds(turns)).length ? null : parsed.data;
}

export function acceptanceResult({ fixture, turns, state, alerts, summary, summaryMode, outcome, stopReason, questions, tokens, rejections }) {
  const issues = [];
  if (outcome !== fixture.expected) issues.push(`expected_${fixture.expected}_got_${outcome}`);
  if (outcome === "completed" && !["complete", "no_new_info", "patient_fatigue"].includes(stopReason)) issues.push("invalid_stop_reason");
  if (fixture.expected_rule !== undefined && !alerts.some((alert) => alert.rule === fixture.expected_rule)) issues.push("missing_expected_rule");
  if (questions < (fixture.minimum_questions ?? 0)) issues.push("stopped_early");
  if (questions > (fixture.maximum_questions ?? Infinity)) issues.push("stopped_late");
  for (const [i, turn] of turns.entries()) {
    if (i && !validateQuestion(turn.question, turns.slice(0, i).map((previous) => previous.question)).ok) issues.push(`invalid_question_${turn.id}`);
  }
  if (invalidSources(collectSources(state), answeredIds(turns)).length) issues.push("invalid_case_sources");

  if (!validatedSummary(summary, turns)) {
    issues.push("missing_or_invalid_summary");
  } else {
    const lines = [summary.chief_complaint, ...summary.history, summary.medications, summary.allergies,
      summary.chronic_conditions, ...summary.red_flags, ...summary.unclear, summary.patient_concern].filter(Boolean);
    const answers = new Map(turns.map((turn) => [turn.id, normalizeArabic(turn.answer ?? "")]));
    if (lines.some((line) => !line.text.trim())) issues.push("empty_summary_statement");
    if (outcome === "completed" && lines.some((line) => findBannedPhrase(line.text))) issues.push("banned_phrase_in_summary");
    for (const field of ["medications", "allergies", "chronic_conditions"]) {
      if (!summary[field] && turns.some((turn) => turn.field === field && turn.answer?.trim())) issues.push(`omitted_mandatory_field:${field}`);
    }
    for (const fact of fixture.expected_facts) {
      const keywords = fact.keywords.map(normalizeArabic).filter(Boolean);
      const mentioned = (text) => keywords.some((keyword) => text.includes(keyword));
      const supported = lines.some((line) => line.status !== "unknown" && mentioned(normalizeArabic(line.text)) &&
        line.sources.some((source) => mentioned(answers.get(source) ?? "")));
      if (!supported) issues.push(`missing_fact:${fact.label}`);
    }
  }
  return { id: fixture.id, profile: fixture.profile, outcome, stopReason, questions, tokens, issues, rejections, summaryMode, alerts, turns, summary };
}

export function fallbackSummary(turns, alerts) {
  const rows = turns.map((turn, index) => ({
    id: index + 1, seq: index + 1, kind: "fixture", field: turn.field,
    question_text: turn.question, answer_text: turn.answer, options: [], input_mode: "text",
  }));
  return templateSummary(rows, alerts.map(({ text, sources }) => ({ text, sources })));
}
