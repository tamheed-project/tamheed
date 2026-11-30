-- اعتماد قواعد الخطر الإصدار 2 للعيادات الموجودة.
-- اعتمدها مالك المشروع (طبيب العيادة) في 2026-12-01 بعد مراجعة docs/review/phase0-doctor-review.md،
-- والحالات الحدّية الأربع برأي المسودة.
-- العيادات الجديدة تبقى قواعدها reviewed = false حتى يراجعها طبيبها (bootstrap_clinic لا يتغير).
update public.red_flag_rules r
   set reviewed = true
  from jsonb_array_elements(public.default_red_flag_rules()) d
 where r.label = d->>'label'
   and r.groups = d->'groups'
   and r.reviewed = false;
