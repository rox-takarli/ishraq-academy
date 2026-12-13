/* تشفير كلمة المرور والجلسات (بدون أي خدمة خارجية) */
'use strict';

const crypto = require('crypto');
const config = require('./config');
const store = require('./store');

const ACCESS_TTL = 7 * 24 * 60 * 60;      // 7 أيام
const REFRESH_TTL = 30 * 24 * 60 * 60;    // 30 يومًا

function b64url(input) {
  return Buffer.from(input).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromB64url(input) {
  let str = String(input || '').replace(/-/g, '+').replace(/_/g, '/');
  while (str.length % 4) str += '=';
  return Buffer.from(str, 'base64').toString('utf8');
}

function hmac(value) {
  return crypto.createHmac('sha256', config.authSecret).update(String(value)).digest('base64')
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function signToken(payload, ttlSeconds) {
  const header = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = Object.assign({}, payload, {
    exp: Math.floor(Date.now() / 1000) + Number(ttlSeconds || ACCESS_TTL)
  });
  const encoded = b64url(JSON.stringify(body));
  return header + '.' + encoded + '.' + hmac(header + '.' + encoded);
}

function verifyToken(token, expectedType) {
  try {
    const parts = String(token || '').split('.');
    if (parts.length !== 3) return null;
    const expected = hmac(parts[0] + '.' + parts[1]);
    if (!crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(parts[2]))) return null;
    const payload = JSON.parse(fromB64url(parts[1]));
    if (!payload || !payload.sub) return null;
    if (payload.exp && payload.exp < Math.floor(Date.now() / 1000)) return null;
    if (expectedType && payload.typ !== expectedType) return null;
    return payload;
  } catch (e) {
    return null;
  }
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(String(password), salt, 64);
  return 'scrypt$' + salt.toString('hex') + '$' + key.toString('hex');
}

function verifyPassword(password, stored) {
  try {
    const raw = String(stored || '');
    let parts = raw.split('$');
    if (!(parts.length === 3 && parts[0] === 'scrypt')) parts = raw.split(':'); // دعم التنسيق القديم
    if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
    const salt = Buffer.from(parts[1], 'hex');
    const expected = Buffer.from(parts[2], 'hex');
    if (!salt.length || !expected.length) return false;
    const key = crypto.scryptSync(String(password), salt, expected.length);
    if (key.length !== expected.length) return false;
    return crypto.timingSafeEqual(key, expected);
  } catch (e) {
    return false;
  }
}

function publicUser(user) {
  if (!user) return null;
  const meta = {
    full_name: user.name || '',
    name: user.name || '',
    avatar_url: user.avatar || '',
    provider: user.provider || (user.googleId ? 'google' : (user.facebookId ? 'facebook' : 'password'))
  };
  return {
    id: user.id,
    email: user.email,
    user_metadata: meta,
    created_at: user.createdAt || ''
  };
}

function issueSession(user) {
  if (!user) return null;
  const access = signToken({ sub: user.id, email: user.email, typ: 'access' }, ACCESS_TTL);
  const refresh = signToken({ sub: user.id, email: user.email, typ: 'refresh' }, REFRESH_TTL);
  const now = Math.floor(Date.now() / 1000);
  return {
    session: {
      access_token: access,
      refresh_token: refresh,
      token_type: 'bearer',
      expires_in: ACCESS_TTL,
      expires_at: now + ACCESS_TTL
    },
    user: publicUser(user)
  };
}

function adminExists() {
  return store.db().users.some(function (u) { return !!u.isAdmin; }) ||
    store.db().site_admins.length > 0;
}

function cleanName(value, email) {
  const name = String(value || '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 60);
  if (name) return name;
  const local = String(email || '').split('@')[0].replace(/[._+\-]+/g, ' ').trim();
  return local || 'عضو الأكاديمية';
}

function createUser(options) {
  const opts = options || {};
  const email = String(opts.email || '').trim().toLowerCase();
  if (!email) throw new Error('email_required');
  const existing = store.findUserByEmail(email);
  if (existing) return { user: existing, created: false };

  const now = new Date().toISOString();
  const isFirstAdmin = !adminExists();
  const user = {
    id: crypto.randomUUID(),
    email: email,
    name: cleanName(opts.name, email),
    passwordHash: opts.password ? hashPassword(opts.password) : '',
    googleId: String(opts.googleId || ''),
    facebookId: String(opts.facebookId || ''),
    avatar: String(opts.avatar || ''),
    provider: String(opts.provider || (opts.password ? 'password' : (opts.googleId ? 'google' : (opts.facebookId ? 'facebook' : 'local')))),
    isAdmin: config.adminEmails.indexOf(email) > -1 || isFirstAdmin,
    createdAt: now,
    updatedAt: now
  };
  store.db().users.push(user);
  if (user.isAdmin) {
    const existsAdmin = store.db().site_admins.some(function (row) { return String(row.user_id) === String(user.id); });
    if (!existsAdmin) store.db().site_admins.push({ user_id: user.id, created_at: now });
  }
  const hasProfile = store.db().profiles.some(function (p) { return String(p.id) === String(user.id); });
  if (!hasProfile) {
    store.db().profiles.push({
      id: user.id,
      name: user.name,
      phone: '',
      notify: false,
      updated_at: now
    });
  }
  store.save();
  return { user: user, created: true };
}

function getUserFromToken(token) {
  const payload = verifyToken(token, 'access');
  if (!payload) return null;
  return store.findUserById(payload.sub);
}

function getUserFromRequest(req) {
  const header = String((req.headers && req.headers.authorization) || '');
  const match = header.match(/^Bearer\s+(.+)$/i);
  const token = match ? match[1].trim() : String((req.query && req.query.token) || '');
  if (!token) return null;
  return getUserFromToken(token);
}

function refreshSession(refreshToken) {
  const payload = verifyToken(refreshToken, 'refresh');
  if (!payload) return null;
  const user = store.findUserById(payload.sub);
  if (!user) return null;
  return issueSession(user);
}

module.exports = {
  hashPassword: hashPassword,
  verifyPassword: verifyPassword,
  signToken: signToken,
  verifyToken: verifyToken,
  publicUser: publicUser,
  issueSession: issueSession,
  createUser: createUser,
  getUserFromRequest: getUserFromRequest,
  getUserFromToken: getUserFromToken,
  refreshSession: refreshSession,
  ACCESS_TTL: ACCESS_TTL
};
