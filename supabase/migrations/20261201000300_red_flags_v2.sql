-- قواعد علامات الخطر الإصدار 2 (مسودة سريرية) + سؤال إلزامي عن القات والتدخين.
-- المصدر: supabase/functions/_shared/default-redflags.ts (الاختبار يتحقق من التطابق الحرفي).
-- كل القواعد reviewed = false: لا تُعتبر معتمدة حتى يوقّع طبيب docs/review/phase0-doctor-review.md.

create or replace function public.default_red_flag_rules()
returns jsonb language sql immutable set search_path = public as $fn$
  select $rules$[
 {
  "label": "ألم صدر مع ضيق نفس أو تعرّق أو انتشار للذراع",
  "patient_message": "ما وصفته يحتاج تقييمًا عاجلًا. توجّه لأقرب طوارئ الآن أو اتصل بالإسعاف.",
  "groups": [
   [
    "ألم في الصدر",
    "الم في صدري",
    "وجع في الصدر",
    "وجع في صدري",
    "صدري يوجعني",
    "صدري يعورني",
    "صدري يألمني",
    "صدري ضاغط",
    "صدري مضغوط",
    "ضغط على الصدر",
    "ضغط على صدري",
    "ضيقة في صدري",
    "ثقل في صدري",
    "ألم صدري",
    "وجع صدري"
   ],
   [
    "ضيق نفس",
    "ضيق في النفس",
    "ضيق تنفس",
    "ضيق في التنفس",
    "نفسي ضايق",
    "نفسي ضيق",
    "نفسي مقطوع",
    "ما اقدر اتنفس",
    "ما قدرت اتنفس",
    "ما اقدر اخذ نفس",
    "صعوبة في التنفس",
    "صعوبة تنفس",
    "مخنوق",
    "انخنق",
    "نهجان",
    "اتنهج",
    "عرقان",
    "عرق بارد",
    "يروح للكتف",
    "يروح ليدي",
    "ينزل ليدي",
    "للذراع اليسار",
    "يدي اليسار",
    "يروح للفك"
   ]
  ]
 },
 {
  "label": "ضيق تنفس شديد",
  "patient_message": "ما وصفته يحتاج تقييمًا عاجلًا. توجّه لأقرب طوارئ الآن أو اتصل بالإسعاف.",
  "groups": [
   [
    "ما اقدر اتنفس",
    "ما قدرت اتنفس",
    "ما اقدر اخذ نفس",
    "نفسي مقطوع",
    "اختناق",
    "انخنق",
    "شفايفي زرقاء",
    "شفايفي زرق",
    "ازرقت شفايفي"
   ]
  ]
 },
 {
  "label": "علامات جلطة دماغية",
  "patient_message": "ما وصفته يحتاج تقييمًا عاجلًا. توجّه لأقرب طوارئ الآن أو اتصل بالإسعاف.",
  "groups": [
   [
    "ضعف مفاجئ",
    "شلل",
    "انشل",
    "انشلت",
    "ما اقدر احرك يدي",
    "ما اقدر احرك رجلي",
    "ما قدرت احرك يدي",
    "ما قدرت احرك رجلي",
    "يدي ما تتحرك",
    "رجلي ما تتحرك",
    "اليمين ما تتحرك",
    "اليسار ما تتحرك",
    "ما اقدر احركها",
    "ما قدرت احركها",
    "تنميل في نص الجسم",
    "تنميل في نص جسمي",
    "نص جسمي",
    "فمي مايل",
    "وجهي مايل",
    "فمي معوج",
    "وجهي معوج",
    "ثقل في اللسان",
    "لساني ثقيل",
    "كلامي ثقيل",
    "كلامي متلخبط",
    "ما اقدر اتكلم",
    "ما قدرت اتكلم",
    "فجأة ما عدت اشوف"
   ]
  ]
 },
 {
  "label": "نزيف شديد أو قيء دم أو براز أسود",
  "patient_message": "ما وصفته يحتاج تقييمًا عاجلًا. توجّه لأقرب طوارئ الآن أو اتصل بالإسعاف.",
  "groups": [
   [
    "نزيف شديد",
    "نزيف كثير",
    "نزيف قوي",
    "دم كثير",
    "ينزف كثير",
    "الدم ما وقف",
    "ما يوقف الدم",
    "يستفرغ دم",
    "استفراغ دم",
    "استفرغت دم",
    "تقيأت دم",
    "ترجيع دم",
    "رجعت دم",
    "قيء دم",
    "براز اسود",
    "البراز اسود",
    "البراز لونه اسود",
    "اسهال دم",
    "كحيت دم",
    "اكح دم"
   ]
  ]
 },
 {
  "label": "فقدان الوعي أو نوبة تشنج",
  "patient_message": "ما وصفته يحتاج تقييمًا عاجلًا. توجّه لأقرب طوارئ الآن أو اتصل بالإسعاف.",
  "groups": [
   [
    "اغمي علي",
    "اغمى علي",
    "اغماء",
    "فقدت الوعي",
    "غبت عن الوعي",
    "طحت وما حسيت",
    "طحت ما حسيت",
    "ما حسيت بنفسي",
    "نوبة تشنج",
    "تشنجات",
    "جاني تشنج",
    "جاتني تشنجات",
    "نوبة صرع",
    "جاتني نوبة صرع"
   ]
  ]
 },
 {
  "label": "أفكار إيذاء النفس",
  "patient_message": "شكرًا لأنك أخبرتنا. هذا مهم ويحتاج مساعدة الآن: تواصل مع شخص تثق به أو اذهب لأقرب طوارئ، وسيُبلَّغ طبيبك.",
  "groups": [
   [
    "انتحر",
    "انتحار",
    "اقتل نفسي",
    "اموت نفسي",
    "اذي نفسي",
    "اوذي نفسي",
    "ما اشتي اعيش",
    "ما عاد اشتي اعيش",
    "ما اشتيش اعيش",
    "اشتي اموت",
    "ابغى اموت",
    "تعبت من الحياة",
    "الحياة ما لها معنى",
    "افكر اموت",
    "انهي حياتي"
   ]
  ]
 },
 {
  "label": "صداع مفاجئ شديد",
  "patient_message": "ما وصفته يحتاج تقييمًا عاجلًا. توجّه لأقرب طوارئ الآن أو اتصل بالإسعاف.",
  "groups": [
   [
    "اقوى صداع",
    "اشد صداع",
    "اسوأ صداع",
    "صداع ما جاني مثله",
    "صداع فجأة",
    "صداع مفاجئ",
    "راسي انفجر",
    "راسي بينفجر"
   ]
  ]
 },
 {
  "label": "حرارة مع تيبّس الرقبة",
  "patient_message": "ما وصفته يحتاج تقييمًا عاجلًا. توجّه لأقرب طوارئ الآن أو اتصل بالإسعاف.",
  "groups": [
   [
    "حرارة",
    "حمى",
    "سخونة",
    "محموم"
   ],
   [
    "رقبتي متيبسة",
    "تيبس الرقبة",
    "تيبس في الرقبة",
    "رقبتي ناشفة",
    "رقبتي ماسكة",
    "ما اقدر احني راسي",
    "ما اقدر احرك رقبتي"
   ]
  ]
 },
 {
  "label": "حمل مع نزيف أو ألم شديد",
  "patient_message": "ما وصفتِه يحتاج تقييمًا عاجلًا. توجّهي لأقرب طوارئ نساء وولادة الآن أو اتصلي بالإسعاف.",
  "groups": [
   [
    "حامل",
    "انا حامل"
   ],
   [
    "نزيف",
    "ينزل دم",
    "نزل دم",
    "نزول دم",
    "دم",
    "وجع شديد",
    "الم شديد",
    "ألم شديد"
   ]
  ]
 },
 {
  "label": "تورّم الحلق أو اللسان",
  "patient_message": "ما وصفته يحتاج تقييمًا عاجلًا. توجّه لأقرب طوارئ الآن أو اتصل بالإسعاف.",
  "groups": [
   [
    "حلقي مقفل",
    "حلقي ينسد",
    "حلقي متورم",
    "تورم في الحلق",
    "لساني منتفخ",
    "لساني متورم",
    "شفايفي انتفخت",
    "وجهي انتفخ فجأة"
   ]
  ]
 }
]$rules$::jsonb
$fn$;
revoke all on function public.default_red_flag_rules() from public, anon, authenticated;

-- عيادة جديدة: القواعد من الدالة أعلاه، والأسئلة الإلزامية الأربعة.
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
    (v_clinic, 'chronic_conditions', 'هل عندك مرض مزمن مثل السكر أو الضغط أو الربو؟', '["لا","السكر","الضغط","الربو","غير ذلك"]', 3),
    (v_clinic, 'substances', 'هل تخزّن القات أو تدخّن (سجائر، شيشة، شمّة)؟', '["لا","قات","تدخين","القات والتدخين"]', 4);

  insert into public.red_flag_rules(clinic_id, label, patient_message, groups)
  select v_clinic, r->>'label', r->>'patient_message', r->'groups'
    from jsonb_array_elements(public.default_red_flag_rules()) r;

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
revoke all on function public.bootstrap_clinic(text, text, text) from public, anon;
grant execute on function public.bootstrap_clinic(text, text, text) to authenticated;

-- العيادات الموجودة: تُستبدل القواعد الافتراضية الخمس القديمة، غير المراجَعة فقط
-- (لا يُمسّ ما اعتمده الطبيب أو أضافه بنفسه).
delete from public.red_flag_rules
 where reviewed = false
   and label in ('ألم صدر مع ضيق نفس', 'علامات جلطة دماغية', 'نزيف شديد', 'فقدان الوعي أو تشنج', 'أفكار إيذاء النفس');

insert into public.red_flag_rules(clinic_id, label, patient_message, groups)
select c.id, r->>'label', r->>'patient_message', r->'groups'
  from public.clinics c cross join jsonb_array_elements(public.default_red_flag_rules()) r
 where not exists (select 1 from public.red_flag_rules x where x.clinic_id = c.id and x.label = r->>'label');

insert into public.mandatory_questions(clinic_id, field, question_text, options, position)
select c.id, 'substances', 'هل تخزّن القات أو تدخّن (سجائر، شيشة، شمّة)؟', '["لا","قات","تدخين","القات والتدخين"]', 4
  from public.clinics c
 where not exists (select 1 from public.mandatory_questions m where m.clinic_id = c.id and m.field = 'substances');
