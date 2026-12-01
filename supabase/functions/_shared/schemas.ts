import { z } from "npm:zod@3";

export const Sourced = z.object({ value: z.string(), sources: z.array(z.string()).min(1) });

export const CaseState = z.object({
  chief_complaint: Sourced.nullable().default(null),
  onset: Sourced.nullable().default(null),
  fields: z.array(z.object({ key: z.string(), label: z.string(), value: z.string(), sources: z.array(z.string()).min(1) })).default([]),
  medications: Sourced.nullable().default(null),
  allergies: Sourced.nullable().default(null),
  chronic_conditions: Sourced.nullable().default(null),
  symptom_tags: z.array(z.string()).default([]),
  unclear: z.array(z.object({ note: z.string(), sources: z.array(z.string()) })).default([]),
  /** خطة الأسئلة: مفاتيح الحقول الأساسية لهذه الشكوى. الخادم يدمجها فلا يُحذف منها بند. */
  plan: z.array(z.string()).default([]),
});
export type CaseState = z.infer<typeof CaseState>;

export const NextQuestion = z.object({
  text: z.string().min(3),
  target_field: z.string(),
  options: z.array(z.string()).max(6).default([]),
});

export const TurnResult = z.object({
  case_state: CaseState,
  completeness: z.number().int().min(0).max(100),
  stop: z.boolean(),
  stop_reason: z.enum(["none", "complete", "no_new_info", "patient_fatigue"]),
  next_question: NextQuestion.nullable(),
  ai_red_flag: z.object({ reason: z.string(), sources: z.array(z.string()) }).nullable().default(null),
});
export type TurnResult = z.infer<typeof TurnResult>;

const Line = z.object({ text: z.string(), sources: z.array(z.string()).min(1) });

export const Summary = z.object({
  chief_complaint: Line,
  history: z.array(Line),
  medications: Line.nullable(),
  allergies: Line.nullable(),
  chronic_conditions: Line.nullable(),
  red_flags: z.array(Line),
  unclear: z.array(Line),
  patient_concern: Line.nullable(),
});
export type Summary = z.infer<typeof Summary>;

export function emptyCaseState(): CaseState {
  return CaseState.parse({});
}

/** طلبات إدارة الفريق (manage-staff). الطبيب فقط. */
export const StaffRequest = z.discriminatedUnion("action", [
  z.object({ action: z.literal("list") }),
  z.object({
    action: z.literal("add"),
    email: z.string().trim().toLowerCase().email().max(254),
    display_name: z.string().trim().min(2).max(60),
  }),
  z.object({ action: z.literal("remove"), user_id: z.string().uuid() }),
]);
export type StaffRequest = z.infer<typeof StaffRequest>;

export interface StaffMember { user_id: string; role: "doctor" | "reception"; display_name: string; email: string | null; created_at: string }
