-- التحقق بسنة الميلاد وزيادة عداد المحاولات في خطوة ذرية واحدة.
-- السبب: القراءة ثم الزيادة ثم الحفظ في الدالة سمحت بتقييم 30 تخمينًا متزامنًا دون قفل الرابط
-- (scripts/e2e/phase2.mjs). هنا قفل الصف يرتّب الطلبات المتزامنة، وشرط failed_attempts < p_max
-- يُعاد تقييمه بعد القفل، فلا يُقيَّم أكثر من p_max تخمين خاطئ، ولا يُقبل تخمين صحيح بعد القفل.
create or replace function public.verify_birth_year(p_appointment uuid, p_year int, p_max int)
returns table (ok boolean, attempts int)
language sql security definer set search_path = public as $$
  update public.appointments
     set failed_attempts = failed_attempts + case when birth_year = p_year then 0 else 1 end
   where id = p_appointment
     and verified_at is null
     and failed_attempts < p_max
     and link_expires_at > now()
  returning (birth_year = p_year) as ok, failed_attempts as attempts
$$;

-- لا يستدعيها إلا الخادم (Edge Functions بمفتاح الخدمة).
revoke all on function public.verify_birth_year(uuid, int, int) from public, anon, authenticated;
grant execute on function public.verify_birth_year(uuid, int, int) to service_role;
