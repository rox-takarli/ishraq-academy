(function(){
const C=window.ISHRAQ_CONFIG||{};
const box=document.getElementById('community-extra');
if(!box||!window.supabase||!window.ishraqClient)return;
const sb=window.ishraqClient();
function esc(v){return String(v??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]))}
const PL={whatsapp:['واتساب','💬'],instagram:['إنستغرام','📸'],facebook:['فيسبوك','👍'],telegram:['تيليغرام','✈️'],youtube:['يوتيوب','▶️'],tiktok:['تيك توك','🎵'],email:['البريد الإلكتروني','✉️'],other:['رابط','🔗']};
function fixUrl(p,u){
 u=String(u||'').trim();if(!u)return'';
 if(/^https?:\/\//i.test(u)||/^mailto:/i.test(u))return u;
 if(p==='email'||/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(u))return'mailto:'+u;
 if(/^\+?[\d\s]{8,}$/.test(u)){let d=u.replace(/\D/g,'');if(d[0]==='0')d='213'+d.slice(1);return'https://wa.me/'+d}
 return'';
}
const st=document.createElement('style');
st.textContent='.cm-links{display:flex;flex-wrap:wrap;gap:10px;justify-content:center;margin:0 auto 28px}.cm-links a{display:inline-flex;align-items:center;gap:8px;background:#8b2d57;color:#fff;text-decoration:none;font-weight:700;border-radius:999px;padding:10px 22px}.cm-form{max-width:560px;margin:0 auto 30px;background:#fff;border:1px solid #ead7df;border-radius:22px;padding:22px;text-align:right;position:relative}.cm-form h3{margin:0 0 10px;color:#8b2d57}.cm-form input,.cm-form select,.cm-form textarea{width:100%;font:inherit;padding:11px;border:1px solid #d9cbd2;border-radius:12px;margin-bottom:10px;background:#fff}.cm-form textarea{min-height:110px;resize:vertical}.cm-form button{border:0;cursor:pointer;font:inherit;font-weight:700;background:#8b2d57;color:#fff;border-radius:999px;padding:10px 28px}.cm-form small{display:block;margin-top:10px;opacity:.75}.cm-msg{margin-top:10px;font-weight:700}.cm-wall{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:14px;max-width:900px;margin:0 auto;text-align:right}.cm-wall article{background:#fff;border:1px solid #ead7df;border-radius:18px;padding:16px}.cm-wall b{color:#8b2d57}.cm-wall p{margin:6px 0 0;white-space:pre-wrap}';
document.head.appendChild(st);
async function load(){
 const lr=await sb.from('site_community_links').select('id,platform,label,url,sort_order').eq('published',true).order('sort_order');
 if(lr.error)return; // الجداول غير مفعّلة بعد: يبقى زر «قريبًا»
 const soon=document.getElementById('community-soon');if(soon)soon.style.display='none';
 let html='';
 const links=(lr.data||[]).map(x=>({x,u:fixUrl(x.platform,x.url)})).filter(o=>o.u);
 if(links.length)html+='<div class="cm-links">'+links.map(o=>{const p=PL[o.x.platform]||PL.other;return `<a href="${esc(o.u)}" target="_blank" rel="noopener noreferrer"><span>${p[1]}</span>${esc(o.x.label||p[0])}</a>`}).join('')+'</div>';
 html+='<form class="cm-form" id="cmForm" novalidate><h3>أرسلي سؤالًا أو مشاركة</h3><input name="website" tabindex="-1" autocomplete="off" aria-hidden="true" style="position:absolute;left:-9999px;width:1px"><select name="kind"><option value="question">سؤال</option><option value="share">مشاركة</option></select><input name="name" maxlength="80" placeholder="الاسم" required><input name="email" type="email" maxlength="120" placeholder="البريد الإلكتروني (اختياري، للرد عليك)"><textarea name="message" maxlength="2000" placeholder="رسالتك…" required></textarea><button type="submit">إرسال</button><div class="cm-msg" id="cmMsg"></div><small>بإرسال الرسالة تُحفظ بياناتك للرد عليك، ولا يظهر نصّ رسالتك للزوار إلا بموافقتنا. <a href="legal.html#privacy">الخصوصية</a></small></form>';
 const fr=await sb.from('site_community_featured').select('id,kind,name,message,created_at').order('created_at',{ascending:false}).limit(12);
 if(!fr.error&&fr.data&&fr.data.length)html+='<div class="cm-wall">'+fr.data.map(m=>`<article><b>${esc(m.name)}</b> <small>· ${m.kind==='share'?'مشاركة':'سؤال'}</small><p>${esc(m.message)}</p></article>`).join('')+'</div>';
 box.innerHTML=html;
 const f=document.getElementById('cmForm'),out=document.getElementById('cmMsg');
 f.addEventListener('submit',async e=>{
  e.preventDefault();
  const fd=new FormData(f),name=String(fd.get('name')||'').trim(),message=String(fd.get('message')||'').trim(),email=String(fd.get('email')||'').trim();
  const say=(t,ok)=>{out.textContent=t;out.style.color=ok?'#24734a':'#b22b45'};
  if(!name)return say('اكتبي اسمك',false);
  if(message.length<3)return say('اكتبي رسالتك',false);
  if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return say('البريد الإلكتروني غير صحيح',false);
  if(fd.get('website'))return say('تم الإرسال، شكرًا لك ✓',true);
  try{const t=+localStorage.getItem('ishraq_cm_ts')||0;if(Date.now()-t<60000)return say('انتظري دقيقة قبل إرسال رسالة أخرى',false)}catch(_){}
  const btn=f.querySelector('button');btn.disabled=true;
  const r=await sb.from('site_community_messages').insert({kind:fd.get('kind')==='share'?'share':'question',name:name,email:email,message:message});
  btn.disabled=false;
  if(r.error)return say('تعذّر الإرسال، حاولي لاحقًا',false);
  try{localStorage.setItem('ishraq_cm_ts',String(Date.now()))}catch(_){}
  f.reset();say('تم إرسال رسالتك، شكرًا لك ✓',true);
 });
}
load();
})();
