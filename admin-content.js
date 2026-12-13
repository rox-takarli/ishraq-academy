(function(){
const C=window.ISHRAQ_CONFIG||{};
if(!window.supabase||!window.ishraqClient)return;
const sb=window.ishraqClient();
const norm=s=>String(s||'').replace(/\s+/g,' ').trim();
async function apply(){
 try{
  const {data,error}=await sb.from('site_content').select('content_key,content_value');
  if(error||!data)return;
  const map={}; data.forEach(x=>map[x.content_key]=x.content_value);
  Object.keys(map).forEach(k=>{if(k.indexOf('setting_')===0&&map[k]!==''){C[k.slice(8)]=map[k]}});
  document.querySelectorAll('[data-admin-text]').forEach(el=>{
    const v=map[el.dataset.adminText];
    // لا نمسّ العنصر إن لم يتغيّر النص، حتى لا نفقد التنسيق (خط عريض/مائل داخل الفقرة)
    const own=Array.from(el.childNodes).filter(n=>n.nodeType===3).map(n=>n.textContent).join('');
    // المصدر الأصلي بالعربية (حتى لو كان المعروض مترجماً حالياً)
    const src=(typeof window.ishraqOriginalText==='function')?window.ishraqOriginalText(el):el.textContent;
    if(v!==undefined && norm(src)!==norm(v) && norm(el.textContent)!==norm(v) && norm(own)!==norm(v)) el.textContent=v;
  });
  document.querySelectorAll('[data-admin-hide-empty]').forEach(sec=>{const has=Array.from(sec.querySelectorAll('[data-admin-text]')).some(e=>e.dataset.adminText!=='text_159'&&(map[e.dataset.adminText]||'').trim());sec.hidden=!has; /* adminHideEmpty */});
  document.querySelectorAll('[data-admin-image]').forEach(el=>{
    const v=map[el.dataset.adminImage]; if(v) el.src=v;
  });
  // العرضان التفاعليان (الرئيسية + دليل اللحظة): إن رُفعت صورة بديلة تحلّ محلّ العرض
  document.querySelectorAll('iframe[data-admin-frame]').forEach(fr=>{
    const v=map[fr.dataset.adminFrame]; if(!v)return;
    const img=document.createElement('img');
    img.src=v; img.alt=fr.getAttribute('title')||''; img.setAttribute('data-admin-image',fr.dataset.adminFrame);
    img.style.cssText='display:block;width:100%;height:100%;object-fit:contain;border-radius:inherit';
    fr.replaceWith(img);
  });
 }catch(e){console.warn('content loader',e);}
}
apply();
window.addEventListener('focus',apply);
})();
