-- تمهيد: الترحيل الأول
-- الجداول، الأنواع، RLS، والدوال الأساسية.
-- المرضى لا يصلون للقاعدة مباشرة؛ كل وصولهم عبر Edge Functions بمفتاح الخدمة.

create extension if not exists pgcrypto with schema extensions;

-- ───────────── الأنواع ─────────────
create type public.staff_role as enum ('doctor', 'reception');
create type public.interview_status as enum ('not_started', 'in_progress', 'completed', 'emergency', 'abandoned');
create type public.turn_kind as enum ('free_description', 'generated', 'mandatory', 'fallback', 'clarification');
create type public.input_mode as enum ('choice', 'text', 'voice');
create type public.summary_status as enum ('draft', 'approved');

-- ───────────── الجداول ─────────────
create table public.clinics (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text,
  emergency_phone text not null default '191',
  ai_notes text,
  retention_days int not null default 180 check (retention_days between 7 and 3650),
  created_at timestamptz not null default now()
);

create table public.staff (
  user_id uuid primary key references auth.users(id) on delete cascade,
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  role public.staff_role not null,
  display_name text not null,
  created_at timestamptz not null default now()
);
create index staff_clinic_idx on public.staff(clinic_id);

create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  patient_name text not null,
  patient_phone text,
  birth_year int not null check (birth_year between 1900 and 2100),
  sex text check (sex in ('male', 'female')),
  scheduled_at timestamptz not null,
  token_hash text not null unique,
  link_expires_at timestamptz not null,
  failed_attempts int not null default 0,
  verified_at timestamptz,
  consent_recorded_at timestamptz,
  consent_text_version text,
  status public.interview_status not null default 'not_started',
  completed_at timestamptz,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);
create index appointments_clinic_time_idx on public.appointments(clinic_id, scheduled_at);

create table public.turns (
  id bigint generated always as identity primary key,
  appointment_id uuid not null references public.appointments(id) on delete cascade,
  seq int not null,
  kind public.turn_kind not null,
  field text,
  question_text text not null,
  options jsonb not null default '[]'::jsonb,
  answer_text text,
  input_mode public.input_mode,
  low_confidence_spans jsonb not null default '[]'::jsonb,
  model text,
  created_at timestamptz not null default now(),
  answered_at timestamptz,
  unique (appointment_id, seq)
);

create table public.case_states (
  appointment_id uuid primary key references public.appointments(id) on delete cascade,
  state jsonb not null default '{}'::jsonb,
  completeness int not null default 0 check (completeness between 0 and 100),
  updated_at timestamptz not null default now()
);

create table public.summaries (
  appointment_id uuid primary key references public.appointments(id) on delete cascade,
  content jsonb not null,
  status public.summary_status not null default 'draft',
  model text,
  edited_content jsonb,
  approved_by uuid references auth.users(id),
  approved_at timestamptz,
  doctor_rating int check (doctor_rating between 1 and 5),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.mandatory_questions (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  field text not null,
  question_text text not null,
  options jsonb not null default '[]'::jsonb,
  position int not null default 0,
  enabled boolean not null default true
);

create table public.red_flag_rules (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  label text not null,
  patient_message text not null,
  groups jsonb not null default '[]'::jsonb,      -- string[][]: كل مجموعة يجب أن تطابق عبارة واحدة على الأقل
  tags_all text[] not null default '{}',           -- بديل: كل الوسوم موجودة في symptom_tags
  enabled boolean not null default true,
  reviewed boolean not null default false,         -- لا تُعتبر معتمدة حتى يراجعها الطبيب
  created_at timestamptz not null default now()
);

create table public.fallback_questions (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  field text not null,
  question_text text not null,
  options jsonb not null default '[]'::jsonb,
  position int not null default 0
);

create table public.red_flag_events (
  id bigint generated always as identity primary key,
  appointment_id uuid not null references public.appointments(id) on delete cascade,
  rule_id uuid references public.red_flag_rules(id) on delete set null,
  source text not null check (source in ('rule', 'ai')),
  detail text,
  created_at timestamptz not null default now(),
  acknowledged_at timestamptz
);

create table public.audit_log (
  id bigint generated always as identity primary key,
  clinic_id uuid references public.clinics(id) on delete cascade,
  actor uuid,
  action text not null,
  target text,
  created_at timestamptz not null default now()
);

create table public.ai_usage (
  id bigint generated always as identity primary key,
  clinic_id uuid references public.clinics(id) on delete cascade,
  purpose text not null,          -- interview_turn | summary | stt
  provider text not null,
  model text not null,
  tokens_in int,
  tokens_out int,
  audio_seconds numeric,
  ok boolean not null,
  created_at timestamptz not null default now()
);
create index ai_usage_clinic_day_idx on public.ai_usage(clinic_id, created_at);

-- ───────────── دوال مساعدة لـ RLS ─────────────
create or replace function public.current_clinic_id()
returns uuid language sql stable security definer set search_path = public as $$
  select clinic_id from public.staff where user_id = auth.uid()
$$;

create or replace function public.is_doctor()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.staff where user_id = auth.uid() and role = 'doctor')
$$;

create or replace function public.appointment_in_my_clinic(a uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.appointments where id = a and clinic_id = public.current_clinic_id())
$$;

-- ───────────── RLS ─────────────
alter table public.clinics enable row level security;
alter table public.staff enable row level security;
alter table public.appointments enable row level security;
alter table public.turns enable row level security;
alter table public.case_states enable row level security;
alter table public.summaries enable row level security;
alter table public.mandatory_questions enable row level security;
alter table public.red_flag_rules enable row level security;
alter table public.fallback_questions enable row level security;
alter table public.red_flag_events enable row level security;
alter table public.audit_log enable row level security;
alter table public.ai_usage enable row level security;

-- العيادة
create policy clinics_staff_read on public.clinics for select to authenticated
  using (id = public.current_clinic_id());
create policy clinics_doctor_update on public.clinics for update to authenticated
  using (id = public.current_clinic_id() and public.is_doctor());

-- الفريق
create policy staff_read on public.staff for select to authenticated
  using (clinic_id = public.current_clinic_id());
create policy staff_doctor_write on public.staff for all to authenticated
  using (clinic_id = public.current_clinic_id() and public.is_doctor())
  with check (clinic_id = public.current_clinic_id() and public.is_doctor());

-- المواعيد: الاستقبال يقرأ ويرى الحالة فقط. الإنشاء عبر create_appointment.
create policy appointments_staff_read on public.appointments for select to authenticated
  using (clinic_id = public.current_clinic_id());
create policy appointments_doctor_update on public.appointments for update to authenticated
  using (clinic_id = public.current_clinic_id() and public.is_doctor());
create policy appointments_doctor_delete on public.appointments for delete to authenticated
  using (clinic_id = public.current_clinic_id() and public.is_doctor());

-- المحتوى الطبي: الطبيب فقط
create policy turns_doctor on public.turns for select to authenticated
  using (public.is_doctor() and public.appointment_in_my_clinic(appointment_id));
create policy case_states_doctor on public.case_states for select to authenticated
  using (public.is_doctor() and public.appointment_in_my_clinic(appointment_id));
create policy summaries_doctor_read on public.summaries for select to authenticated
  using (public.is_doctor() and public.appointment_in_my_clinic(appointment_id));
create policy summaries_doctor_update on public.summaries for update to authenticated
  using (public.is_doctor() and public.appointment_in_my_clinic(appointment_id));
create policy red_flag_events_doctor on public.red_flag_events for select to authenticated
  using (public.is_doctor() and public.appointment_in_my_clinic(appointment_id));
create policy red_flag_events_doctor_ack on public.red_flag_events for update to authenticated
  using (public.is_doctor() and public.appointment_in_my_clinic(appointment_id));

-- إعدادات الطبيب
create policy mandatory_doctor on public.mandatory_questions for all to authenticated
  using (clinic_id = public.current_clinic_id() and public.is_doctor())
  with check (clinic_id = public.current_clinic_id() and public.is_doctor());
create policy redflag_rules_doctor on public.red_flag_rules for all to authenticated
  using (clinic_id = public.current_clinic_id() and public.is_doctor())
  with check (clinic_id = public.current_clinic_id() and public.is_doctor());
create policy fallback_doctor on public.fallback_questions for all to authenticated
  using (clinic_id = public.current_clinic_id() and public.is_doctor())
  with check (clinic_id = public.current_clinic_id() and public.is_doctor());
create policy audit_doctor_read on public.audit_log for select to authenticated
  using (clinic_id = public.current_clinic_id() and public.is_doctor());
create policy audit_staff_insert on public.audit_log for insert to authenticated
  with check (clinic_id = public.current_clinic_id() and actor = auth.uid());
create policy ai_usage_doctor_read on public.ai_usage for select to authenticated
  using (clinic_id = public.current_clinic_id() and public.is_doctor());

-- ───────────── إعداد العيادة لأول مرة ─────────────
create or replace function public.bootstrap_clinic(p_clinic_name text, p_display_name text, p_phone text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_clinic uuid;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if exists (select 1 from public.staff where user_id = auth.uid()) then
    raise exception 'already set up';
  end if;

  insert into public.clinics(name, phone) values (p_clinic_name, p_phone) returning id into v_clinic;
  insert into public.staff(user_id, clinic_id, role, display_name) values (auth.uid(), v_clinic, 'doctor', p_display_name);

  insert into public.mandatory_questions(clinic_id, field, question_text, options, position) values
    (v_clinic, 'medications', 'هل تستخدم أي أدوية حاليًا؟ اذكر أسماءها إن عرفتها.', '["لا أستخدم أدوية","نعم، سأكتبها"]', 1),
    (v_clinic, 'allergies', 'هل عندك حساسية من أي دواء أو أكل؟', '["لا","نعم، سأكتبها","لا أعرف"]', 2),
    (v_clinic, 'chronic_conditions', 'هل عندك مرض مزمن مثل السكر أو الضغط أو الربو؟', '["لا","السكر","الضغط","الربو","غير ذلك"]', 3);

  -- أمثلة فقط: reviewed = false حتى يراجعها الطبيب (المرحلة 0)
  insert into public.red_flag_rules(clinic_id, label, patient_message, groups) values
    (v_clinic, 'ألم صدر مع ضيق نفس',
      'ما وصفته يحتاج تقييمًا عاجلًا. توجّه لأقرب طوارئ الآن أو اتصل بالإسعاف.',
      '[["ألم في الصدر","الم في الصدر","وجع في الصدر","صدري يوجعني","ضغط على الصدر"],["ضيق نفس","ضيق في النفس","ما اقدر اتنفس","صعوبة في التنفس","نفسي مقطوع"]]'),
    (v_clinic, 'علامات جلطة دماغية',
      'ما وصفته يحتاج تقييمًا عاجلًا. توجّه لأقرب طوارئ الآن أو اتصل بالإسعاف.',
      '[["ضعف مفاجئ","شلل","ما اقدر احرك","تنميل في نص الجسم","فمي مايل","وجهي مايل","ثقل في اللسان","كلامي ثقيل"]]'),
    (v_clinic, 'نزيف شديد',
      'ما وصفته يحتاج تقييمًا عاجلًا. توجّه لأقرب طوارئ الآن أو اتصل بالإسعاف.',
      '[["نزيف شديد","نزيف كثير","دم كثير","يستفرغ دم","استفراغ دم","براز اسود"]]'),
    (v_clinic, 'فقدان الوعي أو تشنج',
      'ما وصفته يحتاج تقييمًا عاجلًا. توجّه لأقرب طوارئ الآن أو اتصل بالإسعاف.',
      '[["اغمي علي","اغماء","فقدت الوعي","طحت وما حسيت","تشنج","نوبة صرع"]]'),
    (v_clinic, 'أفكار إيذاء النفس',
      'شكرًا لأنك أخبرتنا. هذا مهم ويحتاج مساعدة الآن: تواصل مع شخص تثق به أو اذهب لأقرب طوارئ، وسيُبلَّغ طبيبك.',
      '[["انتحر","اقتل نفسي","اموت نفسي","اذي نفسي","ما اشتي اعيش"]]');

  insert into public.fallback_questions(clinic_id, field, question_text, options, position) values
    (v_clinic, 'onset', 'متى بدأت المشكلة؟', '["اليوم","من يومين إلى ثلاثة","من أسبوع","من أكثر من شهر"]', 1),
    (v_clinic, 'severity', 'كم شدة التعب أو الألم من 1 إلى 10؟', '["خفيف (1-3)","متوسط (4-6)","شديد (7-10)"]', 2),
    (v_clinic, 'course', 'هل الحالة تتحسن أم تزيد أم كما هي؟', '["تتحسن","تزيد","كما هي","تجي وتروح"]', 3),
    (v_clinic, 'associated', 'هل معها أعراض ثانية مثل حرارة أو استفراغ أو دوخة؟', '["حرارة","استفراغ","دوخة","لا شيء"]', 4),
    (v_clinic, 'tried', 'هل جربت أي علاج أو دواء لهذه المشكلة؟', '["لا","نعم، سأكتبه"]', 5),
    (v_clinic, 'concern', 'ما أكثر شيء يقلقك أو تريد أن يعرفه الطبيب؟', '[]', 6);

  insert into public.audit_log(clinic_id, actor, action) values (v_clinic, auth.uid(), 'bootstrap_clinic');
  return v_clinic;
end $$;

-- ───────────── إنشاء موعد ورابط ─────────────
-- يرجع الرمز الخام مرة واحدة فقط؛ القاعدة تحفظ بصمته SHA-256.
create or replace function public.create_appointment(
  p_patient_name text, p_birth_year int, p_scheduled_at timestamptz,
  p_patient_phone text default null, p_sex text default null)
returns table (appointment_id uuid, token text, link_expires_at timestamptz)
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_clinic uuid := public.current_clinic_id();
  v_token text := encode(gen_random_bytes(24), 'hex');
  v_id uuid;
  v_exp timestamptz := p_scheduled_at + interval '1 day';
begin
  if v_clinic is null then raise exception 'not staff'; end if;
  insert into public.appointments(clinic_id, patient_name, patient_phone, birth_year, sex, scheduled_at, token_hash, link_expires_at, created_by)
  values (v_clinic, p_patient_name, p_patient_phone, p_birth_year, p_sex, p_scheduled_at,
          encode(digest(v_token, 'sha256'), 'hex'), v_exp, auth.uid())
  returning id into v_id;
  insert into public.audit_log(clinic_id, actor, action, target) values (v_clinic, auth.uid(), 'create_appointment', v_id::text);
  return query select v_id, v_token, v_exp;
end $$;

-- إعادة إصدار رابط (يُبطل القديم)
create or replace function public.reissue_link(p_appointment uuid)
returns text language plpgsql security definer set search_path = public, extensions as $$
declare v_token text := encode(gen_random_bytes(24), 'hex');
begin
  update public.appointments
     set token_hash = encode(digest(v_token, 'sha256'), 'hex'), failed_attempts = 0
   where id = p_appointment and clinic_id = public.current_clinic_id();
  if not found then raise exception 'not found'; end if;
  return v_token;
end $$;

-- ───────────── الحذف حسب مدة الاحتفاظ ─────────────
create or replace function public.purge_expired_interviews()
returns int language plpgsql security definer set search_path = public as $$
declare v_count int;
begin
  delete from public.appointments a using public.clinics c
   where a.clinic_id = c.id and a.scheduled_at < now() - make_interval(days => c.retention_days);
  get diagnostics v_count = row_count;
  delete from public.ai_usage where created_at < now() - interval '400 days';
  return v_count;
end $$;

revoke all on function public.purge_expired_interviews() from public, anon, authenticated;
revoke all on function public.bootstrap_clinic(text, text, text) from public, anon;
revoke all on function public.create_appointment(text, int, timestamptz, text, text) from public, anon;
revoke all on function public.reissue_link(uuid) from public, anon;
grant execute on function public.bootstrap_clinic(text, text, text) to authenticated;
grant execute on function public.create_appointment(text, int, timestamptz, text, text) to authenticated;
grant execute on function public.reissue_link(uuid) to authenticated;
