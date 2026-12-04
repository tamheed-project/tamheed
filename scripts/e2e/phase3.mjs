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
  const sysFields = [];
  let guard = 0;
  while (r.data.status === "in_progress" && r.data.question && guard++ < 20) {
    kinds.push(r.data.question.kind);
    fields.push(r.data.question.text);
    const q = r.data.question;
    if (q.kind === "system") sysFields.push(q.text);
    if (guard === 2) {
      // انقطاع اتصال: الاستئناف يرجع نفس السؤال المفتوح
      const resume = await req("/functions/v1/patient-session", { body: { token: a.token, action: "verify", birth_year: 0 } });
      check(resume.data.question?.seq === q.seq, "الاستئناف بعد الانقطاع يرجع آخر سؤال مفتوح");
    }
    r = await turn(a.token, q.options?.[0] ?? "لا");
  }
  check(r.data.status === "completed", `المقابلة تكتمل (${kinds.length} سؤالًا بعد الوصف)`, JSON.stringify(r.data).slice(0, 200));
  check(kinds.every((k) => ["system", "fallback", "mandatory"].includes(k)), `بلا ذكاء: نظام واحتياطية وإلزامية فقط (${[...new Set(kinds)].join("، ")})`);
  check(kinds[0] === "system" && /الحين/.test(fields[0]), "بعد الوصف مباشرة: سؤال «لماذا الآن» الثابت");
  check(!kinds.includes("recap"), "لا ملخص للتأكيد بلا ذكاء (لا حالة مبنية)");
  // بنك الاحتياطي فيه سؤال concern، فلا يكرره النظام: يُسأل مرة واحدة أيًّا كان مصدره، وقبل الإلزامية.
  const concernIdx = fields.map((f, i) => (/يقلقك|شاغل بالك/.test(f) ? i : -1)).filter((i) => i >= 0);
  check(concernIdx.length === 1 && concernIdx[0] < kinds.indexOf("mandatory"), `سؤال «ما يقلقك» مرة واحدة وقبل الإلزامية (${concernIdx.length})`);
  check(sysFields.length === 1, `بلا ذكاء: سؤال نظام واحد فقط، «لماذا الآن» (${sysFields.length})`);
  check(kinds.lastIndexOf("fallback") < kinds.indexOf("mandatory"), "الإلزامية بعد الاحتياطية");
  check(kinds.filter((k) => k === "mandatory").length === 4, "الأسئلة الإلزامية الأربعة كلها سُئلت");
  check(new Set(fields).size === fields.length, "لا سؤال مكرر");

  const turns = await get(`/rest/v1/turns?appointment_id=eq.${a.appointment_id}&select=seq,answer_text&order=seq`);
  check(turns.length === kinds.length + 1 && turns.every((t) => t.answer_text), `كل إجابة محفوظة (${turns.length})`);

  let summary = null;
  for (let i = 0; i < 20 && !summary; i++) { summary = (await get(`/rest/v1/summaries?appointment_id=eq.${a.appointment_id}&select=*`))[0]; if (!summary) await sleep(500); }
  check(summary?.model === "template", `ملخص من القالب (${summary?.model})`);
  check(summary?.content?.patient_concern === null, "إجابة «لا» على سؤال القلق لا تُكتب همًّا للمريض", JSON.stringify(summary?.content?.patient_concern));
  check(Array.isArray(summary?.content?.not_covered), "الملخص فيه قائمة «لم يُسأل عنه» يحسبها الخادم");
  const ids = new Set(turns.map((t) => `t${t.seq}`));
  const sources = JSON.stringify(summary?.content ?? {}).match(/"t\d+"/g)?.map((s) => s.slice(1, -1)) ?? [];
  check(sources.length > 0 && sources.every((s) => ids.has(s)), "كل جملة في الملخص لها مصدر موجود");
  const appt = (await get(`/rest/v1/appointments?id=eq.${a.appointment_id}&select=status,completed_at`))[0];
  check(appt.status === "completed" && !!appt.completed_at, "حالة الموعد: مكتمل");

  console.log("\nالختام الآمن مع حالة مبنية مسبقًا");
  // صف case_states يُنشأ مع الموعد، فالبذر تحديث لا إدراج.
  const seedState = async (apptId) => admin(`/rest/v1/case_states?appointment_id=eq.${apptId}`, {
    method: "PATCH",
    body: { completeness: 60, state: {
      chief_complaint: { value: "ألم في البطن", sources: ["t1"] }, onset: { value: "من 3 أيام", sources: ["t1"] },
      fields: [{ key: "note", label: "التقييم", value: "الصداع سببه الجيوب الأنفية", sources: ["t1"], status: "reported", origin: "system" }],
      medications: null, allergies: { value: "لا توجد حساسية", sources: ["t1"] }, chronic_conditions: null, symptom_tags: [], unclear: [], plan: ["severity", "danger_signs_abdomen"],
    } },
  });
  const isConcern = (question) => !!question && /يقلقك|شاغل بالك/.test(question.text);
  const runToConcern = async (token, first) => {
    let x = await turn(token, first);
    let g = 0;
    while (x.data.status === "in_progress" && x.data.question && !isConcern(x.data.question) && g++ < 20) x = await turn(token, x.data.question.options?.[0] ?? "لا");
    return x;
  };
  const rc = await start();
  await turn(rc.token, "بطني يوجعني من 3 أيام");
  const seeded = await seedState(rc.appointment_id);
  if (seeded.status >= 300) console.log("  seed:", seeded.status, JSON.stringify(seeded.data).slice(0, 300));
  let rr = await runToConcern(rc.token, "زاد عن قبل");
  const rq = rr.data.question;
  check(isConcern(rq) && rq.ai === false && ["system", "fallback"].includes(rq.kind), "سؤال ختام ثابت للمريض", JSON.stringify(rq).slice(0, 150));
  check(!JSON.stringify(rq ?? {}).includes("الجيوب الأنفية"), "استنتاج النموذج لا يظهر للمريض");
  rr = await turn(rc.token, "الألم من أسبوع مش من 3 أيام");
  const afterConcern = [];
  let g2 = 0;
  while (rr.data.status === "in_progress" && g2++ < 10) { afterConcern.push(rr.data.question.kind); rr = await turn(rc.token, rr.data.question.options?.[0] ?? "لا"); }
  check(!afterConcern.includes("recap"), "لا يُعرض الملخص المولّد بعد الإضافة");
  check(rr.data.status === "completed" && afterConcern.filter((k) => k === "mandatory").length === 4, "تبقى الأسئلة الإلزامية رغم استنتاج النموذج عن الحساسية");
  let rsum = null;
  for (let i = 0; i < 20 && !rsum; i++) { rsum = (await get(`/rest/v1/summaries?appointment_id=eq.${rc.appointment_id}&select=content`))[0]; if (!rsum) await sleep(500); }
  const concernTurn = (await get(`/rest/v1/turns?appointment_id=eq.${rc.appointment_id}&field=eq.concern&select=seq`))[0];
  check(rsum?.content?.patient_concern?.text.includes("من أسبوع") && rsum.content.patient_concern.sources.includes(`t${concernTurn?.seq}`),
    "إضافة المريض في ملخص الطبيب بمصدرها");
  // severity أُجيب في بنك الاحتياطي فيُعدّ مغطى؛ يبقى بند علامات الخطر وحده.
  check(JSON.stringify(rsum?.content?.not_covered) === JSON.stringify(["علامات الخطر الخاصة بالشكوى"]),
    "«لم يُسأل عنه» يعرض بند الخطة الذي لم يُسأل، لا ما أُجيب", JSON.stringify(rsum?.content?.not_covered));

  const rf = await start();
  await turn(rf.token, "بطني يوجعني من 3 أيام");
  await seedState(rf.appointment_id);
  await runToConcern(rf.token, "زاد عن قبل");
  const rfr = await turn(rf.token, "صح بس نسيت اقول امس تقيأت دم");
  check(rfr.data.status === "emergency", "علامة خطر في إضافة المريض عند الختام تعرض الطوارئ");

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
