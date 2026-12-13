const fs = require('fs');
const path = require('path');
const file = path.join(__dirname, 'i18n-data.js');
const src = fs.readFileSync(file, 'utf8');
const start = src.indexOf('{');
const end = src.lastIndexOf('}');
const data = JSON.parse(src.slice(start, end + 1));

const add = {
  'الكل': ['All', 'Tout'],
  'مقالات': ['Articles', 'Articles'],
  'صوتيات': ['Audio', 'Audio'],
  'ملفات': ['Files', 'Fichiers'],
  'روابط': ['Links', 'Liens'],
  'ابحثي في المحتوى المجاني...': ['Search free content...', 'Rechercher dans le contenu gratuit...'],
  'لا توجد نتائج مطابقة لبحثك.': ['No results match your search.', 'Aucun résultat ne correspond à votre recherche.'],
  'عنصر': ['item', 'élément'],
  'عناصر': ['items', 'éléments'],
  'تشغيل': ['Play', 'Lire'],
  'إخفاء': ['Hide', 'Masquer']
};

const overrides = {
  'صوت': ['Audio', 'Audio'],
  'ملف': ['File', 'Fichier']
};

const report = [];
for (const key of Object.keys(add)) {
  const en = add[key][0], fr = add[key][1];
  if (!data.en[key]) { data.en[key] = en; report.push('en + ' + key); }
  if (!data.fr[key]) { data.fr[key] = fr; report.push('fr + ' + key); }
}
for (const key of Object.keys(overrides)) {
  data.en[key] = overrides[key][0];
  data.fr[key] = overrides[key][1];
  report.push('override ' + key);
}

fs.writeFileSync(file, '/* Auto-generated translations (ar -> en/fr) */\nwindow.ISHRAQ_I18N=' + JSON.stringify(data) + ';\n', 'utf8');
fs.writeFileSync(path.join(__dirname, '_i18n_add.out.txt'), report.join('\n') + '\ntotal en=' + Object.keys(data.en).length + ' fr=' + Object.keys(data.fr).length, 'utf8');
console.log('en=' + Object.keys(data.en).length + ' fr=' + Object.keys(data.fr).length);
