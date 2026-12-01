// اختبار قبول المرحلة 3: المقابلة بلا ذكاء + علامات الخطر بالقواعد.
// يتطلب: supabase start، و supabase functions serve بملف بيئة مفتاح Groq فيه فارغ
// (ليثبت أن المقابلة تكتمل دون أي ذكاء). ينشئ بيانات وهمية ويحذفها في النهاية. محلي فقط.
//   node scripts/e2e/phase3.mjs
import { execSync } from "node:child_process";
import { randomBytes } from "node:crypto";

const env = Object.fromEntries(
  execSync("npx supabase status -o env", { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] })
    .split("\n").map((l) => l.match(/^([A-Z_]+)="?(.*?)"?$/)).filter(Boolean).map((m) => [m[1], m[2]]),
);
const API = env.API_URL;
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(API ?? "")) throw new Error(`refusing non-local API_URL: ${API}`);
const SERVICE = env.SERVICE_ROLE_KEY;
const ANON = env.ANON_KEY;

let passed = 0, failed = 0;
const check = (ok, name, detail = "") => {
  if (ok) { passed++; console.log(`  ✓ ${name}`); } else { failed++; console.log(`  ✗ ${name} ${detail}`); }
};
async function req(path, { method = "POST", key = ANON, bearer, body } = {}) {
  const r = await fetch(`${API}${path}`, {
    method,
    headers: { apikey: key, Authorization: `Bearer ${bearer ?? key}`, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await r.text();
  let data; try { data = JSON.parse(text); } catch { data = text; }
  return { status: r.status, data };
}
const admin = (path, opts) => req(path, { key: SERVICE, ...opts });
const get = async (path) => (await admin(path, { method: "GET" })).data;
const turn = (token, answer, extra = {}) => req("/functions/v1/interview-turn", { body: { token, answer, input_mode: "text", ...extra } });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const email = `e2e3-${randomBytes(4).toString("hex")}@test.local`;
const password = randomBytes(16).toString("hex");
const user = await admin("/auth/v1/admin/users", { body: { email, password, email_confirm: true } });
let clinicId = null;
try {
  const jwt = (await req("/auth/v1/token?grant_type=password", { body: { email, password } })).data.access_token;
  const rpc = (fn, args) => req(`/rest/v1/rpc/${fn}`, { bearer: jwt, body: args });
  clinicId = (await rpc("bootstrap_clinic", { p_clinic_name: "عيادة اختبار وهمية", p_display_name: "طبيب وهمي" })).data;
  const start = async (sex = "male") => {
    const a = (await rpc("create_appointment", {
      p_patient_name: "مريض وهمي", p_birth_year: 1985, p_scheduled_at: new Date(Date.now() + 3600e3).toISOString(), p_sex: sex,
    })).data[0];
    const v = await req("/functions/v1/patient-session", { body: { token: a.token, action: "verify", birth_year: 1985 } });
    return { ...a, first: v.data };
  };

  console.log("\nمقابلة كاملة بلا ذكاء");
  const a = await start();
  check(a.first.question?.kind === "free_description", "تبدأ بسؤال الوصف الحر");
  let r = await turn(a.token, "تعبان من أسبوع وعندي كحة خفيفة");
  const kinds = [];
  const fields = [];
  let guard = 0;
  while (r.data.status === "in_progress" && r.data.question && guard++ < 20) {
    kinds.push(r.data.question.kind);
    fields.push(r.data.question.text);
    const q = r.data.question;
    if (guard === 2) {
      // انقطاع اتصال: الاستئناف يرجع نفس السؤال المفتوح
      const resume = await req("/functions/v1/patient-session", { body: { token: a.token, action: "verify", birth_year: 0 } });
      check(resume.data.question?.seq === q.seq, "الاستئناف بعد الانقطاع يرجع آخر سؤال مفتوح");
    }
    r = await turn(a.token, q.options?.[0] ?? "لا");
  }
  check(r.data.status === "completed", `المقابلة تكتمل (${kinds.length} سؤالًا بعد الوصف)`, JSON.stringify(r.data).slice(0, 200));
  check(kinds.length > 0 && kinds.every((k) => k === "fallback" || k === "mandatory"), `الأسئلة احتياطية ثم إلزامية فقط (${[...new Set(kinds)].join("، ")})`);
  check(kinds.lastIndexOf("fallback") < kinds.indexOf("mandatory"), "الإلزامية بعد الاحتياطية");
  check(kinds.filter((k) => k === "mandatory").length === 4, "الأسئلة الإلزامية الأربعة كلها سُئلت");
  check(new Set(fields).size === fields.length, "لا سؤال مكرر");

  const turns = await get(`/rest/v1/turns?appointment_id=eq.${a.appointment_id}&select=seq,answer_text&order=seq`);
  check(turns.length === kinds.length + 1 && turns.every((t) => t.answer_text), `كل إجابة محفوظة (${turns.length})`);

  let summary = null;
  for (let i = 0; i < 20 && !summary; i++) { summary = (await get(`/rest/v1/summaries?appointment_id=eq.${a.appointment_id}&select=*`))[0]; if (!summary) await sleep(500); }
  check(summary?.model === "template", `ملخص من القالب (${summary?.model})`);
  const ids = new Set(turns.map((t) => `t${t.seq}`));
  const sources = JSON.stringify(summary?.content ?? {}).match(/"t\d+"/g)?.map((s) => s.slice(1, -1)) ?? [];
  check(sources.length > 0 && sources.every((s) => ids.has(s)), "كل جملة في الملخص لها مصدر موجود");
  const appt = (await get(`/rest/v1/appointments?id=eq.${a.appointment_id}&select=status,completed_at`))[0];
  check(appt.status === "completed" && !!appt.completed_at, "حالة الموعد: مكتمل");

  console.log("\nعلامات الخطر بالقواعد");
  const rules = await get(`/rest/v1/red_flag_rules?clinic_id=eq.${clinicId}&select=id,label,groups`);
  check(rules.length === 10, `قواعد العيادة الافتراضية (${rules.length})`);
  for (const rule of rules) {
    const phrase = rule.groups.map((g) => g[0]).join(" و");
    const e = await start();
    const res = await turn(e.token, `من الصبح ${phrase}`);
    const ok = res.data.status === "emergency" && typeof res.data.message === "string" && !!res.data.emergency_phone;
    const ev = await get(`/rest/v1/red_flag_events?appointment_id=eq.${e.appointment_id}&select=rule_id,source`);
    const st = (await get(`/rest/v1/appointments?id=eq.${e.appointment_id}&select=status`))[0].status;
    check(ok && ev.some((x) => x.rule_id === rule.id && x.source === "rule") && st === "emergency",
      `«${rule.label}» ← شاشة الطوارئ، والحدث مسجّل، والموعد طارئ`, JSON.stringify(res.data).slice(0, 150));
    const after = await turn(e.token, "طيب");
    check(after.data.status === "emergency" && !after.data.question, `«${rule.label}»: لا أسئلة بعد الطوارئ`);
  }

  console.log("\nقاعدة في إجابة لاحقة (ليست الأولى)");
  const l = await start();
  await turn(l.token, "عندي صداع من يومين");
  const late = await turn(l.token, "امس اغمي علي في البيت");
  check(late.data.status === "emergency", "علامة خطر في إجابة لاحقة توقف المقابلة");
  const lateEv = await get(`/rest/v1/red_flag_events?appointment_id=eq.${l.appointment_id}&select=turn_seqs`);
  check(lateEv.length > 0 && lateEv.every((x) => JSON.stringify(x.turn_seqs) === "[2]"),
    "الحدث يحفظ رقم الإجابة التي أطلقته (t2 لا t1)", JSON.stringify(lateEv));
  let lateSum = null;
  for (let i = 0; i < 20 && !lateSum; i++) { lateSum = (await get(`/rest/v1/summaries?appointment_id=eq.${l.appointment_id}&select=content`))[0]; if (!lateSum) await sleep(500); }
  const flagSources = (lateSum?.content?.red_flags ?? []).flatMap((r) => r.sources);
  check(flagSources.length > 0 && flagSources.every((s) => s === "t2"),
    "ملخص القالب ينسب علامة الخطر للإجابة التي أطلقتها", JSON.stringify(lateSum?.content?.red_flags));
} finally {
  if (clinicId) await admin(`/rest/v1/clinics?id=eq.${clinicId}`, { method: "DELETE" });
  if (user.data?.id) await admin(`/auth/v1/admin/users/${user.data.id}`, { method: "DELETE" });
}

console.log(`\n${passed} نجح · ${failed} فشل`);
process.exit(failed ? 1 : 0);
