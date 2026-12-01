import { supabase } from "./supabase";

/**
 * يسجّل حدثًا في audit_log. استعلامات supabase-js لا تُرسَل إلا عند انتظارها،
 * فاستدعاء insert دون await لا يكتب شيئًا (هكذا ضاع تسجيل فتح الملخص سابقًا).
 * لا يُرسل أي نص مريض: المعرّفات واسم الحدث فقط.
 */
export async function logAudit(clinicId: string, actor: string, action: string, target: string): Promise<void> {
  const { error } = await supabase.from("audit_log").insert({ clinic_id: clinicId, actor, action, target });
  if (error) console.warn("audit_log insert failed", action, error.code);
}
