(()=>{
'use strict';
const MAIN='6UYgp0Lj7NMDRbIK3UBr40oNRLq2';
const roles=[
  {name:'Moderator Główny',icon:'★',color:'#f5ca6c',desc:'Koordynuje pracę moderacji i wspiera pozostałe specjalizacje.'},
  {name:'Moderator Transmisji (Społeczności)',icon:'📺',color:'#ff818c',desc:'Dba przede wszystkim o transmisje, czat, widzów i przebieg streamów.'},
  {name:'Moderator Discorda (Strażnik Discorda)',icon:'💬',color:'#a7a5ff',desc:'Dba przede wszystkim o aktywność, integrację i porządek na Discordzie.'},
  {name:'Moderator Eventów (Koordynator eventów)',icon:'🎮',color:'#77d5aa',desc:'Dba przede wszystkim o przygotowanie, organizację i przebieg eventów.'}
];
const labels=roles.map(r=>r.name);
const valid=id=>Number.isInteger(id)&&id>=0&&id<roles.length;
const selfValid=id=>valid(id)&&id!==0;
const escape=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const order=['Discord','Transmisja','Ogólne','Eventy','Bonus'];
const categoryLabel={Discord:'Discord',Transmisja:'Transmisje',Ogólne:'Obowiązki ogólne',Eventy:'Eventy',Bonus:'Wspólny bonus'};
const categories=id=>order.map(cat=>({cat,label:categoryLabel[cat],max:window.bonusTasks.filter(t=>t[0]===cat).reduce((n,t)=>n+t[2][id],0)}));
const points=id=>valid(id)?categories(id).map(c=>`<div class="ms-point"><span>${c.label}</span><b>${c.max} pkt</b><i aria-hidden="true"><em style="width:${c.max}%"></em></i></div>`).join(''):'';
const detailed=id=>valid(id)?order.map(cat=>`<section class="ms-detail-group"><h4>${categoryLabel[cat]} · ${categories(id).find(c=>c.cat===cat).max} pkt</h4>${window.bonusTasks.filter(t=>t[0]===cat).map(t=>`<div><span>${escape(t[1])}</span><b>${t[2][id]} pkt</b></div>`).join('')}</section>`).join(''):'';
const style=document.createElement('style');
style.textContent=`
#moderatorSpecialtyDialog{box-sizing:border-box;width:min(1140px,96vw);max-height:92vh;margin:auto;padding:clamp(16px,3vw,30px);overflow:auto;background:#111216;color:#f1f1f5;border:1px solid #474751;border-top:3px solid #ff2938;border-radius:16px;box-shadow:0 20px 96px #000b;font-family:inherit}
#moderatorSpecialtyDialog::backdrop{background:#000c;backdrop-filter:blur(4px)}
#moderatorSpecialtyDialog h2{margin:0 0 8px;font-size:clamp(23px,3vw,30px);color:#fff}
#moderatorSpecialtyDialog p{color:#c4c5cf;line-height:1.55;margin:9px 0}
#moderatorSpecialtyDialog .ms-kicker{display:block;color:#ff818c;font-size:11px;font-weight:800;letter-spacing:.1em;margin-bottom:8px}
#moderatorSpecialtyDialog .ms-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin:20px 0}
#moderatorSpecialtyDialog .ms-card{display:flex;flex-direction:column;gap:12px;min-width:0;cursor:pointer;position:relative;padding:17px;border-radius:12px;background:#1a1b22;border:1px solid #41434e;transition:border-color .15s,background .15s}
#moderatorSpecialtyDialog .ms-card:hover,#moderatorSpecialtyDialog .ms-card:focus-within{border-color:var(--ms-color)}
#moderatorSpecialtyDialog .ms-card:has(input:checked){border-color:var(--ms-color);box-shadow:inset 0 0 0 1px var(--ms-color);background:#24232b}
#moderatorSpecialtyDialog .ms-card input{position:absolute;top:17px;right:17px;accent-color:#e42c3e;width:18px;height:18px;margin:0}
#moderatorSpecialtyDialog .ms-card-icon{font-size:30px;line-height:1;color:var(--ms-color)}
#moderatorSpecialtyDialog .ms-card strong{font-size:17px;line-height:1.35;color:#f8f8fb;min-height:44px}
#moderatorSpecialtyDialog .ms-card p{font-size:13px;margin:0;min-height:60px}
.ms-totals{display:flex;justify-content:space-between;align-items:center;color:#e3e3ed;font-size:12px;padding:10px 0 4px;gap:7px}
.ms-totals b{font-size:18px;color:#ff8992;white-space:nowrap}
.ms-points{display:grid;gap:9px;margin:3px 0 6px}
.ms-point{display:grid;grid-template-columns:1fr auto;gap:4px 8px;align-items:center;color:#c5c6cf;font-size:12px;line-height:1.4}
.ms-point b{color:#eee;font-size:12px;white-space:nowrap}
.ms-point i{grid-column:1/-1;height:5px;border-radius:4px;background:#373943;overflow:hidden}
.ms-point em{display:block;height:100%;border-radius:4px;background:var(--ms-color,#ff6673)}
#moderatorSpecialtyDialog .ms-details{margin:14px 0;border:1px solid #41434e;background:#191a20;border-radius:10px;padding:13px}
#moderatorSpecialtyDialog summary{cursor:pointer;font-weight:700;color:#ececf2;line-height:1.5}
#moderatorSpecialtyDialog .ms-detail-group h4{margin:16px 0 7px;color:#ff9da5}
#moderatorSpecialtyDialog .ms-detail-group>div{display:flex;gap:12px;justify-content:space-between;padding:7px 0;border-bottom:1px solid #30313b;font-size:13px;line-height:1.45}
#moderatorSpecialtyDialog .ms-detail-group>div b{white-space:nowrap}
#moderatorSpecialtyDialog .ms-note{background:#23212a;border:1px solid #46414f;border-radius:10px;padding:12px 14px;font-size:13px}
#moderatorSpecialtyDialog .ms-actions{display:flex;flex-wrap:wrap;justify-content:flex-end;align-items:center;gap:12px;margin-top:18px}
#moderatorSpecialtyDialog button{font:inherit;font-weight:700;border-radius:8px;padding:12px 18px;cursor:pointer;border:1px solid #4d4d59;background:#24252c;color:#eee}
#moderatorSpecialtyDialog button.ms-primary{background:#d92335;border-color:#ef4756;color:white}
#moderatorSpecialtyDialog button:disabled{opacity:.5;cursor:not-allowed}
#moderatorSpecialtyDialog button:focus-visible,#moderatorSpecialtyDialog summary:focus-visible{outline:2px solid #ff8992;outline-offset:3px}
#moderatorSpecialtyDialog .ms-message{color:#ffabb2;font-size:13px;min-height:20px}
#userMenu .ms-menu-role{padding:9px 10px;margin-bottom:4px;border-radius:8px;background:#25262d;color:#e7e7ef;font-size:12px;font-weight:700;line-height:1.4;white-space:normal;overflow-wrap:anywhere;border-left:2px solid #ff5964}
#userMenu .ms-menu-role[hidden]{display:none}
.ms-account{border:1px solid #41434e;background:#191a20;border-radius:10px;padding:15px;margin:14px 0;color:#e7e7ed}
.ms-account h3{margin:0 0 6px;color:#f5f5f9;font-size:15px}
.ms-account p{margin:6px 0 11px;font-size:12px;line-height:1.5;color:#bfc0ca}
.ms-account .ms-account-fields{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.ms-account select{flex:1;min-width:0;max-width:100%;background:#24252c;color:#eee;border:1px solid #4b4c56;border-radius:7px;font:inherit;font-size:13px;padding:10px}
.ms-account .ms-points{margin:12px 0;grid-template-columns:repeat(2,minmax(0,1fr));column-gap:18px}
.ms-account .ms-account-message{display:block;min-height:18px;margin-top:8px;color:#ffc2c6;font-size:12px}
@media(max-width:850px){#moderatorSpecialtyDialog .ms-grid{grid-template-columns:1fr}#moderatorSpecialtyDialog .ms-card strong,#moderatorSpecialtyDialog .ms-card p{min-height:0}#moderatorSpecialtyDialog .ms-card{gap:7px;padding:15px}#moderatorSpecialtyDialog .ms-points{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:380px){#moderatorSpecialtyDialog .ms-points,.ms-account .ms-points{grid-template-columns:1fr}}
`;
document.head.append(style);
let own=null,dialog,watchVersion=0,watchedUid=null,unsubscribe=null,chosen=null,submitting=false;
function setOwn(id){
  own=valid(id)?id:null;
  const menu=document.getElementById('userMenu');
  if(menu){
    let label=menu.querySelector('.ms-menu-role');
    if(!label){label=document.createElement('div');label.className='ms-menu-role';menu.prepend(label);}
    label.hidden=own===null||window.currentUserRole!=='moderator';
    label.textContent=own===null?'':labels[own];
  }
}
function closeDialog(){if(dialog?.open)dialog.close();}
function ensureDialog(){
  if(!dialog){
    dialog=document.createElement('dialog');dialog.id='moderatorSpecialtyDialog';dialog.setAttribute('aria-labelledby','ms-title');
    dialog.addEventListener('cancel',e=>e.preventDefault());
    document.body.append(dialog);
  }
  if(!dialog.open)dialog.showModal();
  return dialog;
}
function logoutButton(){
  dialog.querySelector('[data-ms-logout]')?.addEventListener('click',async()=>{
    try{const res=await window.firebaseClient.auth.signOut();if(res?.error)throw res.error;location.reload();}
    catch(e){dialog.querySelector('.ms-message').textContent='Nie udało się wylogować. Spróbuj ponownie.';}
  });
}
function loadingState(error=false){
  ensureDialog();
  dialog.innerHTML=`<span class="ms-kicker">MATT’S WORLD · MODERACJA</span><h2 id="ms-title">${error?'Nie udało się sprawdzić stanowiska':'Sprawdzamy Twoje stanowisko'}</h2><p>${error?'Spróbuj ponownie. Wybór zostanie zapisany na Twoim koncie.':'Ładowanie informacji o koncie…'}</p><p class="ms-message" role="status"></p><div class="ms-actions"><button type="button" data-ms-logout>Wyloguj się</button>${error?'<button type="button" class="ms-primary" data-ms-retry>Spróbuj ponownie</button>':''}</div>`;
  logoutButton();
  dialog.querySelector('[data-ms-retry]')?.addEventListener('click',()=>refresh(true));
}
function chooseDialog(){
  if(dialog?.open&&dialog.querySelector('[data-ms-confirm]'))return;
  chosen=null;
  ensureDialog();
  dialog.innerHTML=`<span class="ms-kicker">WITAJ W MODERACJI MATT’S WORLD</span><h2 id="ms-title">Wybierz swoją specjalizację</h2><p>Wybierz obszar, za który chcesz przede wszystkim odpowiadać. Od stanowiska zależy waga poszczególnych obowiązków w Twojej ocenie premiowej. Nadal wspierasz całą społeczność.</p>
    <div class="ms-grid" role="radiogroup" aria-label="Stanowisko moderatora">${[1,2,3].map(id=>{const r=roles[id];return `<label class="ms-card" style="--ms-color:${r.color}"><input type="radio" name="ms-role" value="${id}" aria-label="${escape(r.name)}"><span class="ms-card-icon" aria-hidden="true">${r.icon}</span><strong>${escape(r.name)}</strong><p>${escape(r.desc)}</p><div class="ms-totals"><span>Maksymalna punktacja</span><b>100 pkt</b></div><div class="ms-points">${points(id)}</div></label>`;}).join('')}</div>
    <details class="ms-details" hidden><summary>Pełna punktacja wybranego stanowiska</summary><div data-ms-detail></div></details>
    <div class="ms-note"><strong>Premia za dwa miesiące</strong><p>Każde stanowisko ma maksymalnie 90 pkt za zadania i 10 pkt wspólnego bonusu. Progi i kwoty są takie same: od 50 pkt 50 zł, od 75 pkt 100 zł, od 90 pkt 200 zł. Moderatora Głównego nadaje administrator. Po zatwierdzeniu specjalizację może zmienić główny administrator.</p></div>
    <p class="ms-message" role="status"></p><div class="ms-actions"><button type="button" data-ms-logout>Wyloguj się</button><button type="button" class="ms-primary" data-ms-confirm disabled>Zatwierdź stanowisko</button></div>`;
  logoutButton();
  const confirm=dialog.querySelector('[data-ms-confirm]'),detail=dialog.querySelector('.ms-details');
  dialog.querySelectorAll('input[name="ms-role"]').forEach(el=>el.addEventListener('change',()=>{
    chosen=Number(el.value);confirm.disabled=!selfValid(chosen);
    detail.hidden=false;detail.querySelector('[data-ms-detail]').innerHTML=detailed(chosen);
  }));
  confirm.addEventListener('click',async()=>{
    if(!selfValid(chosen)||submitting)return;
    const id=chosen,uid=watchedUid,version=watchVersion;
    if(!uid)return;
    submitting=true;confirm.disabled=true;
    const msg=dialog.querySelector('.ms-message');msg.textContent='Zapisywanie stanowiska…';
    try{
      const api=await window.mattBonusDB();
      if(api.auth.currentUser?.uid!==uid||window.currentUserRole!=='moderator')throw Error('Sesja logowania uległa zmianie. Zaloguj się ponownie.');
      const result=await api.f.runTransaction(api.db,async tx=>{
        const ref=api.f.doc(api.db,'bonus_assignments',uid),snap=await tx.get(ref);
        if(snap.exists()){
          if(valid(snap.data().role))return snap.data().role;
          throw Error('Stanowisko wymaga poprawy przez administratora.');
        }
        tx.set(ref,{role:id});
        return id;
      });
      if(version===watchVersion){setOwn(result);closeDialog();}
    }catch(e){if(version===watchVersion&&dialog?.open){msg.textContent=e.message||'Nie udało się zapisać stanowiska.';confirm.disabled=false;}}
    finally{submitting=false;}
  });
}
async function refresh(force=false){
  const profile=window.currentUserProfile;
  if(window.currentUserRole!=='moderator'||profile?.must_complete_account===true||profile?.role==='admin'){
    ++watchVersion;unsubscribe?.();unsubscribe=null;watchedUid=null;setOwn(null);closeDialog();return;
  }
  const api=await window.mattBonusDB().catch(()=>null);
  if(!api||window.currentUserRole!=='moderator')return;
  const uid=api.auth.currentUser?.uid;
  if(!uid||uid===MAIN)return;
  if(watchedUid===uid&&!force)return;
  unsubscribe?.();unsubscribe=null;watchedUid=uid;
  const version=++watchVersion;
  setOwn(null);loadingState();
  const ref=api.f.doc(api.db,'bonus_assignments',uid);
  try{
    // Ignore cached snapshots for the initial decision, especially if a second device already selected.
    const snap=await api.f.getDocFromServer(ref);
    if(version!==watchVersion)return;
    const apply=s=>{
      if(version!==watchVersion)return;
      if(s.exists()&&valid(s.data().role)){setOwn(s.data().role);closeDialog();}
      else if(s.exists()){
        setOwn(null);loadingState(true);dialog.querySelector('.ms-message').textContent='Nieprawidłowe stanowisko. Skontaktuj się z administratorem.';
      }else{setOwn(null);chooseDialog();}
    };
    apply(snap);
    unsubscribe=api.f.onSnapshot(ref,{includeMetadataChanges:true},s=>{
      if(!s.metadata.fromCache&&!s.metadata.hasPendingWrites)apply(s);
    },()=>{if(version===watchVersion&&own===null)loadingState(true);});
  }catch(e){if(version===watchVersion){loadingState(true);dialog.querySelector('.ms-message').textContent=e.message||'Błąd połączenia.';}}
}
async function adminList(){
  const api=await window.mattBonusDB();
  if(api.auth.currentUser?.uid!==MAIN)throw Error('Tylko główny administrator może zarządzać stanowiskami.');
  const result=await api.f.getDocsFromServer(api.f.collection(api.db,'bonus_assignments'));
  return new Map(result.docs.map(d=>[d.id,valid(d.data().role)?d.data().role:null]));
}
async function adminSet(uid,id){
  const api=await window.mattBonusDB();
  if(api.auth.currentUser?.uid!==MAIN||!uid||uid===MAIN||!(id===null||valid(id)))throw Error('Brak dostępu lub nieprawidłowe stanowisko.');
  await api.f.runTransaction(api.db,async tx=>{
    const ref=api.f.doc(api.db,'bonus_assignments',uid);
    const profile=await tx.get(api.f.doc(api.db,'profiles',uid));
    if(!profile.exists()||profile.data().role!=='moderator'||profile.data().account_trashed_at)throw Error('Najpierw nadaj aktywnemu kontu rolę moderatora.');
    if(id===null)tx.delete(ref);else tx.set(ref,{role:id});
  });
}
window.MattModeratorRoles={labels,valid,selfValid,categories,points,detailed,adminList,adminSet,get own(){return own;}};
window.addEventListener('matt-auth-change',e=>{if(!e.detail?.preview)refresh().catch(console.error);});
if(window.currentUserRole==='moderator')refresh().catch(console.error);
})();
