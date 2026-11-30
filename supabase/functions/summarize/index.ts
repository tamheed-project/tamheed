// إعادة توليد الملخص بطلب الطبيب.
import { serviceClient, userClient } from "../_shared/db.ts";
import { fail, json, preflight, serve } from "../_shared/http.ts";
import { generateSummary } from "../_shared/summary.ts";

serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  if (req.method !== "POST") return fail(405, "method");
  const auth = req.headers.get("Authorization");
  if (!auth) return fail(401, "unauthorized");

  let body: { appointment_id?: unknown };
  try { body = await req.json(); } catch { return fail(400, "bad_request"); }
  if (typeof body.appointment_id !== "string") return fail(400, "bad_request");

  const user = userClient(auth);
  const { data: isDoctor } = await user.rpc("is_doctor");
  if (!isDoctor) return fail(403, "forbidden");
  // RLS يضمن أن الموعد من عيادة الطبيب
  const { data: appt } = await user.from("appointments").select("id, clinic_id, status").eq("id", body.appointment_id).maybeSingle();
  if (!appt) return fail(404, "not_found");

  const { data: existing } = await serviceClient().from("summaries").select("status").eq("appointment_id", appt.id).maybeSingle();
  if (existing?.status === "approved") return fail(409, "approved", "الملخص معتمد. ألغِ الاعتماد أولًا.");

  await generateSummary(appt.id);
  const { data: { user: me } } = await user.auth.getUser();
  await serviceClient().from("audit_log").insert({ clinic_id: appt.clinic_id, actor: me?.id, action: "regenerate_summary", target: appt.id });
  return json({ ok: true });
});
