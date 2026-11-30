-- صلاحيات صريحة لدور الخدمة (Edge Functions بمفتاح الخدمة).
-- السبب: مشاريع Supabase السحابية الجديدة لا تمنح service_role صلاحيات الجداول تلقائيًا
-- (المكدس المحلي يمنحها)، فكانت كل استعلامات الدوال تُرفض على السحابة، ورحلة المريض
-- تعرض «الرابط غير صحيح» لكل رابط. service_role يتجاوز RLS، ولا يُستخدم إلا داخل الدوال.
grant usage on schema public to service_role;
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;

alter default privileges in schema public grant select, insert, update, delete on tables to service_role;
alter default privileges in schema public grant usage, select on sequences to service_role;
