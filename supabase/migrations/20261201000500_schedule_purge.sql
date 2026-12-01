-- جدولة الحذف التلقائي يوميًا (المرحلة 7).
-- purge_expired_interviews() تحذف المواعيد الأقدم من clinics.retention_days وكل ما يتبعها،
-- و ai_usage الأقدم من 400 يوم.
-- الوقت 00:30 UTC = 03:30 بتوقيت اليمن، خارج ساعات العيادة.
-- cron.schedule بنفس الاسم يستبدل الجدولة القديمة، فالترحيل آمن عند إعادته.
create extension if not exists pg_cron with schema pg_catalog;

select cron.schedule(
  'purge-expired-interviews',
  '30 0 * * *',
  $$ select public.purge_expired_interviews() $$
);
