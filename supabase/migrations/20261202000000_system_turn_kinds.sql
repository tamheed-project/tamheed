-- أنواع أسئلة جديدة في المقابلة:
--   system: سؤال ثابت من النظام («لماذا الآن»، «ما يشغل بالك»)، لا يولّده الذكاء.
--   recap:  ملخص «هل فهمناك صح؟» يبنيه الخادم من case_state بقالب ثابت، والمريض يؤكده أو يصححه.
-- لا جداول ولا أعمدة جديدة، فلا أثر على RLS.
alter type public.turn_kind add value if not exists 'system';
alter type public.turn_kind add value if not exists 'recap';
