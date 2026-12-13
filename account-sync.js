/* حسابات حقيقية عبر خادم Node.js المحلي (ملفات JSON): نفس البيانات في نسخة الكمبيوتر ونسخة الهاتف */
(function () {
  'use strict';
  var C = window.ISHRAQ_CONFIG || {};
  if (!window.supabase || !window.ishraqClient) {
    console.warn('ishraq: تعذّر تحميل عميل الحسابات المحلي (local-client.js).');
    return;
  }
  var sb = window.ishraqClient();
  var d = document, b = d.body, $ = function (id) { return d.getElementById(id); };
  var isMobile = !!$('loginSheet');
  var user = null, profile = null;

  var API_BASE = String(C.API_BASE || '').replace(/\/$/, '');
  function apiUrl(path) { return API_BASE + path; }

  var authConfig = { google: false, facebook: false, captchaRequired: false, turnstileSiteKey: '' };
  var authConfigReady = false;
  var turnstileWidget = null, turnstileToken = '', turnstileLoading = false;
  var mode = 'login';

  // إزالة المستمعات القديمة (المحلية فقط) باستبدال العنصر بنسخة منه
  var fresh = function (id) {
    var o = $(id); if (!o) return null;
    var n = o.cloneNode(true); o.parentNode.replaceChild(n, o); return n;
  };
  var form = fresh('loginForm'), forgot = fresh('forgotPassword'), create = fresh('createAccount');
  var save = fresh('dxSave'), logout = fresh('dxLogout');
  fresh('dxName'); fresh('dxEmail'); fresh('dxPhone');

  var status = function (t) { var s = $('loginStatus'); if (s) s.textContent = t || ''; };
  var openLogin = function () {
    b.classList.remove('search-open', 'dx-search', 'acct-open', 'dx-acct');
    b.classList.add('login-open');
    var ls = $('loginSheet'); if (ls) ls.classList.add('login-visible');
    status('');
    ensureTurnstile();
    setTimeout(function () { var e = mode === 'signup' ? $('signupName') : $('loginEmail'); if (e) e.focus(); }, 120);
  };
  var closeLogin = function () {
    b.classList.remove('login-open');
    var ls = $('loginSheet'); if (ls) ls.classList.remove('login-visible');
    var p = $('loginPassword'); if (p) p.value = '';
    var p2 = $('signupConfirm'); if (p2) p2.value = '';
    status('');
  };
  var cancelBtn = $('loginCancel');
  if (cancelBtn) cancelBtn.addEventListener('click', function () { closeLogin(); });
  var openPanel = function () {
    b.classList.remove('search-open', 'dx-search', 'login-open');
    var ls = $('loginSheet'); if (ls) ls.classList.remove('login-visible');
    b.classList.add(isMobile ? 'acct-open' : 'dx-acct');
  };
  var closePanel = function () { b.classList.remove('acct-open', 'dx-acct'); };

  var LS = {
    set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
    del: function (k) { try { localStorage.removeItem(k); } catch (e) {} }
  };
  var cache = function () {
    if (!user || !profile) {
      ['ishraq_name', 'ishraq_email', 'ishraq_phone', 'ishraq_notify', 'ishraq_logged'].forEach(LS.del);
      return;
    }
    LS.set('ishraq_name', profile.name || ''); LS.set('ishraq_email', user.email || '');
    LS.set('ishraq_phone', profile.phone || ''); LS.set('ishraq_notify', profile.notify ? '1' : '0');
    LS.set('ishraq_logged', '1');
  };
  var render = function () {
    var n = (profile && profile.name) || '';
    var nm = $('dxName'), em = $('dxEmail'), pe = $('dxPhone'), nt = $('dxNotify'), h = $('dxHello'), ab = $('acctBtn');
    var nv = $('dxNameView'), ev = $('dxEmailView'), pv = $('dxPhoneView');
    if (nm) nm.value = n;
    if (em) { em.value = user ? user.email : ''; em.readOnly = true; }
    if (pe) pe.value = (profile && profile.phone) || '';
    if (nt) nt.checked = !!(profile && profile.notify);
    if (nv) nv.textContent = n || '—';
    if (ev) ev.textContent = (user && user.email) || '—';
    if (pv) pv.textContent = (profile && profile.phone) || '—';
    if (h) h.textContent = n ? ('مرحبًا بك، ' + n) : 'حسابي';
    if (ab) { ab.classList.toggle('dx-on', !!(user || n)); ab.classList.toggle('on', !!(user || n)); }
  };

  // Language setting (UI preference)
  function applyLang(lang){
    var l = (lang === 'en' || lang === 'fr' || lang === 'ar') ? lang : 'ar';
    if (window.ishraqSetLang) {
      window.ishraqSetLang(l);
    } else {
      try { localStorage.setItem('ishraq_lang', l); } catch(e) {}
      document.documentElement.lang = l;
      document.documentElement.dir = (l === 'ar') ? 'rtl' : 'ltr';
    }
    var st = $('langStatus');
    if (st) st.textContent = l === 'ar' ? 'اللغة الحالية: العربية' : (l === 'fr' ? 'Langue actuelle : Français' : 'Current language: English');
  }
  function initLang(){
    var saved = 'ar';
    try { saved = localStorage.getItem('ishraq_lang') || 'ar'; } catch(e) {}
    applyLang(saved);
    d.querySelectorAll('[data-site-lang]').forEach(function(r){
      if (r.__langBound) return;
      r.__langBound = true;
      r.addEventListener('change', function(){ if (r.checked) applyLang(r.value); });
    });
  }

  // Google-only auth UI (requested)
  var setMode = function () {
    mode = 'login';
    var t = $('loginTitle'), lead = $('loginLead'), google = $('googleAuthBtn'), fb = $('facebookAuthBtn');
    if (t) t.textContent = 'تسجيل الدخول';
    if (lead) lead.textContent = 'ادخل بحساب Google للوصول إلى دوراتك ومشترياتك ومساحة المجتمع.';
    if (google) google.textContent = 'المتابعة باستخدام Google';
    if (fb) fb.style.display = 'none';
    status('');
  };

  // ===== Turnstile: الحماية من الروبوتات =====
  function renderTurnstile() {
    var slot = $('turnstileSlot');
    if (!slot) return;
    if (!authConfig.turnstileSiteKey) { slot.hidden = true; return; }
    slot.hidden = false;
    if (!window.turnstile) return;
    if (turnstileWidget !== null) { try { window.turnstile.remove(turnstileWidget); } catch (e) {} turnstileWidget = null; }
    try {
      turnstileWidget = window.turnstile.render(slot, {
        sitekey: authConfig.turnstileSiteKey,
        language: 'ar',
        theme: 'light',
        callback: function (token) { turnstileToken = token || ''; },
        'expired-callback': function () { turnstileToken = ''; },
        'error-callback': function () { turnstileToken = ''; }
      });
    } catch (e) { turnstileWidget = null; }
  }
  function ensureTurnstile() {
    if (!authConfig.turnstileSiteKey) return;
    if (window.turnstile) { renderTurnstile(); return; }
    if (turnstileLoading) return;
    turnstileLoading = true;
    window.ishraqTurnstileReady = function () { turnstileLoading = false; renderTurnstile(); };
    var s = d.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=ishraqTurnstileReady';
    s.async = true; s.defer = true;
    s.onerror = function () { turnstileLoading = false; };
    d.head.appendChild(s);
  }
  function resetTurnstile() {
    turnstileToken = '';
    if (window.turnstile && turnstileWidget !== null) {
      try { window.turnstile.reset(turnstileWidget); } catch (e) {}
    }
  }

  async function loadAuthConfig() {
    try {
      var r = await fetch(apiUrl('/api/auth/config'), { cache: 'no-store', credentials: 'include' });
      if (!r.ok) throw new Error('config');
      var data = await r.json();
      authConfig = {
        google: !!data.google,
        facebook: !!data.facebook,
        captchaRequired: !!data.captchaRequired,
        turnstileSiteKey: String(data.turnstileSiteKey || '')
      };
      authConfigReady = true;
    } catch (e) {
      authConfigReady = false;
    }
    ensureTurnstile();
    var g = $('googleAuthBtn');
    if (g && authConfigReady && !authConfig.google) g.setAttribute('data-disabled', '1');
    else if (g) g.removeAttribute('data-disabled');
    var fb = $('facebookAuthBtn');
    if (fb && authConfigReady && !authConfig.facebook) fb.setAttribute('data-disabled', '1');
    else if (fb) fb.removeAttribute('data-disabled');
  }

  async function postAuth(path, payload) {
    var response;
    try {
      response = await fetch(apiUrl(path), {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
    } catch (e) {
      throw new Error('تعذّر الاتصال بالخادم. تحقّق من الإنترنت أو من تشغيل خادم Node.js.');
    }
    var data = null;
    try { data = await response.json(); } catch (e) {}
    if (!response.ok || !data || data.ok === false) {
      throw new Error((data && data.error) || 'تعذّر إتمام العملية. حاول مرة أخرى.');
    }
    return data;
  }

  async function applySession(session) {
    if (!session || !session.access_token || !session.refresh_token) throw new Error('لم تصل بيانات الجلسة من الخادم.');
    var r = await window.ishraqWithTimeout(sb.auth.setSession({
      access_token: session.access_token,
      refresh_token: session.refresh_token
    }), 20000);
    if (!r || r.error) throw new Error('تعذّر إنشاء الجلسة. أعد المحاولة.');
    closeLogin();
    setTimeout(function () {
      openPanel();
      showTab('purchases');
      loadPurchases();
    }, 250);
  }

  // ===== الملف الشخصي والمشتريات =====
  var loadProfile = async function () {
    if (!user) { profile = null; cache(); render(); loadPurchases(); return; }
    var r = await sb.from('profiles').select('name,phone,notify').eq('id', user.id).maybeSingle();
    if (r.error) { console.warn('ishraq:', r.error.message); render(); return; }
    if (r.data) { profile = r.data; }
    else {
      var meta = user.user_metadata || {};
      var nm = String(meta.full_name || meta.name || (user.email || '').split('@')[0]).replace(/[._-]+/g, ' ').trim() || 'عضو الأكاديمية';
      profile = { name: nm.slice(0, 40), phone: '', notify: false };
      await sb.from('profiles').upsert({ id: user.id, name: profile.name, phone: '', notify: false });
    }
    cache(); render(); loadPurchases();
  };

  function esc(v){ return String(v == null ? '' : v).replace(/[&<>"']/g, function(m){ return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[m]; }); }

  async function loadPurchases() {
    var buy = $('dxBuyBook'), link = $('dxBookLink'), state = $('dxBookState');
    if (!user) {
      if (buy) { buy.hidden = false; buy.disabled = false; }
      if (link) link.hidden = true;
      if (state) state.textContent = 'سجّل الدخول لمعرفة حالة الكتاب على حسابك.';
      return;
    }
    if (buy) buy.disabled = true;

    var r = await sb.from('purchases').select('product,created_at').eq('user_id', user.id);
    var rows = (!r.error && r.data) || [];
    var hasBook = rows.some(function (row) { return row && row.product === 'book'; });
    if (buy) { buy.hidden = hasBook; buy.disabled = false; }
    if (link) link.hidden = !hasBook;
    if (state) state.textContent = hasBook
      ? 'الكتاب مفعّل على حسابك. يمكنك فتح النسخة الإلكترونية التفاعلية الآن.'
      : 'لم تقتنِ الكتاب بعد. اضغط «اقتناء الكتاب» لإتمام الطلب عبر واتساب.';
  }

  function showTab(name) {
    d.querySelectorAll('[data-account-tab]').forEach(function (btn) {
      btn.classList.toggle('active', btn.getAttribute('data-account-tab') === name);
    });
    d.querySelectorAll('[data-account-panel]').forEach(function (panel) {
      panel.hidden = panel.getAttribute('data-account-panel') !== name;
    });
    if (name === 'purchases') loadPurchases();
  }
  d.querySelectorAll('[data-account-tab]').forEach(function (btn) {
    btn.addEventListener('click', function () { showTab(btn.getAttribute('data-account-tab')); });
  });

  var buyBtn = $('dxBuyBook');
  if (buyBtn) buyBtn.addEventListener('click', function () {
    if (!user) { openLogin(); return; }
    if (window.ishraqBuyBook) window.ishraqBuyBook();
  });

  // ===== شراء الكتاب من داخل الحساب =====
  // (زر الشراء العام أُزيل من الصفحة الرئيسية، ويظهر في «حسابي ← مشترياتي» فقط)

  var errText = function (m) {
    m = (m || '').toLowerCase();
    if (m.indexOf('invalid login') > -1) return 'البريد الإلكتروني أو كلمة المرور غير صحيحة.';
    if (m.indexOf('not confirmed') > -1) return 'يرجى تأكيد بريدك من الرسالة التي وصلتك أولًا.';
    if (m.indexOf('rate') > -1) return 'محاولات كثيرة، انتظر قليلًا ثم أعد المحاولة.';
    if (m.indexOf('password') > -1) return 'كلمة المرور يجب ألا تقل عن 8 أحرف وتجمع حروفًا وأرقامًا.';
    return 'حدث خطأ، تحقق من الاتصال وحاول مرة أخرى.';
  };
  var creds = function () {
    var e = $('loginEmail'), p = $('loginPassword');
    return { email: e ? e.value.trim() : '', pw: p ? p.value : '' };
  };

  if (form) form.addEventListener('submit', async function (e) {
    e.preventDefault();
    var gb = $('googleAuthBtn'); if (gb) { gb.click(); return; }
    return;
  });
  if (false) form && form.addEventListener('submit', async function (e) {
    e.preventDefault();
    var c = creds();
    if (!c.email) { status('يرجى إدخال البريد الإلكتروني.'); return; }
    if (!c.pw) { status('يرجى إدخال كلمة المرور.'); return; }
    if (mode === 'signup') {
      var name = ($('signupName') || {}).value ? $('signupName').value.trim() : '';
      var confirm = ($('signupConfirm') || {}).value ? $('signupConfirm').value : '';
      if (name.length < 2) { status('اكتب اسمك (حرفان على الأقل).'); var nf = $('signupName'); if (nf) nf.focus(); return; }
      if (c.pw.length < 8 || !/[A-Za-z]/.test(c.pw) || !/[0-9]/.test(c.pw)) { status('كلمة المرور يجب ألا تقل عن 8 أحرف وتجمع حروفًا وأرقامًا.'); return; }
      if (c.pw !== confirm) { status('كلمتا المرور غير متطابقتين.'); return; }
    }
    if (authConfig.captchaRequired && !turnstileToken) {
      status('يرجى إكمال التحقق الأمني أولًا (أنك لست روبوتًا).');
      ensureTurnstile();
      return;
    }

    var submit = $('loginSubmit');
    var oldText = submit ? submit.textContent : '';
    if (submit) { submit.disabled = true; submit.textContent = mode === 'signup' ? 'جارٍ الإنشاء…' : 'جارٍ الدخول…'; }
    status(mode === 'signup' ? 'جارٍ إنشاء الحساب…' : 'جارٍ تسجيل الدخول…');

    try {
      var hp = $('loginHp');
      var payload = {
        email: c.email,
        password: c.pw,
        turnstileToken: turnstileToken,
        website: hp ? hp.value : ''
      };
      if (mode === 'signup') payload.name = $('signupName').value.trim();

      var data = await postAuth(mode === 'signup' ? '/api/auth/signup' : '/api/auth/login', payload);
      resetTurnstile();

      if (mode === 'signup' && data.needsConfirmation) {
        status(data.message || 'تم إنشاء الحساب. افتح بريدك واضغط رابط التأكيد ثم سجّل الدخول.');
        setMode('login');
        var pw = $('loginPassword'); if (pw) pw.value = '';
        return;
      }
      if (!data.session) { status('تمت العملية، لكن لم تصل جلسة الدخول. أعد المحاولة.'); return; }
      status('تم بنجاح ✓');
      await applySession(data.session);
    } catch (err) {
      status(err && err.message ? err.message : 'حدث خطأ، حاول مرة أخرى.');
      resetTurnstile();
    } finally {
      if (submit) { submit.disabled = false; submit.textContent = oldText; }
    }
  });

  if (forgot) forgot.addEventListener('click', async function () { status('استخدم تسجيل الدخول عبر Google.'); return; 
    var c = creds();
    if (!c.email) { status('اكتب بريدك الإلكتروني أولًا.'); return; }
    if (authConfig.captchaRequired && !turnstileToken) { status('يرجى إكمال التحقق الأمني أولًا.'); ensureTurnstile(); return; }
    status('جارٍ إرسال رابط الاستعادة…');
    try {
      var hp = $('loginHp');
      var data = await postAuth('/api/auth/forgot', { email: c.email, turnstileToken: turnstileToken, website: hp ? hp.value : '' });
      status(data.message || 'إن كان البريد مسجّلًا فسيصلك رابط الاستعادة.');
    } catch (err) {
      status(err && err.message ? err.message : 'تعذّر إرسال الرابط.');
    }
    resetTurnstile();
  });

  function startOAuth(provider) {
    return async function () {
      if (!authConfigReady) await loadAuthConfig();
      if (!authConfigReady) { status('تعذّر الاتصال بالخادم. تحقّق من الإنترنت ثم حاول مرة أخرى.'); return; }
      var enabled = provider === 'facebook' ? authConfig.facebook : authConfig.google;
      if (!enabled) {
        status(provider === 'facebook'
          ? 'الدخول بفيسبوك غير مفعّل بعد. أضف FACEBOOK_APP_ID وFACEBOOK_APP_SECRET في إعدادات الخادم (BACKEND-SETUP.md).'
          : 'الدخول بغوغل غير مفعّل بعد. أضف GOOGLE_CLIENT_ID وGOOGLE_CLIENT_SECRET في إعدادات الخادم (BACKEND-SETUP.md).');
        return;
      }
      var next = isMobile ? '/mobile.html?view=account' : '/?page=account';
      try { sessionStorage.setItem('ishraq_post_login_next', next); } catch (e) {}
      location.href = apiUrl('/api/auth/' + provider + '?next=' + encodeURIComponent(next));
    };
  }
  var googleBtn = $('googleAuthBtn');
  if (googleBtn) googleBtn.addEventListener('click', startOAuth('google'));
  var facebookBtn = $('facebookAuthBtn');
  if (facebookBtn) facebookBtn.addEventListener('click', startOAuth('facebook'));

  if (save) save.addEventListener('click', function (e) { e.preventDefault(); });
  ['dxName', 'dxPhone'].forEach(function (id) {
    var el = $(id); if (el) el.addEventListener('keydown', function (e) { if (e.key === 'Enter') save.click(); });
  });

  // تنزيل ملف الـ PDF ملغى عمدًا حمايةً للكتاب: القراءة داخل الموقع فقط.

  if (logout) logout.addEventListener('click', async function () { await sb.auth.signOut(); closePanel(); });

  // أزرار الأيقونات: نُبقي السلوك القديم (إغلاق القوائم) ثم نصحّح الحالة
  ['acctBtn', 'loginBtn'].forEach(function (id) {
    var btn = $(id); if (!btn) return;
    var old = btn.onclick;
    btn.onclick = function (ev) {
      if (old) old.call(this, ev);
      if (user) { render(); openPanel(); } else openLogin();
    };
  });

  sb.auth.onAuthStateChange(function (ev, session) {
    user = session ? session.user : null;
    setTimeout(loadProfile, 0);
    if (ev === 'PASSWORD_RECOVERY') {
      setTimeout(function () {
        var pw = window.prompt('اكتب كلمة المرور الجديدة (8 أحرف على الأقل بحروف وأرقام):');
        if (pw && pw.length >= 8 && /[A-Za-z]/.test(pw) && /[0-9]/.test(pw)) sb.auth.updateUser({ password: pw }).then(function (r) {
          window.alert(r.error ? 'تعذّر تغيير كلمة المرور.' : 'تم تغيير كلمة المرور.');
        });
      }, 300);
    }
  });

  // عند العودة للصفحة نحدّث البيانات من الخادم (ما لم تكن لوحة الحساب مفتوحة)
  d.addEventListener('visibilitychange', function () {
    if (!d.hidden && user && !b.classList.contains('acct-open') && !b.classList.contains('dx-acct')) loadProfile();
  });

  // ===== تغيير كلمة المرور من «حسابي ← الإعدادات» =====
  var cp = d.getElementById('dxChangePw');
  if (cp) {
    cp.addEventListener('click', function () {
      if (!user) { openLogin(); return; }
      var box = d.getElementById('dxPwBox');
      if (box) { box.hidden = !box.hidden; return; }
      box = d.createElement('div'); box.id = 'dxPwBox';
      box.style.cssText = 'margin-top:12px;display:grid;gap:8px;text-align:right';
      box.innerHTML = '<input id="dxNewPw" type="password" autocomplete="new-password" placeholder="كلمة المرور الجديدة (8 أحرف على الأقل بحروف وأرقام)" style="direction:ltr;text-align:left;padding:11px 12px;border:1px solid #dec8d2;border-radius:12px;font:15px inherit;width:100%;box-sizing:border-box">' +
        '<input id="dxNewPw2" type="password" autocomplete="new-password" placeholder="أعيدي كتابة كلمة المرور الجديدة" style="direction:ltr;text-align:left;padding:11px 12px;border:1px solid #dec8d2;border-radius:12px;font:15px inherit;width:100%;box-sizing:border-box">' +
        '<button type="button" id="dxSavePw" class="' + cp.className + '">حفظ كلمة المرور الجديدة</button>' +
        '<div id="dxPwMsg" role="status" style="min-height:1.3em;font-size:13.5px;color:#8b2d57"></div>';
      cp.parentNode.parentNode.appendChild(box);
      var msg = d.getElementById('dxPwMsg'), saveBtn = d.getElementById('dxSavePw');
      saveBtn.addEventListener('click', async function () {
        var a = d.getElementById('dxNewPw').value, b2 = d.getElementById('dxNewPw2').value;
        if (a.length < 8 || !/[A-Za-z]/.test(a) || !/[0-9]/.test(a)) { msg.textContent = 'كلمة المرور يجب ألا تقل عن 8 أحرف وتجمع حروفًا وأرقامًا.'; return; }
        if (a !== b2) { msg.textContent = 'كلمتا المرور غير متطابقتين.'; return; }
        saveBtn.disabled = true; msg.textContent = 'جارٍ الحفظ…';
        var r = await window.ishraqWithTimeout(sb.auth.updateUser({ password: a }), 20000);
        saveBtn.disabled = false;
        if (r.error) {
          var m = String(r.error.message || '').toLowerCase();
          msg.textContent = m === 'timeout' ? 'تأخر الاتصال. أعيدي المحاولة.' :
            m.indexOf('different') > -1 ? 'كلمة المرور الجديدة يجب أن تختلف عن القديمة.' :
            m.indexOf('session') > -1 ? 'انتهت جلستك. سجّلي الدخول من جديد ثم أعيدي المحاولة.' : 'تعذّر تغيير كلمة المرور. حاولي مرة أخرى.';
          return;
        }
        d.getElementById('dxNewPw').value = ''; d.getElementById('dxNewPw2').value = '';
        msg.textContent = 'تم تغيير كلمة المرور بنجاح ✓';
      });
    });
  }

  // ===== بدء التشغيل =====
  var wantsAccount = /(?:^|[?&])(auth=google|auth=facebook|welcome=1|page=account|view=account)/.test(location.search) || location.hash === '#account';
  function maybeOpenAccount() {
    if (!wantsAccount || !user) return;
    wantsAccount = false;
    setTimeout(function () {
      openPanel();
      showTab('purchases');
      loadPurchases();
    }, 300);
    try { history.replaceState(null, '', location.pathname + location.hash); } catch (e) {}
  }
  var originalLoadProfile = loadProfile;
  loadProfile = async function () { await originalLoadProfile(); maybeOpenAccount(); };

  setMode('login');
  render();
  initLang();
  loadAuthConfig();
  loadProfile();
  if (/(?:^|[?&])auth=confirmed/.test(location.search)) {
    setMode('login');
    openLogin();
    status('تم تأكيد بريدك بنجاح ✓ سجّل الدخول الآن.');
    try { history.replaceState(null, '', location.pathname + location.hash); } catch (e) {}
  }
})();
