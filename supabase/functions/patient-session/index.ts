// فتح رابط المريض والتحقق بسنة الميلاد وتسجيل الموافقة المخفية.
import { serviceClient } from "../_shared/db.ts";
import { fail, json, logEvent, preflight } from "../_shared/http.ts";
import { FIRST_QUESTION, loadAppointment, loadTurns, MAX_FAILED_ATTEMPTS, publicQuestion } from "../_shared/patient.ts";

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  if (req.method !== "POST") return fail(405, "method");

  let body: { token?: unknown; action?: string; birth_year?: unknown };
  try { body = await req.json(); } catch { return fail(400, "bad_request"); }

  const loaded = await loadAppointment(body.token, false);
  if (!loaded.ok) return fail(loaded.code === "bad_token" ? 404 : 410, loaded.code, linkMessage(loaded.code));
  const appt = loaded.appt;
  const db = serviceClient();
  const { data: clinic } = await db.from("clinics").select("name, emergency_phone").eq("id", appt.clinic_id).single();

  if (body.action === "open") {
    return json({ clinic_name: clinic?.name, status: appt.status, verified: !!appt.verified_at });
  }

  if (body.action !== "verify") return fail(400, "bad_action");

  const year = Number(body.birth_year);
  if (!appt.verified_at && year !== appt.birth_year) {
    const attempts = appt.failed_attempts + 1;
    await db.from("appointments").update({ failed_attempts: attempts }).eq("id", appt.id);
    logEvent("verify_failed", { appointment: appt.id, attempts });
    return fail(403, attempts >= MAX_FAILED_ATTEMPTS ? "locked" : "wrong_birth_year",
      attempts >= MAX_FAILED_ATTEMPTS ? linkMessage("locked") : `سنة الميلاد غير مطابقة. بقي ${MAX_FAILED_ATTEMPTS - attempts} محاولات.`);
  }

  if (!appt.verified_at) {
    // الموافقة المخفية: الضغط على «ابدأ» بعد قراءة سطر الخصوصية.
    const now = new Date().toISOString();
    await db.from("appointments").update({
      verified_at: now,
      consent_recorded_at: now,
      consent_text_version: Deno.env.get("CONSENT_TEXT_VERSION") ?? "1",
      status: "in_progress",
    }).eq("id", appt.id);
    await db.from("case_states").upsert({ appointment_id: appt.id, state: {}, completeness: 0 });
    await db.from("turns").insert({ appointment_id: appt.id, seq: 1, kind: "free_description", field: "chief_complaint", question_text: FIRST_QUESTION, options: [] });
    logEvent("session_started", { appointment: appt.id });
  }

  const turns = await loadTurns(appt.id);
  const open = turns.find((t) => t.answer_text === null);
  const { data: cs } = await db.from("case_states").select("completeness").eq("appointment_id", appt.id).maybeSingle();
  const { data: status } = await db.from("appointments").select("status").eq("id", appt.id).single();
  return json({
    status: status?.status ?? appt.status,
    question: open ? publicQuestion(open) : null,
    completeness: cs?.completeness ?? 0,
    answered: turns.filter((t) => t.answer_text !== null).length,
    emergency_phone: clinic?.emergency_phone,
  });
});

function linkMessage(code: string): string {
  switch (code) {
    case "expired": return "انتهت صلاحية هذا الرابط. تواصل مع العيادة لإرسال رابط جديد.";
    case "locked": return "أُقفل الرابط بعد عدة محاولات خاطئة. تواصل مع العيادة.";
    default: return "الرابط غير صحيح. تأكد منه أو تواصل مع العيادة.";
  }
}
