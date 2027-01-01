/* MATT'S WORLD · Współprace. Osobny katalog Firestore; bez zmian istniejących danych CMS. */
(()=>{
'use strict';
const COLLECTION='site_partners', SEED_ID='kinguin', MAX_IMAGE=235000;
const STYLE=new URL('partners.css?v=20270101-no-flash-v1',document.baseURI).href;
const DEFAULT={
  id:SEED_ID, virtual:true, revision:null, name:'Kinguin',
  description:'Kinguin to platforma, na której znajdziesz gry, DLC, dodatki, subskrypcje i doładowania w atrakcyjnych cenach, często znacznie niższych niż w oficjalnych sklepach.',
  offer:'Do 8% zniżki na zakupy',code:'MatthevC',
  url:'https://kinguin.net/?r=smzx5coxebkha',
  idle:'assets/pictures/partners/kinguin-logo.webp',
  expanded:'assets/pictures/partners/kinguin-oferta.webp',order:10,visible:true
};
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clean=(v,n)=>typeof v==='string'?v.trim().slice(0,n):'';
const $=(root,sel)=>root.querySelector(sel);
const uuid=()=>crypto.randomUUID?.()||Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
function safeUrl(v){
  if(typeof v!=='string'||v.length>2048||!/^https:\/\//i.test(v.trim()))return '';
  try{const u=new URL(v.trim());return u.protocol==='https:'&&u.hostname&&!u.username&&!u.password&&u.href.length<=2048?u.href:'';}catch{return '';}
}
function safeImage(v){
  if(typeof v!=='string'||v.length>MAX_IMAGE)return '';
  v=v.trim();
  if(/^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/]+={0,2}$/.test(v))return v;
  if(/^assets\/pictures\/[A-Za-z0-9_./-]+\.(webp|png|jpe?g|gif)$/.test(v)&&!v.split('/').includes('..'))return v;
  return safeUrl(v);
}
function normalize(id,v){
  if(!v||v.removed===true)return null;
  const name=clean(v.name,80),url=safeUrl(v.url),idle=safeImage(v.idle);
  if(!name||!url||!idle||typeof v.revision!=='string')return null;
  return {id,revision:v.revision,name,url,idle,expanded:safeImage(v.expanded)||idle,description:clean(v.description,700),
    offer:clean(v.offer,120),code:clean(v.code,60),order:Number.isInteger(v.order)?Math.max(0,Math.min(9999,v.order)):100,visible:v.visible===true};
}
const dataFields=r=>({name:r.name,description:r.description,offer:r.offer,code:r.code,url:r.url,idle:r.idle,expanded:r.expanded,order:r.order,visible:r.visible,revision:uuid()});
let records=new Map(),api=null,unsubscribe=null,subGeneration=0,connection='idle',readError='',hasServerData=false,publicHost=null;
let managerHost=null,dialog=null,managerRoot=null,view='list',busy=false,dirty=false,previewMode=false,notice='',noticeError=false;
let toastTimer=null,accessIdentity=null,publicState=null,managerStyleReady=null;
const menuBtn=document.getElementById('managePartnersBtn');
function canManage(){
  const p=window.currentUserProfile;
  const role=window.currentUserRole, user=api?.auth?.currentUser;
  const permitted=role==='admin'&&window.currentUserIsOwner===true||['admin','moderator'].includes(role)&&String(p?.role||'').toLowerCase()===role;
  return !previewMode&&permitted&&(!api||!!user)&&p?.must_complete_account!==true&&!p?.account_trashed_at&&!p?.account_admin_blocked_at;
}
function allPartners(){
  const out=[];
  if(!records.has(SEED_ID))out.push({...DEFAULT});
  for(const [id,value] of records){const r=normalize(id,value);if(r)out.push(r);}
  return out.sort((a,b)=>a.order-b.order||a.name.localeCompare(b.name,'pl')||a.id.localeCompare(b.id));
}
let styleRequest=null;
async function attachStyle(root){
  // Pobieramy arkusz raz dla obu widoków i osadzamy gotowy CSS bezpośrednio
  // w Shadow DOM. Ponowne zamontowanie tego samego hosta nie odpina arkusza link.
  if(!styleRequest){
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),12000);
    styleRequest=fetch(STYLE,{credentials:'same-origin',signal:controller.signal})
      .then(async response=>{
        if(!response.ok)throw new Error('HTTP '+response.status);
        const css=await response.text();
        if(!css.trim())throw new Error('Pusty arkusz stylów.');
        return css;
      }).catch(()=>{styleRequest=null;return null;}).finally(()=>clearTimeout(timer));
  }
  const css=await styleRequest;
  if(css===null)return false;
  try{
    const style=document.createElement('style');style.textContent=css;root.prepend(style);
    // W razie restrykcyjnego CSP zablokowany arkusz nie może odsłonić surowego HTML.
    if(!style.sheet){style.remove();styleRequest=null;return false;}
    return true;
  }catch{styleRequest=null;return false;}
}
function wireImages(root){
  root.querySelectorAll('img[data-mp-image]').forEach(img=>{
    // Używamy faktycznych proporcji zaakceptowanej grafiki, bez białych pól i kadrowania.
    const fit=()=>{
      const media=img.closest('.mp-media');
      if(!media||!img.naturalWidth||!img.naturalHeight)return;
      const key=img.classList.contains('mp-expanded')?'--mp-expanded-ratio':'--mp-rest-ratio';
      media.style.setProperty(key, String(img.naturalWidth/img.naturalHeight));
    };
    img.addEventListener('load',fit);
    const fail=()=>{
      const backup=img.dataset.fallback;
      if(backup&&img.getAttribute('src')!==backup){img.src=backup;delete img.dataset.fallback;}
      else img.hidden=true;
    };
    img.addEventListener('error',fail);
    if(img.complete){if(img.naturalWidth)fit();else fail();}
  });
}
function publicCard(r,i){
  return `<article class="mp-card" data-mp-id="${esc(r.id)}" data-open="false">
    <a class="mp-link" href="${esc(r.url)}" target="_blank" rel="noopener noreferrer sponsored" aria-label="${esc([r.name,r.offer,'Otwórz stronę partnera w nowej karcie'].filter(Boolean).join('. '))}">
      <span class="mp-media"${r.idle===DEFAULT.idle&&r.expanded===DEFAULT.expanded?' style="--mp-rest-ratio:1;--mp-expanded-ratio:1.91223155929"':''}><span class="mp-fallback" aria-hidden="true">${esc(r.name)}</span><img class="mp-rest" src="${esc(r.idle)}" alt="" data-mp-image data-mp-ready="pending" loading="eager" decoding="async"><img class="mp-expanded" src="${esc(r.expanded)}" alt="" data-mp-image data-mp-ready="pending" data-fallback="${esc(r.idle)}" loading="eager" decoding="async"></span>
      <span class="mp-footer"><span>${esc(r.name)}</span><span aria-hidden="true">↗</span></span>
    </a>
    <div class="mp-details" id="mp-details-${i}"><div><div class="mp-detail-inner">
        ${r.offer?`<span class="mp-offer">${esc(r.offer)}</span>`:''}
        ${r.code?`<button type="button" class="mp-code" data-mp-copy="${esc(r.code)}" aria-label="Skopiuj kod rabatowy ${esc(r.code)}"><span>Kod rabatowy</span><span class="mp-copy-value"><b>${esc(r.code)}</b><span class="mp-copy-icon" aria-hidden="true"></span><span class="mp-copy-label">Kopiuj</span></span></button>`:''}
        ${r.description?`<span class="mp-description">${esc(r.description)}</span>`:''}
        <span class="mp-visit">Przejdź do partnera <span aria-hidden="true">↗</span></span>
    </div></div></div>
    <button class="mp-toggle" type="button" aria-expanded="false" aria-controls="mp-details-${i}">Pokaż ofertę ⌄</button>
  </article>`;
}
function showCopyToast(root,message,error=false){
  const toast=$(root,'.mp-copy-toast');if(!toast)return;
  clearTimeout(toastTimer);
  toast.textContent=message;
  toast.dataset.error=String(error);toast.dataset.visible='true';
  toastTimer=setTimeout(()=>{toast.dataset.visible='false';toast.textContent='';},3500);
}
async function copyCode(code,button){
  if(!code)return false;
  try{
    if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(code);return true;}
  }catch{}
  // Zapasowa metoda dla starszych przeglądarek lub odrzuconego API schowka.
  const input=document.createElement('textarea');
  input.value=code;input.setAttribute('readonly','');
  input.style.cssText='position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;pointer-events:none';
  document.body.append(input);
  let copied=false;
  try{input.focus({preventScroll:true});input.select();input.setSelectionRange(0,code.length);copied=document.execCommand('copy');}
  catch{}finally{input.remove();button?.focus({preventScroll:true});}
  return !!copied;
}
async function handleCopy(e,root,button){
  e.preventDefault();e.stopPropagation();
  const code=button.dataset.mpCopy;
  const copied=await copyCode(code,button);
  showCopyToast(root,copied?'Skopiowałeś kodzik do schowka':'Nie udało się skopiować kodu. Kod: '+code,!copied);
}
// Przygotowanie obrazów odbywa się w ukrytym, już wystylizowanym widoku.
// Czas oczekiwania jest ograniczony: wolny/zepsuty plik nie blokuje strony.
async function preparePublicImages(section){
  let lockRatios=false;
  const images=[...section.querySelectorAll('img[data-mp-image]')];
  const tasks=images.map(async img=>{
    const fit=()=>{
      if(lockRatios||!img.naturalWidth||!img.naturalHeight)return;
      const key=img.classList.contains('mp-expanded')?'--mp-expanded-ratio':'--mp-rest-ratio';
      img.closest('.mp-media')?.style.setProperty(key,String(img.naturalWidth/img.naturalHeight));
    };
    const decode=async()=>{
      if(typeof img.decode==='function'){await img.decode();return;}
      if(img.complete){if(img.naturalWidth)return;throw new Error('Nie udało się wczytać obrazu.');}
      await new Promise((resolve,reject)=>{
        img.addEventListener('load',resolve,{once:true});img.addEventListener('error',reject,{once:true});
      });
    };
    try{await decode();}
    catch{
      const backup=img.dataset.fallback;
      if(backup&&img.getAttribute('src')!==backup){
        img.src=backup;
        try{await decode();}catch{img.hidden=true;img.dataset.mpReady='error';return;}
      }else{img.hidden=true;img.dataset.mpReady='error';return;}
    }
    fit();img.dataset.mpReady='ready';
  });
  let timer;
  await Promise.race([Promise.all(tasks),new Promise(resolve=>{timer=setTimeout(resolve,2500);})]);
  clearTimeout(timer);
  // Po pokazaniu widoku spóźniona grafika może się wyświetlić, lecz nie zmieni układu.
  lockRatios=true;
}
function makePublicLoader(){
  const loader=document.createElement('div');loader.className='matt-partners-loading';
  loader.setAttribute('role','status');loader.textContent='Wczytywanie współprac…';return loader;
}
function syncPublicManage(section){
  const side=$(section,'.mp-side');if(!side)return;
  const existing=$(side,'[data-mp-manage]');
  if(!canManage()){existing?.remove();return;}
  if(existing)return;
  const button=document.createElement('button');button.className='mp-button';button.type='button';
  button.dataset.mpManage='';button.textContent='Zarządzaj współpracami';
  button.addEventListener('click',openManager);side.append(button);
}
function showPublicLoading(state){
  state.host.hidden=true;
  state.host.style.setProperty('display','none','important');
  state.loader.hidden=false;
}
function showPublicSection(state,section){
  syncPublicManage(section);
  const old=$(state.root,'.mp-section');if(old)old.replaceWith(section);else state.root.prepend(section);
  state.host.hidden=false;state.host.style.removeProperty('display');state.loader.hidden=true;
}
function renderPublic(){
  const state=publicState;
  if(!state?.host.isConnected||!state.styleReady)return;
  const partners=hasServerData?allPartners().filter(r=>r.visible):[];
  // Rewizje zmieniają się przy każdym zapisie; same metadane Firestore nie przebudowują kart.
  const key=JSON.stringify([hasServerData?'ready':connection==='error'?'error':'loading',partners.map(r=>[r.id,r.revision])]);
  const current=$(state.root,'.mp-section');
  if(current)syncPublicManage(current);
  if(state.requestedKey===key)return;
  state.requestedKey=key;const sequence=++state.sequence;
  if(!hasServerData&&connection!=='error'){
    showPublicLoading(state);current?.remove();return;
  }
  const section=document.createElement('section');section.className='mp-section';section.setAttribute('aria-label','Współprace');
  section.innerHTML=`<div class="mp-heading"><div class="mp-heading-copy"><h1>Współprace</h1><p>Sprawdź partnerów kanału i przygotowane dla Ciebie oferty.</p></div><div class="mp-side">${partners.length?'<span class="mp-disclosure">Linki reklamowe</span>':''}</div></div>
    ${partners.length?`<div class="mp-grid">${partners.map(publicCard).join('')}</div>`:`<p class="mp-empty" role="status">${connection==='error'?'Nie udało się wczytać współprac. <button class="mp-button mp-retry" type="button" data-mp-public-retry>Spróbuj ponownie</button>':'Obecnie nie ma aktywnych współprac.'}</p>`}`;
  $(section,'[data-mp-public-retry]')?.addEventListener('click',()=>start(true));
  section.querySelectorAll('[data-mp-copy]').forEach(button=>button.addEventListener('click',e=>handleCopy(e,state.root,button)));
  const opened=new Set([...state.root.querySelectorAll('.mp-card[data-open="true"]')].map(card=>card.dataset.mpId));
  section.querySelectorAll('.mp-toggle').forEach(button=>{
    const card=button.closest('.mp-card');
    const toggle=open=>{card.dataset.open=String(open);button.setAttribute('aria-expanded',String(open));button.textContent=open?'Zwiń ofertę ⌃':'Pokaż ofertę ⌄';};
    if(opened.has(card.dataset.mpId))toggle(true);
    button.addEventListener('click',()=>toggle(card.dataset.open!=='true'));
  });
  const commit=()=>{
    if(publicState!==state||!state.host.isConnected||sequence!==state.sequence)return;
    showPublicSection(state,section);
  };
  if(!partners.length){commit();return;}
  // Nie pokazujemy starych ofert po ich usunięciu/ukryciu; nowe karty czekają poza DOM.
  showPublicLoading(state);
  preparePublicImages(section).then(commit,commit);
}
function mount(){
  const target=document.getElementById('app')?.querySelector('#matt-partners-page');
  if(!target){publicHost=null;publicState=null;return;}
  if(publicHost?.isConnected&&publicHost.parentElement===target)return;
  // Moduł montujemy wyłącznie w podstronie /partners. Brak wstawiania na START.
  const loader=$(target,'.matt-partners-loading')||makePublicLoader();
  if(!loader.isConnected)target.append(loader);
  const host=document.createElement('matt-partners');host.hidden=true;host.style.setProperty('display','none','important');
  const root=host.attachShadow({mode:'open'});
  const toast=document.createElement('div');toast.className='mp-copy-toast';toast.setAttribute('role','status');toast.setAttribute('aria-live','polite');toast.setAttribute('aria-atomic','true');root.append(toast);
  const state={host,root,loader,styleReady:false,requestedKey:null,sequence:0};
  publicHost=host;publicState=state;target.append(host);
  attachStyle(root).then(ok=>{
    if(publicState!==state||!host.isConnected)return;
    if(ok){state.styleReady=true;renderPublic();return;}
    loader.textContent='Nie udało się wczytać wyglądu współprac. ';
    const retry=document.createElement('button');retry.type='button';retry.textContent='Spróbuj ponownie';
    retry.addEventListener('click',()=>{host.remove();loader.remove();publicState=null;publicHost=null;mount();});
    loader.append(retry);
  });
  start(connection==='error');
}
function update(){
  renderPublic();
  if(dialog?.open&&view==='list'&&!busy)drawList();
}
function acceptSnapshot(snap){
  // Nie rozpoznawaj pustego cache jako braku partnerów: usunięty Kinguin nie powinien się odtwarzać.
  if(snap.metadata?.fromCache||snap.metadata?.hasPendingWrites)return;
  records=new Map(snap.docs.map(d=>[d.id,d.data()]));
  hasServerData=true;connection='ready';readError='';update();
}
async function start(force=false){
  if(!force&&connection!=='idle')return;
  const generation=++subGeneration;
  if(connection==='error')status();
  unsubscribe?.();unsubscribe=null;connection='loading';readError='';update();
  try{
    api=await window.mattBonusDB();
    if(generation!==subGeneration)return;
    accessIdentity=api.auth?.currentUser?.uid||'guest';
    const col=api.f.collection(api.db,COLLECTION);
    unsubscribe=api.f.onSnapshot(col,{includeMetadataChanges:true},snap=>{
      if(generation===subGeneration)acceptSnapshot(snap);
    },error=>{
      if(generation!==subGeneration)return;
      connection='error';readError=String(error?.message||error);hasServerData=false;
      // Jeśli nie mamy potwierdzonych danych z serwera, nie wyświetlamy nieaktualnych ofert.
      update();
    });
  }catch(e){if(generation===subGeneration){connection='error';readError=String(e?.message||e);hasServerData=false;update();}}
}
function syncAccess(e){
  if(e?.detail?.preview===true)previewMode=true;
  else if(e?.detail)previewMode=false;
  try{if(sessionStorage.getItem('matt_preview_as_moderator'))previewMode=true;}catch{}
  const allowed=canManage();
  if(menuBtn){menuBtn.hidden=!allowed;menuBtn.style.display=allowed?'':'none';}
  if(!allowed&&dialog?.open){dirty=false;dialog.close();}
  const active=publicHost?.isConnected||dialog?.open;
  const identity=api?.auth?.currentUser?.uid||'guest';
  // Po zmianie konta wznów nasłuch, w szczególności po błędzie uprawnień.
  if(active&&e?.detail&&e.detail.preview!==true&&api&&(identity!==accessIdentity||connection==='error')){
    hasServerData=false;start(true);
  }else renderPublic();
}
menuBtn?.addEventListener('click',()=>{document.getElementById('userMenu')?.classList.remove('show');openManager();});
window.addEventListener('matt-auth-change',syncAccess);
syncAccess();

function status(message='',error=false){
  notice=message;noticeError=error;
  if(managerRoot){const n=$(managerRoot,'.mp-status');if(n){n.textContent=message;n.dataset.error=String(error);}}
}
function closeManager(){
  if(busy)return;
  if(dirty&&!confirm('Odrzucić niezapisane zmiany?'))return;
  dirty=false;dialog?.close();
}
function ensureManager(){
  if(dialog)return;
  managerHost=document.createElement('matt-partners-manager');managerRoot=managerHost.attachShadow({mode:'open'});managerHost.hidden=true;managerHost.style.setProperty('display','none','important');managerStyleReady=attachStyle(managerRoot);
  dialog=document.createElement('dialog');dialog.className='mp-dialog';dialog.setAttribute('aria-labelledby','mp-dialog-title');
  dialog.innerHTML=`<header class="mp-dialog-head"><div><h2 id="mp-dialog-title">Współprace</h2><p>Zarządzaj partnerami kanału, grafikami i kodami rabatowymi.</p></div><button class="mp-button mp-close" type="button" aria-label="Zamknij">×</button></header><div class="mp-body"><p class="mp-status" role="status" aria-live="polite"></p><div data-mp-view></div></div>`;
  managerRoot.append(dialog);document.body.append(managerHost);
  $(dialog,'.mp-close').addEventListener('click',closeManager);
  dialog.addEventListener('cancel',e=>{e.preventDefault();closeManager();});
  dialog.addEventListener('click',e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closeManager();}});
  dialog.addEventListener('close',()=>{dirty=false;view='list';});
}
async function openManager(){
  if(!canManage())return;
  ensureManager();
  const host=managerHost,ready=await managerStyleReady;
  if(host!==managerHost||!canManage()||dialog?.open)return;
  if(!ready){host.remove();managerHost=null;managerRoot=null;dialog=null;managerStyleReady=null;alert('Nie udało się wczytać wyglądu panelu współprac. Spróbuj ponownie.');return;}
  host.hidden=false;host.style.removeProperty('display');
  view='list';dirty=false;status();dialog.showModal();drawList();start(connection==='error');
}
function setBusy(next){
  busy=next;
  $(dialog,'.mp-close').disabled=next;
  if(view==='list')$(dialog,'[data-mp-view]').querySelectorAll('button').forEach(b=>b.disabled=next||b.dataset.disabled==='true');
}
function listRow(r){
  return `<article class="mp-list-row"><img src="${esc(r.idle)}" data-mp-image alt="" loading="lazy"><div><div class="mp-list-name">${esc(r.name)} <span class="mp-state ${r.visible?'':'off'}">${r.visible?'WIDOCZNA':'UKRYTA'}</span></div><div class="mp-list-sub">${esc([r.offer,r.code?'Kod: '+r.code:''].filter(Boolean).join(' · ')||r.url)}</div><div class="mp-list-sub">Kolejność: ${r.order}</div></div><div class="mp-list-buttons"><button class="mp-button" type="button" data-action="edit" data-id="${esc(r.id)}">Edytuj</button><button class="mp-button mp-secondary" type="button" data-action="toggle" data-id="${esc(r.id)}">${r.visible?'Ukryj':'Pokaż'}</button><button class="mp-button mp-danger" type="button" data-action="delete" data-id="${esc(r.id)}">Usuń</button></div></article>`;
}
function drawList(){
  if(!dialog?.open||view!=='list')return;
  const box=$(dialog,'[data-mp-view]');
  const rows=hasServerData?allPartners():[];
  box.innerHTML=`<div class="mp-tools"><strong>${hasServerData?rows.length+' partnerów':'Partnerzy'}</strong><button class="mp-button mp-primary" type="button" data-mp-add ${connection!=='ready'?'disabled data-disabled="true"':''}>＋ Dodaj partnera</button></div><div class="mp-list" style="margin-top:12px">${connection==='error'?'<p class="mp-info">Brak połączenia z katalogiem współprac. Sprawdź, czy dodano reguły Firestore dla site_partners, a następnie spróbuj ponownie.</p><button class="mp-button" type="button" data-mp-retry>Odśwież</button>':!hasServerData?'<p class="mp-info">Wczytywanie partnerów…</p>':rows.length?rows.map(listRow).join(''):'<p class="mp-empty">Nie dodano jeszcze żadnego partnera.</p>'}</div>`;
  status(notice,noticeError);
  if(connection==='error'&&!notice)status(readError,true);
  $(box,'[data-mp-retry]')?.addEventListener('click',()=>{status();start(true);});
  $(box,'[data-mp-add]')?.addEventListener('click',()=>showEditor(null));
  box.querySelectorAll('[data-action]').forEach(b=>b.addEventListener('click',async()=>{
    if(busy||!canManage()||connection!=='ready')return;
    const row=allPartners().find(r=>r.id===b.dataset.id);if(!row)return;
    if(b.dataset.action==='edit'){showEditor(row);return;}
    if(b.dataset.action==='delete'&&!confirm('Usunąć współpracę „'+row.name+'”? Zniknie z podstrony Współprace.'))return;
    setBusy(true);status();
    try{
      if(b.dataset.action==='delete'){await mutate(row,null);status('Usunięto współpracę.');}
      else {await mutate(row,{...row,visible:!row.visible});status(row.visible?'Ukryto współpracę.':'Współpraca jest widoczna.');}
    }catch(e){status(errorMessage(e),true);}
    finally{setBusy(false);drawList();renderPublic();}
  }));
  wireImages(box);if(busy)setBusy(true);
}
function errorMessage(e){
  const m=String(e?.message||e||'Nieznany błąd.');
  return /permission|permissions|insufficient/i.test(m)?'Brak uprawnień do zapisu. Sprawdź reguły Firestore i rolę na koncie.':m;
}
async function mutate(old,proposed){
  if(!canManage()||connection!=='ready'||!api?.auth.currentUser)throw Error('Zaloguj się na konto moderatora lub administratora.');
  const id=old?.id||uuid(),ref=api.f.doc(api.db,COLLECTION,id);
  const next=proposed?dataFields(proposed):id===SEED_ID?{removed:true,revision:uuid()}:null;
  await api.f.runTransaction(api.db,async tx=>{
    const snap=await tx.get(ref),current=snap.data();
    // Nie nadpisuj zmian wykonanych przez innego moderatora w trakcie edycji.
    if(old&&!old.virtual){if(!snap.exists()||current?.revision!==old.revision)throw Error('Ta współpraca została zmieniona w innym oknie. Wróć do listy i otwórz ją ponownie.');}
    else if(snap.exists())throw Error('Ta współpraca została już zmieniona. Odśwież listę.');
    if(next)tx.set(ref,next);else tx.delete(ref);
  });
  // Zmiana trafia do interfejsu dopiero po potwierdzonym zapisie transakcji.
  if(next)records.set(id,next);else records.delete(id);
  renderPublic();
}
function loadImage(file){
  return new Promise((resolve,reject)=>{
    const image=new Image(),url=URL.createObjectURL(file);
    image.onload=()=>{URL.revokeObjectURL(url);resolve(image);};
    image.onerror=()=>{URL.revokeObjectURL(url);reject(Error('Nie udało się odczytać grafiki.'));};
    image.src=url;
  });
}
async function compress(file){
  if(!file||!['image/png','image/jpeg','image/webp'].includes(file.type))throw Error('Wybierz grafikę PNG, JPG lub WebP.');
  if(file.size>15*1024*1024)throw Error('Grafika może mieć maksymalnie 15 MB.');
  const image=await loadImage(file),w=image.naturalWidth,h=image.naturalHeight;
  if(!w||!h||w*h>40000000)throw Error('Grafika jest zbyt duża. Wybierz mniejszy obraz.');
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
  if(!ctx)throw Error('Przeglądarka nie obsługuje przygotowania grafiki.');
  for(let size=1280;size>=320;size=Math.floor(size*.76)){
    const scale=Math.min(1,size/Math.max(w,h));canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));
    ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);
    for(const quality of [.88,.76,.64,.5]){
      let data=canvas.toDataURL('image/webp',quality);
      if(!data.startsWith('data:image/webp;'))data=canvas.toDataURL('image/jpeg',quality);
      if(data.length<=MAX_IMAGE&&safeImage(data))return data;
    }
  }
  throw Error('Nie udało się zmniejszyć pliku. Wybierz mniejszą grafikę.');
}
function imageField(id,label,help){
  return `<div class="mp-image-field" data-image-field="${id}"><strong>${label}</strong><div class="mp-preview"><span>Podgląd grafiki</span><img hidden alt="" data-mp-preview></div><label class="mp-field"><span>Wybierz plik z dysku</span><input type="file" accept="image/png,image/jpeg,image/webp" data-mp-file></label><label class="mp-field"><span>lub adres grafiki HTTPS</span><input type="text" maxlength="2048" placeholder="https://..." data-mp-url autocomplete="off"></label><div class="mp-tools"><small class="mp-note" data-mp-image-status>${help}</small><button type="button" class="mp-button mp-secondary" data-mp-clear>Wyczyść</button></div></div>`;
}
function showEditor(old){
  if(!canManage()||connection!=='ready'||busy)return;
  view='form';dirty=false;status();
  const row=old||{name:'',description:'',offer:'',code:'',url:'',idle:'',expanded:'',order:Math.min(9999,Math.max(0,...allPartners().map(r=>r.order))+10),visible:true};
  const box=$(dialog,'[data-mp-view]');
  box.innerHTML=`<form class="mp-form"><div class="mp-tools"><strong>${old?'Edytuj współpracę':'Nowa współpraca'}</strong><button class="mp-button" type="button" data-mp-back>← Wróć do listy</button></div>
    <div class="mp-fields">
      <label class="mp-field"><span>Nazwa partnera *</span><input name="name" required maxlength="80" value="${esc(row.name)}" placeholder="np. Kinguin"></label>
      <label class="mp-field"><span>Kod rabatowy</span><input name="code" maxlength="60" value="${esc(row.code)}" placeholder="np. MatthevC"></label>
      <label class="mp-field wide"><span>Adres strony / link afiliacyjny *</span><input name="url" required type="url" maxlength="2048" value="${esc(row.url)}" placeholder="https://..."></label>
      <label class="mp-field wide"><span>Korzyść dla widzów</span><input name="offer" maxlength="120" value="${esc(row.offer)}" placeholder="np. Do 8% zniżki na zakupy"></label>
      <label class="mp-field wide"><span>Krótki opis</span><textarea name="description" rows="3" maxlength="700" placeholder="Co oferuje partner?">${esc(row.description)}</textarea></label>
      <label class="mp-field"><span>Kolejność (mniejsza liczba = wyżej)</span><input name="order" type="number" min="0" max="9999" step="1" required value="${row.order}"></label>
      <label class="mp-check"><input name="visible" type="checkbox" ${row.visible?'checked':''}> Widoczna w sekcji Współprace</label>
    </div>
    <div class="mp-image-grid">${imageField('idle','Grafika w spoczynku *','Kwadrat lub prostokąt. Grafika będzie widoczna w całości.')}${imageField('expanded','Grafika po rozwinięciu','Opcjonalnie. Jeśli pusta, zostanie użyta pierwsza.')}</div>
    <p class="mp-note">Nowe pliki są automatycznie zmniejszane. Ukrycie usuwa kafelek z podstrony Współprace, ale nie jest trybem prywatnym.</p>
    <div class="mp-actions"><button type="button" class="mp-button" data-mp-cancel>Anuluj</button><button class="mp-button mp-primary" type="submit">Zapisz współpracę</button></div></form>`;
  const form=$(box,'form'),submit=$(form,'[type=submit]');
  let preparing=0;
  const images={};
  function formBusy(){
    submit.disabled=busy||preparing>0;
    $(dialog,'.mp-close').disabled=busy;
  }
  function returnList(){
    if(busy)return;
    if(dirty&&!confirm('Odrzucić niezapisane zmiany?'))return;
    view='list';dirty=false;status();drawList();
  }
  $(form,'[data-mp-back]').addEventListener('click',returnList);
  $(form,'[data-mp-cancel]').addEventListener('click',returnList);
  form.addEventListener('input',()=>{dirty=true;});
  form.querySelectorAll('[data-image-field]').forEach(field=>{
    const id=field.dataset.imageField,preview=$(field,'[data-mp-preview]'),url=$(field,'[data-mp-url]'),file=$(field,'[data-mp-file]'),msg=$(field,'[data-mp-image-status]'),base=row[id]||'';
    const initialData=base.startsWith('data:')?base:'';
    const originalHint=msg.textContent;
    const state=images[id]={data:initialData,url,seq:0};
    url.value=initialData?'':base;
    function updatePreview(){
      const src=safeImage(url.value.trim()||state.data);
      preview.hidden=!src;
      if(src)preview.src=src;else preview.removeAttribute('src');
    }
    preview.addEventListener('error',()=>{preview.hidden=true;msg.textContent='Nie można wczytać podglądu. Sprawdź adres grafiki.';});
    if(initialData)msg.textContent='Wczytano zapisaną grafikę.';
    updatePreview();
    url.addEventListener('input',()=>{state.seq++;state.data='';file.value='';msg.textContent=originalHint;});
    url.addEventListener('change',updatePreview);
    $(field,'[data-mp-clear]').addEventListener('click',()=>{state.seq++;state.data='';file.value='';url.value='';dirty=true;msg.textContent=originalHint;updatePreview();});
    file.addEventListener('change',async()=>{
      if(!file.files?.[0])return;
      const seq=++state.seq;preparing++;formBusy();msg.textContent='Przygotowanie grafiki…';
      try{
        const data=await compress(file.files[0]);
        if(seq!==state.seq||!form.isConnected)return;
        state.data=data;url.value='';dirty=true;msg.textContent='Grafika gotowa do zapisania.';updatePreview();
      }catch(e){if(seq===state.seq)msg.textContent=errorMessage(e);}
      finally{preparing--;formBusy();}
    });
  });
  form.addEventListener('submit',async e=>{
    e.preventDefault();
    if(busy||preparing||!canManage()||!form.reportValidity())return;
    const f=form.elements, value=k=>f.namedItem(k).value, name=clean(value('name'),80),url=safeUrl(value('url'));
    const rawIdle=images.idle.url.value.trim()||images.idle.data,rawExpanded=images.expanded.url.value.trim()||images.expanded.data;
    const idle=safeImage(rawIdle),expanded=safeImage(rawExpanded);
    if(!name||!url||!idle){status('Podaj nazwę, poprawny link HTTPS oraz pierwszą grafikę.',true);return;}
    if(rawExpanded&&!expanded){status('Nieprawidłowy adres drugiej grafiki.',true);return;}
    const order=Number(value('order'));
    if(!Number.isInteger(order)||order<0||order>9999){status('Kolejność musi być liczbą całkowitą od 0 do 9999.',true);return;}
    const proposed={name,url,idle,expanded:expanded||idle,description:clean(value('description'),700),offer:clean(value('offer'),120),code:clean(value('code'),60),order,visible:f.namedItem('visible').checked};
    setBusy(true);formBusy();status('Zapisywanie…');
    form.querySelectorAll('input,textarea,button').forEach(el=>el.disabled=true);
    try{
      await mutate(old,proposed);dirty=false;view='list';status(old?'Zapisano zmiany.':'Dodano współpracę.');
    }catch(err){
      status(errorMessage(err),true);form.querySelectorAll('input,textarea,button').forEach(el=>el.disabled=false);
    }finally{
      setBusy(false);formBusy();if(view==='list')drawList();
    }
  });
}
const app=document.getElementById('app');
if(app){new MutationObserver(mount).observe(app,{childList:true,subtree:true});mount();}
})();
