// منطق خالص لإدارة الفريق (بلا شبكة، يُختبر في tests/).

/** أحرف لا يلتبس بعضها ببعض عند إملائها (لا 0/O ولا 1/l/I). */
const ALPHABET = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789";

/**
 * كلمة مرور مؤقتة لموظف الاستقبال، تُعرض للطبيب مرة واحدة.
 * أخذ عيّنات بالرفض يمنع انحياز باقي القسمة. 12 رمزًا من 55 ≈ 69 بت.
 */
export function generateTempPassword(length = 12): string {
  const limit = 256 - (256 % ALPHABET.length);
  let out = "";
  while (out.length < length) {
    const buf = new Uint8Array(length * 2);
    crypto.getRandomValues(buf);
    for (const b of buf) {
      if (b < limit) out += ALPHABET[b % ALPHABET.length];
      if (out.length === length) break;
    }
  }
  return out;
}

export interface StaffRow { user_id: string; clinic_id: string; role: "doctor" | "reception" }

/**
 * هل يحق للطبيب حذف هذا العضو؟ فقط موظف استقبال في عيادته نفسها،
 * ولا يحذف نفسه ولا طبيبًا آخر.
 */
export function canRemoveStaff(caller: StaffRow, target: StaffRow | null): "ok" | "not_found" | "forbidden" {
  if (!target || target.clinic_id !== caller.clinic_id) return "not_found";
  if (target.user_id === caller.user_id || target.role !== "reception") return "forbidden";
  return "ok";
}
