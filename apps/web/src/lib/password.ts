/** حدود كلمة المرور الجديدة. 72 حدّ bcrypt الذي يستخدمه Supabase Auth. */
export const PASSWORD_MIN = 10;
export const PASSWORD_MAX = 72;

export type PasswordProblem = "too_short" | "too_long" | "mismatch" | "only_digits";

/** يتحقق من كلمة المرور الجديدة وتأكيدها قبل إرسالها. */
export function checkNewPassword(password: string, confirm: string): PasswordProblem | null {
  if (password.length < PASSWORD_MIN) return "too_short";
  if (new TextEncoder().encode(password).length > PASSWORD_MAX) return "too_long";
  if (/^\d+$/.test(password)) return "only_digits";
  if (password !== confirm) return "mismatch";
  return null;
}

/** هل يجب على المستخدم تغيير كلمة مروره المؤقتة؟ (تضعها manage-staff عند إنشاء الحساب) */
export function mustChangePassword(metadata: Record<string, unknown> | undefined | null): boolean {
  return metadata?.must_change_password === true;
}
