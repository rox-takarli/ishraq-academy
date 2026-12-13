/* المحتوى المجاني داخل «حسابي ← المحتوى المجاني».
   مكتبة مرتبة حسب النوع: فيديو، صوت، مقال، ملف، رابط.
   بحث مباشر + تشغيل الوسائط داخل الصفحة. */
(function(){
const C=window.ISHRAQ_CONFIG||{};
if(!window.supabase||!window.ishraqClient)return;
const sb=window.ishraqClient();
const M=window.IshraqMedia||{};

function esc(v){return String(v??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]))}
function safeUrl(u){return M.norm?M.norm(u):String(u||'').trim()}

const SVG='<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">';
const ICON={
  video:SVG+'<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M10 9.4l5 2.6-5 2.6z" fill="currentColor" stroke="none"/></svg>',
  audio:SVG+'<path d="M4 14v-2a8 8 0 0 1 16 0v2"/><rect x="3" y="14" width="4" height="6" rx="1.6"/><rect x="17" y="14" width="4" height="6" rx="1.6"/></svg>',
  article:SVG+'<rect x="4" y="3.5" width="16" height="17" rx="2.5"/><path d="M8 9h8M8 13h8M8 17h5"/></svg>',
  file:SVG+'<path d="M7 3h7l4 4v14H7z"/><path d="M14 3v4h4"/><path d="M9.5 12.5h5M9.5 16h3.5"/></svg>',
  link:SVG+'<path d="M10.6 13.4a4 4 0 0 0 5.7 0l2-2a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M13.4 10.6a4 4 0 0 0-5.7 0l-2 2a4 4 0 0 0 5.7 5.7l1-1"/></svg>'
};
const SEARCH_ICON='<span class="fl-search-ico"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.6-3.6"/></svg></span>';

const KIND={
  video:{label:'فيديو',  action:'مشاهدة',    section:'فيديوهات'},
  audio:{label:'صوت',    action:'استماع',    section:'تسجيلات صوتية'},
  article:{label:'مقال', action:'قراءة',     section:'مقالات'},
  file:{label:'ملف',     action:'تحميل',     section:'ملفات للتحميل'},
  link:{label:'رابط',    action:'فتح الرابط', section:'روابط مختارة'}
};
const ORDER=['video','audio','article','file','link'];

let q='', filter='all';
let styled=false;

function injectStyle(){
  if(styled||document.getElementById('free-design-style'))return;
  styled=true;
  const css=[
    '#accountFreeList{font-family:Cairo,Arial,sans-serif;color:#4a2637;line-height:1.7}',
    '#accountFreeList *{box-sizing:border-box}',
    '#accountFreeList [hidden]{display:none!important}',
    '#accountFreeList .fl-bar{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin:4px 0 12px}',
    '#accountFreeList .fl-search{position:relative;display:flex;align-items:center;flex:1 1 220px;min-width:170px}',
    '#accountFreeList .fl-search-ico{position:absolute;inset-inline-start:12px;display:flex;color:#9b8b92;pointer-events:none}',
    '#accountFreeList .fl-search input{width:100%;height:42px;border:1px solid #e6dade;border-radius:10px;background:#fff;padding:0 14px;padding-inline-start:38px;font:600 14px Cairo,Arial,sans-serif;color:#4a2637;outline:none;transition:border-color .15s,box-shadow .15s}',
    '#accountFreeList .fl-search input:focus{border-color:#c8789a;box-shadow:0 0 0 3px rgba(139,45,87,.08)}',
    '#accountFreeList .fl-total{font-size:12.5px;font-weight:700;color:#7b6871;white-space:nowrap}',
    '#accountFreeList .fl-total b{color:#8b2d57}',
    '#accountFreeList .fl-tabs{display:flex;gap:2px;flex-wrap:wrap;border-bottom:1px solid #eee2e7;margin:0 0 18px}',
    '#accountFreeList .fl-tab{border:0;background:none;color:#6d5660;font:700 13.5px Cairo,Arial,sans-serif;padding:9px 14px;margin-bottom:-1px;border-bottom:2px solid transparent;cursor:pointer;transition:color .15s,border-color .15s}',
    '#accountFreeList .fl-tab:hover{color:#8b2d57}',
    '#accountFreeList .fl-tab.active{color:#8b2d57;border-color:#8b2d57}',
    '#accountFreeList .fl-sec{margin:0 0 22px}',
    '#accountFreeList .fl-sec-head{display:flex;align-items:center;gap:10px;margin:0 0 10px}',
    '#accountFreeList .fl-sec-head h5{margin:0;font-size:15px;font-weight:800;color:#4a2637}',
    '#accountFreeList .fl-sec-count{font-size:12px;font-weight:700;color:#8b2d57;background:#f8edf1;border-radius:6px;padding:1px 8px}',
    '#accountFreeList .fl-sec-head:after{content:"";flex:1;height:1px;background:#efe4e8}',
    '#accountFreeList .fl-list{display:grid;gap:8px}',
    '#accountFreeList .fl-row{display:grid;grid-template-columns:auto 1fr auto;gap:12px;align-items:center;border:1px solid #ece2e6;border-radius:12px;background:#fff;padding:10px 12px;transition:border-color .15s,background .15s}',
    '#accountFreeList .fl-row:hover{border-color:#dfc9d3;background:#fffdfd}',
    '#accountFreeList .fl-thumb{width:86px;height:54px;border-radius:8px;background:#faf3f5;border:1px solid #f0e4e9;display:flex;align-items:center;justify-content:center;color:#a8778e;overflow:hidden;flex:none}',
    '#accountFreeList .fl-thumb img{width:100%;height:100%;object-fit:cover;display:block}',
    '#accountFreeList .fl-main{min-width:0}',
    '#accountFreeList .fl-kind{display:block;font-size:11px;font-weight:700;color:#9a7c88;margin-bottom:1px}',
    '#accountFreeList .fl-title{margin:0;font-size:15px;font-weight:800;color:#4a2637;line-height:1.5;overflow-wrap:anywhere}',
    '#accountFreeList .fl-desc{margin:2px 0 0;font-size:12.5px;color:#6d5660;line-height:1.65;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}',
    '#accountFreeList .fl-end{display:flex;align-items:center}',
    '#accountFreeList .fl-act{display:inline-block;border:1px solid #e3ccd5;background:#fff;color:#8b2d57;border-radius:8px;padding:6px 13px;font:700 12.5px Cairo,Arial,sans-serif;cursor:pointer;text-decoration:none;white-space:nowrap;transition:background .15s,border-color .15s}',
    '#accountFreeList .fl-act:hover{background:#f8eef2;border-color:#d4aebf}',
    '#accountFreeList .fl-act[aria-expanded="true"]{background:#8b2d57;border-color:#8b2d57;color:#fff}',
    '#accountFreeList .fl-note{font-size:12px;color:#a33;font-weight:600;white-space:nowrap}',
    '#accountFreeList .fl-player{grid-column:1/-1;margin-top:2px;border-top:1px solid #f0e5e9;padding-top:10px}',
    '#accountFreeList .fl-player video,#accountFreeList .fl-player audio{width:100%;display:block;border-radius:10px}',
    '#accountFreeList .fl-player video{background:#000}',
    '#accountFreeList .fl-embed{position:relative;width:100%;aspect-ratio:16/9;border-radius:10px;overflow:hidden;background:#000}',
    '#accountFreeList .fl-embed iframe{position:absolute;inset:0;width:100%;height:100%;border:0}',
    '#accountFreeList .fl-open{display:inline-block;margin-top:8px;font-size:12px;font-weight:700;color:#8b2d57;text-decoration:none}',
    '#accountFreeList .fl-empty{padding:26px 16px;text-align:center;border:1px dashed #e3ccd5;border-radius:12px;color:#7b6871;font-size:13.5px;background:#fff}',
    '@media(max-width:560px){#accountFreeList .fl-row{grid-template-columns:auto 1fr;gap:10px}#accountFreeList .fl-thumb{width:64px;height:44px}#accountFreeList .fl-end{grid-column:2;justify-content:flex-start}#accountFreeList .fl-player{grid-column:1/-1}}'
  ].join('\n');
  const st=document.createElement('style');
  st.id='free-design-style';
  st.textContent=css;
  document.head.appendChild(st);
}

function kindOf(x){
  return Object.prototype.hasOwnProperty.call(KIND,x.kind)?x.kind:'link';
}

function rowHTML(x){
  const kind=kindOf(x);
  const k=KIND[kind];
  const url=safeUrl(x.link_url);
  const p=url&&M.player?M.player(url):null;
  const img=safeUrl(x.image_url);
  const searchText=[x.title,x.description,k.label].filter(Boolean).join(' ');
  const thumb=img
    ?'<img src="'+esc(img)+'" alt="" loading="lazy">'
    :ICON[kind];
  let action='';
  if(url&&p&&(kind==='video'||kind==='audio')&&(p.type==='youtube'||p.type==='vimeo'||p.type==='video'||p.type==='audio')){
    action='<button type="button" class="fl-act" data-play="'+esc(url)+'" data-open="'+esc(p.open||url)+'" aria-expanded="false">'+k.action+'</button>';
  }else if(url){
    action='<a class="fl-act" href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">'+k.action+'</a>';
  }else if(String(x.link_url||'').trim()){
    action='<span class="fl-note">الرابط غير صالح</span>';
  }
  return '<article class="fl-row" data-fl-row data-kind="'+kind+'" data-search="'+esc(searchText)+'">'
    +'<div class="fl-thumb">'+thumb+'</div>'
    +'<div class="fl-main"><span class="fl-kind">'+k.label+'</span>'
    +'<h3 class="fl-title">'+esc(x.title||'بدون عنوان')+'</h3>'
    +(x.description?'<p class="fl-desc">'+esc(x.description)+'</p>':'')
    +'</div>'
    +'<div class="fl-end">'+action+'</div>'
    +'</article>';
}

function sectionsHTML(items){
  return ORDER.map(kind=>{
    const list=items.filter(x=>kindOf(x)===kind);
    if(!list.length)return '';
    return '<section class="fl-sec" data-fl-sec="'+kind+'">'
      +'<header class="fl-sec-head"><h5>'+KIND[kind].section+'</h5><span class="fl-sec-count"><b>'+list.length+'</b></span></header>'
      +'<div class="fl-list">'+list.map(rowHTML).join('')+'</div>'
      +'</section>';
  }).join('');
}

function render(items){
  const box=document.getElementById('accountFreeList');
  if(!box)return;
  injectStyle();
  const total=items.length;
  const kinds=ORDER.filter(k=>items.some(x=>kindOf(x)===k));
  if(filter!=='all'&&kinds.indexOf(filter)<0)filter='all';
  const tabs=kinds.length>1
    ?'<div class="fl-tabs" role="tablist">'
      +'<button type="button" class="fl-tab'+(filter==='all'?' active':'')+'" data-filter="all">الكل</button>'
      +kinds.map(k=>'<button type="button" class="fl-tab'+(filter===k?' active':'')+'" data-filter="'+k+'">'+KIND[k].label+'</button>').join('')
      +'</div>'
    :'';
  box.innerHTML='<div class="fl-bar">'
    +'<label class="fl-search">'+SEARCH_ICON+'<input id="flSearch" type="search" autocomplete="off" placeholder="ابحث في المحتوى المجاني" value="'+esc(q)+'"></label>'
    +'<span class="fl-total"><b>'+total+'</b> '+(total===1?'عنصر':'عناصر')+'</span>'
    +'</div>'
    +tabs
    +'<div class="fl-secs">'+sectionsHTML(items)+'</div>'
    +'<div class="fl-empty" id="flEmpty">لا يوجد محتوى مجاني منشور حاليًا. سيظهر هنا فور إضافته.</div>'
    +'<div class="fl-empty" id="flNoResults">لا توجد نتائج مطابقة. جرّب كلمة أخرى أو غيّر التصنيف.</div>';
  bind(box);
  applyFilters(box);
}

function bind(box){
  const input=box.querySelector('#flSearch');
  if(input)input.addEventListener('input',()=>{q=input.value;applyFilters(box)});
  box.querySelectorAll('[data-filter]').forEach(btn=>{
    btn.addEventListener('click',()=>{
      filter=btn.getAttribute('data-filter')||'all';
      box.querySelectorAll('[data-filter]').forEach(b=>b.classList.toggle('active',b===btn));
      applyFilters(box);
    });
  });
  box.querySelectorAll('[data-play]').forEach(btn=>{
    btn.addEventListener('click',()=>togglePlayer(btn));
  });
}

function togglePlayer(btn){
  const row=btn.closest('[data-fl-row]');
  if(!row)return;
  const current=row.querySelector('.fl-player');
  if(current){current.remove();btn.setAttribute('aria-expanded','false');return}
  const url=btn.getAttribute('data-play')||'';
  const open=btn.getAttribute('data-open')||'';
  const p=url&&M.player?M.player(url):null;
  if(!p)return;
  let html='';
  if(p.type==='youtube'||p.type==='vimeo'){
    html='<div class="fl-embed"><iframe src="'+esc(p.url)+'" loading="lazy" allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>';
  }else if(p.type==='audio'){
    html='<audio controls preload="metadata" src="'+esc(p.url)+'"></audio>';
  }else if(p.type==='video'){
    html='<video controls playsinline preload="metadata" src="'+esc(p.url)+'"></video>';
  }
  if(!html)return;
  if(open&&p.type!=='audio'){
    html+='<a class="fl-open" href="'+esc(open)+'" target="_blank" rel="noopener noreferrer">فتح الرابط في نافذة جديدة</a>';
  }
  const wrap=document.createElement('div');
  wrap.className='fl-player';
  wrap.innerHTML=html;
  row.appendChild(wrap);
  btn.setAttribute('aria-expanded','true');
}

function applyFilters(box){
  const term=(q||'').trim().toLowerCase();
  let visible=0,total=0;
  box.querySelectorAll('[data-fl-row]').forEach(row=>{
    total++;
    const okKind=filter==='all'||row.getAttribute('data-kind')===filter;
    const okText=!term||(row.getAttribute('data-search')||'').toLowerCase().indexOf(term)>-1;
    const show=okKind&&okText;
    row.hidden=!show;
    if(show)visible++;
  });
  box.querySelectorAll('[data-fl-sec]').forEach(sec=>{
    const count=sec.querySelectorAll('[data-fl-row]:not([hidden])').length;
    sec.hidden=count===0;
    const badge=sec.querySelector('.fl-sec-count b');
    if(badge)badge.textContent=String(count);
  });
  const empty=box.querySelector('#flEmpty');
  const noRes=box.querySelector('#flNoResults');
  if(empty)empty.hidden=total>0;
  if(noRes)noRes.hidden=!(total>0&&visible===0);
}

async function load(){
  const box=document.getElementById('accountFreeList');
  if(!box)return;
  const r=await sb.from('site_free_items').select('id,kind,title,description,link_url,image_url,sort_order').eq('published',true).order('sort_order');
  const items=(!r.error&&r.data)?r.data:[];
  render(items);
}

load();
if(sb.auth&&sb.auth.onAuthStateChange)sb.auth.onAuthStateChange(function(){load()});
document.addEventListener('click',function(e){
  const t=e.target;
  if(t&&t.closest&&t.closest('[data-account-tab="free"]'))setTimeout(load,80);
});
})();
