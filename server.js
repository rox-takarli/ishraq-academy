/* تشغيل الموقع + خادم الحسابات محليًا أو على أي استضافة Node.js */
'use strict';

const express = require('express');
const path = require('path');
const { createApp } = require('./api/_lib/app');

const app = createApp();
const root = __dirname;

// لا نكشف ملفات الخادم أو الإعدادات للزوار.
const privatePaths = new Set([
  '/server.js',
  '/package.json',
  '/package-lock.json',
  '/vercel.json',
  '/.env',
  '/.env.example',
  '/.vercelignore',
  '/.gitignore',
  '/backend-setup.md',
  '/admin-setup.txt'
]);
app.use(function (req, res, next) {
  const p = req.path.toLowerCase();
  const isPrivate =
    privatePaths.has(p) ||
    p === '/api' || p.indexOf('/api/') === 0 ||
    p === '/data' || p.indexOf('/data/') === 0 ||
    p === '/book' || p.indexOf('/book/') === 0 ||
    p === '/scripts' || p.indexOf('/scripts/') === 0 ||
    p.indexOf('/uploads/course-media') === 0 ||
    p === '/node_modules' || p.indexOf('/node_modules/') === 0 ||
    p === '/.git' || p.indexOf('/.git/') === 0;
  if (isPrivate) {
    return res.status(404).type('text/plain; charset=utf-8').send('Not found');
  }
  next();
});

app.use(express.static(root, {
  extensions: ['html'],
  setHeaders: function (res, filePath) {
    if (/[\\/](index|mobile)\.html$/.test(filePath)) res.setHeader('Cache-Control', 'no-cache, must-revalidate');
  }
}));

app.use(function (req, res) {
  res.status(404).type('text/html; charset=utf-8').send(
    '<!doctype html><html dir="rtl" lang="ar"><meta charset="utf-8"><title>الصفحة غير موجودة</title>' +
    '<body style="font-family:Cairo,Arial,sans-serif;text-align:center;padding:60px 20px;background:#fff9f7;color:#4a2637">' +
    '<h1 style="color:#8b2d57">الصفحة غير موجودة</h1><p><a href="/" style="color:#8b2d57">العودة إلى الرئيسية</a></p></body></html>'
  );
});

const port = Number(process.env.PORT) || 3000;
const server = app.listen(port, function () {
  console.log('Ishraq server running on http://localhost:' + port);
});

process.on('SIGTERM', function () { server.close(function () { process.exit(0); }); });
process.on('SIGINT', function () { server.close(function () { process.exit(0); }); });
