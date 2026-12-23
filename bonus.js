(()=>{'use strict';
const roles=window.MattModeratorRoles.labels, criteria=window.MattBonusCriteria, months=['Styczeń – luty','Marzec – kwiecień','Maj – czerwiec','Lipiec – sierpień','Wrzesień – październik','Listopad – grudzień'];
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const conflictIndex=5, sharedIndex=criteria.sharedIndex;
const tasksFor=(r,v)=>criteria.forRole(r,v);
const recordVersion=s=>s?.schemaVersion??1;
const fmt=n=>Number(n).toLocaleString('pl-PL',{maximumFractionDigits:2});
const conflictScale=max=>[
  [max,'100%','Brak kłótni lub szybka i skuteczna reakcja na wszystkie kłótnie'],
  [max/2,'50%','Spóźniona reakcja; doszło do wymiany kilku nieprzyjemnych wiadomości lub eskalacji'],
  [max/4,'25%','Brak reakcji na jedną lub część kłótni, ale reakcja na pozostałe'],
  [0,'0%','Brak reakcji na wszystkie zaistniałe kłótnie']
];
const communityScale=[
  [10,'Bardzo wysoka aktywność: użytkownicy regularnie spotykają się i grają bez Matta.'],
  [8,'Wysoka aktywność: częste samodzielne spotkania społeczności.'],
  [6,'Umiarkowana aktywność: wspólne gry i rozmowy odbywają się co jakiś czas.'],
  [4,'Niska aktywność: sporadyczne spotkania i rozmowy.'],
  [2,'Minimalna aktywność: pojedyncze samodzielne spotkania.'],
  [0,'Brak aktywności społeczności pod nieobecność Matta.']
];
const validScore=(i,r,n,tasks=tasksFor(r))=>Boolean(tasks[i])&&Number.isFinite(n)&&n>=0&&n<=tasks[i][2][r]&&(i===conflictIndex?conflictScale(tasks[i][2][r]).some(([v])=>v===n):Number.isInteger(n));
// Allow typing either a Polish decimal comma or a decimal point.
function readScoreField(el){
  const raw=el.value.trim();
  if(raw==='')return el.dataset.zeroEdit==='1'?0:undefined;
  if(!/^\d+(?:[.,]\d+)?$/.test(raw))return NaN;
  return Number(raw.replace(',','.'));
}
function bindScoreField(el,onChange,getRole,tasks){
  el.addEventListener('focus',()=>{
    if(el.value.trim()==='0'){el.dataset.zeroEdit='1';el.value='';}
    else el.select();
  });
  el.addEventListener('input',()=>{
    if(el.value.trim()!=='')delete el.dataset.zeroEdit;
    onChange();
  });
  el.addEventListener('blur',()=>{
    const n=readScoreField(el);
    if(validScore(Number(el.dataset.score),getRole(),n,tasks))el.value=fmt(n);
    delete el.dataset.zeroEdit;
    onChange();
  });
}
const legacyTitles={0:'Dostępność i aktywne wsparcie społeczności na Discordzie',1:'Pomoc użytkownikom na Discordzie',5:'Ugaszanie kłótni i drażliwych tematów na Discordzie',27:'Bonus za aktywność na Discordzie'};
const amount=n=>n>=90?200:n>=75?100:n>=50?50:0;const now=new Date(), plParts=()=>Object.fromEntries(new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Warsaw",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date()).map(x=>[x.type,x.value])), current=plParts().year+'-'+(Math.floor((Number(plParts().month)-1)/2)+1);let period=current,tab='mine',uid,admin,api,dialog,accounts=[],selected='',scope='period',year=now.getFullYear();
const label=p=>months[Number(p.split('-')[1])-1]+' '+p.split('-')[0];
const activePeriod=current<'2027-1'?'2027-1':current;
const validPeriod=p=>typeof p==='string' && /^\d{4}-[1-6]$/.test(p) && p>='2027-1' && p<=activePeriod;
const periods=()=>Array.from({length:Math.max(0,Number(activePeriod.split('-')[0])-2027+1)},(_,i)=>2027+i).flatMap(y=>months.map((_,i)=>y+'-'+(i+1))).filter(validPeriod);
let personalPeriods=[],rankRows=[],rankPeriods=[],chosenYear='',renderVersion=0,generalRole=null;
const yearsOf=ps=>[...new Set(ps.map(p=>p.split('-')[0]))].sort().reverse();
const available=()=>{const ps=tab==='rank'?rankPeriods:admin&&['admin','delivery'].includes(tab)?periods():personalPeriods;return ps.length?ps:['2027-1'];};
const deadline=(p,day)=>{const [y,n]=p.split('-').map(Number);return `${y+(n===6?1:0)}-${String(n===6?1:n*2+1).padStart(2,'0')}-${String(day).padStart(2,'0')}`;};
const today=()=>{const p=plParts();return `${p.year}-${p.month}-${p.day}`;};
const expired=(p,day)=>today()>deadline(p,day);const dateLabel=d=>d.split('-').reverse().join('.');
const icons={Discord:'💬',Transmisja:'🎥',Ogólne:'🤝',Eventy:'🎮',Bonus:'⭐'};
const meter=(n,max=100)=>`<div class="bmeter" role="progressbar" aria-valuenow="${Number(n)}" aria-valuemax="${Number(max)}"><i style="width:${Math.max(0,Math.min(100,n/max*100))}%"></i></div>`;
const stats=(n)=>`<div class="bstats"><div class="bcard"><small>🏆 Zdobyte punkty</small><div class="bnumber">${fmt(n)}<small>/100</small></div>${meter(n)}</div><div class="bcard"><small>🎁 Wartość premii</small><div class="bnumber">${amount(n)} <small>zł</small></div></div></div>`;
const schedule=()=>`<div class="bstats bdates"><div class="bcard"><small>📋 Wystawienie ocen</small><strong>${dateLabel(deadline(period,5))}</strong><small>${expired(period,5)?'Termin minął':'Do 23:59'}</small></div><div class="bcard"><small>🎁 Wybór nagrody</small><strong>${dateLabel(deadline(period,15))}</strong><small>${expired(period,15)?'Termin minął':'Do 23:59 · czas polski'}</small></div></div>`;
const ref=(c,id)=>api.f.doc(api.db,c,id), get=async(c,id)=>(await api.f.getDoc(ref(c,id))).data(), list=async(c,...q)=>(await api.f.getDocs(api.f.query(api.f.collection(api.db,c),...q))).docs.map(d=>({...d.data(),id:d.id})), put=(c,id,v)=>api.f.setDoc(ref(c,id),v), key=(u=uid)=>period+'_'+u;
const defaults=['Paysafecard','Steam Card','Bon Empik','Bon Pyszne.pl','Bon Media Expert','Bon Sizeer'];const catalog=async()=> (await get('bonus_config','rewards'))?.items||defaults;
const btn=document.getElementById('bonusBtn');if(!btn)return;
function sync(){btn.hidden=!['admin','moderator'].includes(window.currentUserRole);btn.style.display=btn.hidden?'none':'';if(btn.hidden&&dialog?.open)dialog.close();}window.addEventListener('matt-auth-change',sync);sync();
const style=document.createElement('style');style.textContent=`#bonusDialog{width:min(1050px,96vw);max-height:90vh;background:#111216;color:#eee;border:1px solid #444;border-top:3px solid #ff2938;border-radius:12px;padding:24px;overflow:auto}#bonusDialog::backdrop{background:#000b}#bonusDialog button,#bonusDialog select,#bonusDialog input,#bonusDialog textarea{background:#202127;color:#eee;border:1px solid #454650;border-radius:6px;padding:10px;font:inherit}#bonusDialog button{cursor:pointer}#bonusDialog button.active,#bonusDialog button.primary{background:#d92335;color:white}#bonusDialog .brow{display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin:10px 0}#bonusDialog .bitem{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:10px;border-bottom:1px solid #303138}#bonusDialog h3{color:#ff5964;margin:20px 0 8px}#bonusDialog .bwarn{background:#392b1e;padding:15px;border-radius:8px}#bonusDialog textarea{width:100%;box-sizing:border-box}#bonusDialog .bitem input{width:75px}#bonusDialog small{color:#aaa}#bonusDialog .bcard{padding:16px;background:#1a1b20;border-radius:8px;margin:12px 0}`;style.textContent+=`#bonusDialog{width:min(1120px,96vw);padding:clamp(12px,3vw,30px);box-sizing:border-box;font-family:inherit;box-shadow:0 24px 90px #0009}#bonusDialog h2{font-size:clamp(20px,3vw,28px);margin:0}#bonusDialog #bnav{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:8px;margin:20px 0}#bonusDialog #bnav button{display:flex;flex-direction:column;align-items:center;gap:8px;min-height:76px;font-size:13px;font-weight:650}#bonusDialog #bnav button span{font-size:22px}#bonusDialog button:hover:not(:disabled){border-color:#ff5964}#bonusDialog button:focus-visible,#bonusDialog summary:focus-visible,#bonusDialog input:focus-visible,#bonusDialog select:focus-visible{outline:2px solid #ff5964;outline-offset:2px}#bonusDialog .bstats{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}#bonusDialog .bcard{border:1px solid #34353d;padding:18px;border-radius:12px}#bonusDialog .bstats .bcard{margin:0 0 12px;display:grid;gap:8px}#bonusDialog .bnumber{font-size:36px;font-weight:800;color:#ff5964;font-variant-numeric:tabular-nums}#bonusDialog .bnumber small{font-size:18px}#bonusDialog .bdates strong{font-size:20px}#bonusDialog .bmeter{height:8px;border-radius:10px;background:#353640;overflow:hidden}#bonusDialog .bmeter i{display:block;height:100%;background:linear-gradient(90deg,#c51f35,#ff646c);border-radius:10px}#bonusDialog details{border:1px solid #34353d;background:#191a20;border-radius:12px;margin:12px 0;overflow:hidden}#bonusDialog summary{cursor:pointer;padding:16px;list-style:none;display:grid;gap:9px}#bonusDialog summary::-webkit-details-marker{display:none}#bonusDialog summary .bheading{display:flex;align-items:center;gap:10px;font-weight:700}#bonusDialog summary .bheading:after{content:'＋';margin-left:auto;color:#aaa}#bonusDialog details[open] summary .bheading:after{content:'−'}#bonusDialog .bitem{padding:12px 16px;line-height:1.45}#bonusDialog .bitem strong{white-space:nowrap}#bonusDialog .bitem input{flex-shrink:0;width:68px;text-align:center}#bonusDialog .brewards{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px;margin:16px 0}#bonusDialog .breward{display:grid;justify-items:center;gap:8px;position:relative;padding:16px 8px;border:1px solid #454650;border-radius:12px;background:#202127;cursor:pointer;text-align:center}#bonusDialog .breward:has(input:checked){border-color:#ff5964;background:#3a2028}#bonusDialog .breward span{font-size:30px}#bonusDialog .breward input{width:auto}#bonusDialog .brank{display:grid;grid-template-columns:44px minmax(0,1fr) auto;align-items:center;gap:12px;padding:14px;border:1px solid #34353d;border-radius:12px;margin:8px 0;background:#1a1b20}#bonusDialog .brank .place{font-size:24px;text-align:center}#bonusDialog .brank strong{overflow-wrap:anywhere}#bonusDialog .brank .bmeter{margin-top:8px}#bonusDialog .bempty{text-align:center;padding:32px 16px;background:#1a1b20;border-radius:12px;color:#c5c5ce}#bonusDialog .bempty span{display:block;font-size:36px;margin-bottom:12px}#bonusDialog .badminsum{position:sticky;top:0;z-index:2;background:#22232a;padding:12px;border:1px solid #454650;border-radius:10px}#bonusDialog .badminsum h3{margin:0 0 8px}#bonusDialog pre{background:#101116;border:1px dashed #62636c;border-radius:8px;padding:16px;overflow-wrap:anywhere}#bonusDialog textarea{margin:6px 0}#bonusDialog .bwarn{border:1px solid #80613a;color:#ffe0ac} @media(max-width:550px){#bonusDialog .bnumber{font-size:28px}#bonusDialog .bcard{padding:12px}#bonusDialog .bitem{padding:10px}#bonusDialog .brank{grid-template-columns:32px minmax(0,1fr) auto;gap:6px}#bonusDialog .brow select{max-width:100%}}#bonusDialog .btiersection{margin:18px 0 22px}#bonusDialog .btiersection h3{font-size:19px;margin:0 0 5px;color:#f5f5f7}#bonusDialog .btiersection p{font-size:14px;color:#b9bbc4;margin:0 0 14px}#bonusDialog .btiergrid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}#bonusDialog .btier{--tier:#aeb1bc;background:#1c1d23;border:1px solid var(--tier);border-radius:12px;padding:16px 8px;display:flex;flex-direction:column;align-items:center;text-align:center;gap:7px;min-width:0;color:var(--tier)}#bonusDialog .btier.gold{--tier:#eac354;background:#282419}#bonusDialog .btier.silver{--tier:#d4dbe5;background:#22262d}#bonusDialog .btier.bronze{--tier:#d79a68;background:#2b211c}#bonusDialog .btiericon{font-size:25px;line-height:1.2}#bonusDialog .btiername{font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:.06em}#bonusDialog .btier strong{font-size:clamp(22px,3vw,34px);line-height:1.2;font-variant-numeric:tabular-nums;color:var(--tier)}#bonusDialog .btierpoints{border-top:1px solid var(--tier);padding-top:9px;width:90%;font-size:15px;font-weight:700;color:#f1f1f4}@media(max-width:650px){#bonusDialog .btiergrid{grid-template-columns:repeat(2,minmax(0,1fr))}}`;style.textContent+=`
#bonusDialog .bitem{display:grid;grid-template-columns:minmax(0,1fr) 118px;align-items:start;gap:14px;padding:17px 18px}
#bonusDialog .bitem:last-child{border-bottom:0}
#bonusDialog .bitem-special{grid-template-columns:minmax(0,1fr) 170px}
#bonusDialog .bitem-special .bscore-control select{max-width:170px}
#bonusDialog .bcriterion{min-width:0}
#bonusDialog .bcriterion-title{font-size:15px;line-height:1.45;font-weight:700;color:#f4f4f6;overflow-wrap:anywhere}
#bonusDialog .bcriterion-limit{display:inline-block;font-size:12px;color:#c5c6cf;margin-top:3px}
#bonusDialog button.binfo{display:inline-flex;vertical-align:middle;align-items:center;justify-content:center;width:22px;height:22px;padding:0;margin-left:7px;border-radius:50%;border:1px solid #757b8c;background:#242630;color:#d9dce6;font:700 13px/1 system-ui,sans-serif;cursor:help;box-sizing:border-box}
#bonusDialog button.binfo:hover,#bonusDialog button.binfo[aria-expanded="true"]{border-color:#ff5964;color:#fff;background:#4b222b}
#bonusDialog .binfo-tooltip{position:fixed;z-index:20;box-sizing:border-box;width:380px;max-width:calc(100vw - 24px);overflow:auto;overscroll-behavior:contain;border:1px solid #545866;border-top:2px solid #ff5964;border-radius:10px;padding:14px 16px;background:#24262e;color:#f0f0f5;font-size:13px;font-weight:400;line-height:1.55;box-shadow:0 10px 32px #000b;text-align:left;overflow-wrap:anywhere}
#bonusDialog .binfo-tooltip[hidden]{display:none}
#bonusDialog .bexamples-label{display:block;color:#ff9ba2;font-weight:750;font-size:11px;letter-spacing:.045em;text-transform:uppercase;margin-bottom:8px}
#bonusDialog .binfo-tooltip ul{margin:0;padding-left:17px}
#bonusDialog .binfo-tooltip li+li{margin-top:7px}
@media(pointer:coarse){#bonusDialog button.binfo{width:28px;height:28px;font-size:15px;cursor:pointer}}
#bonusDialog .bscore-control{justify-self:end;text-align:right;min-width:0;width:100%;display:grid;gap:4px;justify-items:end}
#bonusDialog .bscore-control strong{font-size:17px;color:#f4f4f6;font-variant-numeric:tabular-nums;white-space:normal;overflow-wrap:anywhere}
#bonusDialog .bscore-control input,#bonusDialog .bscore-control select{box-sizing:border-box;width:100%;max-width:118px;min-width:0;text-align:center}
#bonusDialog .bscore-control input[aria-invalid="true"]{border-color:#ff5964;background:#382129}
#bonusDialog .bscore-control input:disabled{opacity:.7;cursor:not-allowed}
#bonusDialog .bscore-hint{max-width:170px;font-size:11px;text-align:right;line-height:1.4;color:#c5c6cf}

#bonusDialog .bguide{display:grid;gap:5px;margin-top:12px;padding:11px;background:#111216;border:1px solid #34353d;border-radius:8px;font-size:13px;color:#c5c6cf}
#bonusDialog .bguide-label{font-size:12px;color:#e3e3ea;font-weight:700;margin-bottom:3px}
#bonusDialog .bguide-row{display:grid;grid-template-columns:86px minmax(0,1fr);align-items:start;column-gap:9px}
#bonusDialog .bguide-row b{color:#f3f3f6;font-variant-numeric:tabular-nums}
#bonusDialog .bguide-note{margin-top:7px;color:#b8bbc7;font-size:12px}
#bonusDialog .bshared-note{background:#24212a;border:1px solid #61516a;border-radius:10px;padding:12px 14px;margin:12px 0;color:#e5d9ec;font-size:13px;line-height:1.5}
#bonusDialog .brole-row{align-items:flex-end}
#bonusDialog .brole-row label{display:grid;gap:5px;flex:1;min-width:0;color:#bfc0c9;font-size:13px}
#bonusDialog .brole-row select{width:100%;min-width:0}
#bonusDialog .bassigned-role{flex:1;min-width:0;display:grid;gap:4px;background:#1f2128;border:1px solid #444650;border-radius:8px;padding:10px 12px}
#bonusDialog .bassigned-role strong{font-size:15px;line-height:1.4;color:#f7f7fa;white-space:normal;overflow-wrap:anywhere}
#bonusDialog .bassigned-role small{font-size:11px;color:#bfc0c9}
@media(max-width:550px){#bonusDialog .bassigned-role{flex:1 1 100%}}

#bonusDialog .btip{font-size:13px;color:#bfc0c9;line-height:1.55;margin:10px 0}
#bonusDialog .bscore-control select:disabled{opacity:.7;cursor:not-allowed}
#bonusDialog .badminsum{top:0}
@media(max-width:550px){
 #bonusDialog .bitem{grid-template-columns:minmax(0,1fr) 78px;padding:12px 10px;gap:8px}
 #bonusDialog .bguide{padding:9px;grid-column:1/-1}
 #bonusDialog .bguide-row{grid-template-columns:65px minmax(0,1fr)}
 #bonusDialog .bitem-special{grid-template-columns:minmax(0,1fr)}
 #bonusDialog .bitem-special .bscore-control{justify-self:start;justify-items:start}
 #bonusDialog .bitem-special .bscore-control select{max-width:180px}
 #bonusDialog .brole-row label{flex:1 1 100%}
 #bonusDialog .bcriterion-title{font-size:14px}
}
`;document.head.append(style);
const opts=(a,v)=>a.map(([k,t])=>`<option value="${esc(k)}" ${String(k)===String(v)?'selected':''}>${esc(t)}</option>`).join('');const $=id=>dialog.querySelector('#'+id);const warning='<div class="bwarn"><strong>Nadal na Ciebie liczymy! ❤️</strong><p>Twój wynik w ostatnim okresie premiowym wyniósł poniżej 25%. Wiemy, że każdy ma swoje obowiązki i czasem potrzebuje odpoczynku. Jesteś ważną częścią MATT’s World i nie chcemy Cię tracić. Mamy nadzieję, że w kolejnym okresie uda Ci się bardziej zaangażować. Wierzymy w Ciebie!</p></div>';
// Only one tooltip is displayed, outside the scrolling criterion cards.
let infoAnchor=null,infoTip=null,infoPinned=false,infoTimer=0;
function closeInfo(){
  clearTimeout(infoTimer);infoTimer=0;
  if(infoAnchor){infoAnchor.setAttribute('aria-expanded','false');infoAnchor.removeAttribute('aria-describedby');}
  infoTip?.remove();infoAnchor=null;infoTip=null;infoPinned=false;
}
function positionInfo(){
  if(!infoAnchor?.isConnected||!infoTip){closeInfo();return;}
  const anchor=infoAnchor.getBoundingClientRect(),box=dialog.getBoundingClientRect();
  const left=Math.max(8,box.left+8),right=Math.min(window.innerWidth-8,box.right-8);
  const top=Math.max(8,box.top+8),bottom=Math.min(window.innerHeight-8,box.bottom-8);
  if(anchor.bottom<top||anchor.top>bottom){closeInfo();return;}
  const width=Math.min(380,Math.max(1,right-left));
  infoTip.style.width=width+'px';
  infoTip.style.maxHeight=Math.max(1,bottom-top)+'px';
  const height=infoTip.getBoundingClientRect().height,below=bottom-anchor.bottom-8,above=anchor.top-top-8;
  const placeBelow=height<=below||below>=above;
  const space=Math.max(1,placeBelow?below:above);
  // A tiny viewport might leave too little room next to the icon.
  const overlay=space<90;
  infoTip.style.maxHeight=(overlay?Math.max(1,bottom-top):space)+'px';
  const actualHeight=infoTip.getBoundingClientRect().height;
  infoTip.style.left=Math.max(left,Math.min(anchor.left,right-width))+'px';
  infoTip.style.top=(overlay?top:placeBelow?anchor.bottom+8:Math.max(top,anchor.top-8-actualHeight))+'px';
}
function showInfo(anchor){
  clearTimeout(infoTimer);infoTimer=0;
  if(infoAnchor===anchor){positionInfo();return;}
  const template=anchor.nextElementSibling;
  if(!(template instanceof HTMLTemplateElement))return;
  closeInfo();
  infoAnchor=anchor;
  infoTip=document.createElement('div');infoTip.id='bonusExampleTooltip';
  infoTip.className='binfo-tooltip';infoTip.setAttribute('role','tooltip');
  infoTip.append(template.content.cloneNode(true));
  dialog.append(infoTip);
  anchor.setAttribute('aria-expanded','true');anchor.setAttribute('aria-describedby',infoTip.id);
  positionInfo();
}
function queueCloseInfo(){
  clearTimeout(infoTimer);
  if(!infoPinned)infoTimer=setTimeout(()=>{if(!infoPinned)closeInfo();},180);
}
function bindInfo(){
  // Delegation keeps tooltips working when the role or tab is rendered again.
  dialog.addEventListener('pointerover',e=>{
    if(e.pointerType==='touch')return;
    if(infoTip?.contains(e.target)){clearTimeout(infoTimer);return;}
    const anchor=e.target.closest?.('button.binfo');
    if(anchor)showInfo(anchor);
  });
  dialog.addEventListener('pointerout',e=>{
    if(e.pointerType==='touch'||!infoAnchor)return;
    const from=infoAnchor.contains(e.target)||infoTip?.contains(e.target);
    const to=infoAnchor.contains(e.relatedTarget)||infoTip?.contains(e.relatedTarget);
    if(from&&!to&&!infoAnchor.matches(':focus-visible'))queueCloseInfo();
  });
  dialog.addEventListener('focusin',e=>{
    const anchor=e.target.closest?.('button.binfo');
    if(anchor&&anchor.matches(':focus-visible'))showInfo(anchor);
    else if(infoAnchor&&!infoAnchor.contains(e.target)&&!infoTip?.contains(e.target))closeInfo();
  });
  dialog.addEventListener('focusout',e=>{
    if(infoAnchor?.contains(e.target)&&!infoAnchor.contains(e.relatedTarget)&&!infoPinned)queueCloseInfo();
  });
  dialog.addEventListener('click',e=>{
    const anchor=e.target.closest?.('button.binfo');
    if(anchor){
      if(infoAnchor===anchor&&infoPinned){closeInfo();return;}
      showInfo(anchor);if(infoAnchor===anchor)infoPinned=true;
    }else if(!infoTip?.contains(e.target))closeInfo();
  });
  dialog.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&infoAnchor){e.preventDefault();e.stopPropagation();closeInfo();}
  });
  dialog.addEventListener('cancel',e=>{if(infoAnchor){e.preventDefault();closeInfo();}});
  dialog.addEventListener('scroll',e=>{if(!infoTip?.contains(e.target))closeInfo();},true);
  dialog.addEventListener('toggle',e=>{if(!e.target.open&&e.target.contains(infoAnchor))closeInfo();},true);
  dialog.addEventListener('close',closeInfo);
  window.addEventListener('resize',()=>{if(infoAnchor)positionInfo();});
}
async function open(){api=await window.mattBonusDB();uid=api.auth.currentUser?.uid;admin=uid==='6UYgp0Lj7NMDRbIK3UBr40oNRLq2'||(window.currentUserRole==='admin'&&window.currentUserProfile?.must_complete_account!==true);if(!admin&&['admin','delivery','config'].includes(tab))tab='mine';if(!uid||!['admin','moderator'].includes(window.currentUserRole))return;document.getElementById('userMenu')?.classList.remove('show');if(!dialog){dialog=document.createElement('dialog');dialog.id='bonusDialog';document.body.append(dialog);bindInfo();}if(!dialog.open)dialog.showModal();await render();}btn.onclick=()=>open().catch(e=>alert(e.message));
async function render(){closeInfo();const version=++renderVersion;dialog.innerHTML='<div class="brow"><h2 style="flex:1">🎁 PREMIA MODERACJI</h2><button id="bclose">✕</button></div><div id="bnav" class="brow"></div><div id="bfilters"></div><div id="bbody">Ładowanie…</div>'; $('bclose').onclick=()=>dialog.close();const tabs=[['general','Punktacja ogólna'],['mine','Moja punktacja'],['claim','Odbiór nagrody'],['rank','Ranking moderacji'],...(admin?[['admin','Ocenianie'],['delivery','Realizacja nagród'],['config','Rodzaje nagród']]:[])];$('bnav').innerHTML=tabs.map(([k,t])=>`<button data-tab="${k}" class="${tab===k?'active':''}"><span aria-hidden="true">${({general:'📋',mine:'📊',claim:'🎁',rank:'🏆',admin:'✍️',delivery:'📦',config:'⚙️'})[k]}</span>${t}</button>`).join('');$('bnav').querySelectorAll('button').forEach(b=>b.onclick=()=>{tab=b.dataset.tab;render();});try{
if(!['general','config'].includes(tab)){
const rows=await list('bonus_rank');if(version!==renderVersion)return;
rankRows=rows.filter(r=>validPeriod(r.period));rankPeriods=[...new Set(rankRows.map(r=>r.period))].sort().reverse();personalPeriods=[...new Set(rankRows.filter(r=>r.uid===uid).map(r=>r.period))].sort().reverse();
const ps=available().slice().sort().reverse(),ys=yearsOf(ps);if(!ys.includes(chosenYear))chosenYear=ys[0]||'';const inYear=ps.filter(p=>p.startsWith(chosenYear+'-'));if(!inYear.includes(period))period=inYear[0]||'';year=Number(chosenYear);
const isRank=tab==='rank';$('bfilters').innerHTML=`${isRank?`<div class="brow"><label>Zakres rankingu <select id="scope">${opts([['period','Dwu miesięczny'],['year','Rok'],['all','Od początku']],scope)}</select></label></div>`:''}<div class="brow" ${isRank&&scope==='all'?'hidden':''}><label>Rok <select id="byear" ${ys.length?'':'disabled'}>${ys.length?opts(ys.map(y=>[y,y]),chosenYear):'<option>Brak ocen</option>'}</select></label><label ${isRank&&scope!=='period'?'hidden':''}>Okres premiowy <select id="bperiod" ${inYear.length?'':'disabled'}>${inYear.length?opts(inYear.map(p=>[p,months[Number(p.split('-')[1])-1]]),period):'<option>Brak okresów</option>'}</select></label></div>${period&&!isRank?schedule():''}`;
$('byear').onchange=e=>{chosenYear=e.target.value;period='';render();};$('bperiod').onchange=e=>{period=e.target.value;render();};if(isRank)$('scope').onchange=e=>{scope=e.target.value;render();};
if(!period&&!isRank){$('bbody').innerHTML=empty(admin&&['admin','delivery'].includes(tab)?'Pierwszy okres rozliczeniowy rozpocznie się 1 marca 2027 r.':'Nie masz jeszcze opublikowanych ocen. System premiowy startuje 1 stycznia 2027 r.','📅');return;}}
await content($('bbody'));}catch(e){if(version===renderVersion)$('bbody').textContent='Błąd: '+e.message;}}
function action(id,fn){$(id).onclick=async()=>{const b=$(id);b.disabled=true;try{await fn();await render();}catch(e){alert(e.message);b.disabled=false;}};}
function taskRows(r,s=[],edit=false,{sharedLocked=false,version=criteria.versionForRole(r),legacy=version<2}={}){
  const tasks=tasksFor(r,version);
  const cats=[...new Set(tasks.map(t=>t[0]))];
  if(edit){cats.splice(cats.indexOf('Bonus'),1);cats.unshift('Bonus');}
  return cats.map(cat=>{
    const entries=tasks.map((t,i)=>({t,i})).filter(x=>x.t[0]===cat);
    const max=entries.reduce((a,x)=>a+x.t[2][r],0);
    const n=entries.reduce((a,x)=>a+(Number.isFinite(s[x.i])?s[x.i]:0),0);
    return `<details data-category="${esc(cat)}" ${edit||cat==='Discord'?'open':''}><summary><div class="bheading">${icons[cat]||'📌'} ${esc(cat)} <small class="bcatcount">${edit||s.length?fmt(n)+' / ':''}${max} pkt</small></div>${edit||s.length?meter(n,max):''}</summary>${entries.map(({t,i})=>{
      const limit=t[2][r], value=s[i], old=legacy&&Object.hasOwn(legacyTitles,i);
      const title=old?legacyTitles[i]:t[1], examples=old||!t[3]?.length?'':`<button type="button" class="binfo" aria-label="Przykłady ocenianych działań: ${esc(title)}" aria-expanded="false">i</button><template><span class="bexamples-label">Przykłady ocenianych działań</span><ul>${t[3].map(x=>`<li>${esc(x)}</li>`).join('')}</ul></template>`;
      const isConflict=i===conflictIndex&&!old,isShared=i===sharedIndex&&!old;
      let control;
      if(edit){
        const chosen=validScore(i,r,value,tasks)?fmt(value):'';
        const permitted=isConflict?conflictScale(limit).map(([v])=>v).sort((a,b)=>a-b).map(fmt).join(' · '):'';
        control=`<input type="text" inputmode="${isConflict?'decimal':'numeric'}" autocomplete="off" spellcheck="false" aria-label="${esc(title)}" ${isConflict?'aria-describedby="bscoreHint'+i+'"':''} id="score${i}" data-score="${i}" value="${esc(chosen)}" ${isShared&&sharedLocked?'disabled':''}>${isConflict?`<small class="bscore-hint" id="bscoreHint${i}">Dozwolone: ${esc(permitted)}</small>`:''}`;
      }else{
        control=`<strong>${value===undefined?'':fmt(value)+' / '}${limit} pkt</strong>`;
      }
      const guide=isConflict?`<div class="bguide"><div class="bguide-label">Zasady przyznawania punktów</div>${conflictScale(limit).map(([v,p,desc])=>`<div class="bguide-row"><b>${fmt(v)} pkt · ${p}</b><span>${esc(desc)}</span></div>`).join('')}<div class="bguide-note">Liczą się sytuacje, w których moderator miał realną możliwość reakcji. Przy różnych reakcjach obowiązuje najniższy właściwy próg, bez sumowania kar. Jeżeli nie zareagowano na żadną kłótnię (nawet jeśli była tylko jedna), przyznaje się 0 pkt.</div></div>`:isShared?`<div class="bguide"><div class="bguide-label">Przykładowa skala wspólnego bonusu</div>${communityScale.map(([v,desc])=>`<div class="bguide-row"><b>${v} pkt</b><span>${esc(desc)}</span></div>`).join('')}<div class="bguide-note">Można przyznać również wartości pośrednie. Bonus wchodzi w limit 100 pkt i jest identyczny dla wszystkich moderatorów w danym okresie.</div></div>`:'';
      return `<div class="bitem ${isConflict||isShared?'bitem-special':''}"><div class="bcriterion"><div class="bcriterion-title">${esc(title)}${examples}</div><span class="bcriterion-limit">0–${limit} pkt</span></div><div class="bscore-control">${edit?'<small>'+ (isShared?'Wspólny bonus':'Przyznane pkt')+'</small>':''}${control}</div>${guide?'<div style="grid-column:1/-1">'+guide+'</div>':''}</div>`;
    }).join('')}</details>`;
  }).join('');
}
const empty=(msg,icon='📋')=>`<div class="bempty"><span>${icon}</span>${esc(msg)}</div>`;
async function content(body){if(tab==='general'){if(generalRole===null)generalRole=window.MattModeratorRoles.own??0;body.innerHTML='<section class="btiersection" aria-label="Progi premiowe"><h3>Progi premiowe</h3><p>Wysokość premii za zdobyte punkty w okresie rozliczeniowym.</p><div class="btiergrid"><div class="btier gold"><span class="btiericon" aria-hidden="true">🏆</span><span class="btiername">Złoty</span><strong>200 zł</strong><span class="btierpoints">90–100 pkt</span></div><div class="btier silver"><span class="btiericon" aria-hidden="true">🥈</span><span class="btiername">Srebrny</span><strong>100 zł</strong><span class="btierpoints">od 75 do poniżej 90 pkt</span></div><div class="btier bronze"><span class="btiericon" aria-hidden="true">🥉</span><span class="btiername">Brązowy</span><strong>50 zł</strong><span class="btierpoints">od 50 do poniżej 75 pkt</span></div><div class="btier none"><span class="btiericon" aria-hidden="true">—</span><span class="btiername">Bez premii</span><strong>0 zł</strong><span class="btierpoints">poniżej 50 pkt</span></div></div></section><select id="br">'+opts(roles.map((r,i)=>[i,r]),generalRole)+'</select><p class="btip">Każda rola ma 90 pkt za obowiązki oraz do 10 pkt wspólnego bonusu. W zwykłych kryteriach 0 pkt oznacza brak realizacji, maksymalna ocena oznacza regularne i rzetelne wykonywanie zadania, a oceny pośrednie odpowiadają stopniowi realizacji. Konflikty i bonus mają osobne zasady.</p>'+taskRows(generalRole);$('br').onchange=e=>{generalRole=+e.target.value;render();};return;}
if(tab==='mine'||tab==='claim'){const s=await get('bonus_results',key());if(!s?.published){body.innerHTML=empty('Brak zatwierdzonej oceny w tym okresie.','📊');return;}if(tab==='mine'){body.innerHTML=`${stats(s.total)}<p class="btip"><strong>Stanowisko w tym okresie: </strong>${esc(roles[s.role]||'Moderator')}</p><h3>Wyniki według kategorii</h3>${s.total<25?warning:''}${recordVersion(s)!==criteria.versionForRole(s.role)?'<p class="btip">Ocena według poprzednich zasad obowiązujących w momencie publikacji.</p>':''}${taskRows(s.role,s.scores,false,{version:recordVersion(s)})}`;return;}const claim=await get('bonus_claims',key()), delivery=await get('bonus_codes',key());if(delivery){body.innerHTML=`<h3>Twoja nagroda jest gotowa!</h3><p>${esc(claim?.reward)} · ${amount(s.total)} zł</p><pre style="white-space:pre-wrap">${esc(delivery.codes)}</pre><p>${esc(delivery.instructions)}</p><button id="copyCode">Kopiuj kody</button>`;$('copyCode').onclick=()=>navigator.clipboard.writeText(delivery.codes);return;}if(claim){body.textContent='Wybrano: '+claim.reward+' — oczekuje na przekazanie kodu.';return;}if(!amount(s.total)){body.textContent='Brak premii do odbioru.';return;}if(expired(period,15)){body.textContent='Termin wyboru nagrody minął. Skontaktuj się z administratorem w razie problemów.';return;}body.innerHTML=`${stats(s.total)}<h3>Wybierz swoją nagrodę</h3><div class="brewards">${(await catalog()).map((x,i)=>`<label class="breward"><span aria-hidden="true">${/steam/i.test(x)?'🎮':/pyszne/i.test(x)?'🍕':/empik/i.test(x)?'📚':/media/i.test(x)?'🎧':/sizeer/i.test(x)?'👟':/paysafe/i.test(x)?'💳':'🎁'}</span><strong>${esc(x)}</strong><input type="radio" name="breward" value="${esc(x)}" ${i===0?'checked':''}></label>`).join('')}</div><button class="primary" id="claim">Zgłoś odbiór</button>`;action('claim',()=>{if(expired(period,15))throw Error('Termin wyboru nagrody minął.');return put('bonus_claims',key(),{uid,period,reward:dialog.querySelector('input[name=breward]:checked').value});});return;}
if(tab==='rank'){const rows=rankRows;const sums=new Map();for(const r of rows){if(scope==='period'&&r.period!==period||scope==='year'&&!r.period.startsWith(year+'-'))continue;const old=sums.get(r.uid)||{name:r.name,total:0,count:0};old.total+=r.total;old.count++;sums.set(r.uid,old);}body.innerHTML=''+[...sums.values()].sort((a,b)=>b.total-a.total).map((r,i)=>`<div class="brank"><span class="place">${["🥇","🥈","🥉"][i]||i+1}</span><div><strong>${esc(r.name)}</strong><small> · ${r.count} okresów</small>${meter(r.total,Math.max(1,...[...sums.values()].map(x=>x.total)))}</div><strong>${fmt(r.total)} pkt</strong></div>`).join('');if(!sums.size)body.insertAdjacentHTML('beforeend',empty('Brak zatwierdzonych wyników.','🏆'));return;}
if(!admin)return;
if(tab==='config'){body.innerHTML='<p>Jeden rodzaj nagrody w każdym wierszu.</p><textarea id="items" rows="9">'+esc((await catalog()).join('\n'))+'</textarea><button id="save" class="primary">Zapisz katalog</button>';action('save',()=>{const items=[...new Set($('items').value.split('\n').map(x=>x.trim()).filter(Boolean))];if(!items.length||items.length>50)throw Error('Wprowadź 1–50 nagród.');return put('bonus_config','rewards',{items});});return;}
if(tab==='admin'){
  accounts=(await list('profiles')).filter(a=>a.role==='moderator'&&!a.account_trashed_at);
  if(!body.isConnected)return;
  if(!accounts.some(a=>a.id===selected))selected=accounts[0]?.id||'';
  if(!selected){body.textContent='Brak moderatorów.';return;}
  const a=accounts.find(a=>a.id===selected), evaluationPeriod=period, target=selected;
  const sharedRef=ref('bonus_config','community_'+evaluationPeriod);
  const scoreRef=ref('bonus_scores',key(target)), claimRef=ref('bonus_claims',key(target));
  const [s,assignment,claim,shared]=await Promise.all([
    get('bonus_scores',key(target)),get('bonus_assignments',target),get('bonus_claims',key(target)),get('bonus_config','community_'+evaluationPeriod)
  ]);
  if(!body.isConnected)return;
  // Przy ewentualnych ocenach opublikowanych przed aktualizacją zachowaj ich bonus.
  // Nie zmieniaj historycznych wypłat ani rozbieżnych wyników automatycznie.
  let legacyShared=null;
  if(!shared){
    const previous=await Promise.all(rankRows.filter(r=>r.period===evaluationPeriod).map(r=>get('bonus_scores',evaluationPeriod+'_'+r.uid)));
    if(!body.isConnected)return;
    const published=previous.filter(x=>x?.published);
    if(published.length){
      const values=[...new Set(published.map(x=>x.scores?.[sharedIndex]))];
      if(values.length!==1||!validScore(sharedIndex,0,values[0])){
        body.innerHTML='<div class="bwarn">W tym okresie istnieją wcześniejsze opublikowane oceny z różnymi bonusami. Nie można ustalić jednego bonusu bez weryfikacji historycznych wyników.</div>';
        return;
      }
      legacyShared={points:values[0],locked:true};
    }
  }
  const initialShared=shared||legacyShared;
  if(initialShared&&!validScore(sharedIndex,0,initialShared.points))throw Error('Nieprawidłowy wspólny bonus zapisany w tym okresie.');
  const sharedLocked=Boolean(initialShared?.locked);
  const validRole=window.MattModeratorRoles.valid;
  const assignedRole=validRole(assignment?.role)?assignment.role:null;
  const accountPicker=`<label>Moderator<select id="who">${opts(accounts.map(a=>[a.id,a.username||a.id]),target)}</select></label>`;
  if(assignedRole===null&&!s?.published){
    body.innerHTML=`<div class="brow brole-row">${accountPicker}</div><div class="bwarn"><strong>Moderator nie ma jeszcze wybranego stanowiska.</strong><p>Stanowisko musi zostać wybrane przy logowaniu lub nadane w Zarządzaniu kontami przed rozpoczęciem oceniania.</p></div>`;
    $('who').onchange=e=>{selected=e.target.value;render();};return;
  }
  const role=s?.published&&validRole(s.role)?s.role:assignedRole;
  if(!validRole(role)){body.innerHTML=`<div class="brow brole-row">${accountPicker}</div><div class="bwarn">Nieprawidłowa rola zapisana w ocenie. Sprawdź stanowisko moderatora.</div>`;$('who').onchange=e=>{selected=e.target.value;render();};return;}
  const draftRoleChanged=Boolean(s&&!s.published&&validRole(s.role)&&s.role!==role);
  // Nie zmieniaj kryteriów opublikowanego wyniku ani kolejności jego punktów.
  const schemaVersion=s?.published?Math.max(2,recordVersion(s)):criteria.versionForRole(role);
  const tasks=tasksFor(role,schemaVersion);
  const previousTasks=s&&validRole(s.role)?tasksFor(s.role,recordVersion(s)):null;
  const coordinatorMigration=Boolean(s&&!s.published&&previousTasks&&
    ((s.role===3&&recordVersion(s)===3)!==(role===3&&schemaVersion===3)));
  const initial=tasks.map((t,i)=>{
    if(i===sharedIndex)return initialShared?.points??0;
    const value=s?.scores?.[i];
    // Zmienione kryteria i limity wymagają ponownej, świadomej oceny.
    if(coordinatorMigration&&(!previousTasks[i]||previousTasks[i][1]!==t[1]||previousTasks[i][2][s.role]!==t[2][role]))return undefined;
    if(value===undefined)return i===conflictIndex?t[2][role]:0;
    if(!draftRoleChanged)return value;
    if(i===conflictIndex)return validScore(i,s.role,value,previousTasks)?value/previousTasks[i][2][s.role]*t[2][role]:undefined;
    return Number.isFinite(value)?Math.min(t[2][role],Math.max(0,value)):undefined;
  });
  const oldDraft=s&&recordVersion(s)<2;
  const historicalCoordinator=s?.published&&role===3&&recordVersion(s)<3;
  body.innerHTML=`<div class="brow brole-row">${accountPicker}<div class="bassigned-role"><small>Stanowisko punktacji</small><strong>${esc(roles[role])}</strong><small>${s?.published?"Stanowisko z opublikowanej oceny":"Stanowisko przypisane do konta"}</small></div></div>
    ${draftRoleChanged&&!coordinatorMigration?'<div class="bwarn">Stanowisko szkicu uległo zmianie. Punkty zostały dopasowane do nowych limitów. Zweryfikuj wszystkie kryteria przed zapisaniem.</div>':''}
    ${coordinatorMigration?'<div class="bwarn"><strong>Zmieniła się punktacja Koordynatora eventów.</strong> Dotychczasowe punkty pozostają w bazie do chwili zapisania nowej oceny. Uzupełnij puste pola zmienionych kryteriów i limitów. Niezmienione kryteria zachowują dotychczasowe wartości, a wspólny bonus pozostaje zgodny z ustawieniem okresu.</div>':''}
    ${historicalCoordinator?'<div class="btip">Opublikowana ocena zachowuje poprzednią punktację (18 pkt za eventy). Nowe oceny korzystają z aktualnych zasad.</div>':''}
    ${s?.published&&s.total<25?'<div class="bwarn">Moderator nie osiągnął minimalnego progu aktywności (25%). Rozważ rozmowę lub weryfikację uprawnień.</div>':''}
    ${expired(period,5)?'<div class="bwarn">Termin wystawienia ocen minął. Zapis po terminie wymaga potwierdzenia administratora.</div>':''}
    ${oldDraft?'<div class="bwarn">Wczytano ocenę zapisaną według poprzedniej punktacji. Sprawdź dwa nowe kryteria Discorda, wpisz właściwą punktację za reakcję na konflikty i zweryfikuj wspólny bonus przed zapisaniem.</div>':''}
    <div class="bshared-note"><strong>Wspólny bonus na okres: ${esc(label(evaluationPeriod))}</strong><br>${sharedLocked?'Bonus został zablokowany przy pierwszej publikacji, aby wszystkie oceny w okresie miały identyczną wartość.':'Ustaw bonus w pierwszej sekcji. Zapis oceny zapisze go dla wszystkich moderatorów w tym okresie. Pierwsza publikacja zablokuje wartość wspólnego bonusu.'}</div>
    <p class="btip">0 pkt oznacza brak realizacji zadania. Maksymalna ocena oznacza regularne i rzetelne wykonywanie zadania. Punkty pośrednie odpowiadają stopniowi realizacji. Konflikty i bonus mają osobne zasady.</p>
    <div class="badminsum"><h3 id="sum"></h3><div id="blivescore"></div></div><div id="btasks">${taskRows(role,initial,true,{sharedLocked,version:schemaVersion})}</div>
    <div class="brow"><button id="draft">Zapisz roboczo / otwórz ponownie</button><button id="publish" class="primary" ${period>=current?'disabled title="Publikacja po zakończeniu okresu"':''}>Zatwierdź i opublikuj</button></div>`;
  $('who').onchange=e=>{selected=e.target.value;render();};
  const readValues=()=>tasks.map((_,i)=>readScoreField($('score'+i)));
  const scores=()=>readValues().map((n,i)=>{if(!validScore(i,role,n,tasks))throw Error('Uzupełnij prawidłową punktację: '+tasks[i][1]);return n;});
  function sum(){
    const values=readValues(), invalid=values.findIndex((v,i)=>!validScore(i,role,v,tasks));
    values.forEach((v,i)=>$('score'+i).setAttribute('aria-invalid',String(!validScore(i,role,v,tasks))));
    const total=values.reduce((a,v,i)=>a+(validScore(i,role,v,tasks)?v:0),0);
    $('sum').textContent=fmt(total)+'/100 pkt · '+amount(total)+' zł'+(invalid>=0?' · ocena niepełna':'');
    $('blivescore').innerHTML=meter(total)+(invalid>=0?`<small>Uzupełnij: ${esc(tasks[invalid][1])}</small>`:'');
    body.querySelectorAll('details[data-category]').forEach(d=>{
      const ids=tasks.map((t,i)=>t[0]===d.dataset.category?i:-1).filter(i=>i>=0);
      const n=ids.reduce((a,i)=>a+(validScore(i,role,values[i],tasks)?values[i]:0),0),max=ids.reduce((a,i)=>a+tasks[i][2][role],0);
      d.querySelector('.bcatcount').textContent=fmt(n)+' / '+max+' pkt';
      d.querySelector('.bmeter').outerHTML=meter(n,max);
    });
  }
  function bindScores(){body.querySelectorAll('[data-score]').forEach(el=>bindScoreField(el,sum,()=>role,tasks));}
  bindScores();sum();
  const save=async published=>{
    if(claim)throw Error('Nagroda została już zgłoszona; ocena jest zablokowana.');
    if(!validPeriod(evaluationPeriod))throw Error('Wybrany okres nie jest dostępny.');
    if(published&&evaluationPeriod>=current)throw Error('Możesz zapisać ocenę roboczo już teraz. Publikacja będzie dostępna po zakończeniu okresu.');
    if(expired(evaluationPeriod,5)&&!confirm('Termin ocen minął. Czy na pewno zapisać ocenę po terminie?'))return;
    const points=scores(), chosenRole=role, commonPoints=points[sharedIndex], total=points.reduce((a,b)=>a+b,0),name=a.username||a.id;
    const id=evaluationPeriod+'_'+target, result={uid:target,period:evaluationPeriod,role:chosenRole,scores:points,total,published,name,schemaVersion};
    // Zmień również istniejące szkice, nie tylko ocenę aktualnie otwartego moderatora.
    // Nowe szkice zawsze wczytują bonus okresu z bonus_config.
    const otherDraftRefs=commonPoints!==(initialShared?.points??null)?
      (await list('bonus_scores',api.f.where('period','==',evaluationPeriod))).filter(row=>row.id!==id&&!row.published).map(row=>ref('bonus_scores',row.id)):[];
    const equalScore=(x,y)=>x===undefined||y===undefined?x===y:
      x.role===y.role&&x.total===y.total&&x.published===y.published&&x.schemaVersion===y.schemaVersion&&JSON.stringify(x.scores)===JSON.stringify(y.scores);
    // Jedna transakcja dla bonusu okresu, oceny i rankingu. Chroni przed
    // równoczesną publikacją z inną wartością bonusu w drugiej karcie.
    await api.f.runTransaction(api.db,async tx=>{
      const [currentShared,currentClaim,currentScore,currentAssignment,...otherDrafts]=await Promise.all([tx.get(sharedRef),tx.get(claimRef),tx.get(scoreRef),tx.get(ref('bonus_assignments',target)),...otherDraftRefs.map(r=>tx.get(r))]);
      if(!s?.published&&currentAssignment.data()?.role!==chosenRole)throw Error('Stanowisko moderatora zmieniło się w innym oknie. Otwórz ponownie ocenianie.');
      if(currentClaim.exists())throw Error('Nagroda została już zgłoszona; ocena jest zablokowana.');
      const latest=currentShared.data()||legacyShared;
      if(latest?.locked&&latest.points!==commonPoints)throw Error('Wspólny bonus został już zablokowany z inną wartością. Odśwież formularz.');
      if((latest?.points??null)!==(initialShared?.points??null)||(Boolean(latest?.locked)!==sharedLocked))throw Error('Wspólny bonus zmienił się w innym oknie. Otwórz ponownie ocenianie.');
      if(!equalScore(currentScore.data(),s))throw Error('Ocena zmieniła się w innym oknie. Otwórz ją ponownie.');
      tx.set(sharedRef,{points:commonPoints,locked:Boolean(latest?.locked||published)});
      otherDrafts.forEach((snap,i)=>{
        const draft=snap.data();
        if(!draft||draft.published||!Array.isArray(draft.scores)||!window.MattModeratorRoles.valid(draft.role)||draft.scores.length!==tasksFor(draft.role,recordVersion(draft)).length)return;
        const updated=draft.scores.slice();updated[sharedIndex]=commonPoints;
        tx.set(otherDraftRefs[i],{...draft,scores:updated,total:updated.reduce((sum,n)=>sum+n,0)});
      });
      tx.set(scoreRef,result);
      if(published){
        tx.set(ref('bonus_rank',id),{uid:target,period:evaluationPeriod,total,name});
        tx.set(ref('bonus_results',id),result);
      }else{
        tx.delete(ref('bonus_rank',id));tx.delete(ref('bonus_results',id));
      }
    });
  };
  action('draft',()=>save(false));action('publish',()=>save(true));return;
}

if(tab==='delivery'){const claims=(await list('bonus_claims')).filter(c=>c.period===period);body.innerHTML=claims.length?'':'Brak zgłoszeń.';for(const c of claims){const s=await get('bonus_scores',c.id),d=await get('bonus_codes',c.id);const el=document.createElement('div');el.className='bcard';el.innerHTML=`<h3>${esc(s?.name||c.uid)} — ${esc(c.reward)} · ${amount(s?.total||0)} zł</h3><p>${d?'Przekazano':'Oczekuje'}</p><textarea rows="3" placeholder="Kody (jeden w wierszu)">${esc(d?.codes||'')}</textarea><textarea rows="2" placeholder="Instrukcja realizacji">${esc(d?.instructions||'')}</textarea><button class="primary">Przekaż kod</button>`;body.append(el);el.querySelector('button').onclick=async()=>{const [codes,instructions]=[...el.querySelectorAll('textarea')].map(x=>x.value.trim());if(!codes)return alert('Wpisz kod.');try{await put('bonus_codes',c.id,{uid:c.uid,period:c.period,codes,instructions});await render();}catch(e){alert(e.message);}};}return;}}
})();
