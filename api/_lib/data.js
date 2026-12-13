/* واجهة البيانات الداخلية — تحاكي عمليات قاعدة البيانات لكن فوق ملف JSON */
'use strict';

const store = require('./store');
const auth = require('./auth');

const PUBLIC_READ = {
  site_content: true,
  site_courses: true,
  site_free_items: true,
  site_community_links: true
};

const ADMIN_WRITE = {
  site_content: true,
  site_courses: true,
  course_lessons: true,
  site_free_items: true,
  site_community_links: true,
  site_community_messages: true,
  purchases: true,
  purchase_requests: true
};

function fail(message, status) {
  const err = new Error(message);
  err.status = status || 403;
  return err;
}

function same(a, b) {
  if (a === b) return true;
  if (a === null || a === undefined || b === null || b === undefined) return false;
  return String(a) === String(b);
}

function applyFilters(rows, filters) {
  const list = Array.isArray(filters) ? filters : [];
  return rows.filter(function (row) {
    return list.every(function (filter) {
      if (!filter || !filter.col) return true;
      const value = row[filter.col];
      if (filter.op === 'in') {
        const arr = Array.isArray(filter.value) ? filter.value : [];
        return arr.some(function (v) { return same(value, v); });
      }
      if (filter.op === 'neq') return !same(value, filter.value);
      return same(value, filter.value);
    });
  });
}

function applyOrder(rows, order) {
  if (!order || !order.col) return rows;
  const col = order.col;
  const dir = order.ascending === false ? -1 : 1;
  return rows.slice().sort(function (a, b) {
    const av = a[col];
    const bv = b[col];
    if (av === bv) return 0;
    if (av === null || av === undefined) return 1;
    if (bv === null || bv === undefined) return -1;
    if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * dir;
    const as = String(av);
    const bs = String(bv);
    return as.localeCompare(bs, 'ar') * dir;
  });
}

function visibleRows(table, user, admin) {
  const rows = store.table(table).slice();
  if (table === 'profiles') {
    if (!user) throw fail('تسجيل الدخول مطلوب.', 401);
    if (admin) return rows;
    return rows.filter(function (r) { return same(r.id, user.id); });
  }
  if (table === 'purchases') {
    if (!user) throw fail('تسجيل الدخول مطلوب.', 401);
    if (admin) return rows;
    return rows.filter(function (r) { return same(r.user_id, user.id); });
  }
  if (table === 'site_admins') {
    if (!user) throw fail('تسجيل الدخول مطلوب.', 401);
    return admin ? rows.filter(function (r) { return same(r.user_id, user.id); }) : [];
  }
  if (table === 'purchase_requests' || table === 'site_community_messages') {
    if (!admin) throw fail('هذه البيانات للإدارة فقط.', 403);
    return rows;
  }
  if (table === 'course_lessons') {
    if (admin) return rows;
    if (!user) throw fail('تسجيل الدخول مطلوب.', 401);
    const allowed = store.table('purchases')
      .filter(function (p) { return same(p.user_id, user.id) && String(p.product || '').indexOf('course-') === 0; })
      .map(function (p) { return String(p.product).slice(7); });
    return rows.filter(function (r) { return allowed.indexOf(String(r.course_id)) > -1; });
  }
  if (table === 'site_community_featured') {
    return store.table('site_community_messages')
      .filter(function (m) { return !!m.featured; })
      .slice()
      .sort(function (a, b) { return String(b.created_at || '').localeCompare(String(a.created_at || '')); })
      .slice(0, 12)
      .map(function (m) {
        return { id: m.id, kind: m.kind, name: m.name, message: m.message, created_at: m.created_at || '' };
      });
  }
  if (PUBLIC_READ[table]) {
    if (!admin && (table === 'site_free_items' || table === 'site_community_links')) {
      return rows.filter(function (r) { return r.published !== false; });
    }
    return rows;
  }
  if (ADMIN_WRITE[table]) {
    if (!admin) throw fail('هذه العملية للإدارة فقط.', 403);
    return rows;
  }
  throw fail('جدول غير معروف.', 400);
}

function cleanFields(table, values, admin) {
  const out = Object.assign({}, values || {});
  delete out.passwordHash;
  delete out.password;
  if (table === 'profiles') {
    return {
      name: String(out.name || '').replace(/[<>]/g, '').trim().slice(0, 40),
      phone: String(out.phone || '').replace(/[<>]/g, '').trim().slice(0, 30),
      notify: !!out.notify,
      updated_at: out.updated_at || new Date().toISOString()
    };
  }
  if (table === 'site_content') {
    out.content_key = String(out.content_key || '').trim().slice(0, 120);
    out.content_value = out.content_value === undefined || out.content_value === null ? '' : String(out.content_value);
    out.updated_at = out.updated_at || new Date().toISOString();
  }
  if (table === 'site_free_items') {
    out.title = String(out.title || '').slice(0, 200);
    out.description = String(out.description || '').slice(0, 3000);
    out.link_url = String(out.link_url || '').slice(0, 1000);
    out.image_url = String(out.image_url || '').slice(0, 1000);
    out.published = out.published !== false && out.published !== 'false';
    out.sort_order = Number(out.sort_order) || 0;
  }
  if (table === 'site_community_links') {
    out.platform = String(out.platform || 'other').slice(0, 30);
    out.label = String(out.label || '').slice(0, 80);
    out.url = String(out.url || '').slice(0, 1000);
    out.published = out.published !== false && out.published !== 'false';
    out.sort_order = Number(out.sort_order) || 0;
  }
  if (table === 'site_courses') {
    out.title = String(out.title || '').slice(0, 200);
    out.description = String(out.description || '').slice(0, 3000);
    out.price = String(out.price || '').slice(0, 60);
    out.image_url = String(out.image_url || '').slice(0, 1000);
    out.sort_order = Number(out.sort_order) || 0;
  }
  if (table === 'course_lessons') {
    out.course_id = Number(out.course_id) || 0;
    out.title = String(out.title || '').slice(0, 200);
    out.kind = ['video', 'audio', 'text'].indexOf(out.kind) > -1 ? out.kind : 'video';
    out.content = String(out.content || '').slice(0, 10000);
    out.media_path = String(out.media_path || '').slice(0, 1000);
    out.sort_order = Number(out.sort_order) || 0;
  }
  if (table === 'site_community_messages') {
    out.kind = out.kind === 'share' ? 'share' : 'question';
    out.name = String(out.name || '').slice(0, 80);
    out.email = String(out.email || '').slice(0, 160);
    out.message = String(out.message || '').slice(0, 2000);
    if (admin) {
      if (out.is_read !== undefined) out.is_read = !!out.is_read;
      if (out.featured !== undefined) out.featured = !!out.featured;
    }
  }
  if (!admin) delete out.sort_order;
  return out;
}

function validProduct(product) {
  const p = String(product || '').trim();
  if (p === 'book') return true;
  const match = p.match(/^course-(\d+)$/);
  if (!match) return false;
  return store.table('site_courses').some(function (c) { return same(c.id, match[1]); });
}

function checkWrite(table, user, admin, mode) {
  const m = mode || 'insert';
  if (table === 'purchase_requests') {
    if (m === 'insert') {
      if (!user) throw fail('تسجيل الدخول مطلوب.', 401);
      return;
    }
    if (!admin) throw fail('هذه العملية للإدارة فقط.', 403);
    return;
  }
  if (table === 'site_community_messages') {
    if (m === 'insert') return;
    if (!admin) throw fail('هذه العملية للإدارة فقط.', 403);
    return;
  }
  if (table === 'profiles') {
    if (!user) throw fail('تسجيل الدخول مطلوب.', 401);
    if (m === 'delete' && !admin) throw fail('هذه العملية للإدارة فقط.', 403);
    return;
  }
  if (!ADMIN_WRITE[table]) throw fail('جدول غير معروف.', 400);
  if (!admin) throw fail('هذه العملية للإدارة فقط.', 403);
}

function select(table, payload, user, admin) {
  let rows = visibleRows(table, user, admin);
  rows = applyFilters(rows, payload.filters);
  rows = applyOrder(rows, payload.order);
  const limit = Number(payload.limit);
  if (limit > 0) rows = rows.slice(0, limit);
  return rows.map(function (r) { return Object.assign({}, r); });
}

function insert(table, rows, user, admin) {
  checkWrite(table, user, admin, 'insert');
  const input = Array.isArray(rows) ? rows : [rows];
  const created = [];
  input.forEach(function (raw) {
    const values = cleanFields(table, raw, admin);
    if (table === 'site_community_messages') {
      if (!values.name) throw fail('اكتبي اسمك.', 400);
      if (!values.message || values.message.trim().length < 3) throw fail('اكتبي رسالتك.', 400);
      values.id = store.nextId(table);
      values.is_read = false;
      values.featured = false;
      values.created_at = new Date().toISOString();
    } else if (table === 'purchase_requests') {
      const product = String(raw.product || (raw.values && raw.values.product) || 'book');
      if (!validProduct(product)) throw fail('المنتج غير موجود.', 400);
      values.id = store.nextId(table);
      values.user_id = user.id;
      values.email = String(raw.email || user.email || '');
      values.name = String(raw.name || '');
      values.product = product;
      values.status = 'pending';
      values.created_at = new Date().toISOString();
    } else {
      if (table === 'profiles') values.id = user.id;
      else if (!values.id) values.id = store.nextId(table);
      if (table === 'purchases') {
        values.user_id = String(raw.user_id || '');
        values.product = String(raw.product || '');
        values.created_at = values.created_at || new Date().toISOString();
      }
      if (table === 'site_courses' || table === 'site_free_items' || table === 'site_community_links' || table === 'course_lessons') {
        if (!values.sort_order) {
          const max = store.table(table).reduce(function (m, r) { return Math.max(m, Number(r.sort_order) || 0); }, 0);
          values.sort_order = max + 1;
        }
      }
    }
    store.table(table).push(values);
    created.push(values);
  });
  store.save();
  return created;
}

function update(table, values, payload, user, admin) {
  checkWrite(table, user, admin, 'update');
  const clean = cleanFields(table, values, admin);
  const matched = applyFilters(store.table(table), payload.filters);
  const updated = [];
  matched.forEach(function (row) {
    if (table === 'profiles' && !admin && !same(row.id, user.id)) return;
    Object.keys(clean).forEach(function (key) {
      if (key === 'id') return;
      if (table === 'purchase_requests' && key === 'user_id') return;
      row[key] = clean[key];
    });
    if (table === 'purchase_requests' && clean.status) row.status = clean.status;
    if (!row.updated_at && (table === 'site_content' || table === 'profiles')) row.updated_at = new Date().toISOString();
    updated.push(row);
  });
  store.save();
  return updated.map(function (r) { return Object.assign({}, r); });
}

function remove(table, payload, user, admin) {
  checkWrite(table, user, admin, 'delete');
  const rows = store.table(table);
  const matched = applyFilters(rows, payload.filters);
  const keep = rows.filter(function (row) { return matched.indexOf(row) === -1; });
  store.db()[table] = keep;
  store.save();
  return matched.map(function (r) { return Object.assign({}, r); });
}

function upsert(table, rows, user, admin) {
  checkWrite(table, user, admin, 'upsert');
  const input = Array.isArray(rows) ? rows : [rows];
  const done = [];
  input.forEach(function (raw) {
    const values = cleanFields(table, raw, admin);
    let keyCol = 'id';
    if (table === 'site_content') keyCol = 'content_key';
    if (table === 'profiles') {
      values.id = user.id;
      keyCol = 'id';
    }
    let row = null;
    if (table === 'site_content') {
      row = store.table(table).find(function (r) { return same(r.content_key, values.content_key); });
    } else {
      row = store.table(table).find(function (r) { return same(r.id, values.id); });
    }
    if (row) {
      Object.keys(values).forEach(function (key) {
        if (key === keyCol) return;
        row[key] = values[key];
      });
    } else {
      if (keyCol === 'id' && !values.id) values.id = store.nextId(table);
      store.table(table).push(values);
      row = values;
    }
    done.push(row);
  });
  store.save();
  return done.map(function (r) { return Object.assign({}, r); });
}

function rpc(name, args, user, admin) {
  const a = args || {};
  if (!admin) throw fail('هذه العملية للإدارة فقط.', 403);

  if (name === 'admin_list_requests') {
    return store.table('purchase_requests')
      .filter(function (r) { return String(r.status || 'pending') === 'pending'; })
      .sort(function (x, y) { return String(y.created_at || '').localeCompare(String(x.created_at || '')); });
  }

  if (name === 'admin_list_buyers') {
    return store.table('purchases').map(function (p) {
      const u = store.findUserById(p.user_id) || {};
      return {
        email: u.email || p.email || '',
        name: u.name || p.name || '',
        product: p.product,
        created_at: p.created_at || ''
      };
    }).sort(function (x, y) { return String(y.created_at || '').localeCompare(String(x.created_at || '')); });
  }

  if (name === 'admin_grant') {
    const email = String(a.p_email || a.email || '').trim().toLowerCase();
    const product = String(a.p_product || a.product || '').trim();
    if (!validProduct(product)) return 'bad_product';
    const u = store.findUserByEmail(email);
    if (!u) return 'not_found';
    const exists = store.table('purchases').some(function (p) {
      return same(p.user_id, u.id) && same(p.product, product);
    });
    if (exists) return 'already';
    store.table('purchases').push({
      id: store.nextId('purchases'),
      user_id: u.id,
      email: u.email,
      name: u.name,
      product: product,
      created_at: new Date().toISOString()
    });
    store.save();
    return 'ok';
  }

  if (name === 'admin_revoke') {
    const u = store.findUserByEmail(String(a.p_email || a.email || '').trim().toLowerCase());
    const product = String(a.p_product || a.product || '').trim();
    if (!u) return 'not_found';
    const before = store.table('purchases').length;
    store.db().purchases = store.table('purchases').filter(function (p) {
      return !(same(p.user_id, u.id) && same(p.product, product));
    });
    store.save();
    return store.table('purchases').length < before ? 'ok' : 'none';
  }

  if (name === 'admin_close_request') {
    const id = a.p_id === undefined ? a.id : a.p_id;
    const row = store.table('purchase_requests').find(function (r) { return same(r.id, id); });
    if (!row) return 'not_found';
    row.status = String(a.p_status || a.status || 'done');
    store.save();
    return 'ok';
  }

  throw fail('دالة غير معروفة.', 400);
}

function handle(req, res) {
  const body = req.body || {};
  const table = String(body.table || '').trim();
  const op = String(body.op || 'select').trim();
  const user = auth.getUserFromRequest(req);
  const admin = store.isAdmin(user);

  try {
    if (op === 'rpc') {
      if (!user) return res.status(401).json({ ok: false, data: null, error: { message: 'تسجيل الدخول مطلوب.' } });
      const value = rpc(String(body.name || ''), body.args || {}, user, admin);
      return res.json({ ok: true, data: value, error: null });
    }

    if (!table) return res.status(400).json({ ok: false, data: null, error: { message: 'الجدول مطلوب.' } });

    let data;
    if (op === 'select') data = select(table, body, user, admin);
    else if (op === 'insert') data = insert(table, body.rows, user, admin);
    else if (op === 'update') data = update(table, body.values, body, user, admin);
    else if (op === 'delete') data = remove(table, body, user, admin);
    else if (op === 'upsert') data = upsert(table, body.rows, user, admin);
    else return res.status(400).json({ ok: false, data: null, error: { message: 'عملية غير معروفة.' } });

    return res.json({ ok: true, data: data, error: null });
  } catch (err) {
    return res.status(err.status || 400).json({
      ok: false,
      data: null,
      error: { message: err.message || 'تعذّر إتمام العملية.' }
    });
  }
}

module.exports = { handle: handle, validProduct: validProduct };
