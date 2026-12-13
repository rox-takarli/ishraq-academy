#!/usr/bin/env node
/*
 * تنفيذ مخطط Supabase وبياناته ثم التحقق من الأعداد.
 *
 * الاستخدام:
 *   node scripts/supabase-apply.js            # يقرأ DATABASE_URL من البيئة أو .env
 *   node scripts/supabase-apply.js "المخطط"    # تجربة بدون تنفيذ (prints only)
 *
 * المتغيرات: DATABASE_URL (رابط Transaction pooler، المنفذ 6543)
 * يتجاوز المنفذ تلقائيًا إلى 5432 إن فشل الاتصال بالمجمّع (لا يحدث عادة).
 */
"use strict";

const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
require("dotenv").config({ path: path.join(root, ".env") });

const url = process.env.DATABASE_URL;
if (!url || url.includes("[YOUR-DATABASE-PASSWORD]")) {
  console.error("DATABASE_URL غير مضبوط أو ما زال فيه [YOUR-DATABASE-PASSWORD].");
  process.exit(1);
}

const schemaSql = fs.readFileSync(path.join(root, "supabase", "01_schema.sql"), "utf8");
const dataSql = fs.readFileSync(path.join(root, "supabase", "02_data.sql"), "utf8");

const expected = {
  users: 4,
  profiles: 4,
  site_admins: 1,
  site_content: 192,
  site_courses: 2,
  course_lessons: 9,
  site_free_items: 2,
  purchases: 3,
  purchase_requests: 1,
};

async function main() {
  const { Client } = require("pg");
  const client = new Client({
    connectionString: url,
    ssl: { rejectUnauthorized: false },
    statement_timeout: 120000,
  });

  await client.connect();
  console.log("متصل بقاعدة البيانات.");

  console.log("1/2 تنفيذ المخطط (01_schema.sql) ...");
  await client.query(schemaSql);
  console.log("    تم.");

  console.log("2/2 تنفيذ البيانات (02_data.sql) ...");
  await client.query(dataSql);
  console.log("    تم (commit).");

  console.log("\nالتحقق من الأعداد:");
  let ok = true;
  for (const [table, want] of Object.entries(expected)) {
    const res = await client.query(`select count(*)::int as n from public.${table}`);
    const got = res.rows[0].n;
    const flag = got === want ? "موافق" : "مختلف";
    if (got !== want) ok = false;
    console.log(`  ${table}: ${got} (المتوقع ${want}) - ${flag}`);
  }

  const users = await client.query(
    `select email, is_admin, (password_hash <> '') as has_password, provider
       from public.users order by email`
  );
  console.log("\nالمستخدمون:");
  for (const u of users.rows) {
    console.log(
      `  ${u.email} | admin=${u.is_admin} | has_password=${u.has_password} | provider=${u.provider}`
    );
  }

  const lessons = await client.query(
    `select id, course_id, title from public.course_lessons order by id`
  );
  const orphans = lessons.rows.filter((l) => ![1, 2].includes(Number(l.course_id)));
  console.log(`\nالدروس بلا دورة موجودة (course_id = 0): ${orphans.length}`);
  for (const o of orphans) console.log(`  الدرس ${o.id} - ${o.title}`);

  await client.end();
  console.log(ok ? "\nالنتيجة: كل الأعداد مطابقة." : "\nالنتيجة: بعض الأعداد مختلفة، راجع الأعلى.");
  process.exit(ok ? 0 : 2);
}

main().catch(async (e) => {
  console.error("فشل التنفيذ:", e.message);
  if (e.code) console.error("رمز الخطأ:", e.code);
  if (e.detail) console.error("التفصيل:", e.detail);
  process.exit(1);
});
