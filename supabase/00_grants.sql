-- صلاحيات الوصول للجداول. شغّل هذا الملف في SQL Editor مرة واحدة.
-- بدونه يرفض Supabase كل قراءة وكتابة برسالة 42501 permission denied،
-- حتى بمفتاح service_role.

grant usage on schema public to anon, authenticated, service_role;

grant all privileges on all tables in schema public to service_role;
grant all privileges on all sequences in schema public to service_role;

grant select on public.site_free_items to anon, authenticated;
grant select on public.site_community_links to anon, authenticated;
grant insert on public.site_community_messages to anon, authenticated;
grant select on public.site_community_featured to anon, authenticated;

-- تأكيد النتيجة: يجب أن ترى service_role في كل جدول.
select table_name, privilege_type
from information_schema.role_table_grants
where grantee = 'service_role' and table_schema = 'public'
order by table_name, privilege_type;
