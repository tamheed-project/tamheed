-- دوال RLS المساعدة لا يحتاجها المريض (anon). تبقى للمستخدم المسجّل لأن سياسات RLS تستدعيها بصلاحياته.
-- سببه تنبيه Supabase: anon_security_definer_function_executable.
revoke execute on function public.current_clinic_id() from public, anon;
revoke execute on function public.is_doctor() from public, anon;
revoke execute on function public.appointment_in_my_clinic(uuid) from public, anon;
grant execute on function public.current_clinic_id() to authenticated;
grant execute on function public.is_doctor() to authenticated;
grant execute on function public.appointment_in_my_clinic(uuid) to authenticated;
