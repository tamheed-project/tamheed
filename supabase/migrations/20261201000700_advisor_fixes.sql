-- إصلاحات تنبيهات Supabase (الأداء)، المرحلة 7، 2026-12-01.
-- لا تغيير في من يرى ماذا: نفس شروط RLS، فقط أسرع.

-- 1) فهارس للمفاتيح الأجنبية (unindexed_foreign_keys).
--    مهمة أيضًا للحذف اليومي: حذف موعد يحذف أحداث الخطر التابعة عبر appointment_id.
create index if not exists red_flag_events_appointment_idx on public.red_flag_events(appointment_id);
create index if not exists red_flag_events_rule_idx on public.red_flag_events(rule_id);
create index if not exists red_flag_rules_clinic_idx on public.red_flag_rules(clinic_id);
create index if not exists mandatory_questions_clinic_idx on public.mandatory_questions(clinic_id, position);
create index if not exists fallback_questions_clinic_idx on public.fallback_questions(clinic_id);
create index if not exists audit_log_clinic_idx on public.audit_log(clinic_id, created_at);
create index if not exists appointments_created_by_idx on public.appointments(created_by);
create index if not exists summaries_approved_by_idx on public.summaries(approved_by);

-- 2) auth.uid() يُحسب مرة لكل استعلام لا لكل صف (auth_rls_initplan).
drop policy if exists audit_staff_insert on public.audit_log;
create policy audit_staff_insert on public.audit_log for insert to authenticated
  with check (clinic_id = public.current_clinic_id() and actor = (select auth.uid()));

-- 3) سياستان للقراءة على staff (multiple_permissive_policies): staff_doctor_write كانت FOR ALL
--    فتكرر staff_read في SELECT. تُقسم لكتابة فقط بنفس الشرط؛ القراءة تبقى عبر staff_read.
drop policy if exists staff_doctor_write on public.staff;
create policy staff_doctor_insert on public.staff for insert to authenticated
  with check (clinic_id = public.current_clinic_id() and public.is_doctor());
create policy staff_doctor_update on public.staff for update to authenticated
  using (clinic_id = public.current_clinic_id() and public.is_doctor())
  with check (clinic_id = public.current_clinic_id() and public.is_doctor());
create policy staff_doctor_delete on public.staff for delete to authenticated
  using (clinic_id = public.current_clinic_id() and public.is_doctor());

-- (staff_clinic_idx «غير مستخدم» لأن القاعدة جديدة؛ يبقى لأن current_clinic_id يبحث بـ user_id
--  وسياسة staff_read تصفّي بـ clinic_id.)
