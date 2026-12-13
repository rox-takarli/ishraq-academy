/* حفظ الملفات على القرص + روابط موقّعة قصيرة الأجل */
'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const config = require('./config');

function safeRel(value) {
  let rel = String(value || '').replace(/\\/g, '/').replace(/^\/+/, '');
  rel = rel.split('/').filter(function (part) {
    return part && part !== '.' && part !== '..';
  }).join('/');
  return rel;
}

function sign(kind, rel, expires) {
  return crypto.createHmac('sha256', config.authSecret)
    .update(String(kind) + ':' + String(rel) + ':' + String(expires))
    .digest('base64')
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function mediaUrl(kind, rel, ttlSeconds) {
  const clean = safeRel(rel);
  const expires = Math.floor(Date.now() / 1000) + Number(ttlSeconds || 900);
  const encoded = clean.split('/').map(encodeURIComponent).join('/');
  return '/api/media/' + kind + '/' + encoded + '?e=' + expires + '&s=' + sign(kind, clean, expires);
}

function verifyMedia(kind, rel, expires, signature) {
  const clean = safeRel(rel);
  const exp = Number(expires || 0);
  if (!clean || !exp || exp < Math.floor(Date.now() / 1000)) return false;
  const expected = sign(kind, clean, exp);
  try {
    return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(String(signature || '')));
  } catch (e) {
    return false;
  }
}

function uploadsRoot(bucket) {
  const clean = safeRel(bucket);
  if (!clean) return '';
  return path.join(config.mediaDir, clean);
}

function saveUpload(bucket, rel, buffer) {
  const clean = safeRel(rel);
  if (!clean) throw new Error('bad_path');
  const root = uploadsRoot(bucket);
  if (!root) throw new Error('bad_bucket');
  const target = path.join(root, clean);
  if (target !== root && target.indexOf(root + path.sep) !== 0) throw new Error('bad_path');
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, buffer);
  return '/uploads/' + encodeURIComponent(safeRel(bucket)) + '/' + clean.split('/').map(encodeURIComponent).join('/');
}

function removeUpload(bucket, rel) {
  const root = uploadsRoot(bucket);
  const clean = safeRel(rel);
  if (!root || !clean) return false;
  const target = path.join(root, clean);
  if (target.indexOf(root + path.sep) !== 0) return false;
  try { fs.unlinkSync(target); return true; } catch (e) { return false; }
}

function bookPath(name) {
  const clean = path.basename(String(name || ''));
  if (!/^[A-Za-z0-9._-]+\.jpg$/i.test(clean)) return '';
  return path.join(config.bookDir, clean);
}

module.exports = {
  safeRel: safeRel,
  mediaUrl: mediaUrl,
  verifyMedia: verifyMedia,
  saveUpload: saveUpload,
  removeUpload: removeUpload,
  bookPath: bookPath,
  uploadsRoot: uploadsRoot
};
