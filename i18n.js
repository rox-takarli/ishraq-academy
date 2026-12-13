/* تبديل لغة الموقع: العربية / English / Français */
(function(){
  'use strict';
  var DATA = window.ISHRAQ_I18N || { en:{}, fr:{} };
  var LANG_KEY = 'ishraq_lang';
  var norm = function(s){ return String(s == null ? '' : s).replace(/\s+/g,' ').trim(); };
  var isArabic = function(s){ return /[\u0600-\u06FF]/.test(s); };
  var lang = 'ar';
  var origText = new WeakMap();
  var origAttr = new WeakMap();
  var observer = null;
  var dynamic = { en:{}, fr:{} };
  var failed = { en:{}, fr:{} };
  var queue = [];
  var flushTimer = null;
  var flushing = false;

  // استرجاع الترجمات الديناميكية المحفوظة
  ['en','fr'].forEach(function(l){
    try {
      var saved = JSON.parse(localStorage.getItem('ishraq_tr_'+l) || '{}');
      if (saved && typeof saved === 'object') dynamic[l] = saved;
    } catch(e){}
  });

  function saveDynamic(l){
    try {
      var keys = Object.keys(dynamic[l]);
      if (keys.length > 800) keys.slice(0, keys.length - 800).forEach(function(k){ delete dynamic[l][k]; });
      localStorage.setItem('ishraq_tr_'+l, JSON.stringify(dynamic[l]));
    } catch(e){}
  }

  function injectStyle(){
    if (document.getElementById('i18n-ltr-style')) return;
    var st = document.createElement('style');
    st.id = 'i18n-ltr-style';
    st.textContent = [
      'html[dir="ltr"] body{text-align:left}',
      'html[dir="ltr"] .hero-title,html[dir="ltr"] .section-head,html[dir="ltr"] .section-head h2,html[dir="ltr"] .hero-kicker,html[dir="ltr"] .hero-question{text-align:left}',
      'html[dir="ltr"] .hero-article p,html[dir="ltr"] .hero-quote p,html[dir="ltr"] .founder-intro p,html[dir="ltr"] .acc-body p,html[dir="ltr"] .about-card p,html[dir="ltr"] .book-copy p,html[dir="ltr"] .cards article,html[dir="ltr"] .cards article p,html[dir="ltr"] .founder-vision p,html[dir="ltr"] .founder-mission p,html[dir="ltr"] .nick-bio p,html[dir="ltr"] .account-panel,html[dir="ltr"] .account-panel .lead,html[dir="ltr"] .account-card,html[dir="ltr"] .account-nav button,html[dir="ltr"] .account-content,html[dir="ltr"] .quick-grid a{text-align:left}',
      'html[dir="ltr"] h1,html[dir="ltr"] h2,html[dir="ltr"] h3,html[dir="ltr"] h4,html[dir="ltr"] .hero-title,html[dir="ltr"] .section-head h2,html[dir="ltr"] .story-title{font-family:Cairo,Arial,sans-serif}',
      'html[dir="ltr"] .account-check{justify-content:flex-start}',
      'html[dir="ltr"] .drawer,html[dir="ltr"] .drawer a,html[dir="ltr"] .drawer-head{text-align:left}',
      'html[dir="ltr"] .hero-quote{border-right:0;border-left:3px solid #c8789a;padding:2px 0 2px 16px}'
    ].join('\n');
    document.head.appendChild(st);
  }

  function skipNode(node){
    var p = node && node.parentElement;
    if (!p) return true;
    var tag = p.tagName;
    if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' || tag === 'TEXTAREA' || tag === 'CODE' || tag === 'PRE') return true;
    if (p.closest && p.closest('[data-no-i18n]')) return true;
    return false;
  }

  function setText(node, value){
    node.nodeValue = value;
  }

  function translateTextNode(node){
    if (!node || node.nodeType !== 3 || skipNode(node)) return;
    var current = node.nodeValue || '';
    if (!origText.has(node)) origText.set(node, current);
    var source = origText.get(node);
    // إذا أعاد كود آخر كتابة النص بالعربية، اعتبر النص الجديد هو المصدر.
    if (isArabic(current) && norm(current) !== norm(source)) {
      origText.set(node, current);
      source = current;
    }
    var key = norm(source);
    if (!key || !isArabic(key)) return;

    if (lang === 'ar') {
      if (norm(current) !== norm(source)) node.nodeValue = source;
      return;
    }

    var dict = DATA[lang] || {};
    var tr = dict[key] || (dynamic[lang] && dynamic[lang][key]);
    if (tr) {
      if (norm(current) !== norm(tr)) {
        var lead = (source.match(/^\s*/) || [''])[0];
        var trail = (source.match(/\s*$/) || [''])[0];
        node.nodeValue = lead + tr + trail;
      }
      return;
    }
    // جدولة ترجمة ديناميكية للنصوص غير الموجودة في القاموس
    if (key.length <= 3000 && !failed[lang][key]) {
      if (queue.indexOf(key) < 0) queue.push(key);
      scheduleFlush();
    }
  }

  function translateAttrs(el){
    if (!el || el.nodeType !== 1) return;
    var tag = el.tagName;
    if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT') return;
    if (el.closest && el.closest('[data-no-i18n]')) return;
    var attrs = ['placeholder','title','aria-label','alt'];
    var store = origAttr.get(el);
    if (!store) { store = {}; origAttr.set(el, store); }
    attrs.forEach(function(a){
      var v = el.getAttribute(a);
      if (v == null) return;
      if (!(a in store)) store[a] = v;
      var src = store[a];
      // تحديث المصدر إذا غيّر كود آخر القيمة إلى نص عربي جديد.
      if (isArabic(v) && norm(v) !== norm(src)) { store[a] = v; src = v; }
      var key = norm(src);
      if (!key || !isArabic(key)) return;
      if (lang === 'ar') {
        if (v !== src) el.setAttribute(a, src);
        return;
      }
      var tr = (DATA[lang] && DATA[lang][key]) || (dynamic[lang] && dynamic[lang][key]);
      if (tr && v !== tr) el.setAttribute(a, tr);
    });
  }

  function walk(root){
    if (!root) return;
    if (root.nodeType === 3) { translateTextNode(root); return; }
    if (root.nodeType !== 1) return;
    var tag = root.tagName;
    if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT') return;
    translateAttrs(root);
    var tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
      acceptNode: function(n){
        if (n.nodeType === 1 && (n.tagName === 'SCRIPT' || n.tagName === 'STYLE' || n.tagName === 'NOSCRIPT')) {
          return NodeFilter.FILTER_REJECT;
        }
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    var n;
    while ((n = tw.nextNode())) {
      if (n.nodeType === 3) translateTextNode(n);
      else translateAttrs(n);
    }
  }

  function apply(){
    injectStyle();
    document.documentElement.lang = lang;
    document.documentElement.dir = (lang === 'ar') ? 'rtl' : 'ltr';
    if (document.body) document.body.classList.toggle('i18n-ltr', lang !== 'ar');

    var title = 'إشراق نور الوعي';
    var t = (DATA[lang] && DATA[lang][title]) || title;
    if (lang === 'ar') document.title = title;
    else if (isArabic(document.title) || document.title === t) document.title = t;

    if (document.body) walk(document.body);

    document.querySelectorAll('[data-site-lang]').forEach(function(r){ r.checked = (r.value === lang); });
    document.querySelectorAll('[data-lang-select]').forEach(function(sel){ sel.value = lang; });
    var st = document.getElementById('langStatus');
    if (st) st.textContent = lang === 'ar' ? 'اللغة الحالية: العربية' : (lang === 'fr' ? 'Langue actuelle : Français' : 'Current language: English');
  }

  function setLang(l){
    lang = (l === 'en' || l === 'fr') ? l : 'ar';
    try { localStorage.setItem(LANG_KEY, lang); } catch(e){}
    apply();
    try { window.dispatchEvent(new CustomEvent('ishraq:lang', { detail:{ lang: lang } })); } catch(e){}
  }

  function scheduleFlush(){
    if (flushTimer) return;
    flushTimer = setTimeout(function(){ flushTimer = null; flush(); }, 350);
  }

  function flush(){
    if (flushing || lang === 'ar' || !queue.length) return;
    flushing = true;
    var to = lang;
    var batch = queue.splice(0, 12);
    var pending = batch.length;
    batch.forEach(function(text){
      fetch('/api/translate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ to: to, text: text })
      }).then(function(r){
        return r.ok ? r.json() : null;
      }).then(function(j){
        if (j && j.ok && j.text) {
          dynamic[to][text] = j.text;
          saveDynamic(to);
        } else {
          failed[to][text] = 1;
        }
      }).catch(function(){ failed[to][text] = 1; }).then(function(){
        pending--;
        if (pending === 0) {
          flushing = false;
          // إعادة تطبيق الترجمات الجديدة على الصفحة
          if (document.body) walk(document.body);
          if (queue.length) scheduleFlush();
        }
      });
    });
  }

  window.ishraqSetLang = setLang;
  window.ishraqLang = function(){ return lang; };
  window.ishraqTranslate = function(text, to){
    var key = norm(text);
    if (!key) return text;
    if (to === 'ar' || !isArabic(key)) return text;
    return (DATA[to] && DATA[to][key]) || (dynamic[to] && dynamic[to][key]) || text;
  };
  // النص الأصلي (بالعربية) لعنصر ما، حتى لو كان معروضاً حالياً بلغة أخرى.
  window.ishraqOriginalText = function(el){
    if (!el) return '';
    var out = '';
    var tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null);
    var n;
    while ((n = tw.nextNode())) out += origText.has(n) ? origText.get(n) : (n.nodeValue || '');
    return out;
  };

  try { lang = localStorage.getItem(LANG_KEY) || 'ar'; } catch(e){}
  if (lang !== 'en' && lang !== 'fr') lang = 'ar';

  function start(){
    apply();
    observer = new MutationObserver(function(muts){
      for (var i = 0; i < muts.length; i++) {
        var m = muts[i];
        if (m.type === 'characterData') translateTextNode(m.target);
        else if (m.type === 'childList') {
          for (var k = 0; k < m.addedNodes.length; k++) walk(m.addedNodes[k]);
        }
      }
    });
    observer.observe(document.body, { subtree: true, childList: true, characterData: true });

    document.addEventListener('change', function(e){
      var t = e.target;
      if (!t) return;
      if (t.matches && t.matches('[data-site-lang]') && t.checked) setLang(t.value);
      else if (t.matches && t.matches('[data-lang-select]')) setLang(t.value);
    });
    window.addEventListener('ishraq:lang', function(e){
      document.querySelectorAll('[data-lang-select]').forEach(function(sel){ sel.value = e.detail.lang; });
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
