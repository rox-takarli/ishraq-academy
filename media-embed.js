/* أدوات موحّدة لروابط الفيديو والصوت في الموقع.
   - تطبيع الروابط (إضافة https:// عند نسيانها).
   - استخراج معرّف يوتيوب/فيميو من كل صيغ الروابط.
   - توليد مشغّل مناسب أو رابط فتح احتياطي. */
(function () {
  'use strict';

  function trim(v) { return String(v == null ? '' : v).trim(); }

  /* يعيد رابطًا صالحًا للاستخدام، أو '' إن كان غير صالح. */
  function norm(u) {
    u = trim(u);
    if (!u) return '';
    if (/^(mailto:|tel:)/i.test(u)) return u;
    if (/^\/(?!\/)/.test(u)) return u;                 // مسار محلي على الموقع
    if (/^\/\//.test(u)) return 'https:' + u;
    if (/^https?:\/\//i.test(u)) return u;
    // رابط نُسخ بدون البروتوكول مثل www.youtube.com/... أو youtu.be/...
    if (/^[\w.-]+\.[a-z]{2,}(?::\d+)?(?:[\/?#].*)?$/i.test(u)) return 'https://' + u;
    return '';
  }

  function youtubeId(u) {
    u = norm(u);
    if (!u || !/youtu/i.test(u)) return '';
    var m;
    if ((m = u.match(/youtu\.be\/([\w-]{6,})/i))) return m[1];
    if ((m = u.match(/youtube(?:-nocookie)?\.com\/(?:embed|shorts|live|v)\/([\w-]{6,})/i))) return m[1];
    if (/youtube(?:-nocookie)?\.com\/watch/i.test(u) && (m = u.match(/[?&]v=([\w-]{6,})/i))) return m[1];
    return '';
  }

  function vimeo(u) {
    u = norm(u);
    var m = u && u.match(/vimeo\.com\/(?:video\/)?(\d+)(?:\/([0-9a-zA-Z]+))?/i);
    return m ? { id: m[1], hash: m[2] || '' } : null;
  }

  function isAudio(u) {
    u = norm(u);
    if (!u) return false;
    if (/\.(mp3|wav|m4a|aac|oga|opus|flac)(?:[?#]|$)/i.test(u)) return true;
    return false;
  }

  function isMediaFile(u) {
    u = norm(u);
    if (!u) return false;
    return /\.(mp4|webm|ogv|mov|m4v|mkv|mp3|wav|m4a|aac|oga|opus|flac)(?:[?#]|$)/i.test(u);
  }

  /* نتيجة التحليل:
     { type:'youtube'|'vimeo'|'video'|'audio'|'link', url: مشغّل/ملف, open: رابط الفتح المباشر } */
  function player(u) {
    var href = norm(u);
    if (!href) return null;

    var yt = youtubeId(href);
    if (yt) {
      return {
        type: 'youtube',
        url: 'https://www.youtube-nocookie.com/embed/' + yt + '?rel=0&playsinline=1',
        open: 'https://www.youtube.com/watch?v=' + yt
      };
    }

    var vm = vimeo(href);
    if (vm) {
      return {
        type: 'vimeo',
        url: 'https://player.vimeo.com/video/' + vm.id + (vm.hash ? '?h=' + vm.hash : ''),
        open: href
      };
    }

    if (/^https?:\/\//i.test(href) || /^\/(?!\/)/.test(href) || /^\/\//.test(href)) {
      if (isAudio(href)) return { type: 'audio', url: href, open: href };
      if (isMediaFile(href)) return { type: 'video', url: href, open: href };
      return { type: 'link', url: href, open: href };
    }

    return null;
  }

  /* تحويل الروابط داخل نص إلى روابط قابلة للضغط. esc: دالة تهريب HTML. */
  function linkify(text, escFn) {
    var esc = escFn || function (v) { return String(v == null ? '' : v); };
    var parts = String(text == null ? '' : text).split(/(https?:\/\/[^\s<>"']+|www\.[^\s<>"']+)/g);
    return parts.map(function (part, i) {
      if (i % 2 === 0) return esc(part);
      var href = norm(part);
      if (!href) return esc(part);
      return '<a href="' + esc(href) + '" target="_blank" rel="noopener noreferrer" style="color:#8b2d57;font-weight:700;text-decoration:underline;word-break:break-word">' + esc(part) + '</a>';
    }).join('');
  }

  window.IshraqMedia = {
    norm: norm,
    player: player,
    youtubeId: youtubeId,
    vimeo: vimeo,
    isAudio: isAudio,
    isMediaFile: isMediaFile,
    linkify: linkify
  };
})();
