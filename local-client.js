/* عميل الحسابات والبيانات المحلي: يعمل فوق خادم Node وتخزين JSON.
   أسماء الدوال متوافقة مع الكود القديم فقط، ولا يوجد أي اتصال بخدمة خارجية. */
(function () {
  'use strict';

  /* جلسة الموقع العام وجلسة لوحة الإدارة منفصلتان تمامًا:
     الدخول بحساب الإدارة في /admin.html لا يسجّل الدخول في الصفحة الرئيسية. */
  var SITE_KEY = 'ishraq.session.v1';
  var ADMIN_KEY = 'ishraq.session.admin.v1';
  var ADMIN_PAGE = (function () {
    try { return /\/admin(\.html)?$/i.test(String(location.pathname || '')); } catch (e) { return false; }
  })();
  var STORE_KEY = ADMIN_PAGE ? ADMIN_KEY : SITE_KEY;

  function config() { return window.ISHRAQ_CONFIG || {}; }
  function apiBase() { return String(config().API_BASE || '').replace(/\/$/, ''); }
  function apiUrl(path) { return apiBase() + path; }

  function readStored() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (!raw) return null;
      var s = JSON.parse(raw);
      if (!s || !s.access_token) return null;
      return s;
    } catch (e) { return null; }
  }

  // إزالة جلسة الموقع القديمة/المشتركة عند فتح لوحة الإدارة (إصلاح تسجيل الدخول التلقائي).
  if (ADMIN_PAGE) { try { localStorage.removeItem(SITE_KEY); } catch (e) {} }

  var current = readStored();
  var listeners = [];

  function emit(event, session) {
    listeners.slice().forEach(function (cb) {
      try { cb(event, session); } catch (e) {}
    });
  }

  function saveSession(session) {
    if (!session || !session.access_token) return;
    current = {
      access_token: session.access_token,
      refresh_token: session.refresh_token || '',
      expires_at: session.expires_at || (Math.floor(Date.now() / 1000) + (session.expires_in || 0)),
      token_type: session.token_type || 'bearer',
      user: session.user || (current && current.user) || null
    };
    try { localStorage.setItem(STORE_KEY, JSON.stringify(current)); } catch (e) {}
  }

  function clearSession() {
    current = null;
    try { localStorage.removeItem(STORE_KEY); } catch (e) {}
  }

  function authHeaders() {
    return current && current.access_token ? { Authorization: 'Bearer ' + current.access_token } : {};
  }

  function messageOf(body, fallback) {
    if (!body) return fallback;
    if (typeof body.error === 'string') return body.error;
    if (body.error && body.error.message) return body.error.message;
    if (body.message) return body.message;
    return fallback;
  }

  async function parseBody(response) {
    try { return await response.json(); } catch (e) { return null; }
  }

  async function refreshSession() {
    if (!current || !current.refresh_token) return false;
    try {
      var response = await fetch(apiUrl('/api/auth/refresh'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: current.refresh_token })
      });
      var body = await parseBody(response);
      if (!response.ok || !body || !body.ok || !body.session) {
        clearSession();
        emit('SIGNED_OUT', null);
        return false;
      }
      saveSession(Object.assign({}, body.session, { user: body.user }));
      return true;
    } catch (e) {
      return false;
    }
  }

  async function ensureFresh() {
    if (!current) return;
    var exp = Number(current.expires_at || 0);
    if (exp && exp * 1000 <= Date.now() + 60000 && current.refresh_token) {
      await refreshSession();
    }
  }

  function sessionObject() {
    if (!current) return null;
    return {
      access_token: current.access_token,
      refresh_token: current.refresh_token,
      expires_at: current.expires_at,
      token_type: current.token_type || 'bearer',
      user: current.user || null
    };
  }

  // ===== طلبات البيانات =====
  async function dbRequest(payload) {
    await ensureFresh();
    var send = async function () {
      return fetch(apiUrl('/api/db'), {
        method: 'POST',
        headers: Object.assign({ 'Content-Type': 'application/json' }, authHeaders()),
        body: JSON.stringify(payload)
      });
    };
    var response;
    try { response = await send(); } catch (e) {
      return { data: null, error: { message: 'تعذّر الاتصال بالخادم. تحقّق من الإنترنت.' } };
    }
    if (response.status === 401 && current && current.refresh_token) {
      var ok = await refreshSession();
      if (ok) {
        try { response = await send(); } catch (e) {}
      }
    }
    if (!response) return { data: null, error: { message: 'تعذّر الاتصال بالخادم.' } };
    var body = await parseBody(response);
    if (!response.ok || !body || body.ok === false) {
      return { data: null, error: { message: messageOf(body, 'تعذّر إتمام العملية.') } };
    }
    return { data: body.data, error: null };
  }

  // ===== محاكاة Query Builder =====
  function Query(table) {
    this.table = table;
    this.op = 'select';
    this.columns = '*';
    this.filters = [];
    this.orderBy = null;
    this.limitValue = 0;
    this.rows = null;
    this.values = null;
    this.singleMode = '';
  }

  Query.prototype.select = function (columns) {
    if (this.op === 'select') this.columns = columns || '*';
    return this;
  };
  Query.prototype.insert = function (rows) {
    this.op = 'insert';
    this.rows = Array.isArray(rows) ? rows : [rows];
    return this;
  };
  Query.prototype.upsert = function (rows) {
    this.op = 'upsert';
    this.rows = Array.isArray(rows) ? rows : [rows];
    return this;
  };
  Query.prototype.update = function (values) {
    this.op = 'update';
    this.values = values || {};
    return this;
  };
  Query.prototype.delete = function () {
    this.op = 'delete';
    return this;
  };
  Query.prototype.eq = function (col, value) {
    this.filters.push({ op: 'eq', col: col, value: value });
    return this;
  };
  Query.prototype.neq = function (col, value) {
    this.filters.push({ op: 'neq', col: col, value: value });
    return this;
  };
  Query.prototype.in = function (col, values) {
    this.filters.push({ op: 'in', col: col, value: Array.isArray(values) ? values : [] });
    return this;
  };
  Query.prototype.order = function (col, options) {
    this.orderBy = { col: col, ascending: !(options && options.ascending === false) };
    return this;
  };
  Query.prototype.limit = function (n) {
    this.limitValue = Number(n) || 0;
    return this;
  };
  Query.prototype.single = function () {
    this.singleMode = 'single';
    return this;
  };
  Query.prototype.maybeSingle = function () {
    this.singleMode = 'maybe';
    return this;
  };

  Query.prototype.execute = function () {
    var self = this;
    return dbRequest({
      op: self.op,
      table: self.table,
      columns: self.columns,
      filters: self.filters,
      order: self.orderBy,
      limit: self.limitValue,
      rows: self.rows,
      values: self.values
    }).then(function (result) {
      if (result.error) return result;
      if (self.op === 'select') {
        if (self.singleMode) {
          var first = result.data && result.data.length ? result.data[0] : null;
          if (self.singleMode === 'single' && (!result.data || result.data.length !== 1)) {
            return { data: null, error: { message: 'لم يتم العثور على نتيجة واحدة.' } };
          }
          return { data: first, error: null };
        }
      }
      return result;
    });
  };

  Query.prototype.then = function (resolve, reject) {
    return this.execute().then(resolve, reject);
  };
  Query.prototype.catch = function (reject) {
    return this.execute().catch(reject);
  };
  Query.prototype.finally = function (fn) {
    return this.execute().finally(fn);
  };

  // ===== التخزين =====
  function StorageBucket(bucket) {
    this.bucket = bucket;
  }

  StorageBucket.prototype.upload = async function (filePath, file) {
    try {
      var response = await fetch(apiUrl('/api/storage/upload?bucket=' + encodeURIComponent(this.bucket) +
        '&path=' + encodeURIComponent(filePath)), {
        method: 'POST',
        headers: Object.assign({ 'Content-Type': 'application/octet-stream' }, authHeaders()),
        body: file
      });
      var body = await parseBody(response);
      if (!response.ok || !body || !body.ok) {
        return { data: null, error: { message: messageOf(body, 'تعذّر رفع الملف.') } };
      }
      return { data: { path: body.path || filePath }, error: null };
    } catch (e) {
      return { data: null, error: { message: 'تعذّر رفع الملف.' } };
    }
  };

  StorageBucket.prototype.getPublicUrl = function (filePath) {
    return {
      data: {
        publicUrl: apiUrl('/uploads/' + encodeURIComponent(this.bucket) + '/' +
          String(filePath || '').split('/').map(encodeURIComponent).join('/'))
      }
    };
  };

  StorageBucket.prototype.remove = async function (paths) {
    try {
      var response = await fetch(apiUrl('/api/storage/remove'), {
        method: 'POST',
        headers: Object.assign({ 'Content-Type': 'application/json' }, authHeaders()),
        body: JSON.stringify({ bucket: this.bucket, paths: paths || [] })
      });
      var body = await parseBody(response);
      if (!response.ok || !body || !body.ok) {
        return { data: null, error: { message: messageOf(body, 'تعذّر حذف الملف.') } };
      }
      return { data: body.data || [], error: null };
    } catch (e) {
      return { data: null, error: { message: 'تعذّر حذف الملف.' } };
    }
  };

  StorageBucket.prototype.createSignedUrl = async function (filePath, expiresIn) {
    try {
      var response = await fetch(apiUrl('/api/storage/sign'), {
        method: 'POST',
        headers: Object.assign({ 'Content-Type': 'application/json' }, authHeaders()),
        body: JSON.stringify({ bucket: this.bucket, path: filePath, expiresIn: expiresIn || 3600 })
      });
      var body = await parseBody(response);
      if (!response.ok || !body || !body.ok) {
        return { data: null, error: { message: messageOf(body, 'الملف غير متاح.') } };
      }
      return { data: { signedUrl: body.data.signedUrl }, error: null };
    } catch (e) {
      return { data: null, error: { message: 'تعذّر تجهيز رابط الملف.' } };
    }
  };

  StorageBucket.prototype.createSignedUrls = async function (paths, expiresIn) {
    try {
      if (this.bucket === 'ebook') {
        await ensureFresh();
        var r = await fetch(apiUrl('/api/book/urls'), {
          method: 'POST',
          headers: Object.assign({ 'Content-Type': 'application/json' }, authHeaders()),
          body: JSON.stringify({ paths: paths || [] })
        });
        var b = await parseBody(r);
        if (!r.ok || !b || !b.ok) {
          return { data: null, error: { message: messageOf(b, 'الكتاب غير مفعّل على حسابك.') } };
        }
        return { data: b.data || [], error: null };
      }
      var out = [];
      for (var i = 0; i < (paths || []).length; i++) {
        var one = await this.createSignedUrl(paths[i], expiresIn);
        out.push(one.data || { path: paths[i], signedUrl: '' });
      }
      return { data: out, error: null };
    } catch (e) {
      return { data: null, error: { message: 'تعذّر تجهيز الروابط.' } };
    }
  };

  // ===== المصادقة =====
  var authApi = {
    getSession: async function () {
      await ensureFresh();
      return { data: { session: sessionObject() }, error: null };
    },
    getUser: async function () {
      await ensureFresh();
      if (!current) return { data: { user: null }, error: { message: 'تسجيل الدخول مطلوب.' } };
      try {
        var response = await fetch(apiUrl('/api/auth/me'), { headers: authHeaders() });
        var body = await parseBody(response);
        if (!response.ok || !body || !body.ok) return { data: { user: null }, error: { message: messageOf(body, 'تسجيل الدخول مطلوب.') } };
        current.user = body.user;
        saveSession(current);
        return { data: { user: body.user }, error: null };
      } catch (e) {
        return { data: { user: current.user }, error: null };
      }
    },
    setSession: async function (tokens) {
      if (!tokens || !tokens.access_token) return { data: { session: null }, error: { message: 'جلسة غير صالحة.' } };
      try {
        var response = await fetch(apiUrl('/api/auth/me'), {
          headers: { Authorization: 'Bearer ' + tokens.access_token }
        });
        var body = await parseBody(response);
        if (!response.ok || !body || !body.ok) {
          return { data: { session: null }, error: { message: messageOf(body, 'انتهت صلاحية الجلسة.') } };
        }
        saveSession({
          access_token: tokens.access_token,
          refresh_token: tokens.refresh_token || '',
          expires_at: tokens.expires_at || (Math.floor(Date.now() / 1000) + 7 * 24 * 3600),
          token_type: tokens.token_type || 'bearer',
          user: body.user
        });
        emit('SIGNED_IN', sessionObject());
        return { data: { session: sessionObject(), user: body.user }, error: null };
      } catch (e) {
        return { data: { session: null }, error: { message: 'تعذّر الاتصال بالخادم.' } };
      }
    },
    signInWithPassword: async function (credentials) {
      try {
        var response = await fetch(apiUrl('/api/auth/login'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: credentials.email, password: credentials.password })
        });
        var body = await parseBody(response);
        if (!response.ok || !body || !body.ok) {
          return { data: { user: null, session: null }, error: { message: messageOf(body, 'تعذّر تسجيل الدخول.') } };
        }
        saveSession(Object.assign({}, body.session, { user: body.user }));
        emit('SIGNED_IN', sessionObject());
        return { data: { user: body.user, session: sessionObject() }, error: null };
      } catch (e) {
        return { data: { user: null, session: null }, error: { message: 'تعذّر الاتصال بالخادم.' } };
      }
    },
    signUp: async function (credentials) {
      try {
        var options = credentials.options || {};
        var response = await fetch(apiUrl('/api/auth/signup'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: credentials.email,
            password: credentials.password,
            name: (options.data && (options.data.full_name || options.data.name)) || ''
          })
        });
        var body = await parseBody(response);
        if (!response.ok || !body || !body.ok) {
          return { data: { user: null, session: null }, error: { message: messageOf(body, 'تعذّر إنشاء الحساب.') } };
        }
        if (body.session) {
          saveSession(Object.assign({}, body.session, { user: body.user }));
          emit('SIGNED_IN', sessionObject());
        }
        return { data: { user: body.user, session: body.session ? sessionObject() : null }, error: null };
      } catch (e) {
        return { data: { user: null, session: null }, error: { message: 'تعذّر الاتصال بالخادم.' } };
      }
    },
    signOut: async function () {
      clearSession();
      emit('SIGNED_OUT', null);
      return { error: null };
    },
    updateUser: async function (values) {
      if (!current) return { data: { user: null }, error: { message: 'تسجيل الدخول مطلوب.' } };
      if (values && values.password) {
        try {
          var response = await fetch(apiUrl('/api/auth/password'), {
            method: 'POST',
            headers: Object.assign({ 'Content-Type': 'application/json' }, authHeaders()),
            body: JSON.stringify({ password: values.password })
          });
          var body = await parseBody(response);
          if (!response.ok || !body || !body.ok) {
            return { data: { user: current.user }, error: { message: messageOf(body, 'تعذّر تغيير كلمة المرور.') } };
          }
          return { data: { user: current.user }, error: null };
        } catch (e) {
          return { data: { user: current.user }, error: { message: 'تعذّر الاتصال بالخادم.' } };
        }
      }
      return { data: { user: current.user }, error: null };
    },
    onAuthStateChange: function (callback) {
      listeners.push(callback);
      setTimeout(function () {
        try { callback('INITIAL_SESSION', sessionObject()); } catch (e) {}
      }, 0);
      return {
        data: {
          subscription: {
            unsubscribe: function () {
              var i = listeners.indexOf(callback);
              if (i > -1) listeners.splice(i, 1);
            }
          }
        }
      };
    }
  };

  function createClient() {
    return {
      auth: authApi,
      from: function (table) { return new Query(table); },
      storage: {
        from: function (bucket) { return new StorageBucket(bucket); }
      },
      rpc: function (name, args) {
        return dbRequest({ op: 'rpc', name: name, args: args || {} }).then(function (result) {
          return result;
        });
      }
    };
  }

  window.supabase = { createClient: createClient };
  window.__ishraqSb = createClient();
})();
