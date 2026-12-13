/* نقطة دخول Vercel: كل مسارات /api/* تُوجَّه إلى تطبيق Express المشترك. */
'use strict';

const { createApp } = require('./_lib/app');

const app = createApp();

module.exports = app;
