// Server config for Node.js / Render / Vercel.
// Reads .env locally; on Render/Vercel set env vars in the dashboard.
const path = require('path');
const fs = require('fs');
try { require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') }); } catch (e) {}

const root = path.join(__dirname, '..', '..');
const dataDir = path.resolve(process.env.DATA_DIR || path.join(root, 'data'));
const mediaDir = path.resolve(process.env.MEDIA_DIR || path.join(root, 'uploads'));
const bookDir = path.resolve(process.env.BOOK_DIR || path.join(root, 'book', 'pages'));

function list(value) {
  return String(value || '')
    .split(',')
    .map(function (s) { return s.trim().replace(/\/$/, ''); })
    .filter(Boolean);
}

// Auth/session signing secret.
// Prefer AUTH_SECRET env var. As a local fallback, persist a generated secret in data/auth-secret.txt.
function resolveSecret() {
  const envSecret = String(process.env.AUTH_SECRET || process.env.COOKIE_SECRET || '').trim();
  if (envSecret) return envSecret;
  try {
    fs.mkdirSync(dataDir, { recursive: true });
  } catch (e) {}
  const file = path.join(dataDir, 'auth-secret.txt');
  try {
    if (fs.existsSync(file)) {
      const saved = fs.readFileSync(file, 'utf8').trim();
      if (saved) return saved;
    }
  } catch (e) {}
  const secret = require('crypto').randomBytes(48).toString('hex');
  try { fs.writeFileSync(file, secret, 'utf8'); } catch (e) {}
  return secret;
}

const isVercel = !!process.env.VERCEL;
const isRender = !!process.env.RENDER || !!String(process.env.RENDER_EXTERNAL_URL || '').trim();

// Public origin used for Google OAuth callback/redirects.
// Render: set PUBLIC_ORIGIN=https://<your-service>.onrender.com (recommended).
const renderOrigin = String(process.env.RENDER_EXTERNAL_URL || '').trim().replace(/\/$/, '');
const DEFAULT_PUBLIC_ORIGIN = 'https://ishraq-academy-f3m8.vercel.app';
const publicOrigin = String(
  process.env.PUBLIC_ORIGIN || renderOrigin || (isVercel ? DEFAULT_PUBLIC_ORIGIN : '')
).trim().replace(/\/$/, '');

const isProd = String(process.env.NODE_ENV || '').toLowerCase() === 'production' || isVercel || isRender;

// Google OAuth. Client ID can be defaulted; client secret MUST come from env.
const DEFAULT_GOOGLE_CLIENT_ID = '581708757696-4lqj10l1qrg8q6s9ha54p6568qfj3743.apps.googleusercontent.com';
const googleClientId = String(process.env.GOOGLE_CLIENT_ID || DEFAULT_GOOGLE_CLIENT_ID).trim();
const googleClientSecret = String(process.env.GOOGLE_CLIENT_SECRET || '').trim();
const facebookAppId = String(process.env.FACEBOOK_APP_ID || process.env.FACEBOOK_CLIENT_ID || '').trim();
const facebookAppSecret = String(process.env.FACEBOOK_APP_SECRET || process.env.FACEBOOK_CLIENT_SECRET || '').trim();
const turnstileSiteKey = String(process.env.TURNSTILE_SITE_KEY || '').trim();
const turnstileSecretKey = String(process.env.TURNSTILE_SECRET_KEY || '').trim();

const config = {
  isProd: isProd,
  isVercel: isVercel,
  isRender: isRender,
  publicOrigin: publicOrigin,
  dataDir: dataDir,
  mediaDir: mediaDir,
  bookDir: bookDir,
  authSecret: resolveSecret(),
  adminEmails: list(process.env.ADMIN_EMAILS).map(function (e) { return e.toLowerCase(); }),
  googleClientId: googleClientId,
  googleClientSecret: googleClientSecret,
  facebookAppId: facebookAppId,
  facebookAppSecret: facebookAppSecret,
  turnstileSiteKey: turnstileSiteKey,
  turnstileSecretKey: turnstileSecretKey,
  captchaEnabled: !!(turnstileSiteKey && turnstileSecretKey),
  googleEnabled: !!(googleClientId && googleClientSecret),
  facebookEnabled: !!(facebookAppId && facebookAppSecret),
  allowedOrigins: list(process.env.ALLOWED_ORIGINS)
};

module.exports = config;
