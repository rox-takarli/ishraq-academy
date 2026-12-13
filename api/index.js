/* نقطة دخول Vercel لكل مسارات /api/*.
   Vercel لا يوجّه المسارات المتعددة (مثل /api/auth/config) إلى ملف [...path].js،
   لذلك نستخدم هذا الملف مع rewrite في vercel.json: /api/(.*) -> /api/index */
'use strict';

const { createApp } = require('./_lib/app');

const app = createApp();

module.exports = app;
