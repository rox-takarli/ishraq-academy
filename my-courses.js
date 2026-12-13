/* برامجي ودوراتي: كتالوج كل الدورات المضافة من الإدارة (بدون دروس).
   مشترياتي: الدورات المفعّلة فقط، مع دروسها القابلة للفتح والمشاهدة المباشرة. */
(function(){
  const C = window.ISHRAQ_CONFIG || {};
  if (!window.supabase || !window.ishraqClient) return;
  const sb = window.ishraqClient();

  const M = window.IshraqMedia || {};

  function esc(v){
    return String(v ?? '').replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
  }
  function iframeBox(src){
    return '<div style="position:relative;padding-top:56.25%;margin-top:10px"><iframe src="' + esc(src) + '" loading="lazy" style="position:absolute;inset:0;width:100%;height:100%;border:0;border-radius:12px" allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>';
  }
  function openLink(url, label){
    if (!url) return '';
    return '<div style="margin-top:10px"><a href="' + esc(url) + '" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:9px 14px;border-radius:10px;background:#f7edf1;color:#8b2d57;font-weight:700;font-size:13px;text-decoration:none">' + (label || 'فتح الرابط ←') + '</a></div>';
  }
  function mediaBox(p, kind){
    if (!p || !p.url) return '';
    if (kind === 'audio' || p.type === 'audio') {
      return '<div style="margin-top:10px"><audio controls controlsList="nodownload" preload="metadata" style="width:100%" src="' + esc(p.url) + '"></audio></div>' + (p.type === 'link' ? openLink(p.open) : '');
    }
    if (p.type === 'youtube' || p.type === 'vimeo') {
      return iframeBox(p.url) + openLink(p.open);
    }
    if (p.type === 'video') {
      if (M.isAudio && M.isAudio(p.url)) {
        return '<div style="margin-top:10px"><audio controls controlsList="nodownload" preload="metadata" style="width:100%" src="' + esc(p.url) + '"></audio></div>';
      }
      return '<div style="margin-top:10px"><video controls controlsList="nodownload" playsinline preload="metadata" style="width:100%;border-radius:12px;background:#000" src="' + esc(p.url) + '"></video></div>' + openLink(p.open);
    }
    return openLink(p.url);
  }
  const ICON = { video: '🎥', audio: '🎧', text: '📄' };
  let busy = false;

  async function currentUser(){
    try {
      const s = await sb.auth.getSession();
      return (s && s.data && s.data.session && s.data.session.user) || null;
    } catch (e) { return null; }
  }

  function byOrder(a, b){
    return (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0) || (Number(a.id) || 0) - (Number(b.id) || 0);
  }

  /* ========== كتالوج «برامجي ودوراتي»: كل الدورات بدون دروس ========== */
  async function renderCatalog(u, ownedIds){
    const panel = document.querySelector('[data-account-panel="programs"]');
    if (!panel) return;

    let box = panel.querySelector('#myCourses');
    if (!box) { box = document.createElement('div'); box.id = 'myCourses'; panel.appendChild(box); }
    const empty = document.getElementById('myCoursesEmpty') || panel.querySelector('.account-empty');
    const lead = panel.querySelector('.lead');

    if (!u) {
      box.innerHTML = '';
      if (empty) { empty.style.display = ''; empty.textContent = 'سجّلي الدخول لعرض البرامج والدورات المتاحة.'; }
      return;
    }

    const cr = await sb.from('site_courses').select('id,title,description,image_url,sort_order,price').order('sort_order');
    if (cr && cr.error) {
      box.innerHTML = '<div class="account-empty">تعذّر تحميل الدورات حالياً. حاولي تحديث الصفحة.</div>';
      if (empty) empty.style.display = 'none';
      return;
    }
    const courses = ((cr && cr.data) || []).slice().sort(byOrder);

    if (lead) lead.textContent = 'جميع البرامج والدورات المتاحة في الأكاديمية. بعد تفعيل طلب الاشتراك تظهر الدورة في «مشترياتي» مع دروسها.';

    if (!courses.length) {
      box.innerHTML = '';
      if (empty) { empty.style.display = ''; empty.textContent = 'لا توجد دورات متاحة حاليًا. عند إضافتها من لوحة الإدارة ستظهر هنا.'; }
      return;
    }
    if (empty) empty.style.display = 'none';

    const cards = courses.map((c) => {
      const owned = ownedIds.indexOf(String(c.id)) > -1;
      const price = String(c.price || '').trim();
      const img = c.image_url
        ? `<img src="${esc(c.image_url)}" alt="${esc(c.title || 'دورة')}" style="width:100%;max-height:190px;object-fit:cover;border-radius:14px;margin-bottom:12px;background:#fff">`
        : '';
      const badge = owned
        ? '<span style="display:inline-block;background:#edf6e8;color:#4d6a3a;padding:4px 10px;border-radius:999px;font-size:12px;font-weight:700;white-space:nowrap">مفعّلة على حسابك</span>'
        : '';
      const priceLine = price
        ? `<div style="color:#8b2d57;font-weight:800;margin:2px 0 8px">السعر: ${esc(price)}</div>`
        : '<div style="color:#7b6871;font-size:13px;margin:2px 0 8px">السعر غير محدد</div>';
      let action;
      if (owned) {
        action = `<button type="button" data-catalog-open="${esc(c.id)}" style="display:inline-block;width:100%;border:0;cursor:pointer;font:inherit;font-weight:700;border-radius:12px;padding:11px 16px;margin-top:10px;background:#5f7a4a;color:#fff">فتح الدروس في «مشترياتي»</button>`;
      } else if (price) {
        action = `<button type="button" data-catalog-buy="${esc(c.id)}" data-title="${esc(c.title || 'دورة')}" data-price="${esc(price)}" style="display:inline-block;width:100%;border:0;cursor:pointer;font:inherit;font-weight:700;border-radius:12px;padding:11px 16px;margin-top:10px;background:#8b2d57;color:#fff">طلب الاشتراك</button>`;
      } else {
        action = '<div style="margin-top:10px;color:#7b6871;font-size:13px;text-align:center">سيتم توفير الاشتراك قريبًا.</div>';
      }
      return `
        <article data-catalog-card="${esc(c.id)}" style="border:1px solid #eadde3;border-radius:16px;padding:14px;background:#fff;box-shadow:0 6px 18px rgba(97,46,69,.05);display:flex;flex-direction:column">
          ${img}
          <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:8px;margin-bottom:6px">
            <h3 style="margin:0;color:#4a2637;font-size:19px;line-height:1.6">${esc(c.title || 'دورة')}</h3>
            ${badge}
          </div>
          ${priceLine}
          <p style="margin:0;color:#5f4a56;line-height:1.9;flex:1">${esc(c.description || 'تفاصيل الدورة ستظهر هنا.')}</p>
          ${action}
        </article>`;
    }).join('');

    box.innerHTML = `
      <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin:0 0 12px">
        <input id="myCoursesQ" placeholder="ابحثي في الدورات..." style="flex:1;min-width:180px;padding:10px 12px;border:1px solid #dcc6d0;border-radius:10px;font:inherit;background:#fff">
        <span style="color:#7b6871;font-size:13px">${courses.length} ${courses.length === 1 ? 'دورة متاحة' : 'دورات متاحة'}</span>
      </div>
      <div id="myCoursesList" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:14px">${cards}</div>`;

    const q = box.querySelector('#myCoursesQ');
    if (q) {
      q.oninput = () => {
        const v = q.value.trim().toLowerCase();
        box.querySelectorAll('[data-catalog-card]').forEach(card => {
          const txt = (card.textContent || '').toLowerCase();
          card.style.display = (!v || txt.includes(v)) ? '' : 'none';
        });
      };
    }

    box.querySelectorAll('[data-catalog-buy]').forEach(btn => {
      btn.onclick = () => {
        const id = btn.getAttribute('data-catalog-buy');
        const title = btn.getAttribute('data-title') || 'دورة';
        const price = btn.getAttribute('data-price') || '';
        if (window.ishraqBuyCourse) window.ishraqBuyCourse({ id: id, title: title, price: price });
      };
    });

    box.querySelectorAll('[data-catalog-open]').forEach(btn => {
      btn.onclick = () => {
        const id = btn.getAttribute('data-catalog-open');
        const tab = document.querySelector('[data-account-tab="purchases"]');
        if (tab) tab.click();
        const tryOpen = () => {
          const card = document.querySelector('[data-account-panel="purchases"] [data-course-card="' + id + '"]');
          if (card) {
            card.open = true;
            card.scrollIntoView({ behavior: 'smooth', block: 'start' });
            return true;
          }
          return false;
        };
        if (!tryOpen()) setTimeout(tryOpen, 200);
      };
    });
  }

  /* ========== «مشترياتي»: الدورات المفعّلة فقط + دروسها ========== */
  async function renderOwned(u, ownedIds, keepOpen){
    const cState = document.getElementById('dxCoursesState');
    const cBox = document.getElementById('dxCoursesPurchases');
    if (!cState || !cBox) return;

    if (!u) {
      cBox.innerHTML = '';
      cState.textContent = 'سجّلي الدخول لمعرفة الدورات المفعّلة على حسابك.';
      return;
    }
    if (!ownedIds.length) {
      cBox.innerHTML = '';
      cState.textContent = 'لا توجد دورات مفعّلة بعد. بعد تأكيد الدفع وتفعيل الاشتراك ستظهر هنا مع دروسها.';
      return;
    }

    cState.textContent = 'جارٍ تحميل الدورات المفعّلة...';
    const [cr, lr] = await Promise.all([
      sb.from('site_courses').select('id,title,description,image_url,sort_order,price').in('id', ownedIds).order('sort_order'),
      sb.from('course_lessons').select('*').in('course_id', ownedIds).order('sort_order')
    ]);
    const courses = ((cr && cr.data) || []).slice().sort(byOrder);
    const lessons = (lr && lr.data) || [];

    if (!courses.length) {
      cBox.innerHTML = '';
      cState.textContent = 'لديك اشتراكات مفعّلة، لكن تعذّر تحميل بيانات الدورات حالياً.';
      return;
    }

    cState.textContent = 'الدورات التالية مفعّلة على حسابك. افتحي الدورة ثم الدرس لمشاهدته مباشرة.';

    const cards = courses.map((c, courseIndex) => {
      const ls = lessons
        .filter(l => String(l.course_id) === String(c.id))
        .sort(byOrder);

      const lessonList = ls.length ? ls.map((l, idx) => `
        <details data-lesson="${esc(l.id)}" style="border:1px solid #eadde3;border-radius:12px;padding:0;margin-top:10px;background:#fff;overflow:hidden">
          <summary style="cursor:pointer;font-weight:700;list-style:none;padding:12px 14px;display:flex;align-items:center;gap:10px">
            <span style="min-width:28px;height:28px;border-radius:8px;background:#f7edf1;color:#7d2649;display:inline-flex;align-items:center;justify-content:center;font-size:12px;font-weight:800">${idx+1}</span>
            <span style="flex:1;line-height:1.7">${ICON[l.kind] || '•'} ${esc(l.title || 'درس')}</span>
            <span style="color:#8a7280;font-size:12px;white-space:nowrap">مشاهدة الدرس</span>
          </summary>
          <div class="lesson-body" style="padding:0 14px 14px"></div>
        </details>`).join('') : '<div style="margin-top:12px;padding:14px;border:1px dashed #eadde3;border-radius:12px;color:#7b6871;background:#fff">لم تتم إضافة دروس لهذه الدورة بعد.</div>';

      const thumb = c.image_url
        ? `<img src="${esc(c.image_url)}" alt="${esc(c.title || 'دورة')}" style="width:88px;height:88px;object-fit:cover;border-radius:14px;border:1px solid #eadde3;background:#fff;flex:0 0 auto">`
        : `<div style="width:88px;height:88px;border-radius:14px;border:1px solid #eadde3;background:#f7edf1;color:#7d2649;display:flex;align-items:center;justify-content:center;font-weight:800;flex:0 0 auto">دورة</div>`;

      const price = String(c.price || '').trim();

      return `
      <details class="account-card my-course-card" data-course-card="${esc(c.id)}" ${keepOpen.indexOf(String(c.id)) > -1 ? 'open' : ''} style="margin-bottom:14px;border:1px solid #eadde3;border-radius:18px;padding:0;overflow:hidden;background:#fffafc">
        <summary style="cursor:pointer;list-style:none;padding:16px 18px;display:flex;align-items:center;gap:14px">
          ${thumb}
          <div style="flex:1;min-width:0">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px">
              <span style="color:#8a7280;font-size:12px;font-weight:700">الدورة ${courseIndex + 1}</span>
              <span style="display:inline-block;background:#edf6e8;color:#4d6a3a;padding:4px 10px;border-radius:999px;font-size:12px;font-weight:700">مفعّلة</span>
            </div>
            <div style="font-weight:800;color:#7d2649;font-size:19px;line-height:1.5">${esc(c.title || 'دورة')}</div>
            ${price ? `<div style="color:#8b2d57;font-weight:700;font-size:13px;margin-top:4px">السعر: ${esc(price)}</div>` : ''}
            <div style="color:#7b6871;font-size:13px;margin-top:4px">${ls.length} ${ls.length === 1 ? 'درس' : 'دروس'} • اضغطي لعرض الدروس ومشاهدتها</div>
          </div>
          <span style="color:#7d2649;font-weight:700;font-size:13px;white-space:nowrap">فتح</span>
        </summary>
        <div style="padding:0 18px 18px">
          ${c.image_url ? `<img src="${esc(c.image_url)}" alt="${esc(c.title || 'دورة')}" style="width:100%;max-height:260px;object-fit:cover;border-radius:14px;margin:4px 0 12px;border:1px solid #eadde3;background:#fff">` : ''}
          ${c.description ? `<p style="margin:0 0 10px;color:#5f4a56;line-height:1.9">${esc(c.description)}</p>` : ''}
          <div style="font-weight:800;color:#7d2649;margin:6px 0 4px">دروس الدورة</div>
          ${lessonList}
        </div>
      </details>`;
    }).join('');

    cBox.innerHTML = cards;

    cBox.querySelectorAll('details[data-lesson]').forEach(d => {
      d.addEventListener('toggle', async () => {
        const body = d.querySelector('.lesson-body');
        if (!body) return;
        if (!d.open) { body.innerHTML = ''; return; }
        const l = lessons.find(x => String(x.id) === String(d.dataset.lesson));
        if (!l) return;
        body.innerHTML = '<p style="color:#7b6871;margin:10px 0 0">جارٍ تحميل الدرس...</p>';
        let src = '';
        if (l.media_path) {
          try {
            const r = await sb.storage.from('course-media').createSignedUrl(l.media_path, 3600);
            src = (r.data && r.data.signedUrl) || '';
          } catch (e) { src = ''; }
        }
        if (l.kind === 'text') {
          const text = String(l.content || '').trim();
          body.innerHTML = text
            ? text.split(/\n{2,}/).map(p => `<p style="line-height:2;margin:10px 0 0;color:#3f2f38">${(M.linkify ? M.linkify(p, esc) : esc(p)).replace(/\n/g,'<br>')}</p>`).join('')
            : '<p style="color:#7b6871;margin:10px 0 0">لا يوجد نص لهذا الدرس بعد.</p>';
        } else {
          const p = src
            ? { type: (M.isAudio && M.isAudio(src)) ? 'audio' : 'video', url: src, open: src }
            : (M.player ? M.player(l.content) : null);
          if (p) {
            body.innerHTML = mediaBox(p, l.kind);
          } else if (String(l.content || '').trim()) {
            body.innerHTML = '<p style="color:#b22b45;margin:10px 0 0">الرابط غير صالح. تأكدي من كتابته بالشكل https://…</p>';
          } else {
            body.innerHTML = '<p style="color:#7b6871;margin:10px 0 0">لا يوجد محتوى لهذا الدرس بعد.</p>';
          }
        }
      });
    });
  }

  async function render(){
    if (busy) return;
    busy = true;
    try {
      const keepOpen = Array.prototype.slice.call(
        document.querySelectorAll('[data-account-panel="purchases"] [data-course-card][open]')
      ).map(d => String(d.getAttribute('data-course-card')));

      const u = await currentUser();

      let rows = [];
      if (u) {
        const pr = await sb.from('purchases').select('product').eq('user_id', u.id);
        rows = (pr && pr.data) || [];
      }
      const ownedIds = rows
        .map(x => String(x && x.product || ''))
        .filter(p => p.indexOf('course-') === 0)
        .map(p => p.slice(7))
        .filter(Boolean);

      await Promise.all([
        renderCatalog(u, ownedIds),
        renderOwned(u, ownedIds, keepOpen)
      ]);
    } catch (e) {
      console.warn('my-courses', e);
    }
    busy = false;
  }

  render();
  if (sb.auth && sb.auth.onAuthStateChange) {
    sb.auth.onAuthStateChange(() => { busy = false; render(); });
  }
  document.addEventListener('click', e => {
    const t = e.target;
    if (t && t.closest && t.closest('[data-account-tab="programs"],[data-account-tab="purchases"]')) {
      setTimeout(render, 80);
    }
  });
})();
