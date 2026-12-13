(function(){
const C=window.ISHRAQ_CONFIG||{};
if(!window.supabase||!window.ishraqClient)return;
const sb=window.ishraqClient();
function esc(v){return String(v??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]))}

async function enrolledIds(){
 try{
  const s=await sb.auth.getSession();const u=s.data&&s.data.session&&s.data.session.user;if(!u)return[];
  const r=await sb.from('purchases').select('product').eq('user_id',u.id);
  return (r.data||[]).map(x=>String(x.product)).filter(p=>p.indexOf('course-')===0).map(p=>p.slice(7));
 }catch(e){return[]}
}

function renderCards(items, mine, opts){
  const compact = !!(opts && opts.compact);
  const btnBase = 'display:inline-block;border:0;cursor:pointer;font:inherit;font-weight:700;border-radius:12px;padding:10px 16px;margin-top:10px;background:#8b2d57;color:#fff;width:100%';
  return items.map(c=>{
    const img=c.image_url?`<img src="${esc(c.image_url)}" alt="${esc(c.title)}" style="width:100%;${compact?'max-height:160px;object-fit:cover;':'max-height:220px;object-fit:contain;'}border-radius:14px;margin-bottom:12px;background:#fff">`:'';
    const paid=!!(c.price&&String(c.price).trim());
    const owned = mine.indexOf(String(c.id))>-1;
    let act='';
    if(owned) act=`<button type="button" data-course-open style="${btnBase};background:#5f7a4a">فتح الدروس</button>`;
    else if(paid) act=`<button type="button" data-course-buy="${c.id}" data-title="${esc(c.title)}" data-price="${esc(c.price)}" style="${btnBase}">اشترك الآن</button>`;
    else act=`<div style="margin-top:10px;color:#7b6871;font-size:13px">سيتم توفير الاشتراك قريبًا.</div>`;
    const price=paid?`<div style="color:#8b2d57;font-weight:700;margin:2px 0 6px">${esc(c.price)}</div>`:'<div style="color:#7b6871;font-size:13px;margin:2px 0 6px">السعر غير محدد</div>';
    const status = owned ? '<span style="display:inline-block;background:#edf6e8;color:#4d6a3a;padding:4px 10px;border-radius:999px;font-size:12px;font-weight:700">مفعّلة على حسابك</span>' : '';
    return `
      <article style="border:1px solid #eadde3;border-radius:16px;padding:14px;background:#fff;box-shadow:0 6px 18px rgba(97,46,69,.05)">
        ${img}
        <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:8px;margin-bottom:6px">
          <h3 style="margin:0;color:#4a2637;font-size:20px;line-height:1.5">${esc(c.title)}</h3>
          ${status}
        </div>
        ${price}
        <p style="margin:0;color:#5f4a56;line-height:1.9;min-height:${compact?'0':'44px'}">${esc(c.description||'تفاصيل الدورة ستظهر هنا.')}</p>
        ${act}
      </article>`;
  }).join('');
}

function wireButtons(root){
  if(!root) return;
  root.querySelectorAll('[data-course-buy]').forEach(b=>b.onclick=()=>{
    if(window.ishraqBuyCourse)window.ishraqBuyCourse({id:b.dataset.courseBuy,title:b.dataset.title,price:b.dataset.price});
  });
  root.querySelectorAll('[data-course-open]').forEach(b=>b.onclick=()=>{
    const a=document.getElementById('acctBtn');if(a)a.click();
    setTimeout(()=>{
      const t=document.querySelector('[data-account-tab="programs"]');if(t)t.click();
      const panel=document.querySelector('[data-account-panel="programs"]');
      if(panel) panel.scrollIntoView({behavior:'smooth',block:'start'});
    },250);
  });
}

async function load(){
  const home = document.getElementById('courses-grid'); // removed from homepage, but keep safe
  const account = document.getElementById('accountCoursesCatalog');
  if(!home && !account) return;

  const r=await sb.from('site_courses').select('id,title,description,image_url,sort_order,price').order('sort_order');
  const items = (r && r.data) ? r.data : [];
  const mine = await enrolledIds();

  if(home){
    if(!items.length){
      // keep existing placeholder
    } else {
      home.innerHTML = renderCards(items, mine, {compact:false});
      wireButtons(home);
    }
  }

  if(account){
    if(r && r.error){
      account.innerHTML = `<div class="account-empty">تعذّر تحميل الدورات حالياً.</div>`;
      return;
    }
    if(!items.length){
      account.innerHTML = `<div class="account-empty" id="accountCoursesEmpty">لا توجد دورات متاحة حالياً. عند إضافتها من لوحة الإدارة ستظهر هنا.</div>`;
      return;
    }
    account.innerHTML = renderCards(items, mine, {compact:true});
    wireButtons(account);
  }
}

load();
sb.auth.onAuthStateChange(()=>{load()});
document.addEventListener('click', (e)=>{
  const t = e.target;
  if(t && t.closest && t.closest('[data-account-tab="programs"]')) setTimeout(load, 80);
});
})();
