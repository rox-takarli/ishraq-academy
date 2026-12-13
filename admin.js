(function(){
const C=window.ISHRAQ_CONFIG||{};
const sb=window.ishraqClient?window.ishraqClient():window.supabase.createClient();
let user=null, freeItems=[], texts=[], images=[], courses=[], lessons=[], secmap={};
const $=id=>document.getElementById(id), msg=$('loginMsg');
const IMG_LABELS={image_000:'صورة صاحبة المشروع',image_001:'نيك فوجيتش - العائلة',image_002:'نيك فوجيتش - الخطابة',image_003:'غلاف كتاب نيك 1',image_004:'غلاف كتاب نيك 2',image_005:'دورة 1',image_006:'دورة 2',image_007:'آمنة - السباحة',image_008:'دورة 3',image_009:'دورة 4',image_010:'صورة قسم «عن الأكاديمية»',image_011:'صورة الواجهة الرئيسية (بدل العرض التفاعلي)',image_012:'صورة «دليل اللحظة المتكامل» (بدل العرض التفاعلي)',image_013:'صورتك الدائرية في بطاقة الترحيب (قبل فتح الكتاب)'};
function esc(v){return String(v??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]))}
function normUrl(v){
 v=String(v==null?'':v).trim();
 if(!v)return '';
 if(/^(mailto:|tel:)/i.test(v))return v;
 if(/^\/(?!\/)/.test(v))return v;
 if(/^\/\//.test(v))return 'https:'+v;
 if(/^https?:\/\//i.test(v))return v;
 if(/^[\w.-]+\.[a-z]{2,}(?::\d+)?(?:[\/?#].*)?$/i.test(v))return 'https://'+v;
 return v;
}
function toast(t,ok=true){let b=$('toast');if(!b){b=document.createElement('div');b.id='toast';b.style.cssText='position:fixed;bottom:20px;left:50%;transform:translateX(-50%);padding:12px 22px;border-radius:12px;color:#fff;z-index:99;font-weight:700;box-shadow:0 8px 25px #0003';document.body.appendChild(b)}b.textContent=t;b.style.background=ok?'#24734a':'#b22b45';b.style.display='block';clearTimeout(b._t);b._t=setTimeout(()=>b.style.display='none',2800)}
async function isAdmin(){
 const r=await sb.from('site_admins').select('user_id').eq('user_id',user.id).maybeSingle();
 return !!r.data;
}
async function enter(u){
 user=u;
 if(!(await isAdmin())){await sb.auth.signOut();msg.textContent='هذا الحساب غير مصرّح له بلوحة الإدارة. سجّلي الدخول بحساب الإدارة (أول حساب في الموقع يصبح مديرًا).';msg.className='err';return false}
 $('login').classList.add('hidden');$('app').classList.remove('hidden');$('logout').classList.remove('hidden');load();return true;
}
async function load(){
 try{const m=await fetch('admin-map.json?v='+Date.now());secmap=(await m.json()).sections||{}}catch(e){secmap={}}
 const a=await sb.from('site_content').select('*').order('content_key');
 if(a.error){toast(a.error.message,false);return}
 if(!a.data.length){$('texts').innerHTML='<div class="notice">لا توجد نصوص بعد. تأكدي من أن الخادم يعمل وأن ملف data/db.json موجود.</div>'}
 texts=a.data.filter(x=>x.content_key.startsWith('text_'));
 images=a.data.filter(x=>x.content_key.startsWith('image_'));
if(texts.length){try{renderTexts()}catch(e){console.warn('texts',e)}}
 try{renderImages()}catch(e){console.warn('images',e)}
 try{await loadCourses()}catch(e){console.warn('courses',e)}
 try{await loadFree()}catch(e){console.warn('free',e)}
 try{await loadBuyers()}catch(e){console.warn('buyers',e)}
}
function renderTexts(){
 const groups={};texts.forEach(x=>{const g=secmap[x.content_key]||'أقسام أخرى';(groups[g]=groups[g]||[]).push(x)});
 const order=['القائمة العلوية','الواجهة الرئيسية','الروابط السريعة','صاحبة المشروع','عن الأكاديمية','دليل اللحظة (الكتاب)','المحتوى المجاني','البرامج والدورات','التفاعل مع الجمهور','أسفل الصفحة','نافذة الدخول والحساب','أقسام أخرى'];
 const names=order.filter(n=>groups[n]).concat(Object.keys(groups).filter(n=>!order.includes(n)));
 $('texts').innerHTML='<h2>تعديل نصوص الموقع</h2><p class="muted">عدّلي النص ثم اضغطي «حفظ» بجانبه. استخدمي خانة البحث للوصول السريع إلى أي نص.</p><input id="q" placeholder="ابحثي في النصوص..." style="margin:4px 0 14px">'+
 names.map(n=>`<details class="grp" ${names.length<2?'open':''}><summary>${esc(n)} <span class="muted">(${groups[n].length})</span></summary>`+groups[n].map(x=>`<div class="row" data-row="${esc(x.content_key)}"><div><textarea data-k="${esc(x.content_key)}" style="min-height:${Math.min(260,60+(x.content_value||'').length/3)}px">${esc(x.content_value||'')}</textarea><button data-save="${esc(x.content_key)}">حفظ</button></div><div class="muted">${(x.content_value||'').length} حرف</div></div>`).join('')+'</details>').join('');
 document.querySelectorAll('[data-save]').forEach(b=>b.onclick=()=>saveText(b.dataset.save,b));
 $('q').oninput=e=>{const v=e.target.value.trim();document.querySelectorAll('[data-row]').forEach(r=>{r.classList.toggle('hidden',!!v&&!r.querySelector('textarea').value.includes(v))});document.querySelectorAll('details.grp').forEach(d=>{if(v)d.open=true})};
}
function renderImages(){
 const FR=['image_011','image_012'];
 $('images').innerHTML='<h2>إدارة الصور</h2><p class="muted">اختاري صورة جديدة وسيتم رفعها وتحديث الموقع.</p>'+
 images.map(x=>{const fr=FR.includes(x.content_key),has=!!(x.content_value||'').trim();
  const note=fr?`<p class="muted">${has?'تظهر الآن هذه الصورة في الموقع.':'يظهر الآن العرض التفاعلي الأصلي. ارفعي صورة لتحلّ محلّه.'}</p>`:'';
  const thumb=has?`<img class="thumb" src="${esc(x.content_value)}" alt="">`:`<div class="thumb muted" style="display:grid;place-items:center;text-align:center">العرض التفاعلي الأصلي</div>`;
  return `<div class="row"><div><b>${esc(IMG_LABELS[x.content_key]||x.content_key)}</b> <span class="muted">(${esc(x.content_key)})</span>${note}<input type="file" accept="image/*" data-file="${esc(x.content_key)}"><div class="actions"><button data-img="${esc(x.content_key)}">رفع وتحديث الصورة</button>${fr&&has?`<button class="secondary" data-reset="${esc(x.content_key)}">إرجاع العرض التفاعلي الأصلي</button>`:''}</div></div>${thumb}</div>`}).join('');
 document.querySelectorAll('[data-img]').forEach(b=>b.onclick=()=>uploadImage(b.dataset.img,b));
 document.querySelectorAll('[data-reset]').forEach(b=>b.onclick=()=>resetFrame(b.dataset.reset,b));
}
async function resetFrame(k,btn){
 if(!confirm('إرجاع العرض التفاعلي الأصلي بدل الصورة؟'))return;
 await busy(btn,async()=>{const r=await sb.from('site_content').upsert({content_key:k,content_value:'',updated_at:new Date().toISOString()});r.error?toast(r.error.message,false):(toast('تم الإرجاع ✓'),load())});
}
function productLabel(p){
  if(p==='book') return 'كتاب العقل المتزن (النسخة الرقمية)';
  const m=String(p||'').match(/^course-(\d+)$/);
  const c=m?courses.find(x=>String(x.id)===m[1]):null;
  return c ? ('دورة: ' + c.title) : p;
}
function buyerMsg(p){
  if(p==='book') return 'السلام عليكم.\nتم تفعيل كتاب العقل المتزن (النسخة الرقمية) على حسابك ✓\nادخلي إلى الموقع بنفس البريد ثم افتحي حسابي > مشترياتي > دخول الكتاب.\nبالتوفيق 🌿';
  const name = productLabel(p).replace('دورة: ','');
  return 'السلام عليكم.\nتم تفعيل دورة «'+name+'» على حسابك ✓\nادخلي إلى الموقع بنفس البريد ثم افتحي حسابي > برامجي ودوراتي لمشاهدة الدروس.\nبالتوفيق 🌿';
}
async function activateBuyer(btn){
 const em=$('buyerEmail').value.trim(),prod=$('buyerProd').value;const m=$('buyerMsg');
 if(!em){m.textContent='اكتبي بريد المشتري أولًا.';m.className='err';return}
 await busy(btn,async()=>{
  const r=await sb.rpc('admin_grant',{p_email:em,p_product:prod});
  if(r.error){m.textContent=r.error.message;m.className='err';return}
  if(r.data==='not_found'){m.textContent='لا يوجد حساب بهذا البريد. يجب أن يسجّل المشتري في الموقع أولًا.';m.className='err';return}
  if(r.data==='bad_product'){m.textContent='المنتج غير موجود. أعيدي تحميل اللوحة.';m.className='err';return}
  m.textContent=r.data==='already'?'هذا الشراء مفعّل مسبقًا.':'تم التفعيل ✓';m.className='ok';
  const msg=m.textContent,cls=m.className;
  await loadBuyers();
  $('buyerMsg').textContent=msg;$('buyerMsg').className=cls;$('buyerProd').value=prod;
  $('buyerText').value=buyerMsg(prod);$('buyerNote').classList.remove('hidden');
  const _bc=$('buyerCopy'); if(_bc) _bc.onclick=()=>{navigator.clipboard&&navigator.clipboard.writeText(buyerMsg(prod)).then(()=>toast('تم النسخ ✓'))};
 });
}
async function approveReq(btn){
 const em=btn.dataset.em,prod=btn.dataset.prod,id=+btn.dataset.reqOk;
 await busy(btn,async()=>{
  const r=await sb.rpc('admin_grant',{p_email:em,p_product:prod});
  if(r.error){toast(r.error.message,false);return}
  if(r.data==='not_found'||r.data==='bad_product'){toast('تعذّر التفعيل: '+r.data,false);return}
  await sb.rpc('admin_close_request',{p_id:id,p_status:'done'});
  await loadBuyers();
  $('buyerProd').value=prod;$('buyerEmail').value=em;
  $('buyerMsg').textContent='تم التفعيل ✓ — '+em;$('buyerMsg').className='ok';
  $('buyerText').value=buyerMsg(prod);$('buyerNote').classList.remove('hidden');
  const _bc2=$('buyerCopy'); if(_bc2) _bc2.onclick=()=>{navigator.clipboard&&navigator.clipboard.writeText(buyerMsg(prod)).then(()=>toast('تم النسخ ✓'))};
 });
}
async function revokeBuyer(email,prod){
 if(!confirm('إلغاء التفعيل؟\n'+email+'\n'+productLabel(prod)))return;
 const r=await sb.rpc('admin_revoke',{p_email:email,p_product:prod});
 r.error?toast(r.error.message,false):(toast('تم الإلغاء'),loadBuyers());
}
function fmtWhen(s){
 try{const d=new Date(s);if(isNaN(d.getTime()))return '';return d.toLocaleString('ar')}catch(e){return String(s||'')}
}
async function loadBuyers(){
 const [rq,by]=await Promise.all([sb.rpc('admin_list_requests'),sb.rpc('admin_list_buyers')]);
 const requests=Array.isArray(rq.data)?rq.data:[];
 const buyers=Array.isArray(by.data)?by.data:[];
 const warn=(rq.error||by.error)?`<p class="err">${esc((rq.error||by.error).message||'تعذّر تحميل المشتريات.')}</p>`:'';
 const products=['book'].concat(courses.map(c=>'course-'+c.id));
 const prodOpts=products.map(p=>`<option value="${esc(p)}">${esc(productLabel(p))}</option>`).join('');
 const reqRows=requests.length?requests.map(r=>`<div class="row">
   <div><b>${esc(r.name||'بدون اسم')}</b> <span class="muted">${esc(r.email||'')}</span>
     <p class="muted">${esc(productLabel(r.product))} · ${esc(fmtWhen(r.created_at))}</p></div>
   <div class="actions"><button data-em="${esc(r.email)}" data-prod="${esc(r.product)}" data-req-ok="${esc(r.id)}">تفعيل الآن</button></div>
 </div>`).join(''):'<p class="muted">لا توجد طلبات معلّقة حاليًا.</p>';
 const buyerRows=buyers.length?buyers.map(b=>`<div class="row">
   <div><b>${esc(b.name||'بدون اسم')}</b> <span class="muted">${esc(b.email||'')}</span>
     <p class="muted">${esc(productLabel(b.product))} · ${esc(fmtWhen(b.created_at))}</p></div>
   <div class="actions"><button class="secondary" data-revoke-em="${esc(b.email)}" data-revoke-prod="${esc(b.product)}">إلغاء التفعيل</button></div>
 </div>`).join(''):'<p class="muted">لا توجد مشتريات مفعّلة بعد.</p>';
 $('buyers').innerHTML=`<h2>المشتريات والتفعيل</h2>
  <p class="muted">بعد تأكيد وصول الدفع: اختاري المنتج، اكتبي بريد المشتري (نفس البريد الذي سجّل به في الموقع)، ثم اضغطي تفعيل. يمكنك أيضًا تفعيل الطلبات المعلّقة مباشرة من القائمة.</p>
  ${warn}
  <div class="card"><h3 style="margin-top:0">تفعيل يدوي</h3>
    <label>المنتج</label><select id="buyerProd">${prodOpts}</select>
    <label>بريد المشتري</label><input id="buyerEmail" type="email" placeholder="نفس البريد المستخدم في الموقع">
    <div class="actions"><button id="buyerActivate">تفعيل الشراء</button></div>
    <p id="buyerMsg" aria-live="polite"></p>
    <div id="buyerNote" class="hidden">
      <label>رسالة جاهزة للإرسال</label>
      <textarea id="buyerText" readonly style="min-height:120px"></textarea>
      <div class="actions"><button class="secondary" id="buyerCopy">نسخ الرسالة</button></div>
    </div>
  </div>
  <div class="card"><h3 style="margin-top:0">طلبات الشراء المعلّقة (${requests.length})</h3>${reqRows}</div>
  <div class="card"><h3 style="margin-top:0">المشتريات المفعّلة (${buyers.length})</h3>${buyerRows}</div>`;
 const act=$('buyerActivate'); if(act) act.onclick=()=>activateBuyer(act);
 document.querySelectorAll('[data-req-ok]').forEach(b=>b.onclick=()=>approveReq(b));
 document.querySelectorAll('[data-revoke-em]').forEach(b=>b.onclick=()=>revokeBuyer(b.dataset.revokeEm,b.dataset.revokeProd));
}
async function busy(btn,fn){const t=btn.textContent;btn.disabled=true;btn.textContent='جارٍ…';try{await fn()}finally{btn.disabled=false;btn.textContent=t}}
async function saveText(k,btn){
 await busy(btn,async()=>{
  const el=document.querySelector(`[data-k="${k}"]`);
  const r=await sb.from('site_content').upsert({content_key:k,content_value:el.value,updated_at:new Date().toISOString()});
  r.error?toast(r.error.message,false):toast('تم الحفظ ✓');
 });
}
async function upload(f,prefix){
 const path='site/'+prefix+'-'+Date.now()+'-'+f.name.replace(/[^a-zA-Z0-9._-]/g,'_');
 const r=await sb.storage.from('site-media').upload(path,f,{upsert:false});
 if(r.error)throw r.error;
 return sb.storage.from('site-media').getPublicUrl(path).data.publicUrl;
}
async function uploadImage(k,btn){
 const input=document.querySelector(`[data-file="${k}"]`);if(!input.files[0])return toast('اختاري صورة أولًا',false);
 await busy(btn,async()=>{
  try{
   const pub=await upload(input.files[0],k);
   const r=await sb.from('site_content').upsert({content_key:k,content_value:pub,updated_at:new Date().toISOString()});
   if(r.error)throw r.error;
   toast('تم تحديث الصورة ✓');await load();
  }catch(e){toast(e.message,false)}
 });
}
let selectedCourseId = null;

async function loadCourses(){
 const r=await sb.from('site_courses').select('*').order('sort_order');
 courses=r.data||[];
 const lr=await sb.from('course_lessons').select('*').order('sort_order');
 lessons=lr.data||[];
 if (selectedCourseId && !courses.some(c=>String(c.id)===String(selectedCourseId))) selectedCourseId = null;
 const warn=(r.error||lr.error)?`<p class="err">${esc((r.error||lr.error).message)} — تأكدي من تسجيل الدخول بحساب الإدارة.</p>`:'';
 const kinds=[['video','فيديو'],['audio','صوت'],['text','نص مكتوب']];
 const lessonCard=l=>`<div class="card" style="padding:12px;margin:8px 0"><input data-l="${l.id}" data-f="title" value="${esc(l.title||'')}" placeholder="عنوان الدرس"><select data-l="${l.id}" data-f="kind" style="width:100%;padding:10px;border-radius:10px;border:1px solid #d9cbd2;margin-bottom:8px">${kinds.map(k=>`<option value="${k[0]}" ${l.kind===k[0]?'selected':''}>${k[1]}</option>`).join('')}</select><textarea data-l="${l.id}" data-f="content" placeholder="رابط الفيديو (YouTube أو Vimeo) أو رابط الصوت — أو نص الدرس إن كان مكتوبًا">${esc(l.content||'')}</textarea><p class="muted">${l.media_path?'ملف مرفوع: '+esc(l.media_path.split('/').pop()):'لا يوجد ملف مرفوع'}</p><input type="file" accept="video/*,audio/*" data-lfile="${l.id}"><div class="actions"><button data-lesson-save="${l.id}">حفظ الدرس</button><button class="secondary" data-lup="${l.id}">▲</button><button class="secondary" data-ldown="${l.id}">▼</button><button class="secondary" data-lesson-del="${l.id}">حذف</button></div></div>`;

 const selected = courses.find(c=>String(c.id)===String(selectedCourseId)) || null;
 const selectedLessons = selected ? lessons.filter(l=>String(l.course_id)===String(selected.id)) : [];

 const sidebarList = courses.map((c,i)=>{
   const active = selected && String(selected.id)===String(c.id);
   return `<button type="button" class="secondary" data-course-open="${c.id}" style="width:100%;text-align:right;justify-content:flex-start;display:flex;flex-direction:column;gap:4px;padding:12px 12px;border-radius:12px;${active?'background:#7d2649;color:#fff;border-color:#7d2649;':''}">
     <span style="font-weight:700">${esc(c.title||'دورة بدون اسم')}</span>
     <span style="font-size:12px;opacity:.85">${c.price ? ('مدفوعة — '+esc(c.price)) : 'بدون سعر'} · ${lessons.filter(l=>String(l.course_id)===String(c.id)).length} درس</span>
   </button>`;
 }).join('');

 const mainPane = selected ? (()=>{
   const i = courses.findIndex(c=>String(c.id)===String(selected.id));
   return `<div class="card" style="margin:0">
     <div style="display:flex;justify-content:space-between;gap:12px;align-items:flex-start;flex-wrap:wrap">
       <div>
         <div style="font-weight:800;color:#7d2649;font-size:20px">${esc(selected.title||'دورة بدون اسم')}</div>
         <div class="muted">${selected.price ? ('مدفوعة — '+esc(selected.price)) : 'بدون سعر'} · ${selectedLessons.length} درس</div>
       </div>
       <div class="actions" style="margin:0">
         <button class="secondary" data-course-back>رجوع للقائمة</button>
         <button class="secondary" data-course-del="${selected.id}">حذف الدورة</button>
       </div>
     </div>

     <div style="margin-top:10px">
       <label>اسم الدورة</label><input data-c="${selected.id}" data-f="title" value="${esc(selected.title||'')}" placeholder="اسم الدورة">
       <label>وصف الدورة</label><textarea data-c="${selected.id}" data-f="description" placeholder="وصف الدورة">${esc(selected.description||'')}</textarea>
       <label>السعر (اختياري)</label><input data-c="${selected.id}" data-f="price" value="${esc(selected.price||'')}" placeholder="مثال: 5000 دج (اتركيه فارغًا إن لم تكن للبيع)">
       <label>رابط صورة (اختياري)</label><input data-c="${selected.id}" data-f="image_url" value="${esc(selected.image_url||'')}" placeholder="رابط صورة">
       ${selected.image_url?`<img class="thumb" src="${esc(selected.image_url)}" alt=""><br>`:''}
       <input type="file" accept="image/*" data-cfile="${selected.id}">
       <div class="actions">
         <button data-course-save="${selected.id}">حفظ التعديلات</button>
         <button class="secondary" data-up="${selected.id}" ${i<=0?'disabled':''}>▲ للأعلى</button>
         <button class="secondary" data-down="${selected.id}" ${i>=courses.length-1?'disabled':''}>▼ للأسفل</button>
       </div>
     </div>

     <details class="grp" open style="margin-top:12px"><summary>دروس الدورة <span class="muted">(${selectedLessons.length})</span></summary>
       ${selectedLessons.length?selectedLessons.map(lessonCard).join(''):'<p class="muted" style="padding:0 16px 12px">لا توجد دروس بعد.</p>'}
       <div class="card" style="padding:12px;margin:8px 16px 16px;background:#fffafc">
         <b>إضافة درس جديد</b>
         <input id="nlT${selected.id}" placeholder="عنوان الدرس">
         <select id="nlK${selected.id}" style="width:100%;padding:10px;border-radius:10px;border:1px solid #d9cbd2;margin-bottom:8px">${kinds.map(k=>`<option value="${k[0]}">${k[1]}</option>`).join('')}</select>
         <textarea id="nlC${selected.id}" placeholder="رابط الفيديو (YouTube أو Vimeo) أو رابط الصوت — أو نص الدرس"></textarea>
         <input type="file" accept="video/*,audio/*" id="nlF${selected.id}">
         <p class="muted">للفيديوهات الكبيرة: الأفضل رفعها على YouTube (غير مدرج) أو Vimeo ووضع الرابط هنا.</p>
         <button data-lesson-add="${selected.id}">إضافة الدرس</button>
       </div>
     </details>
   </div>`;
 })() : `<div class="card" style="margin:0;min-height:220px;display:flex;align-items:center;justify-content:center;text-align:center">
   <div>
     <div style="font-weight:800;color:#7d2649;font-size:20px;margin-bottom:6px">اختاري دورة من القائمة</div>
     <div class="muted">اضغطي على "الدورات المسجلة" ثم اختاري اسم الدورة لعرضها هنا وتعديلها أو حذفها.</div>
   </div>
 </div>`;

 $('courses').innerHTML = `<h2>البرامج والدورات</h2>
 <p class="muted">اضغطي على زر "الدورات المسجلة" في الجانب لعرض أسماء الدورات، ثم اختاري دورة لتظهر وحدها للتعديل أو الحذف.</p>
 ${warn}
 <div id="coursesWorkspace" style="display:grid;grid-template-columns:320px 1fr;gap:14px;align-items:start">
   <div id="coursesSidebar" class="card" style="margin:0;padding:14px;position:sticky;top:10px">
     <button id="coursesShowList" type="button" style="width:100%;text-align:right;background:#7d2649;color:#fff;border:0;padding:14px 14px;border-radius:12px;cursor:pointer;font-weight:800;font-size:16px;margin-bottom:10px">📚 الدورات المسجلة (${courses.length})</button>
     <div class="muted" style="margin-bottom:10px">اضغطي على اسم الدورة لفتحها</div>
     <input id="courseQ" placeholder="ابحثي عن دورة..." style="margin:0 0 10px">
     <div id="coursesListBtns" style="display:flex;flex-direction:column;gap:8px;max-height:62vh;overflow:auto;padding-inline-end:4px">
       ${sidebarList || '<p class="muted" style="margin:0">لا توجد دورات مسجلة بعد.</p>'}
     </div>
     ${selected ? '' : '<button id="coursesShowNew" type="button" class="secondary" style="width:100%;margin-top:12px">+ إنشاء دورة جديدة</button>'}
   </div>
   <div id="coursesMain">
     ${mainPane}
     ${selected ? '' : `<details class="grp" id="newCoursePanel" style="margin-top:14px">
       <summary>إنشاء دورة جديدة</summary>
       <div style="padding:12px 14px">
         <label>اسم الدورة</label><input id="newTitle" placeholder="اسم الدورة">
         <label>وصف مختصر</label><textarea id="newDesc" placeholder="وصف مختصر"></textarea>
         <label>السعر (اختياري)</label><input id="newPrice" placeholder="مثال: 5000 دج">
         <label>صورة الدورة (اختياري)</label><input type="file" accept="image/*" id="newFile">
         <div class="actions"><button id="addCourse">إضافة الدورة</button></div>
       </div>
     </details>`}
   </div>
 </div>`;

 // handlers
 $('coursesShowList').onclick = ()=>{ selectedCourseId=null; loadCourses().then(()=>{ const p=$('newCoursePanel'); if(p) p.open=false; const sbx=$('coursesSidebar'); if(sbx) sbx.scrollIntoView({behavior:'smooth',block:'start'}); }); };
 const newBtn = $('coursesShowNew'); if(newBtn) newBtn.onclick = ()=>{ selectedCourseId=null; loadCourses().then(()=>{ const p=$('newCoursePanel'); if(p){ p.open=true; p.scrollIntoView({behavior:'smooth',block:'start'}); const t=$('newTitle'); if(t) t.focus(); } }); };
 document.querySelectorAll('[data-course-open]').forEach(b=>b.onclick=()=>{ selectedCourseId = b.dataset.courseOpen; loadCourses().then(()=>{ const m=$('coursesMain'); if(m) m.scrollIntoView({behavior:'smooth',block:'start'}); }); });
 document.querySelectorAll('[data-course-back]').forEach(b=>b.onclick=()=>{ selectedCourseId=null; loadCourses().then(()=>{ const s=$('coursesSidebar'); if(s) s.scrollIntoView({behavior:'smooth',block:'start'}); }); });
 document.querySelectorAll('[data-course-save]').forEach(b=>b.onclick=()=>saveCourse(b.dataset.courseSave,b));
 document.querySelectorAll('[data-course-del]').forEach(b=>b.onclick=()=>delCourse(b.dataset.courseDel));
 document.querySelectorAll('[data-up]').forEach(b=>b.onclick=()=>move(b.dataset.up,-1));
 document.querySelectorAll('[data-down]').forEach(b=>b.onclick=()=>move(b.dataset.down,1));
 document.querySelectorAll('[data-lesson-save]').forEach(b=>b.onclick=()=>saveLesson(b.dataset.lessonSave,b));
 document.querySelectorAll('[data-lesson-del]').forEach(b=>b.onclick=()=>delLesson(b.dataset.lessonDel));
 document.querySelectorAll('[data-lup]').forEach(b=>b.onclick=()=>moveLesson(b.dataset.lup,-1));
 document.querySelectorAll('[data-ldown]').forEach(b=>b.onclick=()=>moveLesson(b.dataset.ldown,1));
 document.querySelectorAll('[data-lesson-add]').forEach(b=>b.onclick=()=>addLesson(b.dataset.lessonAdd,b));
 const _addCourse=$('addCourse'); if(_addCourse) _addCourse.onclick=e=>addCourse(e.target);
 const cq=$('courseQ');
 if(cq){
  cq.oninput=()=>{
    const v=cq.value.trim().toLowerCase();
    document.querySelectorAll('[data-course-open]').forEach(btn=>{
      const txt=(btn.textContent||'').toLowerCase();
      btn.style.display = (!v || txt.includes(v)) ? '' : 'none';
    });
  };
 }
 // responsive fallback
 const ws=$('coursesWorkspace');
 if(ws && window.matchMedia('(max-width: 900px)').matches){ ws.style.gridTemplateColumns='1fr'; }
}
let selectedFreeId = null;

async function loadFree(){
 const r=await sb.from('site_free_items').select('*').order('sort_order');
 freeItems=r.data||[];
 if (selectedFreeId && !freeItems.some(x=>String(x.id)===String(selectedFreeId))) selectedFreeId = null;
 const warn=r.error?`<p class="err">${esc(r.error.message)} — تأكدي من صلاحيات الإدارة.</p>`:'';
 const kinds=[['article','مقال'],['video','فيديو'],['audio','صوت'],['file','ملف / PDF'],['link','رابط']];
 const kindLabel=k=> (kinds.find(x=>x[0]===k)||['','نوع آخر'])[1];
 const selS='width:100%;padding:10px;border-radius:10px;border:1px solid #d9cbd2;margin-bottom:8px';
 const kindSel=(attr,v)=>`<select ${attr} style="${selS}">${kinds.map(k=>`<option value="${k[0]}" ${v===k[0]?'selected':''}>${k[1]}</option>`).join('')}</select>`;
 const pubSel=(attr,v)=>`<select ${attr} style="${selS}"><option value="true" ${v!==false?'selected':''}>ظاهر في الموقع</option><option value="false" ${v===false?'selected':''}>مخفي (مسودة)</option></select>`;

 const selected = freeItems.find(x=>String(x.id)===String(selectedFreeId)) || null;
 const sidebarList = freeItems.map((x,i)=>{
   const active = selected && String(selected.id)===String(x.id);
   return `<button type="button" class="secondary" data-free-open="${x.id}" style="width:100%;text-align:right;justify-content:flex-start;display:flex;flex-direction:column;gap:4px;padding:12px 12px;border-radius:12px;${active?'background:#7d2649;color:#fff;border-color:#7d2649;':''}">
     <span style="font-weight:700">${esc(x.title||'عنصر بدون عنوان')}</span>
     <span style="font-size:12px;opacity:.85">${esc(kindLabel(x.kind))} · ${x.published===false?'مخفي':'ظاهر'}</span>
   </button>`;
 }).join('');

 const mainPane = selected ? (()=>{
   const i = freeItems.findIndex(x=>String(x.id)===String(selected.id));
   return `<div class="card" style="margin:0">
     <div style="display:flex;justify-content:space-between;gap:12px;align-items:flex-start;flex-wrap:wrap">
       <div>
         <div style="font-weight:800;color:#7d2649;font-size:20px">${esc(selected.title||'عنصر بدون عنوان')}</div>
         <div class="muted">${esc(kindLabel(selected.kind))} · ${selected.published===false?'مخفي':'ظاهر في الموقع'}</div>
       </div>
       <div class="actions" style="margin:0">
         <button class="secondary" data-free-back>رجوع للقائمة</button>
         <button class="secondary" data-free-del="${selected.id}">حذف</button>
       </div>
     </div>
     <div style="margin-top:10px">
       <label>العنوان</label><input data-fi="${selected.id}" data-f="title" value="${esc(selected.title||'')}" placeholder="العنوان">
       <label>النوع</label>${kindSel(`data-fi="${selected.id}" data-f="kind"`,selected.kind)}
       <label>الوصف</label><textarea data-fi="${selected.id}" data-f="description" placeholder="وصف مختصر">${esc(selected.description||'')}</textarea>
       <label>الرابط (اختياري)</label><input data-fi="${selected.id}" data-f="link_url" value="${esc(selected.link_url||'')}" placeholder="الصقي رابط يوتيوب/فيميو مباشرة (يُشغَّل داخل الحساب) أو أي رابط — يُقبل بدون https أيضًا">
       <p class="muted">رفع ملف بدل الرابط (PDF، صوت…):</p><input type="file" data-ffile="${selected.id}">
       <label>رابط صورة (اختياري)</label><input data-fi="${selected.id}" data-f="image_url" value="${esc(selected.image_url||'')}" placeholder="رابط صورة">
       ${selected.image_url?`<img class="thumb" src="${esc(selected.image_url)}" alt=""><br>`:''}
       <input type="file" accept="image/*" data-fimg="${selected.id}">
       <label>الحالة</label>${pubSel(`data-fi="${selected.id}" data-f="published"`,selected.published)}
       <div class="actions">
         <button data-free-save="${selected.id}">حفظ التعديلات</button>
         <button class="secondary" data-free-up="${selected.id}" ${i<=0?'disabled':''}>▲ للأعلى</button>
         <button class="secondary" data-free-down="${selected.id}" ${i>=freeItems.length-1?'disabled':''}>▼ للأسفل</button>
       </div>
     </div>
   </div>`;
 })() : `<div class="card" style="margin:0;min-height:220px;display:flex;align-items:center;justify-content:center;text-align:center">
   <div>
     <div style="font-weight:800;color:#7d2649;font-size:20px;margin-bottom:6px">اختاري عنصرًا من القائمة</div>
     <div class="muted">اضغطي على عنصر من "المحتوى المجاني المسجل" لعرضه هنا وتعديله أو حذفه.</div>
   </div>
 </div>`;

 $('free').innerHTML=`<h2>المحتوى المجاني</h2>
 <p class="muted">اضغطي على زر "المحتوى المجاني المسجل" في الجانب لعرض العناصر، ثم اختاري عنصرًا ليظهر وحده للتعديل أو الحذف.</p>
 ${warn}
 <div id="freeWorkspace" style="display:grid;grid-template-columns:320px 1fr;gap:14px;align-items:start">
   <div id="freeSidebar" class="card" style="margin:0;padding:14px;position:sticky;top:10px">
     <button id="freeShowList" type="button" style="width:100%;text-align:right;background:#7d2649;color:#fff;border:0;padding:14px 14px;border-radius:12px;cursor:pointer;font-weight:800;font-size:16px;margin-bottom:10px">📁 المحتوى المجاني المسجل (${freeItems.length})</button>
     <div class="muted" style="margin-bottom:10px">اضغطي على اسم العنصر لفتحه</div>
     <input id="freeQ" placeholder="ابحثي في المحتوى..." style="margin:0 0 10px">
     <div id="freeListBtns" style="display:flex;flex-direction:column;gap:8px;max-height:62vh;overflow:auto;padding-inline-end:4px">
       ${sidebarList || '<p class="muted" style="margin:0">لا يوجد محتوى مجاني مسجل بعد.</p>'}
     </div>
     ${selected ? '' : '<button id="freeShowNew" type="button" class="secondary" style="width:100%;margin-top:12px">+ إضافة محتوى جديد</button>'}
   </div>
   <div id="freeMain">
     ${mainPane}
     ${selected ? '' : `<details class="grp" id="newFreePanel" style="margin-top:14px">
       <summary>إضافة محتوى مجاني جديد</summary>
       <div style="padding:12px 14px">
         <label>العنوان</label><input id="nfTitle" placeholder="العنوان">
         <label>النوع</label>${kindSel('id="nfKind"','article')}
         <label>الوصف</label><textarea id="nfDesc" placeholder="وصف مختصر"></textarea>
         <label>الرابط (اختياري)</label><input id="nfLink" placeholder="الصقي رابط يوتيوب/فيميو مباشرة أو أي رابط (يُقبل بدون https) — اختياري">
         <p class="muted">أو ارفعي ملفًا:</p><input type="file" id="nfFile">
         <p class="muted">صورة (اختياري):</p><input type="file" accept="image/*" id="nfImg">
         <div class="actions"><button id="addFree">إضافة العنصر</button></div>
       </div>
     </details>`}
   </div>
 </div>`;

 $('freeShowList').onclick = ()=>{ selectedFreeId=null; loadFree().then(()=>{ const p=$('newFreePanel'); if(p) p.open=false; const sbx=$('freeSidebar'); if(sbx) sbx.scrollIntoView({behavior:'smooth',block:'start'}); }); };
 const freeNewBtn=$('freeShowNew'); if(freeNewBtn) freeNewBtn.onclick = ()=>{ selectedFreeId=null; loadFree().then(()=>{ const p=$('newFreePanel'); if(p){ p.open=true; p.scrollIntoView({behavior:'smooth',block:'start'}); const t=$('nfTitle'); if(t) t.focus(); } }); };
 document.querySelectorAll('[data-free-open]').forEach(b=>b.onclick=()=>{ selectedFreeId=b.dataset.freeOpen; loadFree().then(()=>{ const m=$('freeMain'); if(m) m.scrollIntoView({behavior:'smooth',block:'start'}); }); });
 document.querySelectorAll('[data-free-back]').forEach(b=>b.onclick=()=>{ selectedFreeId=null; loadFree().then(()=>{ const s=$('freeSidebar'); if(s) s.scrollIntoView({behavior:'smooth',block:'start'}); }); });
 document.querySelectorAll('[data-free-save]').forEach(b=>b.onclick=()=>saveFree(b.dataset.freeSave,b));
 document.querySelectorAll('[data-free-del]').forEach(b=>b.onclick=()=>delFree(b.dataset.freeDel));
 document.querySelectorAll('[data-free-up]').forEach(b=>b.onclick=()=>moveFree(b.dataset.freeUp,-1));
 document.querySelectorAll('[data-free-down]').forEach(b=>b.onclick=()=>moveFree(b.dataset.freeDown,1));
 const _addFree=$('addFree'); if(_addFree) _addFree.onclick=e=>addFree(e.target);
 const fq=$('freeQ');
 if(fq){
  fq.oninput=()=>{
    const v=fq.value.trim().toLowerCase();
    document.querySelectorAll('[data-free-open]').forEach(btn=>{
      const txt=(btn.textContent||'').toLowerCase();
      btn.style.display = (!v || txt.includes(v)) ? '' : 'none';
    });
  };
 }
 const ws=$('freeWorkspace');
 if(ws && window.matchMedia('(max-width: 900px)').matches){ ws.style.gridTemplateColumns='1fr'; }
}
async function saveFree(id,btn){
 await busy(btn,async()=>{
  try{
   const obj={};
   document.querySelectorAll(`[data-fi="${id}"]`).forEach(e=>{obj[e.dataset.f]=e.value});
   if(obj.link_url!==undefined)obj.link_url=normUrl(obj.link_url);
   if(obj.published!==undefined) obj.published=String(obj.published)!=='false';
   const fEl=document.querySelector(`[data-ffile="${id}"]`);
   const f=fEl&&fEl.files?fEl.files[0]:null;
   if(f) obj.link_url=await upload(f,'free-file');
   const iEl=document.querySelector(`[data-fimg="${id}"]`);
   const im=iEl&&iEl.files?iEl.files[0]:null;
   if(im) obj.image_url=await upload(im,'free-img');
   const r=await sb.from('site_free_items').update(obj).eq('id',Number(id));
   if(r.error)throw r.error;
   selectedFreeId=String(id);
   toast('تم حفظ المحتوى ✓');
   await loadFree();
  }catch(e){toast((e&&e.message)||'تعذّر حفظ المحتوى',false)}
 });
}
async function delFree(id){
 if(!confirm('حذف هذا العنصر نهائيًا؟'))return;
 const r=await sb.from('site_free_items').delete().eq('id',Number(id));
 if(r.error)return toast(r.error.message,false);
 selectedFreeId=null;
 toast('تم الحذف');
 await loadFree();
}
async function moveFree(id,d){
 const i=freeItems.findIndex(x=>String(x.id)===String(id)),j=i+d;
 if(i<0||j<0||j>=freeItems.length)return;
 const a=freeItems[i],b=freeItems[j];
 const r1=await sb.from('site_free_items').update({sort_order:Number(b.sort_order)||j+1}).eq('id',Number(a.id));
 const r2=await sb.from('site_free_items').update({sort_order:Number(a.sort_order)||i+1}).eq('id',Number(b.id));
 if(r1.error||r2.error)return toast((r1.error||r2.error).message,false);
 selectedFreeId=String(a.id);
 toast('تم الترتيب ✓');
 await loadFree();
}
async function addFree(btn){
 const tEl=$('nfTitle');
 const title=tEl?tEl.value.trim():'';
 if(!title)return toast('اكتبي عنوان العنصر أولًا',false);
 await busy(btn,async()=>{
  try{
   const fEl=$('nfFile'),iEl=$('nfImg');
   const f=fEl&&fEl.files?fEl.files[0]:null;
   const im=iEl&&iEl.files?iEl.files[0]:null;
   let link=normUrl($('nfLink')?$('nfLink').value:'');
   if(f) link=await upload(f,'free-file');
   const image=im?await upload(im,'free-img'):'';
   const max=freeItems.reduce((m,x)=>Math.max(m,Number(x.sort_order)||0),0);
   const payload={title:title,kind:$('nfKind')?$('nfKind').value:'article',description:$('nfDesc')?$('nfDesc').value:'',link_url:link,image_url:image,published:true,sort_order:max+1};
   const r=await sb.from('site_free_items').insert(payload);
   if(r.error)throw r.error;
   const created=Array.isArray(r.data)?r.data[0]:r.data;
   if(created&&created.id!=null) selectedFreeId=String(created.id);
   toast('تمت إضافة المحتوى ✓');
   await loadFree();
  }catch(e){toast((e&&e.message)||'تعذّرت الإضافة',false)}
 });
}
async function uploadMedia(f,courseId){
 const path='course-'+courseId+'/'+Date.now()+'-'+f.name.replace(/[^a-zA-Z0-9._-]/g,'_');
 const r=await sb.storage.from('course-media').upload(path,f,{upsert:false});
 if(r.error)throw r.error;
 return path;
}
async function saveLesson(id,btn){
 await busy(btn,async()=>{
  try{
   const l=lessons.find(x=>String(x.id)===String(id));
   if(!l) throw new Error('لم يتم العثور على الدرس. أعيدي تحميل الصفحة.');
   let obj={};
   document.querySelectorAll(`[data-l="${id}"]`).forEach(e=>obj[e.dataset.f]=e.value);
   if(obj.content && obj.kind && obj.kind!=='text') obj.content=normUrl(obj.content);
   const fileInput=document.querySelector(`[data-lfile="${id}"]`);
   const f=fileInput && fileInput.files ? fileInput.files[0] : null;
   if(f)obj.media_path=await uploadMedia(f, Number(l.course_id));
   const r=await sb.from('course_lessons').update(obj).eq('id', Number(id)); if(r.error)throw r.error;
   if(l && l.course_id!=null) selectedCourseId = String(l.course_id);
   toast('تم حفظ الدرس ✓');await loadCourses();
  }catch(e){toast((e&&e.message)||'تعذّر حفظ الدرس',false)}
 });
}
async function addLesson(cid,btn){
 const courseId = Number(cid || selectedCourseId || 0);
 const tEl=$('nlT'+cid), kEl=$('nlK'+cid), cEl=$('nlC'+cid), fEl=$('nlF'+cid);
 const t=tEl ? tEl.value.trim() : '';
 if(!courseId) return toast('اختاري الدورة أولًا ثم أضيفي الدرس.',false);
 if(!t) return toast('اكتبي عنوان الدرس',false);
 await busy(btn,async()=>{
  try{
   const f=fEl && fEl.files ? fEl.files[0] : null;
   const mp=f?await uploadMedia(f,courseId):'';
   const max=lessons.filter(l=>Number(l.course_id)===courseId).reduce((m,l)=>Math.max(m,Number(l.sort_order)||0),0);
   const payload={course_id:courseId,title:t,kind:(kEl?kEl.value:'video'),content:((kEl?kEl.value:'video')==='text'?(cEl?cEl.value:''):normUrl(cEl?cEl.value:'')),media_path:mp,sort_order:max+1};
   const r=await sb.from('course_lessons').insert(payload);
   if(r.error)throw r.error;
   selectedCourseId = String(courseId);
   toast('تمت إضافة الدرس ✓');
   await loadCourses();
  }catch(e){toast((e&&e.message)||'تعذّر إضافة الدرس',false)}
 });
}
async function moveLesson(id,d){
 const l=lessons.find(x=>String(x.id)===String(id));
 if(!l) return;
 const sib=lessons.filter(x=>Number(x.course_id)===Number(l.course_id));
 const i=sib.findIndex(x=>String(x.id)===String(l.id)),j=i+d;if(j<0||j>=sib.length)return;
 const r1=await sb.from('course_lessons').update({sort_order:j+1}).eq('id',Number(sib[i].id));
 const r2=await sb.from('course_lessons').update({sort_order:i+1}).eq('id',Number(sib[j].id));
 (r1.error||r2.error)?toast((r1.error||r2.error).message,false):toast('تم الترتيب ✓');
 selectedCourseId = String(l.course_id);
 await loadCourses();
}
async function delLesson(id){
 if(!confirm('حذف هذا الدرس؟'))return;
 const l=lessons.find(x=>String(x.id)===String(id));
 const r=await sb.from('course_lessons').delete().eq('id',Number(id));
 if(r.error)return toast(r.error.message,false);
 if(l&&l.media_path)sb.storage.from('course-media').remove([l.media_path]);
 if(l&&l.course_id!=null) selectedCourseId = String(l.course_id);
 toast('تم الحذف'); await loadCourses();
}
async function saveCourse(id,btn){
 await busy(btn,async()=>{
  try{
   let obj={};document.querySelectorAll(`[data-c="${id}"]`).forEach(e=>obj[e.dataset.f]=e.value);
   const f=document.querySelector(`[data-cfile="${id}"]`).files[0];
   if(f)obj.image_url=await upload(f,'course-'+id);
   const r=await sb.from('site_courses').update(obj).eq('id',id);
   if(r.error)throw r.error;
   toast('تم الحفظ ✓');await loadCourses();
  }catch(e){toast(e.message,false)}
 });
}
async function move(id,d){
 const i=courses.findIndex(c=>String(c.id)===String(id)),j=i+d;if(j<0||j>=courses.length)return;
 const a=courses[i],b=courses[j];
 const r1=await sb.from('site_courses').update({sort_order:j+1}).eq('id',a.id);
 const r2=await sb.from('site_courses').update({sort_order:i+1}).eq('id',b.id);
 (r1.error||r2.error)?toast((r1.error||r2.error).message,false):toast('تم الترتيب ✓');
 loadCourses();
}
async function delCourse(id){if(!confirm('حذف هذه الدورة؟'))return;const r=await sb.from('site_courses').delete().eq('id',id);r.error?toast(r.error.message,false):(toast('تم الحذف'),loadCourses())}
async function addCourse(btn){
 const t=$('newTitle').value.trim();if(!t)return toast('اكتبي اسم الدورة',false);
 await busy(btn,async()=>{
  try{
   const f=$('newFile').files[0];const img=f?await upload(f,'course-new'):'';
   const max=courses.reduce((m,c)=>Math.max(m,Number(c.sort_order)||0),0);
   const r=await sb.from('site_courses').insert({title:t,description:$('newDesc').value,price:$('newPrice').value.trim(),image_url:img,sort_order:max+1});
   if(r.error)throw r.error;
   const created = Array.isArray(r.data) ? r.data[0] : r.data;
   if(created && created.id!=null) selectedCourseId = String(created.id);
   toast('تمت إضافة الدورة ✓');
   await loadCourses();
  }catch(e){toast((e&&e.message)||'تعذّر إضافة الدورة',false)}
 });
}
const _loginBtn=$('loginBtn'); if(_loginBtn) _loginBtn.onclick=async()=>{
 msg.textContent='جارٍ الدخول…';msg.className='';
 const r=await sb.auth.signInWithPassword({email:$('email').value.trim(),password:$('password').value});
 if(r.error){msg.textContent=r.error.message;msg.className='err';return}
 enter(r.data.user);
};
const _pw=$('password'); if(_pw) _pw.addEventListener('keydown',e=>{if(e.key==='Enter'){ const b=$('loginBtn'); if(b) b.click(); }});
const _logout=$('logout'); if(_logout) _logout.onclick=async()=>{await sb.auth.signOut();location.reload()};
document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{document.querySelectorAll('[data-tab]').forEach(x=>x.classList.remove('active'));b.classList.add('active');['texts','images','courses','free','buyers'].forEach(id=>$(id).classList.toggle('hidden',id!==b.dataset.tab))});
document.querySelector('[data-tab="texts"]').click();
sb.auth.getSession().then(r=>{if(r.data&&r.data.session)enter(r.data.session.user)});
})();
