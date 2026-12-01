import { z } from "zod";

/** أرقام وعلامة + ومسافات وشرطات فقط، بين 3 و20 رمزًا (يقبل 191 و+967...). */
const phone = z.string().trim().regex(/^\+?[\d\s-]{3,20}$/, "phone");

/** بيانات العيادة التي يعدّلها الطبيب. الحدود تطابق قيود الجدول (retention_days بين 7 و3650). */
export const ClinicSettings = z.object({
  name: z.string().trim().min(2, "name").max(80, "name"),
  phone: z.union([phone, z.literal("").transform(() => null)]).nullable(),
  emergency_phone: phone,
  ai_notes: z.string().trim().max(1000, "ai_notes").transform((s) => (s ? s : null)).nullable(),
  retention_days: z.coerce.number().int("retention").min(7, "retention").max(3650, "retention"),
});
export type ClinicSettings = z.infer<typeof ClinicSettings>;

export type ClinicSettingsField = "name" | "phone" | "emergency_phone" | "ai_notes" | "retention_days";

/** يتحقق من النموذج ويعيد القيم النظيفة أو أول حقل خاطئ. */
export function parseClinicSettings(input: Record<string, unknown>):
  { ok: true; value: ClinicSettings } | { ok: false; field: ClinicSettingsField } {
  const r = ClinicSettings.safeParse(input);
  if (r.success) return { ok: true, value: r.data };
  return { ok: false, field: r.error.issues[0].path[0] as ClinicSettingsField };
}
