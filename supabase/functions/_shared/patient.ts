import { serviceClient } from "./db.ts";
import { logEvent } from "./http.ts";
import { isTokenShape, sha256Hex } from "./token.ts";

export interface AppointmentRow {
  id: string; clinic_id: string; birth_year: number; sex: "male" | "female" | null;
  link_expires_at: string; failed_attempts: number; verified_at: string | null;
  status: "not_started" | "in_progress" | "completed" | "emergency" | "abandoned";
}

export const MAX_FAILED_ATTEMPTS = 5;

export type LoadResult =
  | { ok: true; appt: AppointmentRow }
  | { ok: false; code: "bad_token" | "expired" | "locked" | "not_verified" };

/** يحمّل الموعد من بصمة الرمز ويتحقق من الصلاحية. */
export async function loadAppointment(token: unknown, requireVerified: boolean): Promise<LoadResult> {
  if (!isTokenShape(token)) return { ok: false, code: "bad_token" };
  const { data, error } = await serviceClient()
    .from("appointments")
    .select("id, clinic_id, birth_year, sex, link_expires_at, failed_attempts, verified_at, status")
    .eq("token_hash", await sha256Hex(token))
    .maybeSingle();
  if (error) {
    // خطأ قاعدة (صلاحيات، اتصال...) ليس «رابطًا غير صحيح»: يُسجَّل رمزه ويُرد بخطأ عام 500 عبر serve().
    logEvent("db_error", { where: "load_appointment", code: error.code ?? "unknown" });
    throw new Error("db_error");
  }
  if (!data) return { ok: false, code: "bad_token" };
  if (new Date(data.link_expires_at) < new Date()) return { ok: false, code: "expired" };
  if (data.failed_attempts >= MAX_FAILED_ATTEMPTS) return { ok: false, code: "locked" };
  if (requireVerified && !data.verified_at) return { ok: false, code: "not_verified" };
  return { ok: true, appt: data as AppointmentRow };
}

export function ageFrom(birthYear: number): number {
  return new Date().getUTCFullYear() - birthYear;
}

export interface TurnRow {
  id: number; seq: number; kind: string; field: string | null; question_text: string;
  options: string[]; answer_text: string | null; input_mode: string | null;
}

export async function loadTurns(appointmentId: string): Promise<TurnRow[]> {
  const { data, error } = await serviceClient()
    .from("turns")
    .select("id, seq, kind, field, question_text, options, answer_text, input_mode")
    .eq("appointment_id", appointmentId)
    .order("seq");
  if (error) throw error;
  return (data ?? []) as TurnRow[];
}

/** شكل السؤال الذي يُرسل للمريض. */
export function publicQuestion(t: TurnRow) {
  // الملخص للتأكيد مبني من case_state الذي كتبه الذكاء، فيُعلَّم بنفسجيًا مثل الأسئلة المولّدة.
  return { seq: t.seq, kind: t.kind, text: t.question_text, options: t.options, ai: t.kind === "generated" || t.kind === "recap" };
}

export const FIRST_QUESTION = "احكِ لنا بكلامك: ما الذي تشكو منه، ومتى بدأ؟";

