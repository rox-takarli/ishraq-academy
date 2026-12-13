/* خادم الموقع: حسابات محلية + تخزين JSON + Google OAuth + حماية Turnstile */
'use strict';

const express = require('express');
const cookieParser = require('cookie-parser');
const rateLimit = require('express-rate-limit');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const config = require('./config');
const store = require('./store');
const auth = require('./auth');
const dataApi = require('./data');
const media = require('./media');

const APP_NAME = 'ishraq-local';
const OAUTH_COOKIE = 'ish_o';
const OAUTH_COOKIE_MAX_AGE = 10 * 60 * 1000;

function asyncHandler(fn) {
  return function (req, res, next) {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

function publicOrigin(req) {
  if (config.publicOrigin) return config.publicOrigin;
  const proto = (req.headers['x-forwarded-proto'] || req.protocol || 'http').toString().split(',')[0].trim();
  const host = req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000';
  return proto + '://' + host;
}

function googleRedirectUri(req) {
  return publicOrigin(req) + '/api/auth/google/callback';
}

function cleanName(value) {
  return String(value || '')
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
}

function normalizeEmail(value) {
  return String(value || '').trim().toLowerCase().slice(0, 180);
}

function validEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

function validPassword(password) {
  return typeof password === 'string' && password.length >= 8 && password.length <= 72 &&
    /[A-Za-z]/.test(password) && /[0-9]/.test(password);
}

function safeNext(value) {
  const next = String(value || '').trim();
  if (!next || next.charAt(0) !== '/' || next.indexOf('//') === 0 || next.indexOf('\\') !== -1) return '';
  return next.slice(0, 300);
}

function decodeJwt(token) {
  try {
    const part = String(token).split('.')[1];
    if (!part) return null;
    const json = Buffer.from(part.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
    return JSON.parse(json);
  } catch (e) {
    return null;
  }
}

async function verifyTurnstile(token, ip) {
  if (!config.captchaEnabled) return { ok: true };
  if (!token || typeof token !== 'string' || token.length < 10) return { ok: false };
  try {
    const body = new URLSearchParams({
      secret: config.turnstileSecretKey,
      response: token,
      remoteip: String(ip || '')
    });
    const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString()
    });
    const result = await response.json();
    return { ok: !!result.success, codes: result['error-codes'] || [] };
  } catch (e) {
    return { ok: false, codes: ['network-error'] };
  }
}

function authRateLimiter(limit, windowMs) {
  return rateLimit({
    windowMs: windowMs || 10 * 60 * 1000,
    limit: limit || 25,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { ok: false, error: 'محاولات كثيرة، انتظر قليلًا ثم أعد المحاولة.' }
  });
}

function sendAuthError(res, message, status) {
  return res.status(status || 400).json({ ok: false, error: message });
}

function bookPurchased(user) {
  if (!user) return false;
  if (store.isAdmin(user)) return true;
  return store.table('purchases').some(function (p) {
    return String(p.user_id) === String(user.id) && String(p.product) === 'book';
  });
}

function courseAllowed(user, courseId) {
  if (!user) return false;
  if (store.isAdmin(user)) return true;
  return store.table('purchases').some(function (p) {
    return String(p.user_id) === String(user.id) && String(p.product) === 'course-' + String(courseId);
  });
}

function contentTypeFor(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const map = {
    '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp',
    '.gif': 'image/gif', '.svg': 'image/svg+xml', '.pdf': 'application/pdf', '.mp4': 'video/mp4',
    '.webm': 'video/webm', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg',
    '.m4a': 'audio/mp4', '.txt': 'text/plain; charset=utf-8', '.json': 'application/json'
  };
  return map[ext] || 'application/octet-stream';
}

function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use(function (req, res, next) {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    if (req.path.indexOf('/api/') === 0) res.setHeader('Cache-Control', 'no-store');
    next();
  });

  app.use(express.json({ limit: '256kb', strict: true }));
  app.use(cookieParser(config.authSecret));

  // البيانات قد تكون على Supabase: ننتظر تحميلها مرة واحدة قبل أول طلب.
  app.use(function (req, res, next) {
    if (req.path.indexOf('/api/') !== 0) return next();
    store.ready().then(function () { next(); }).catch(function (err) {
      res.status(503).json({
        ok: false,
        data: null,
        error: {
          message: 'تعذّر الاتصال بقاعدة البيانات. تحقق من صلاحيات المفتاح في Supabase.',
          detail: String((err && err.message) || '')
        }
      });
    });
  });

  const allowedOrigins = new Set(config.allowedOrigins);
  if (config.publicOrigin) allowedOrigins.add(config.publicOrigin);
  ['http://localhost:3000', 'http://127.0.0.1:3000', 'http://localhost:5173', 'http://127.0.0.1:5173']
    .forEach(function (o) { allowedOrigins.add(o); });

  app.use(function (req, res, next) {
    const origin = req.headers.origin;
    if (origin && allowedOrigins.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-File-Name');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,DELETE,OPTIONS');
    }
    if (req.method === 'OPTIONS') return res.status(204).end();
    next();
  });

  const loginLimiter = authRateLimiter(20, 10 * 60 * 1000);
  const signupLimiter = authRateLimiter(10, 60 * 60 * 1000);
  const forgotLimiter = authRateLimiter(8, 60 * 60 * 1000);
  const oauthLimiter = authRateLimiter(30, 10 * 60 * 1000);
  const communityLimiter = authRateLimiter(8, 60 * 60 * 1000);

  app.get('/api/health', function (req, res) {
    res.json({
      ok: true,
      service: APP_NAME,
      storage: store.status().storage,
      databaseConnected: store.status().connected,
      databaseError: store.status().lastError,
      captcha: config.captchaEnabled,
      google: config.googleEnabled
    });
  });

  app.get('/api/auth/config', function (req, res) {
    res.json({
      ok: true,
      google: config.googleEnabled,
      captchaRequired: config.captchaEnabled,
      turnstileSiteKey: config.captchaEnabled ? config.turnstileSiteKey : '',
      minPasswordLength: 8,
      autoConfirm: true
    });
  });

  const loginFails = new Map(); // key -> { count, blockedUntil }
  const LOGIN_MAX_FAILS = 5;
  const LOGIN_BLOCK_MS = 5 * 60 * 1000;
  function loginKey(req, email) {
    return String(req.ip || 'unknown') + '|' + normalizeEmail(email);
  }
  function loginBlockedSeconds(key) {
    const rec = loginFails.get(key);
    if (!rec) return 0;
    if (rec.blockedUntil && rec.blockedUntil > Date.now()) {
      return Math.max(1, Math.ceil((rec.blockedUntil - Date.now()) / 1000));
    }
    if (rec.blockedUntil && rec.blockedUntil <= Date.now()) loginFails.delete(key);
    return 0;
  }
  function markLoginFail(key) {
    const rec = loginFails.get(key) || { count: 0, blockedUntil: 0 };
    if (rec.blockedUntil && rec.blockedUntil > Date.now()) return rec;
    rec.count = (rec.count || 0) + 1;
    if (rec.count >= LOGIN_MAX_FAILS) {
      rec.count = 0;
      rec.blockedUntil = Date.now() + LOGIN_BLOCK_MS;
    }
    loginFails.set(key, rec);
    return rec;
  }
  function clearLoginFail(key) { loginFails.delete(key); }

  app.post('/api/auth/login', loginLimiter, asyncHandler(async function (req, res) {
    const body = req.body || {};
    if (body.website) return sendAuthError(res, 'الطلب غير صالح.', 400);

    const email = normalizeEmail(body.email);
    const password = body.password;
    if (!validEmail(email) || typeof password !== 'string' || password.length < 1) {
      return sendAuthError(res, 'يرجى إدخال بريد إلكتروني صحيح وكلمة مرور.', 400);
    }

    const key = loginKey(req, email);
    const blockedSec = loginBlockedSeconds(key);
    if (blockedSec > 0) {
      const mins = Math.max(1, Math.ceil(blockedSec / 60));
      return sendAuthError(res, 'تم حظر محاولة الدخول مؤقتًا بعد 5 محاولات خاطئة. حاول بعد ' + mins + ' دقائق.', 429);
    }

    const captcha = await verifyTurnstile(body.turnstileToken, req.ip);
    if (!captcha.ok) return sendAuthError(res, 'تعذّر التحقق من أنك لست روبوتًا. جرّب مرة أخرى.', 400);

    const user = store.findUserByEmail(email);
    if (!user || !user.passwordHash || !auth.verifyPassword(password, user.passwordHash)) {
      const rec = markLoginFail(key);
      if (rec.blockedUntil && rec.blockedUntil > Date.now()) {
        return sendAuthError(res, 'تم حظر محاولة الدخول مؤقتًا بعد 5 محاولات خاطئة. حاول بعد 5 دقائق.', 429);
      }
      const left = Math.max(0, LOGIN_MAX_FAILS - (rec.count || 0));
      return sendAuthError(res, 'البريد الإلكتروني أو كلمة المرور غير صحيحة. (المحاولات المتبقية قبل الحظر المؤقت: ' + left + ')', 401);
    }

    clearLoginFail(key);
    const issued = auth.issueSession(user);
    return res.json({ ok: true, session: issued.session, user: issued.user });
  }));

  app.post('/api/auth/signup', signupLimiter, asyncHandler(async function (req, res) {
    const body = req.body || {};
    if (body.website) return sendAuthError(res, 'طلب غير صالح.', 400);

    const email = normalizeEmail(body.email);
    const password = body.password;
    const name = cleanName(body.name) || (email.split('@')[0] || '').replace(/[._-]+/g, ' ').trim() || 'عضو الأكاديمية';

    if (!validEmail(email)) return sendAuthError(res, 'يرجى إدخال بريد إلكتروني صحيح.', 400);
    if (!validPassword(password)) return sendAuthError(res, 'كلمة المرور يجب ألا تقل عن 8 أحرف وتجمع حروفًا وأرقامًا.', 400);

    const captcha = await verifyTurnstile(body.turnstileToken, req.ip);
    if (!captcha.ok) return sendAuthError(res, 'تعذّر التحقق من كونك لست روبوتًا. أعد المحاولة.', 400);

    if (store.findUserByEmail(email)) {
      return sendAuthError(res, 'هذا البريد مسجَّل مسبقًا، جرّب تسجيل الدخول.', 409);
    }

    const result = auth.createUser({ email: email, password: password, name: name });
    const issued = auth.issueSession(result.user);
    return res.json({
      ok: true,
      needsConfirmation: false,
      session: issued.session,
      user: issued.user
    });
  }));

  app.post('/api/auth/refresh', asyncHandler(async function (req, res) {
    const body = req.body || {};
    const issued = auth.refreshSession(body.refresh_token);
    if (!issued) return sendAuthError(res, 'انتهت الجلسة، سجّل الدخول من جديد.', 401);
    return res.json({ ok: true, session: issued.session, user: issued.user });
  }));

  app.get('/api/auth/me', function (req, res) {
    const user = auth.getUserFromRequest(req);
    if (!user) return sendAuthError(res, 'تسجيل الدخول مطلوب.', 401);
    return res.json({ ok: true, user: auth.publicUser(user), admin: store.isAdmin(user) });
  });

  app.post('/api/auth/password', loginLimiter, asyncHandler(async function (req, res) {
    const user = auth.getUserFromRequest(req);
    if (!user) return sendAuthError(res, 'تسجيل الدخول مطلوب.', 401);
    const password = (req.body || {}).password;
    if (!validPassword(password)) return sendAuthError(res, 'كلمة المرور يجب ألا تقل عن 8 أحرف وتجمع حروفًا وأرقامًا.', 400);
    if (user.passwordHash && auth.verifyPassword(password, user.passwordHash)) {
      return sendAuthError(res, 'كلمة المرور الجديدة يجب أن تختلف عن القديمة.', 400);
    }
    user.passwordHash = auth.hashPassword(password);
    user.updatedAt = new Date().toISOString();
    store.save();
    return res.json({ ok: true });
  }));

  app.post('/api/auth/forgot', forgotLimiter, asyncHandler(async function (req, res) {
    const body = req.body || {};
    if (body.website) return sendAuthError(res, 'طلب غير صالح.', 400);
    const email = normalizeEmail(body.email);
    if (!validEmail(email)) return sendAuthError(res, 'يرجى إدخال بريد إلكتروني صحيح.', 400);
    const captcha = await verifyTurnstile(body.turnstileToken, req.ip);
    if (!captcha.ok) return sendAuthError(res, 'تعذّر التحقق من كونك لست روبوتًا. أعد المحاولة.', 400);
    // لا نكشف إن كان البريد مسجلًا. الاستعادة تتم عبر الإدارة لأن الخادم لا يرسل بريدًا.
    return res.json({
      ok: true,
      message: 'إن كان البريد مسجّلًا فسيتم التواصل معك. يمكنك أيضًا مراسلة الأكاديمية عبر واتساب لتغيير كلمة المرور.'
    });
  }));

  function issueOAuthRedirect(req, res, user, nextPath, provider) {
    const issued = auth.issueSession(user);
    const fragment = new URLSearchParams({
      access_token: issued.session.access_token,
      refresh_token: issued.session.refresh_token,
      expires_in: String(issued.session.expires_in || 0),
      expires_at: String(issued.session.expires_at || ''),
      token_type: issued.session.token_type || 'bearer',
      type: 'oauth',
      provider: provider || 'oauth'
    }).toString();
    const next = safeNext(nextPath) || '/?auth=' + encodeURIComponent(provider || 'oauth');
    return res.redirect(publicOrigin(req) + '/auth-callback.html?next=' + encodeURIComponent(next) + '#' + fragment);
  }

  function upsertOAuthUser(profile) {
    const email = normalizeEmail(profile.email);
    if (!validEmail(email)) throw new Error('لم نتمكن من قراءة بريد إلكتروني صالح من حسابك.');
    let user = store.findUserByEmail(email);
    const providerId = String(profile.providerId || '').trim();
    const name = cleanName(profile.name || '', email);
    const avatar = String(profile.avatar || '').trim();
    const now = new Date().toISOString();
    if (!user) {
      const created = auth.createUser({
        email: email,
        name: name,
        googleId: profile.provider === 'google' ? providerId : '',
        facebookId: profile.provider === 'facebook' ? providerId : '',
        avatar: avatar,
        provider: profile.provider
      });
      return created.user;
    }
    if (profile.provider === 'google' && providerId && !user.googleId) user.googleId = providerId;
    if (profile.provider === 'facebook' && providerId && !user.facebookId) user.facebookId = providerId;
    if (!user.name && name) user.name = name;
    if (!user.avatar && avatar) user.avatar = avatar;
    user.updatedAt = now;
    store.save();
    return user;
  }

  // ===== Google OAuth (ينشئ حسابًا محليًا تلقائيًا) =====
  app.get('/api/auth/google', oauthLimiter, function (req, res) {
    if (!config.googleEnabled) {
      return res.status(503).json({ ok: false, error: 'الدخول بغوغل غير مفعّل بعد. أضف GOOGLE_CLIENT_ID وGOOGLE_CLIENT_SECRET في إعدادات الخادم.' });
    }
    const state = crypto.randomBytes(24).toString('hex');
    const nonce = crypto.randomBytes(16).toString('hex');
    const next = safeNext(req.query.next) || '/?auth=google';
    res.cookie(OAUTH_COOKIE, JSON.stringify({ state: state, nonce: nonce, next: next, provider: 'google' }), {
      httpOnly: true, signed: true, sameSite: 'lax', secure: config.isProd, maxAge: OAUTH_COOKIE_MAX_AGE, path: '/'
    });
    const params = new URLSearchParams({
      client_id: config.googleClientId,
      redirect_uri: googleRedirectUri(req),
      response_type: 'code',
      scope: 'openid email profile',
      state: state,
      nonce: nonce,
      prompt: 'select_account',
      access_type: 'online'
    });
    return res.redirect('https://accounts.google.com/o/oauth2/v2/auth?' + params.toString());
  });

  app.get('/api/auth/google/callback', asyncHandler(async function (req, res) {
    const raw = req.signedCookies ? req.signedCookies[OAUTH_COOKIE] : null;
    res.clearCookie(OAUTH_COOKIE, { path: '/' });
    const fail = function (message) { return res.redirect(publicOrigin(req) + '/?auth_error=' + encodeURIComponent(message)); };
    let payload = null;
    try { payload = raw ? JSON.parse(raw) : null; } catch (e) { payload = null; }
    if (!payload || !payload.state || payload.provider !== 'google') return fail('انتهت جلسة تسجيل الدخول. حاول مرة أخرى.');
    const code = String(req.query.code || '');
    const state = String(req.query.state || '');
    const oauthError = String(req.query.error || '');
    if (oauthError) return fail('تم إلغاء تسجيل الدخول أو رفض الإذن.');
    if (!code || !state || state !== String(payload.state)) return fail('تعذّر التحقق من عملية الدخول. حاول مرة أخرى.');
    const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ code, client_id: config.googleClientId, client_secret: config.googleClientSecret, redirect_uri: googleRedirectUri(req), grant_type: 'authorization_code' })
    });
    const tokens = await tokenResponse.json().catch(function () { return {}; });
    if (!tokenResponse.ok || !tokens.id_token) return fail('لم يُقبل التحقق من غوغل، جرّب مرة أخرى.');
    const claims = decodeJwt(tokens.id_token);
    if (!claims) return fail('بيانات غوغل غير صالحة.');
    if (String(claims.aud || '') !== String(config.googleClientId)) return fail('بيانات غوغل غير صالحة.');
    if (claims.nonce && String(claims.nonce) !== String(payload.nonce)) return fail('تعذّر التحقق من أمان الدخول، جرّب مرة أخرى.');
    if (claims.email_verified === false) return fail('يجب تأكيد بريدك في غوغل أولًا.');
    const user = upsertOAuthUser({ provider: 'google', providerId: String(claims.sub || ''), email: claims.email, name: cleanName(claims.name || claims.given_name || '', claims.email), avatar: claims.picture });
    return issueOAuthRedirect(req, res, user, payload.next || '/?auth=google', 'google');
  }));

  // ===== Facebook OAuth (ينشئ حسابًا محليًا تلقائيًا) =====
  app.get('/api/auth/facebook', oauthLimiter, function (req, res) {
    if (!config.facebookEnabled) {
      return res.status(503).json({ ok: false, error: 'الدخول بفيسبوك غير مفعّل بعد. أضف FACEBOOK_APP_ID وFACEBOOK_APP_SECRET في إعدادات الخادم.' });
    }
    const state = crypto.randomBytes(24).toString('hex');
    const next = safeNext(req.query.next) || '/?auth=facebook';
    res.cookie(OAUTH_COOKIE, JSON.stringify({ state: state, next: next, provider: 'facebook' }), {
      httpOnly: true, signed: true, sameSite: 'lax', secure: config.isProd, maxAge: OAUTH_COOKIE_MAX_AGE, path: '/'
    });
    const params = new URLSearchParams({ client_id: config.facebookAppId, redirect_uri: facebookRedirectUri(req), response_type: 'code', scope: 'email,public_profile', state });
    return res.redirect('https://www.facebook.com/v20.0/dialog/oauth?' + params.toString());
  });

  app.get('/api/auth/facebook/callback', asyncHandler(async function (req, res) {
    const raw = req.signedCookies ? req.signedCookies[OAUTH_COOKIE] : null;
    res.clearCookie(OAUTH_COOKIE, { path: '/' });
    const fail = function (message) { return res.redirect(publicOrigin(req) + '/?auth_error=' + encodeURIComponent(message)); };
    let payload = null;
    try { payload = raw ? JSON.parse(raw) : null; } catch (e) { payload = null; }
    if (!payload || !payload.state || payload.provider !== 'facebook') return fail('انتهت جلسة تسجيل الدخول. حاول مرة أخرى.');
    const code = String(req.query.code || '');
    const state = String(req.query.state || '');
    const oauthError = String(req.query.error || '');
    if (oauthError) return fail('تم إلغاء تسجيل الدخول أو رفض الإذن.');
    if (!code || !state || state !== String(payload.state)) return fail('تعذّر التحقق من عملية الدخول. حاول مرة أخرى.');
    const tokenUrl = 'https://graph.facebook.com/v20.0/oauth/access_token?' + new URLSearchParams({ client_id: config.facebookAppId, client_secret: config.facebookAppSecret, redirect_uri: facebookRedirectUri(req), code }).toString();
    const tokenResponse = await fetch(tokenUrl);
    const tokens = await tokenResponse.json().catch(function () { return {}; });
    if (!tokenResponse.ok || !tokens.access_token) return fail('لم يُقبل التحقق من فيسبوك، جرّب مرة أخرى.');
    const profileUrl = 'https://graph.facebook.com/me?' + new URLSearchParams({ fields: 'id,name,email,picture.type(large)', access_token: tokens.access_token }).toString();
    const profileResponse = await fetch(profileUrl);
    const profile = await profileResponse.json().catch(function () { return {}; });
    if (!profileResponse.ok || !profile || !profile.id) return fail('تعذّر قراءة بيانات حساب فيسبوك.');
    const email = normalizeEmail(profile.email);
    if (!validEmail(email)) return fail('حساب فيسبوك لا يوفّر بريدًا إلكترونيًا صالحًا. أضف بريدًا إلى حساب فيسبوك أو استخدم البريد وكلمة المرور.');
    const avatar = profile.picture && profile.picture.data && profile.picture.data.url ? profile.picture.data.url : '';
    const user = upsertOAuthUser({ provider: 'facebook', providerId: String(profile.id || ''), email, name: cleanName(profile.name || '', email), avatar });
    return issueOAuthRedirect(req, res, user, payload.next || '/?auth=facebook', 'facebook');
  }));

  app.post('/api/auth/logout', function (req, res) {
    res.json({ ok: true });
  });

  // ===== واجهة البيانات (يستعملها supabase-shim.js في المتصفح) =====
  // حد بسيط لعدد رسائل الزوار في الذاكرة لكل IP
  const communityLast = new Map();
  app.post('/api/db', function (req, res) {
    const body = req.body || {};
    if (body.table === 'site_community_messages' && body.op === 'insert') {
      const rows = Array.isArray(body.rows) ? body.rows : [body.rows || {}];
      if (rows.some(function (r) { return r && r.website; })) {
        return res.json({ ok: true, data: [], error: null });
      }
      const now = Date.now();
      const id = req.ip || 'unknown';
      const last = communityLast.get(id) || 0;
      if (now - last < 45000) {
        return res.json({ ok: false, data: null, error: { message: 'انتظري قليلًا قبل إرسال رسالة أخرى.' } });
      }
      communityLast.set(id, now);
    }
    return dataApi.handle(req, res);
  });

  // ===== رفع الملفات (للإدارة فقط) =====
  // يقبل أي نوع ملف (حتى لو لم يرسل المتصفح Content-Type).
  const uploadParser = express.raw({ type: function () { return true; }, limit: '80mb' });
  app.post('/api/storage/upload', function (req, res, next) {
    // نتحقق من صلاحية الإدارة قبل قراءة الملف، حتى لا يستهلك زائر مجهول ذاكرة الخادم.
    const user = auth.getUserFromRequest(req);
    if (!store.isAdmin(user)) return res.status(403).json({ ok: false, error: 'الإدارة فقط.' });
    return uploadParser(req, res, next);
  }, function (req, res) {
    const bucket = String(req.query.bucket || '');
    const rel = String(req.query.path || '');
    if (['site-media', 'course-media'].indexOf(bucket) === -1) {
      return res.status(400).json({ ok: false, error: 'مجلد غير مسموح.' });
    }
    if (!rel) return res.status(400).json({ ok: false, error: 'اسم الملف مطلوب.' });
    try {
      const url = media.saveUpload(bucket, rel, req.body || Buffer.alloc(0));
      return res.json({ ok: true, url: url, path: media.safeRel(rel) });
    } catch (e) {
      console.error('upload failed:', e && e.message);
      return res.status(400).json({ ok: false, error: 'تعذّر حفظ الملف.' });
    }
  });

  // توقيع رابط ملف دورة لمن اشتراها (أو للإدارة).
  app.post('/api/storage/sign', function (req, res) {
    const user = auth.getUserFromRequest(req);
    if (!user) return res.status(401).json({ ok: false, data: null, error: { message: 'تسجيل الدخول مطلوب.' } });
    const bucket = String((req.body || {}).bucket || '');
    const rel = media.safeRel((req.body || {}).path || '');
    if (!rel) return res.status(400).json({ ok: false, data: null, error: { message: 'اسم الملف مطلوب.' } });
    if (bucket === 'course-media') {
      const match = rel.match(/^course-(\d+)\//);
      if (!match || !courseAllowed(user, match[1])) {
        return res.status(403).json({ ok: false, data: null, error: { message: 'هذا الملف غير متاح لحسابك.' } });
      }
      return res.json({ ok: true, data: { signedUrl: media.mediaUrl('course', rel, 3600) }, error: null });
    }
    if (bucket === 'ebook') {
      if (!bookPurchased(user)) return res.status(403).json({ ok: false, data: null, error: { message: 'الكتاب غير مفعّل.' } });
      return res.json({ ok: true, data: { signedUrl: media.mediaUrl('book', path.basename(rel), 900) }, error: null });
    }
    return res.status(400).json({ ok: false, data: null, error: { message: 'مجلد غير معروف.' } });
  });

  app.post('/api/storage/remove', function (req, res) {
    const user = auth.getUserFromRequest(req);
    if (!store.isAdmin(user)) return res.status(403).json({ ok: false, error: 'الإدارة فقط.' });
    const body = req.body || {};
    const bucket = String(body.bucket || '');
    if (['site-media', 'course-media'].indexOf(bucket) === -1) {
      return res.status(400).json({ ok: false, error: 'مجلد غير مسموح.' });
    }
    const paths = Array.isArray(body.paths) ? body.paths : [];
    paths.forEach(function (p) { media.removeUpload(bucket, p); });
    return res.json({ ok: true, data: paths, error: null });
  });

  // ملفات الوسائط الموقّعة (دورات / كتب)
  app.get('/api/media/course/*', function (req, res) {
    const rel = req.params[0] || '';
    if (!media.verifyMedia('course', rel, req.query.e, req.query.s)) {
      return res.status(403).type('text/plain').send('Forbidden');
    }
    const filePath = path.join(config.mediaDir, 'course-media', media.safeRel(rel));
    if (!fs.existsSync(filePath)) return res.status(404).type('text/plain').send('Not found');
    res.setHeader('Content-Type', contentTypeFor(filePath));
    res.setHeader('Cache-Control', 'private, max-age=300');
    return fs.createReadStream(filePath).pipe(res);
  });

  app.get('/api/media/book/:name', function (req, res) {
    const name = String(req.params.name || '');
    if (!media.verifyMedia('book', name, req.query.e, req.query.s)) {
      return res.status(403).type('text/plain').send('Forbidden');
    }
    const filePath = media.bookPath(name);
    if (!filePath || !fs.existsSync(filePath)) return res.status(404).type('text/plain').send('Not found');
    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('Cache-Control', 'private, max-age=1800');
    return fs.createReadStream(filePath).pipe(res);
  });

  // روابط صفحات الكتاب: تُمنح فقط لمن فعّل الكتاب على حسابه.
  app.post('/api/book/urls', function (req, res) {
    const user = auth.getUserFromRequest(req);
    if (!user) return res.status(401).json({ ok: false, data: null, error: { message: 'تسجيل الدخول مطلوب.' } });
    if (!bookPurchased(user)) {
      return res.status(403).json({ ok: false, data: null, error: { message: 'الكتاب غير مفعّل على هذا الحساب.' } });
    }
    const paths = Array.isArray((req.body || {}).paths) ? req.body.paths : [];
    const data = paths.map(function (p) {
      const name = String(p || '').replace(/^pages\//, '');
      return { path: p, signedUrl: media.mediaUrl('book', name, 900) };
    });
    return res.json({ ok: true, data: data, error: null });
  });

  // الوصول لملفات الدورة عبر رابط موقّع مع فحص الشراء.
  app.get('/api/storage/signed/course-media/*', function (req, res) {
    const rel = req.params[0] || '';
    if (!media.verifyMedia('course', rel, req.query.e, req.query.s)) {
      return res.status(403).type('text/plain').send('Forbidden');
    }
    const filePath = path.join(config.mediaDir, 'course-media', media.safeRel(rel));
    if (!fs.existsSync(filePath)) return res.status(404).type('text/plain').send('Not found');
    res.setHeader('Content-Type', contentTypeFor(filePath));
    return fs.createReadStream(filePath).pipe(res);
  });

  // ترجمة النصوص الديناميكية (عناوين الدورات المضافة من الإدارة وغيرها).
  const translateCache = new Map();
  async function handleTranslate(req, res) {
    const body = req.body || {};
    const raw = req.method === 'POST' ? body.text : req.query.text;
    const text = String(raw || '').slice(0, 3000);
    const to = (req.method === 'POST' ? body.to : req.query.to) === 'fr' ? 'fr' : ((req.method === 'POST' ? body.to : req.query.to) === 'en' ? 'en' : 'ar');
    if (!text.trim()) return res.json({ ok: true, text: '' });
    if (to === 'ar') return res.json({ ok: true, text: text });
    const key = to + '|' + text;
    if (translateCache.has(key)) return res.json({ ok: true, text: translateCache.get(key) });
    try {
      const url = 'https://translate.googleapis.com/translate_a/single?client=gtx&sl=ar&tl=' + to + '&dt=t&q=' + encodeURIComponent(text);
      const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
      if (!r.ok) return res.status(502).json({ ok: false, error: 'translate_unavailable' });
      const j = await r.json();
      let out = '';
      if (Array.isArray(j) && Array.isArray(j[0])) {
        for (const seg of j[0]) { if (seg && seg[0]) out += seg[0]; }
      }
      if (!out) return res.status(502).json({ ok: false, error: 'translate_empty' });
      translateCache.set(key, out);
      if (translateCache.size > 3000) translateCache.delete(translateCache.keys().next().value);
      return res.json({ ok: true, text: out });
    } catch (e) {
      return res.status(502).json({ ok: false, error: 'translate_failed' });
    }
  }
  app.get('/api/translate', asyncHandler(handleTranslate));
  app.post('/api/translate', asyncHandler(handleTranslate));

  // ===== مسارات قديمة/غير معروفة =====
  app.use('/api', function (req, res) {
    res.status(404).json({ ok: false, error: 'المسار غير موجود.' });
  });

  app.use(function (error, req, res, next) {
    if (res.headersSent) return next(error);
    console.warn('[' + APP_NAME + ']', error && error.message ? error.message : error);
    res.status(500).json({ ok: false, error: 'حدث خطأ في الخادم. حاول مرة أخرى.' });
  });

  return app;
}

module.exports = { createApp: createApp, config: config };
