# نقل قاعدة البيانات من JSON إلى Supabase

هذا المجلد يحوّل بيانات `data/db.json` إلى قاعدة بيانات PostgreSQL على Supabase.

| الملف | المحتوى |
| --- | --- |
| `01_schema.sql` | الجداول والفهارس وRLS. شغّله أولًا. |
| `02_data.sql` | كل الصفوف الحالية من `db.json`. شغّله بعد الأول. |

عدد الصفوف المنقول: users 4، profiles 4، site_admins 1، site_content 192، site_courses 2، course_lessons 9، site_free_items 2، purchases 3، purchase_requests 1.
`site_community_links` و`site_community_messages` فارغان حاليًا. `site_community_featured` لم يبق جدولًا: صار view على الرسائل المميزة.

## سبب خطأ `password_hash` وإصلاحه

الخطأ لم يكن من قاعدة البيانات. كان في النسخة الأولى من ملف البيانات:

- أعمدة الجداول في SQL بأسماء مثل `password_hash` و`google_id` و`is_admin` و`created_at`.
- الحقول في `db.json` بأسماء مختلفة: `passwordHash` و`googleId` و`isAdmin` و`createdAt`.
- لذلك كان الملف يرسل `null` بدل القيمة الحقيقية، فيرفض PostgreSQL ذلك.

كان الخطر أكبر من الخطأ الظاهر: نفس السبب كان سيجعل `google_id` و`is_admin` و`created_at` فارغة لو مرّ الإدخال.

الإصلاح: خريطة أعمدة صريحة في الملف المصحح. لا تغيير في بنية القاعدة، ولا كلمة مرور افتراضية.

تصميم المصادقة يبقى كما هو في `api/_lib/app.js`:

- `password_hash` نص غير فارغ = الحساب يدخل بكلمة مروره.
- `password_hash = ''` = الحساب لا يدخل بكلمة مرور (Google OAuth). الدالة `!user.passwordHash` ترفض الدخول.
- تسجيل Google يطابق البريد الموجود، فلا يُنشأ حساب مكرر ولا تُمنح كلمة مرور.

## خطوات Supabase

1. افتح <https://supabase.com> واضغط **Start your project**، ثم سجّل بحساب GitHub أو البريد.
2. اضغط **New project**:
   - **Name**: ishraq-academy
   - **Database Password**: كلمة مرور قوية. احفظها في مكان آمن.
   - **Region**: أقرب منطقة لك، مثل `Frankfurt (eu-central-1)`.
   - **Plan**: Free.
3. انتظر دقيقة حتى يجهز المشروع.
4. من القائمة اليسرى افتح **SQL Editor** ← **New query**.
5. انسخ كل محتوى `01_schema.sql` والصقه، ثم اضغط **Run**. يجب أن تظهر `Success`.
6. افتح **New query** ثانية، انسخ كل محتوى `02_data.sql` والصقه، ثم اضغط **Run**.
7. للتحقق: افتح **New query** وشغّل:

```sql
select 'users' as t, count(*) from public.users
union all select 'site_content', count(*) from public.site_content
union all select 'purchases', count(*) from public.purchases
union all select 'course_lessons', count(*) from public.course_lessons;
```

يجب أن ترى نفس الأرقام أعلاه.

## المفاتيح التي تحتاجها في الخادم

من **Project Settings** ← **API**:

- `Project URL` ← تضعه في `SUPABASE_URL`
- `service_role` key ← تضعه في `SUPABASE_SERVICE_ROLE_KEY` (سرّي، لا يوضع في المتصفح أبدًا)
- `anon` key ← للمتصفح فقط، ولا يحتاجه الخادم

من **Project Settings** ← **Database** ← **Connection string** ← **Transaction pooler** (المنفذ 6543):

- ضع الرابط في `DATABASE_URL`. استخدم هذا الرابط على Vercel، لا الرابط المباشر.

مثال لملف `.env`:

```
SUPABASE_URL=https://xxxxxxxx.supabase.co
SUPABASE_SERVICE_ROLE_KEY=eyJ...
DATABASE_URL=postgresql://postgres.xxxx:PASSWORD@aws-0-eu-central-1.pooler.supabase.com:6543/postgres
```

مهم: RLS مفعّل على كل الجداول، ولا توجد سياسة قراءة إلا للمحتوى المنشور. الخادم يتجاوز RLS بمفتاح `service_role` فقط.

## ملاحظات يجب معرفتها

1. **كلمات المرور**: الأعمدة `password_hash` تحمل تشفير `scrypt` القديم. Supabase Auth لا يقرأ هذا التشفير. لذلك:
   - الخيار الأسهل: يبقى تسجيل الدخول في خادمك كما هو، ويقرأ جدول `users`. لا يحتاج أي مستخدم إلى إعادة تعيين كلمة المرور.
   - الخيار الثاني: تستخدم Supabase Auth، وحينها يجب على كل مستخدم إعادة تعيين كلمة المرور (أو إرسال رابط دخول بالبريد).
2. **رفع الملفات**: الصور والفيديوهات في `uploads/` لا تنتقل مع SQL. لنقلها أنشئ Bucket في **Storage** باسم `site-media` واجعله **Public**، ثم ارفع الملفات بنفس المسارات. الروابط في الجداول تبدأ بـ`/uploads/...`، لذا تحتاج تعديلًا بسيطًا في الدوال التي تعرض الروابط.
3. **الدروس**: الدرس رقم 1 في بياناتك له `course_id = 0`، أي لا دورة له. لذلك لا يوجد Foreign Key على `course_id`. صحّحه بعد الاستيراد إن أردت.
4. **النسخ الاحتياطي**: بعد النقل، Supabase يأخذ نسخة يومية على الخطة المدفوعة. على الخطة المجانية استخدم `pg_dump` دوريًا.
5. **الخادم**: هذا المجلد لا يغيّر كود `api/`. النقل الفعلي للكود (استبدال `store.js` بطلبات Supabase) خطوة منفصلة. اطلبها إن أردت.

## تنفيذ النسخة المصححة

1. افتح **SQL Editor** ← **New query**.
2. انسخ كل محتوى `02_data.sql` والصقه، ثم **Run**.
3. لا تحتاج إلى تنظيف: الملف يبدأ بـ`begin` وينتهي بـ`commit`، وأي خطأ يُلغي كل الإدخالات.
4. في آخر النتيجة تظهر جداول الأعداد. يجب أن ترى: users 4، profiles 4، site_admins 1، site_content 192، site_courses 2، course_lessons 9، site_free_items 2، purchases 3، purchase_requests 1.
5. بعدها يظهر جدول المستخدمين: عمود `has_password` يكون `false` لحساب Google فقط، و`is_admin` يكون `true` لحساب واحد.
6. إعادة تنفيذ الملف آمنة: كل عبارة فيها `on conflict do nothing`.

## الدروس التي تشير إلى دورة غير موجودة

5 دروس من 9 لها `course_id = 0`، والدورات الموجودة رقمها 1 و2. المخطط لا يضع Foreign Key على `course_id`، لذلك الاستيراد ينجح. البيانات لم تُحذف ولم تُعدّل. صحّحها من لوحة الإدارة أو بأمر `update` لاحقًا عندما تقرر.

## صلاحيات `service_role` (مهم)

بعد تنفيذ `01_schema.sql` في SQL Editor ظهر خطأ من الخادم:

```
42501: permission denied for table users
hint: GRANT SELECT ON public.users TO service_role;
```

السبب: RLS يحدّد أي **صفوف** تُرى، لكنه لا يمنح **صلاحية** على الجدول. الملف الأول لم يكن فيه `grant`.
أُضيف الآن قسم الصلاحيات إلى `01_schema.sql`:

```sql
grant usage on schema public to anon, authenticated, service_role;
grant all privileges on all tables in schema public to service_role;
grant all privileges on all sequences in schema public to service_role;
grant select on public.site_free_items to anon, authenticated;
grant select on public.site_community_links to anon, authenticated;
grant insert on public.site_community_messages to anon, authenticated;
grant select on public.site_community_featured to anon, authenticated;
```

شغّل `01_schema.sql` مرة أخرى (آمن: كل عباراته `if not exists`).

## التنفيذ من الطرفية بدل SQL Editor

```bash
node scripts/supabase-apply.js
```

يقرأ `DATABASE_URL` من `.env`، ينفّذ الملفين بالترتيب، ثم يطبع أعداد الجداول ويقارنها بالأرقام المتوقعة. يحتاج الحزمة `pg` (`npm install pg`).

## الاتصال الفعلي من الموقع (تم في الكود)

`api/_lib/store.js` صار يقرأ ويكتب في Supabase بدل `data/db.json`:

- التحميل: `await store.ready()` مرة واحدة لكل تشغيل، من `/rest/v1/<table>` بمفتاح `service_role`.
- الحفظ: `store.save()` يحسب الفرق فقط (إضافات وتعديلات وحذف) ويرسله إلى Supabase.
- الواجهة بقيت متزامنة، لذلك `api/_lib/data.js` و`api/_lib/app.js` لم تحتج تغييرات كبيرة.
- `/api/health` يبيّن `storage: "supabase"` و`databaseConnected`.
- إن أزلت `SUPABASE_URL` من `.env` يعود الموقع إلى `db.json` كما كان. ملف `db.json` باقٍ كنسخة احتياطية.

ملفات التنفيذ:

| الملف | متى |
| --- | --- |
| `apply_all.sql` | مرة واحدة: الصلاحيات + كل البيانات + التحقق. |
| `00_grants.sql` | الصلاحيات فقط، إن سبق استيراد البيانات. |
| `02_data.sql` | البيانات فقط. |
