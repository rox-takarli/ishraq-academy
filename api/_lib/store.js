/* تخزين البيانات: Supabase (PostgreSQL) إن ضُبطت مفاتيحه، وإلا ملف data/db.json القديم.
 *
 * يعمل بواجهة متزامنة كما كان، حتى لا يتغيّر بقية الكود:
 *   await store.ready()   قبل أول قراءة (يُنفَّذ مرة واحدة لكل تشغيل)
 *   store.db() / store.table() / store.save()
 * الحفظ يرسل الفروق فقط إلى Supabase في الخلفية.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const config = require('./config');

const TABLES = {
  users: [],
  profiles: [],
  purchases: [],
  purchase_requests: [],
  site_admins: [],
  site_content: [],
  site_courses: [],
  course_lessons: [],
  site_free_items: [],
  site_community_links: [],
  site_community_messages: [],
  site_community_featured: []
};

// ===== إعداد Supabase =====
const SUPABASE_URL = String(process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
const SUPABASE_KEY = String(
  process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || ''
).trim();
const remoteEnabled = !!(SUPABASE_URL && SUPABASE_KEY);

// أعمدة كل جدول في PostgreSQL. أي مفتاح آخر يُهمَل عند الكتابة.
const COLUMNS = {
  users: ['id', 'email', 'name', 'password_hash', 'google_id', 'facebook_id', 'avatar', 'provider', 'is_admin', 'created_at', 'updated_at'],
  profiles: ['id', 'name', 'phone', 'notify', 'updated_at'],
  purchases: ['id', 'user_id', 'email', 'name', 'product', 'created_at'],
  purchase_requests: ['id', 'user_id', 'email', 'name', 'product', 'status', 'created_at'],
  site_admins: ['user_id', 'created_at'],
  site_content: ['id', 'content_key', 'content_value', 'updated_at'],
  site_courses: ['id', 'title', 'description', 'price', 'image_url', 'sort_order'],
  course_lessons: ['id', 'course_id', 'title', 'kind', 'content', 'media_path', 'sort_order'],
  site_free_items: ['id', 'title', 'kind', 'description', 'link_url', 'image_url', 'published', 'sort_order'],
  site_community_links: ['id', 'platform', 'label', 'url', 'published', 'sort_order'],
  site_community_messages: ['id', 'kind', 'name', 'email', 'message', 'is_read', 'featured', 'created_at'],
  // site_community_featured عرض (view) للقراءة فقط، يُحسب محليًا من الرسائل.
  site_community_featured: []
};

// الحقول التي تختلف أسماؤها بين JSON وSQL (جدول users فقط).
const JSON_TO_SQL = {
  passwordHash: 'password_hash',
  googleId: 'google_id',
  facebookId: 'facebook_id',
  isAdmin: 'is_admin',
  createdAt: 'created_at',
  updatedAt: 'updated_at'
};
const SQL_TO_JSON = {};
Object.keys(JSON_TO_SQL).forEach(function (k) { SQL_TO_JSON[JSON_TO_SQL[k]] = k; });

// عمود المفتاح الذي يُستخدم في الإدخال والتحديث والحذف.
const KEY_COLUMN = {
  site_content: 'content_key',
  site_admins: 'user_id',
  profiles: 'id'
};

const DEFAULTS = {
  users: { email: '', name: '', password_hash: '', google_id: '', facebook_id: '', avatar: '', provider: 'local', is_admin: false },
  profiles: { name: '', phone: '', notify: false },
  purchases: { user_id: null, email: '', name: '', product: '' },
  purchase_requests: { user_id: null, email: '', name: '', product: '', status: 'pending' },
  site_admins: {},
  site_content: { content_key: '', content_value: '' },
  site_courses: { title: '', description: '', price: '', image_url: '', sort_order: 0 },
  course_lessons: { course_id: 0, title: '', kind: 'video', content: '', media_path: '', sort_order: 0 },
  site_free_items: { title: '', kind: 'video', description: '', link_url: '', image_url: '', published: true, sort_order: 0 },
  site_community_links: { platform: 'other', label: '', url: '', published: true, sort_order: 0 },
  site_community_messages: { kind: 'question', name: '', email: '', message: '', is_read: false, featured: false }
};

function keyColumn(table) {
  return KEY_COLUMN[table] || 'id';
}

// صف من قاعدة البيانات → شكل الكود القديم (JSON).
function fromRow(table, row) {
  const out = {};
  Object.keys(row || {}).forEach(function (col) {
    const name = SQL_TO_JSON[col] || col;
    out[name] = row[col];
  });
  if (Array.isArray(out.images)) out.images = out.images; // لا شيء
  return out;
}

// صف من الذاكرة → أعمدة SQL فقط، مع القيم الافتراضية.
function toRow(table, row) {
  const cols = COLUMNS[table] || [];
  const defaults = DEFAULTS[table] || {};
  const out = {};
  const src = row || {};
  const flat = {};
  Object.keys(src).forEach(function (k) {
    flat[JSON_TO_SQL[k] || k] = src[k];
  });
  cols.forEach(function (col) {
    let value = Object.prototype.hasOwnProperty.call(flat, col) ? flat[col] : undefined;
    if (value === undefined) value = defaults[col];
    if (value === undefined) return;
    if (col === 'created_at' || col === 'updated_at') {
      value = value ? String(value) : new Date().toISOString();
    }
    if ((col === 'notify' || col === 'is_admin' || col === 'published' || col === 'is_read' || col === 'featured') && value !== undefined) {
      value = value === true || value === 'true' || value === 1 || value === '1';
    }
    if (col === 'id' && table !== 'users' && value === null) return;
    out[col] = value;
  });
  return out;
}

function stable(row) {
  const keys = Object.keys(row).sort();
  const flat = {};
  keys.forEach(function (k) { flat[k] = row[k]; });
  return JSON.stringify(flat);
}

// ===== التخزين المحلي (JSON) =====
function ensureDir(dir) {
  try { fs.mkdirSync(dir, { recursive: true }); } catch (e) {}
}

const dbFile = path.join(config.dataDir, 'db.json');
const seedFile = path.join(config.dataDir, 'seed.json');
const bundledSeedFile = path.join(__dirname, '..', '..', 'data', 'seed.json');

function emptyDb() {
  const db = {};
  Object.keys(TABLES).forEach(function (key) { db[key] = []; });
  return db;
}

function normalizeTableRows(value) {
  if (Array.isArray(value)) return value;
  if (value && Array.isArray(value.data)) return value.data;
  return [];
}

function readSeed() {
  const candidates = [seedFile, bundledSeedFile];
  for (let i = 0; i < candidates.length; i++) {
    try {
      if (!fs.existsSync(candidates[i])) continue;
      const parsed = JSON.parse(fs.readFileSync(candidates[i], 'utf8'));
      if (parsed && typeof parsed === 'object') return parsed;
    } catch (e) {}
  }
  return {};
}

function createInitialDb() {
  const db = emptyDb();
  const seed = readSeed();
  Object.keys(seed).forEach(function (key) {
    db[key] = normalizeTableRows(seed[key]);
  });
  return db;
}

function writeLocal(target) {
  ensureDir(config.dataDir);
  const tmp = dbFile + '.tmp';
  try {
    fs.writeFileSync(tmp, JSON.stringify(target, null, 1), 'utf8');
    fs.renameSync(tmp, dbFile);
  } catch (e) {
    try { fs.writeFileSync(dbFile, JSON.stringify(target, null, 1), 'utf8'); } catch (e2) {}
  }
}

let cache = null;

function loadLocal() {
  try {
    if (fs.existsSync(dbFile)) {
      const parsed = JSON.parse(fs.readFileSync(dbFile, 'utf8')) || {};
      const db = emptyDb();
      Object.keys(db).forEach(function (key) {
        db[key] = normalizeTableRows(parsed[key]);
      });
      return db;
    }
  } catch (e) {
    console.warn('[store] تعذّر قراءة db.json، سيتم إنشاء نسخة جديدة.', e && e.message);
  }
  const db = createInitialDb();
  writeLocal(db);
  return db;
}

// ===== الاتصال بـ Supabase =====
async function sbRequest(pathAndQuery, options) {
  const opts = options || {};
  const headers = Object.assign(
    {
      apikey: SUPABASE_KEY,
      Authorization: 'Bearer ' + SUPABASE_KEY,
      'Content-Type': 'application/json'
    },
    opts.headers || {}
  );
  let res;
  try {
    res = await fetch(SUPABASE_URL + '/rest/v1/' + pathAndQuery, {
      method: opts.method || 'GET',
      headers: headers,
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body)
    });
  } catch (e) {
    throw new Error('تعذّر الوصول إلى Supabase: ' + (e && e.message));
  }
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch (e) { json = null; }
  if (!res.ok) {
    const detail = json && (json.message || json.hint) ? json.message + (json.hint ? ' — ' + json.hint : '') : text.slice(0, 200);
    const err = new Error('Supabase ' + res.status + ': ' + detail);
    err.status = res.status;
    err.code = json && json.code;
    throw err;
  }
  return json;
}

function featuredFrom(messages) {
  return (messages || [])
    .filter(function (m) { return !!m.featured; })
    .slice()
    .sort(function (a, b) { return String(b.created_at || '').localeCompare(String(a.created_at || '')); })
    .slice(0, 12)
    .map(function (m) {
      return { id: m.id, kind: m.kind, name: m.name, message: m.message, created_at: m.created_at || '' };
    });
}

async function loadRemote() {
  const db = emptyDb();
  const names = Object.keys(TABLES).filter(function (t) { return t !== 'site_community_featured'; });
  for (let i = 0; i < names.length; i++) {
    const table = names[i];
    const rows = await sbRequest(table + '?select=*&limit=5000', { headers: { 'Range-Unit': 'items', Prefer: 'count=none' } });
    db[table] = Array.isArray(rows) ? rows.map(function (r) { return fromRow(table, r); }) : [];
  }
  db.site_community_featured = featuredFrom(db.site_community_messages);
  return db;
}

let synced = null;
function snapshot(db) {
  const out = {};
  Object.keys(db).forEach(function (t) {
    out[t] = JSON.parse(JSON.stringify(db[t] || []));
  });
  return out;
}

let loadPromise = null;
let lastError = null;
let failedAt = 0;

function ready() {
  if (!remoteEnabled) {
    if (!cache) cache = loadLocal();
    if (!synced) synced = snapshot(cache);
    return Promise.resolve(cache);
  }
  if (cache) return Promise.resolve(cache);
  if (loadPromise) return loadPromise;
  if (lastError && Date.now() - failedAt < 30000) return Promise.reject(lastError);
  loadPromise = loadRemote()
    .then(function (db) {
      cache = db;
      synced = snapshot(db);
      lastError = null;
      console.log('[store] تم تحميل البيانات من Supabase (' + SUPABASE_URL + ').');
      return cache;
    })
    .catch(function (err) {
      loadPromise = null;
      lastError = err;
      failedAt = Date.now();
      console.error('[store] فشل تحميل البيانات من Supabase:', err.message);
      throw err;
    });
  return loadPromise;
}

async function pushChanges(target) {
  const ops = [];
  const tables = Object.keys(TABLES).filter(function (t) { return t !== 'site_community_featured'; });
  for (let i = 0; i < tables.length; i++) {
    const table = tables[i];
    const col = keyColumn(table);
    const prevRows = (synced && synced[table]) || [];
    const nextRows = target[table] || [];
    const prev = new Map();
    prevRows.forEach(function (r) { prev.set(String(r[col]), r); });
    const next = new Map();
    nextRows.forEach(function (r) { next.set(String(r[col]), r); });

    const upserts = [];
    next.forEach(function (row, key) {
      const before = prev.get(key);
      const after = toRow(table, row);
      if (!before) {
        upserts.push(after);
        return;
      }
      if (stable(after) !== stable(toRow(table, before))) upserts.push(after);
    });
    const deletes = [];
    prev.forEach(function (row, key) {
      if (!next.has(key)) deletes.push(key);
    });

    if (upserts.length) {
      ops.push(function () {
        return sbRequest(table + '?on_conflict=' + col, {
          method: 'POST',
          headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
          body: upserts
        });
      });
    }
    deletes.forEach(function (key) {
      ops.push(function () {
        return sbRequest(table + '?' + col + '=eq.' + encodeURIComponent(key), { method: 'DELETE' });
      });
    });
  }

  for (let i = 0; i < ops.length; i++) await ops[i]();
  synced = snapshot(target);
  console.log('[store] حُفظت التغييرات في Supabase (' + ops.length + ' عملية).');
}

let queue = Promise.resolve();
let saveError = null;

function save(nextDb) {
  const target = nextDb || cache;
  if (!target) return Promise.resolve();
  cache = target;
  if (!remoteEnabled) {
    writeLocal(target);
    if (!synced) synced = snapshot(target);
    return Promise.resolve();
  }
  queue = queue
    .then(function () { return pushChanges(target); })
    .catch(function (err) {
      saveError = err;
      console.error('[store] فشل الحفظ في Supabase:', err.message);
    });
  return queue;
}

function db() {
  if (!cache) cache = remoteEnabled ? emptyDb() : loadLocal();
  return cache;
}

function table(name) {
  const nameStr = String(name || '');
  if (!Object.prototype.hasOwnProperty.call(db(), nameStr)) db()[nameStr] = [];
  return db()[nameStr];
}

function nextId(name) {
  const rows = table(name);
  let max = 0;
  rows.forEach(function (row) {
    const n = Number(row && row.id);
    if (Number.isFinite(n) && n > max) max = n;
  });
  return max + 1;
}

function findUserByEmail(email) {
  const target = String(email || '').trim().toLowerCase();
  if (!target) return null;
  return db().users.find(function (u) { return String(u.email || '').trim().toLowerCase() === target; }) || null;
}

function findUserById(id) {
  return db().users.find(function (u) { return String(u.id) === String(id); }) || null;
}

function isAdmin(user) {
  if (!user) return false;
  if (user.isAdmin) return true;
  return db().site_admins.some(function (row) { return String(row.user_id) === String(user.id); });
}

function status() {
  return {
    storage: remoteEnabled ? 'supabase' : 'json',
    connected: remoteEnabled ? !!cache : true,
    lastError: lastError ? lastError.message : (saveError ? saveError.message : null)
  };
}

module.exports = {
  TABLES: TABLES,
  db: db,
  save: save,
  table: table,
  nextId: nextId,
  findUserByEmail: findUserByEmail,
  findUserById: findUserById,
  isAdmin: isAdmin,
  ready: ready,
  status: status
};
