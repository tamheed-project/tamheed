// اختبار قبول «الفريق» (المرحلة 6): دالة manage-staff.
// يتطلب: supabase start و supabase functions serve. ينشئ بيانات وهمية ويحذفها في النهاية. محلي فقط.
//   node scripts/e2e/phase6-team.mjs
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
const signIn = async (email, password) => (await req("/auth/v1/token?grant_type=password", { body: { email, password } })).data.access_token;
const staffFn = (jwt, body) => req("/functions/v1/manage-staff", { bearer: jwt, body });
const tag = randomBytes(4).toString("hex");

const users = [];
async function makeDoctor(label) {
  const email = `e2e6-${label}-${tag}@test.local`;
  const password = randomBytes(16).toString("hex");
  const u = await admin("/auth/v1/admin/users", { body: { email, password, email_confirm: true } });
  users.push(u.data.id);
  const jwt = await signIn(email, password);
  const clinic = (await req("/rest/v1/rpc/bootstrap_clinic", { bearer: jwt, body: { p_clinic_name: `عيادة ${label}`, p_display_name: `طبيب ${label}` } })).data;
  return { id: u.data.id, email, jwt, clinic };
}

const clinics = [];
try {
  const a = await makeDoctor("a"); clinics.push(a.clinic);
  const b = await makeDoctor("b"); clinics.push(b.clinic);

  console.log("\nالدخول والتحقق");
  check((await staffFn(ANON, { action: "list" })).status === 401, "بلا مستخدم: مرفوض");
  check((await staffFn(a.jwt, { action: "add", email: "ليس بريدًا", display_name: "س" })).status === 400, "مدخلات خاطئة: 400");

  console.log("\nالعرض والإضافة");
  const list0 = await staffFn(a.jwt, { action: "list" });
  check(list0.status === 200 && list0.data.members.length === 1 && list0.data.members[0].role === "doctor"
    && list0.data.members[0].email === a.email, "الطبيب يرى نفسه فقط ومعه بريده");

  const recEmail = `e2e6-rec-${tag}@test.local`;
  const added = await staffFn(a.jwt, { action: "add", email: recEmail.toUpperCase(), display_name: "موظف وهمي" });
  check(added.status === 200 && typeof added.data.temp_password === "string" && added.data.temp_password.length === 12,
    "إضافة موظف استقبال تعيد كلمة مرور مؤقتة", JSON.stringify(added.data).slice(0, 120));
  if (added.data.user_id) users.push(added.data.user_id);
  check(added.data.email === recEmail, "البريد يُحفظ بأحرف صغيرة");
  const row = (await admin(`/rest/v1/staff?user_id=eq.${added.data.user_id}&select=clinic_id,role`, { method: "GET" })).data[0];
  check(row?.clinic_id === a.clinic && row?.role === "reception", "الموظف في عيادة الطبيب بدور استقبال");
  const recUser = (await admin(`/auth/v1/admin/users/${added.data.user_id}`, { method: "GET" })).data;
  check(recUser?.user_metadata?.must_change_password === true, "الحساب الجديد مُعلَّم لتغيير كلمة المرور المؤقتة");

  console.log("\nموظف الاستقبال");
  const recJwt = await signIn(recEmail, added.data.temp_password);
  check(!!recJwt, "يدخل بكلمة المرور المؤقتة");
  check((await staffFn(recJwt, { action: "list" })).status === 403, "لا يستخدم إدارة الفريق");
  const turns = await req("/rest/v1/turns?select=id", { method: "GET", bearer: recJwt });
  check(turns.status === 200 && Array.isArray(turns.data) && turns.data.length === 0, "لا يقرأ أي محتوى طبي (RLS)");

  console.log("\nالحماية");
  const dup = await staffFn(a.jwt, { action: "add", email: b.email, display_name: "دخيل" });
  check(dup.status === 409, "بريد موجود (طبيب عيادة أخرى) لا يُربط بالعيادة", String(dup.status));
  const bStaff = (await admin(`/rest/v1/staff?user_id=eq.${b.id}&select=clinic_id`, { method: "GET" })).data[0];
  check(bStaff?.clinic_id === b.clinic, "طبيب العيادة الأخرى بقي في عيادته");
  check((await staffFn(b.jwt, { action: "remove", user_id: added.data.user_id })).status === 404, "طبيب عيادة أخرى لا يحذف موظفنا");
  check((await staffFn(a.jwt, { action: "remove", user_id: a.id })).status === 403, "الطبيب لا يحذف نفسه");
  check((await staffFn(a.jwt, { action: "remove", user_id: b.id })).status === 404, "ولا يحذف طبيب عيادة أخرى");

  console.log("\nالحذف");
  const rm = await staffFn(a.jwt, { action: "remove", user_id: added.data.user_id });
  check(rm.status === 200, "الطبيب يحذف موظف الاستقبال");
  check(!(await signIn(recEmail, added.data.temp_password)), "الموظف المحذوف لا يدخل");
  const list1 = await staffFn(a.jwt, { action: "list" });
  check(list1.data.members?.length === 1, "القائمة عادت للطبيب وحده");

  const audit = (await admin(`/rest/v1/audit_log?clinic_id=eq.${a.clinic}&select=action`, { method: "GET" })).data.map((x) => x.action);
  check(audit.includes("add_staff") && audit.includes("remove_staff"), "الإضافة والحذف في audit_log");
} finally {
  for (const c of clinics) if (c) await admin(`/rest/v1/clinics?id=eq.${c}`, { method: "DELETE" });
  for (const u of users) await admin(`/auth/v1/admin/users/${u}`, { method: "DELETE" });
}

console.log(`\n${passed} نجح · ${failed} فشل`);
process.exit(failed ? 1 : 0);
