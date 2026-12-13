// إعدادات الموقع. كل الحسابات والبيانات تُخزَّن على خادم Node.js المحلي (ملفات JSON).
window.ISHRAQ_CONFIG = {
  // اتركه فارغًا إذا كان الخادم على نفس نطاق الموقع.
  // مثال لخادم منفصل: 'https://ishraq-api.onrender.com'
  API_BASE: '',
  // احتياطي قديم (غير مستعمل): رابط دفع إلكتروني بديل.
  PURCHASE_URL: '',

  // ===== الشراء عبر واتساب + CCP =====
  // رقم واتساب الأعمال: بالصيغة الدولية بلا + (213555123456) أو محليًا (0555123456)
  WHATSAPP_NUMBER: '0656240786',
  BOOK_PRICE: '2500 دج',      // مثال: '2500 دج'
  CCP_NUMBER: '',      // رقم حساب CCP
  CCP_KEY: '',         // المفتاح (Clé)
  CCP_NAME: ''         // الاسم المسجل على الحساب
};

// عميل واحد مشترك بين كل ملفات الموقع (يعمل فوق /api المحلي).
window.ishraqClient = function () {
  if (window.__ishraqSb) return window.__ishraqSb;
  if (!window.supabase || !window.supabase.createClient) return null;
  window.__ishraqSb = window.supabase.createClient();
  return window.__ishraqSb;
};

// مساعد: ينتظر وعدًا لمدة محددة ثم يعيد خطأ بدل الانتظار إلى الأبد
window.ishraqWithTimeout = function (p, ms) {
  return Promise.race([p, new Promise(function (res) { setTimeout(function () { res({ error: { message: 'timeout' }, data: null }); }, ms || 15000); })]);
};
