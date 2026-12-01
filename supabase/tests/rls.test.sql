-- اختبار RLS (المرحلة 1). يُشغَّل بـ: npx supabase test db
-- كل شيء داخل معاملة تُلغى في النهاية، فلا يغيّر بيانات القاعدة.
-- يتحقق من: المريض (anon) لا يقرأ شيئًا، والاستقبال لا يرى المحتوى الطبي،
-- والطبيب لا يرى عيادة أخرى، والمستخدم بلا عيادة لا يرى شيئًا.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select no_plan();

-- ───────── تجهيز: عيادتان، طبيبان، استقبال، مستخدم بلا عيادة ─────────
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'doc-a@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a2', 'rec-a@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000b1', 'doc-b@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000c1', 'nobody@test.local', 'authenticated', 'authenticated');

insert into public.clinics (id, name) values
  ('00000000-0000-0000-0000-00000000c11a', 'عيادة أ'),
  ('00000000-0000-0000-0000-00000000c11b', 'عيادة ب');

insert into public.staff (user_id, clinic_id, role, display_name) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000c11a', 'doctor', 'طبيب أ'),
  ('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-00000000c11a', 'reception', 'استقبال أ'),
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-00000000c11b', 'doctor', 'طبيب ب');

insert into public.appointments (id, clinic_id, patient_name, birth_year, scheduled_at, token_hash, link_expires_at) values
  ('00000000-0000-0000-0000-0000000a0001', '00000000-0000-0000-0000-00000000c11a', 'مريض وهمي أ', 1990, now(), 'hash-test-a', now() + interval '1 day'),
  ('00000000-0000-0000-0000-0000000b0001', '00000000-0000-0000-0000-00000000c11b', 'مريض وهمي ب', 1985, now(), 'hash-test-b', now() + interval '1 day');

insert into public.turns (appointment_id, seq, kind, question_text, answer_text) values
  ('00000000-0000-0000-0000-0000000a0001', 1, 'free_description', 'س', 'ج'),
  ('00000000-0000-0000-0000-0000000b0001', 1, 'free_description', 'س', 'ج');
insert into public.case_states (appointment_id) values
  ('00000000-0000-0000-0000-0000000a0001'), ('00000000-0000-0000-0000-0000000b0001');
insert into public.summaries (appointment_id, content) values
  ('00000000-0000-0000-0000-0000000a0001', '{}'), ('00000000-0000-0000-0000-0000000b0001', '{}');
insert into public.red_flag_events (appointment_id, source, detail) values
  ('00000000-0000-0000-0000-0000000a0001', 'rule', 'اختبار'), ('00000000-0000-0000-0000-0000000b0001', 'rule', 'اختبار');
insert into public.red_flag_rules (clinic_id, label, patient_message) values
  ('00000000-0000-0000-0000-00000000c11a', 'اختبار', 'اختبار'), ('00000000-0000-0000-0000-00000000c11b', 'اختبار', 'اختبار');
insert into public.ai_usage (clinic_id, purpose, provider, model, ok) values
  ('00000000-0000-0000-0000-00000000c11a', 'interview_turn', 'groq', 'test', true);

-- عدد الصفوف المرئية لجدول؛ يرجع 0 إن رُفضت الصلاحية أصلًا (رفض = لا رؤية).
create function pg_temp.visible(tbl text) returns bigint language plpgsql as $$
declare n bigint;
begin
  execute format('select count(*) from public.%I', tbl) into n;
  return n;
exception when insufficient_privilege then
  return 0;
end $$;

create function pg_temp.act_as(uid text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', uid, true);
end $$;

create temp table all_tables(name text) on commit drop;
insert into all_tables values ('clinics'), ('staff'), ('appointments'), ('turns'), ('case_states'), ('summaries'),
  ('mandatory_questions'), ('red_flag_rules'), ('fallback_questions'), ('red_flag_events'), ('audit_log'), ('ai_usage');
grant select on all_tables to anon, authenticated;

-- ───────── 0) دور الخدمة (الدوال) يملك صلاحيات الجداول ─────────
-- مشاريع السحابة الجديدة لا تمنحها تلقائيًا؛ غيابها يكسر كل الدوال (ترحيل 20261201000200).
select ok(has_table_privilege('service_role', format('public.%I', name), 'select, insert, update, delete'),
          format('service_role يقرأ ويكتب %s', name)) from all_tables;

-- ───────── 1) المريض / المفتاح العام (anon): لا يقرأ أي جدول ─────────
set local role anon;
select is(pg_temp.visible(name), 0::bigint, format('anon لا يرى أي صف في %s', name)) from all_tables;
select throws_ok(
  $$ select * from public.create_appointment('x', 1990, now()) $$,
  '42501', null, 'anon لا يستطيع إنشاء موعد');
select throws_ok(
  $$ select public.purge_expired_interviews() $$,
  '42501', null, 'anon لا يستطيع تشغيل الحذف');
select throws_ok($$ select public.current_clinic_id() $$, '42501', null, 'anon لا يستدعي current_clinic_id');
select throws_ok($$ select public.is_doctor() $$, '42501', null, 'anon لا يستدعي is_doctor');
select throws_ok($$ select public.appointment_in_my_clinic(gen_random_uuid()) $$, '42501', null, 'anon لا يستدعي appointment_in_my_clinic');
select throws_ok($$ select * from public.verify_birth_year(gen_random_uuid(), 1990, 5) $$, '42501', null, 'anon لا يخمّن سنة الميلاد مباشرة');
reset role;

-- ───────── 2) الاستقبال: يرى مواعيد عيادته فقط، ولا يرى أي محتوى طبي ─────────
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a2');
set local role authenticated;
select is(pg_temp.visible('appointments'), 1::bigint, 'الاستقبال يرى مواعيد عيادته فقط');
select is(pg_temp.visible('clinics'), 1::bigint, 'الاستقبال يرى عيادته فقط');
select is(pg_temp.visible(t), 0::bigint, format('الاستقبال لا يرى %s', t))
  from unnest(array['turns', 'case_states', 'summaries', 'red_flag_events', 'red_flag_rules',
                    'mandatory_questions', 'fallback_questions', 'ai_usage', 'audit_log']) t;
select is_empty(
  $$ update public.appointments set status = 'completed' where id = '00000000-0000-0000-0000-0000000a0001' returning id $$,
  'الاستقبال لا يعدّل حالة الموعد');
select is_empty(
  $$ delete from public.appointments returning id $$,
  'الاستقبال لا يحذف المواعيد');
select throws_ok(
  $$ insert into public.staff (user_id, clinic_id, role, display_name)
     values ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-00000000c11a', 'doctor', 'دخيل') $$,
  '42501', null, 'الاستقبال لا يضيف موظفين ولا يرقّي أحدًا لطبيب');
select lives_ok(
  $$ select * from public.create_appointment('مريض وهمي', 1990, now() + interval '1 day') $$,
  'الاستقبال يستطيع إنشاء موعد');
reset role;

-- ───────── 3) طبيب أ: يرى عيادته كاملة، ولا شيء من عيادة ب ─────────
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
select is(pg_temp.visible(t), 1::bigint, format('الطبيب يرى %s عيادته فقط', t))
  from unnest(array['turns', 'case_states', 'summaries', 'red_flag_events', 'red_flag_rules', 'clinics', 'ai_usage']) t;
select is(
  (select count(*) from public.appointments where clinic_id = '00000000-0000-0000-0000-00000000c11b'),
  0::bigint, 'الطبيب لا يرى مواعيد عيادة أخرى');
select is_empty(
  $$ update public.summaries set doctor_rating = 5 where appointment_id = '00000000-0000-0000-0000-0000000b0001' returning appointment_id $$,
  'الطبيب لا يعدّل ملخص عيادة أخرى');
select throws_ok(
  $$ update public.appointments set clinic_id = '00000000-0000-0000-0000-00000000c11b'
     where id = '00000000-0000-0000-0000-0000000a0001' $$,
  '42501', null, 'الطبيب لا ينقل موعدًا لعيادة أخرى');
select throws_ok(
  $$ insert into public.red_flag_rules (clinic_id, label, patient_message)
     values ('00000000-0000-0000-0000-00000000c11b', 'دخيل', 'دخيل') $$,
  '42501', null, 'الطبيب لا يكتب قواعد خطر لعيادة أخرى');
select throws_ok(
  $$ select public.reissue_link('00000000-0000-0000-0000-0000000b0001') $$,
  'P0001', 'not found', 'الطبيب لا يعيد إصدار رابط موعد في عيادة أخرى');
select throws_ok(
  $$ select public.purge_expired_interviews() $$,
  '42501', null, 'المستخدم المسجّل لا يستطيع تشغيل الحذف');
select throws_ok($$ select * from public.verify_birth_year(gen_random_uuid(), 1990, 5) $$, '42501', null, 'الطبيب لا يستدعي verify_birth_year مباشرة');
reset role;

-- ───────── 4) مستخدم مسجّل بلا عيادة: لا يرى شيئًا ولا ينشئ موعدًا ─────────
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
select is(pg_temp.visible(name), 0::bigint, format('مستخدم بلا عيادة لا يرى %s', name)) from all_tables;
select throws_ok(
  $$ select * from public.create_appointment('x', 1990, now()) $$,
  'P0001', 'not staff', 'مستخدم بلا عيادة لا ينشئ موعدًا');
reset role;

-- ───────── 5) الحذف التلقائي مجدول يوميًا (المرحلة 7) ─────────
select is(
  (select count(*)::int from cron.job
    where jobname = 'purge-expired-interviews'
      and schedule = '30 0 * * *'
      and command like '%public.purge_expired_interviews()%'
      and active),
  1, 'الحذف التلقائي مجدول يوميًا ومفعّل');

select * from finish();
rollback;
