// مختبر التعليمات: يشغّل دورة المقابلة على حالات وهمية مع Groq، بإجابات «المريض» من ملف الحالة.
// npm run prompt-lab -- [--dry-run] [--case cases/abdominal-pain.json]
import { readdir, readFile } from "node:fs/promises";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { buildInterviewMessages } from "../../supabase/functions/_shared/prompts/interview-turn.ts";
import { validateQuestion } from "../../supabase/functions/_shared/validators.ts";

const dir = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const dry = args.includes("--dry-run");
const only = args.includes("--case") ? args[args.indexOf("--case") + 1] : null;
const key = process.env.GROQ_API_KEY;
const model = (process.env.AI_TEXT_MODELS ?? "openai/gpt-oss-120b").split(",")[0].trim();
if (!dry && !key) { console.error("GROQ_API_KEY missing (or use --dry-run)"); process.exit(1); }

const files = only ? [only] : (await readdir(join(dir, "cases"))).filter((f) => f.endsWith(".json")).map((f) => join("cases", f));

for (const file of files) {
  const c = JSON.parse(await readFile(join(dir, file), "utf8"));
  console.log(`\n═══ ${c.title} ═══`);
  const turns = [{ id: "t1", question: "احكِ لنا بكلامك: ما الذي تشكو منه، ومتى بدأ؟", answer: c.description }];
  let state = {};
  const answers = [...c.answers];

  for (let i = 0; i < 30; i++) {
    const messages = buildInterviewMessages({ age: c.age, sex: c.sex, caseState: state, turns, mandatoryFields: ["medications", "allergies", "chronic_conditions"] });
    if (dry) { console.log(messages[1].content); break; }

    const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model, messages, temperature: 0.2, response_format: { type: "json_object" } }),
    });
    if (!res.ok) { console.error("HTTP", res.status, await res.text()); break; }
    const data = await res.json();
    const out = JSON.parse(data.choices[0].message.content);
    state = out.case_state;
    if (out.ai_red_flag) console.log(`  ⚠ ai_red_flag: ${out.ai_red_flag.reason}`);
    if (out.stop || !out.next_question) {
      console.log(`  ■ stop: ${out.stop_reason} · completeness ${out.completeness} · ${turns.length} turns`);
      break;
    }
    const q = out.next_question;
    const v = validateQuestion(q.text, turns.map((t) => t.question));
    console.log(`  ${turns.length + 1}. ${q.text}${q.options.length ? `  [${q.options.join(" | ")}]` : ""}${v.ok ? "" : `  ✗ ${v.reason}`}`);
    const a = answers.shift() ?? "ما اعرف";
    console.log(`     ↳ ${a}`);
    turns.push({ id: `t${turns.length + 1}`, question: q.text, answer: a });
    await new Promise((r) => setTimeout(r, 2500));
  }
  if (!dry) console.log("  case_state:", JSON.stringify(state, null, 0).slice(0, 600));
}
