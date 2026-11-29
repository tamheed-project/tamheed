// تقييم Whisper على تسجيلات يمنية: WER وCER بعد التطبيع.
import { readdir, readFile, writeFile } from "node:fs/promises";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const dir = dirname(fileURLToPath(import.meta.url));
const key = process.env.GROQ_API_KEY;
const model = process.env.AI_STT_MODEL ?? "whisper-large-v3";
if (!key) { console.error("GROQ_API_KEY missing"); process.exit(1); }

const norm = (s) => s
  .replace(/[ؐ-ًؚ-ٰٟـ]/g, "")
  .replace(/[إأآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه")
  .replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();

function editDistance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
const rate = (ref, hyp) => (ref.length ? editDistance(ref, hyp) / ref.length : 0);

const refs = JSON.parse(await readFile(join(dir, "references.json"), "utf8"));
const files = (await readdir(join(dir, "audio"))).filter((f) => refs[f]);
const results = [];

for (const f of files) {
  const form = new FormData();
  form.append("file", new Blob([await readFile(join(dir, "audio", f))]), f);
  form.append("model", model);
  form.append("language", "ar");
  form.append("temperature", "0");
  const res = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
    method: "POST", headers: { Authorization: `Bearer ${key}` }, body: form,
  });
  if (!res.ok) { console.error(f, res.status); continue; }
  const { text } = await res.json();
  const r = norm(refs[f]), h = norm(text);
  const row = { file: f, wer: rate(r.split(" "), h.split(" ")), cer: rate([...r], [...h]), hypothesis: text };
  results.push(row);
  console.log(`${f}  WER ${(row.wer * 100).toFixed(1)}%  CER ${(row.cer * 100).toFixed(1)}%`);
  await new Promise((r) => setTimeout(r, 3500)); // 20 طلبًا/دقيقة
}

const avg = (k) => results.reduce((s, r) => s + r[k], 0) / (results.length || 1);
console.log(`\n${results.length} files · avg WER ${(avg("wer") * 100).toFixed(1)}% · avg CER ${(avg("cer") * 100).toFixed(1)}%`);
console.log("قيّم أيضًا يدويًا: هل فُهم المعنى الطبي؟ سجّل القرار في docs/DECISIONS.md");
await writeFile(join(dir, "results.json"), JSON.stringify({ model, date: new Date().toISOString(), results }, null, 2));
