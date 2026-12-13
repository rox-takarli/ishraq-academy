const fs = require('fs');
const path = require('path');
const file = path.join(__dirname, 'i18n-data.js');
const src = fs.readFileSync(file, 'utf8');
const start = src.indexOf('{');
const end = src.lastIndexOf('}');
const data = JSON.parse(src.slice(start, end + 1));
const probes = [
  'الكل','مقالات','مقال','صوتيات','صوت','ملفات','ملف','روابط','رابط','فيديو',
  'ابحثي في المحتوى المجاني...','لا توجد نتائج مطابقة لبحثك.',
  'عنصر','عناصر','تشغيل','إخفاء',
  'قراءة ←','مشاهدة ←','استماع ←','تحميل ←','فتح الرابط ←'
];
const out = [];
for (const p of probes) {
  out.push(p + ' => en:' + JSON.stringify(data.en[p] || null) + ' fr:' + JSON.stringify(data.fr[p] || null));
}
fs.writeFileSync(path.join(__dirname, '_i18n_probe.out.txt'), out.join('\n'), 'utf8');
const report = { en: Object.keys(data.en).length, fr: Object.keys(data.fr).length, missing: [] };
for (const p of probes) {
  if (!data.en[p] || !data.fr[p]) report.missing.push(p);
}
console.log('en=' + report.en + ' fr=' + report.fr + ' missing=' + report.missing.length);
