// اختبار قبول المرحلة 2 على المكدس المحلي (supabase start + supabase functions serve).
// ينشئ طبيبًا وعيادة ومواعيد وهمية، ويختبر الرابط وسنة الميلاد والقفل والانتهاء والموافقة، ثم يحذف كل ما أنشأه.
// الاستخدام (المفاتيح المحلية من `npx supabase status -o env`):
//   node scripts/e2e/phase2.mjs
// لا يعمل على السحابة: يرفض أي API_URL غير محلي.
import { execSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";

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

async function req(path, { method = "POST", key = ANON, bearer, body, headers = {} } = {}) {
  const r = await fetch(`${API}${path}`, {
    method,
    headers: { apikey: key, Authorization: `Bearer ${bearer ?? key}`, "Content-Type": "application/json", ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await r.text();
  let data; try { data = JSON.parse(text); } catch { data = text; }
  return { status: r.status, data };
}
const admin = (path, opts) => req(path, { key: SERVICE, ...opts });
const session = (token, action, birth_year) => req("/functions/v1/patient-session", { body: { token, action, birth_year } });
const apptRow = async (id) => (await admin(`/rest/v1/appointments?id=eq.${id}&select=*`, { method: "GET" })).data[0];

// ───────── تجهيز ─────────
const email = `e2e-${randomBytes(4).toString("hex")}@test.local`;
const password = randomBytes(16).toString("hex");
const user = await admin("/auth/v1/admin/users", { body: { email, password, email_confirm: true } });
const userId = user.data.id;
let clinicId = null;
try {
  const signIn = await req("/auth/v1/token?grant_type=password", { body: { email, password } });
  const jwt = signIn.data.access_token;
  const rpc = (fn, args) => req(`/rest/v1/rpc/${fn}`, { bearer: jwt, body: args });

  clinicId = (await rpc("bootstrap_clinic", { p_clinic_name: "عيادة اختبار وهمية", p_display_name: "طبيب وهمي" })).data;
  const newAppt = async () => {
    const r = await rpc("create_appointment", {
      p_patient_name: "مريض وهمي", p_birth_year: 1990, p_scheduled_at: new Date(Date.now() + 3600e3).toISOString(), p_sex: "male",
    });
    return r.data[0];
  };

  console.log("\nالرابط");
  const a1 = await newAppt();
  check(typeof a1?.token === "string" && a1.token.length >= 32, "create_appointment يرجع رمزًا خامًا مرة واحدة");
  const row1 = await apptRow(a1.appointment_id);
  check(row1.token_hash === createHash("sha256").update(a1.token).digest("hex") && row1.token_hash !== a1.token, "القاعدة تحفظ بصمة SHA-256 فقط");
  const open = await session(a1.token, "open");
  check(open.status === 200 && open.data.verified === false && open.data.clinic_name === "عيادة اختبار وهمية", "فتح الرابط يعرض اسم العيادة دون تحقق");
  const bad = await session("0".repeat(48), "open");
  check(bad.status === 404 && bad.data.error === "bad_token", "رمز غير موجود يُرفض", JSON.stringify(bad.data));

  console.log("\nسنة الميلاد والقفل");
  for (let i = 1; i <= 4; i++) {
    const r = await session(a1.token, "verify", 1991);
    check(r.status === 403 && r.data.error === "wrong_birth_year" && r.data.message.includes(String(5 - i)), `محاولة خاطئة ${i}: رفض مع العدد المتبقي`, JSON.stringify(r.data));
  }
  const fifth = await session(a1.token, "verify", 1991);
  check(fifth.status === 403 && fifth.data.error === "locked", "المحاولة الخاطئة الخامسة تقفل الرابط", JSON.stringify(fifth.data));
  const sixth = await session(a1.token, "verify", 1990);
  check(sixth.status === 410 && sixth.data.error === "locked", "المحاولة السادسة مرفوضة حتى بالسنة الصحيحة", JSON.stringify(sixth.data));

  console.log("\nمحاولات متزامنة (تخمين سريع)");
  const a2 = await newAppt();
  const guesses = await Promise.all(Array.from({ length: 30 }, (_, i) => session(a2.token, "verify", 1950 + i)));
  const evaluated = guesses.filter((g) => g.data.error === "wrong_birth_year" || (g.status === 403 && g.data.error === "locked")).length;
  const row2 = await apptRow(a2.appointment_id);
  check(evaluated <= 5, `30 تخمينًا متزامنًا: لا يُقيَّم أكثر من 5 (قُيِّم ${evaluated})`);
  check(row2.failed_attempts >= 5 && !row2.verified_at, `الرابط مقفل بعدها (failed_attempts=${row2.failed_attempts})`);

  console.log("\nالانتهاء");
  const a3 = await newAppt();
  await admin(`/rest/v1/appointments?id=eq.${a3.appointment_id}`, { method: "PATCH", body: { link_expires_at: new Date(Date.now() - 60e3).toISOString() } });
  const exp = await session(a3.token, "open");
  check(exp.status === 410 && exp.data.error === "expired", "الرابط المنتهي يُرفض", JSON.stringify(exp.data));

  console.log("\nالتحقق الصحيح والموافقة المخفية");
  const a4 = await newAppt();
  const ok = await session(a4.token, "verify", 1990);
  check(ok.status === 200 && ok.data.status === "in_progress" && ok.data.question?.kind === "free_description", "السنة الصحيحة تبدأ المقابلة بسؤال الوصف الحر", JSON.stringify(ok.data).slice(0, 200));
  const row4 = await apptRow(a4.appointment_id);
  check(!!row4.verified_at && !!row4.consent_recorded_at && !!row4.consent_text_version, `تُسجَّل الموافقة ونسختها (${row4.consent_text_version})`);
  const resume = await session(a4.token, "verify", 0);
  check(resume.status === 200 && resume.data.question?.seq === 1, "الاستئناف بالرابط بعد التحقق دون إعادة السنة");

  console.log("\nإعادة إصدار الرابط");
  const newToken = (await rpc("reissue_link", { p_appointment: a1.appointment_id })).data;
  const oldLink = await session(a1.token, "open");
  check(oldLink.status === 404, "الرابط القديم يبطل بعد إعادة الإصدار");
  const reopened = await session(newToken, "open");
  check(reopened.status === 200, "الرابط الجديد يعمل ويُصفَّر عداد المحاولات", JSON.stringify(reopened.data));
} finally {
  // تنظيف: حذف العيادة (يحذف المواعيد وما يتبعها) والمستخدم.
  if (clinicId) await admin(`/rest/v1/clinics?id=eq.${clinicId}`, { method: "DELETE" });
  if (userId) await admin(`/auth/v1/admin/users/${userId}`, { method: "DELETE" });
}

console.log(`\n${passed} نجح · ${failed} فشل`);
process.exit(failed ? 1 : 0);
