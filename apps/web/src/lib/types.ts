// يجب أن يطابق supabase/functions/_shared/schemas.ts
export type InterviewStatus = "not_started" | "in_progress" | "completed" | "emergency" | "abandoned";

export interface PublicQuestion {
  seq: number;
  kind: "free_description" | "generated" | "mandatory" | "fallback" | "clarification";
  text: string;
  options: string[];
  ai: boolean;
}

export interface SessionResponse {
  status: InterviewStatus;
  question: PublicQuestion | null;
  completeness?: number;
  /** بعد إجابتين «لا أعرف» متتاليتين: اقتراح زر «انتهيت» للمريض. */
  suggest_finish?: boolean;
  answered?: number;
  emergency_phone?: string;
  clinic_phone?: string | null;
  message?: string;
}

export interface SummaryLine { text: string; sources: string[] }
export interface Summary {
  chief_complaint: SummaryLine;
  history: SummaryLine[];
  medications: SummaryLine | null;
  allergies: SummaryLine | null;
  chronic_conditions: SummaryLine | null;
  red_flags: SummaryLine[];
  unclear: SummaryLine[];
  patient_concern: SummaryLine | null;
}

export interface Appointment {
  id: string;
  patient_name: string;
  patient_phone: string | null;
  birth_year: number;
  sex: "male" | "female" | null;
  scheduled_at: string;
  status: InterviewStatus;
}

export interface Turn {
  seq: number;
  kind: PublicQuestion["kind"];
  question_text: string;
  answer_text: string | null;
  input_mode: "choice" | "text" | "voice" | null;
}

export interface TranscriptSegment { text: string; uncertain: boolean }

/** يطابق StaffMember في supabase/functions/_shared/schemas.ts */
export interface StaffMember { user_id: string; role: "doctor" | "reception"; display_name: string; email: string | null; created_at: string }
