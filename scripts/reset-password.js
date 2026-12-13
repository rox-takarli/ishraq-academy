/*
  إعادة تعيين كلمة مرور عضو (أو إنشاء حساب) من سطر الأوامر.
  الاستعمال:
    node scripts/reset-password.js البريد كلمةالمرور [الاسم]
  مثال:
    node scripts/reset-password.js member@example.com NewPass123 "اسم العضو"

  ملاحظة: أوقف الخادم أو أعد تشغيله بعد التعديل حتى تُقرأ البيانات الجديدة.
*/
'use strict';

const path = require('path');
const config = require(path.join(__dirname, '..', 'api', '_lib', 'config'));
const store = require(path.join(__dirname, '..', 'api', '_lib', 'store'));
const auth = require(path.join(__dirname, '..', 'api', '_lib', 'auth'));

const email = String(process.argv[2] || '').trim().toLowerCase();
const password = String(process.argv[3] || '');
const name = String(process.argv[4] || '').trim();

if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
  console.error('خطأ: اكتب بريدًا إلكترونيًا صحيحًا.');
  process.exit(1);
}
if (password.length < 8 || password.length > 72 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
  console.error('خطأ: كلمة المرور يجب ألا تقل عن 8 أحرف وتجمع حروفًا وأرقامًا.');
  process.exit(1);
}

async function main() {
  await store.ready(); // تحميل البيانات من Supabase إن كان مضبوطًا.

  const existing = store.findUserByEmail(email);
  if (existing) {
    existing.passwordHash = auth.hashPassword(password);
    existing.updatedAt = new Date().toISOString();
    if (name) existing.name = name.slice(0, 60);
    await store.save();
    console.log('تم تحديث كلمة مرور: ' + email);
  } else {
    const created = auth.createUser({ email: email, password: password, name: name || undefined });
    await store.save();
    console.log('تم إنشاء حساب جديد: ' + email + (created.user.isAdmin ? ' (مدير)' : ''));
  }
  console.log('أعد تشغيل الخادم إن كان يعمل الآن.');
}

main().catch(function (err) {
  console.error('فشل التنفيذ: ' + (err && err.message ? err.message : err));
  process.exit(1);
});
