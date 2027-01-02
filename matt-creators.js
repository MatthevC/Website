(() => {
 'use strict';
 // Set to the deployed private-license worker's PUBLIC_BASE; no key belongs here.
 const API='https://matt-world-creators.mateuszchrusciel95.workers.dev';
 const url=new URL(location.href), q=url.searchParams;
 const direct=q.get('mattCreator')==='1';
 const pairKey='matt-creator-pair-code';
 const rawPair=direct?q.get('pair'):null;
 if(rawPair&&/^[A-Za-z0-9_-]{16}$/.test(rawPair))sessionStorage.setItem(pairKey,rawPair);
 // Keep the pairing code out of the visible URL, history and referrer.
 if(direct&&q.has('pair')){
  const clean=new URL(url.href);clean.searchParams.delete('pair');
  history.replaceState(history.state,'',clean.pathname+clean.search+clean.hash);
 }
 let autoPairing=null;
 let pair=sessionStorage.getItem(pairKey)||'',root=null,opening=null,refreshTimer=null,busy=false,closed=false,previousFocus=null;
 const el=(tag,cls='',text='')=>{let e=document.createElement(tag);if(cls)e.className=cls;if(text)e.textContent=text;return e;};
 const button=(text,handler,kind='')=>{const b=el('button','mc-button '+kind,text);b.type='button';b.addEventListener('click',handler);return b;};
 const fmt=v=>v?new Date(v*1000).toLocaleString('pl-PL',{dateStyle:'short',timeStyle:'short'}):'—';
 const map={pending:'Oczekuje na zatwierdzenie',active:'Aktywny',blocked:'Zablokowany'};
 async function api(path,body){
  if(sessionStorage.getItem('matt_preview_as_moderator'))throw Error('Wyłącz podgląd konta.');
  const bridge=window.firebaseClient;
  if(!bridge?.auth?.getSession)throw Error('Logowanie strony jeszcze się ładuje.');
  const {data}=await bridge.auth.getSession(),token=data?.session?.access_token;
  if(!token)throw Error('Zaloguj się do własnego konta MATT’S WORLD.');
  const r=await fetch(API+path,{method:body===undefined?'GET':'POST',headers:{Authorization:'Bearer '+token,...(body===undefined?{}:{'Content-Type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body),cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer'});
  let result;try{result=await r.json();}catch{throw Error('Serwer licencji jest niedostępny.');}
  if(!r.ok||!result.ok)throw Error(result.error||'Nie udało się wykonać operacji.');
  return result;
 }
 function notify(text,error=false){
  if(!root)return;const e=root.querySelector('.mc-feedback');if(!e)return;e.textContent=text;e.classList.toggle('mc-error',error);
 }
 function close(){
  closed=true;clearInterval(refreshTimer);refreshTimer=null;root?.remove();root=null;
  document.body.classList.remove('mc-open');
  if(direct&&!opening){opening=button('Otwórz MATT Creator',mount,'primary mc-reopen');document.body.append(opening);}
  if(previousFocus?.isConnected)previousFocus.focus();
  else if(opening)opening.focus();
 }
 function section(title){const b=el('section','mc-section');b.append(el('h2','',title));return b;}
 function p(text,cls=''){return el('p',cls,text);}
 function stateTag(state){return el('span','mc-pill '+state,map[state]||state);}
 function act(text,fn,style=''){return button(text,async()=>{if(busy)return;busy=true;try{await fn();}catch(e){notify(e.message,true);}finally{busy=false;}},style);}
 function membership(me){
  const m=me.member,s=section('Twój profil twórcy');
  const top=el('div','mc-profile');top.append(el('strong','',m.label),stateTag(m.state));s.append(top);
  s.append(p(m.state==='pending'?'Twoje zgłoszenie zostało zarejestrowane. Aby uzyskać dostęp do MATT Creator Center, skontaktuj się z MatthevC, właścicielem MATT’S WORLD. Dostęp do oprogramowania zostanie udostępniony po zatwierdzeniu Twojego zgłoszenia.':m.state==='blocked'?'Właściciel zablokował licencję. Nie możesz uruchamiać funkcji MATT.':'Dostęp do wersji testowej aplikacji jest aktywny.'));
  if(m.state!=='active')return s;
  if(me.needsTwitch||!m.twitchLogin){
   s.append(p('Połącz własny kanał Twitch. Na tym etapie autoryzacja dotyczy identyfikacji kanału, bez uprawnień do moderowania.'));
  }else{
   s.append(el('div','mc-linked','Twitch: @'+m.twitchLogin));
   s.append(p(m.devicePaired?'Przypisany komputer: '+m.deviceLabel:'Brak przypisanego komputera.'));
  }
  const r=el('div','mc-actions');r.append(act(me.needsTwitch?'Połącz Twitch':'Zmień konto Twitch',async()=>{
   if(!me.needsTwitch&&!confirm('Zmiana Twitch zakończy wszystkie sesje aplikacji. Kontynuować?'))return;
   const result=await api('/site/twitch/start',{});
   if(!result.url.startsWith('https://id.twitch.tv/oauth2/authorize?'))throw Error('Nieprawidłowy adres Twitch.');
   location.assign(result.url);
  },'primary'));
  if(m.twitchId)r.append(act('Odłącz Twitch',async()=>{if(!confirm('Odłączyć Twitch i zakończyć sesje MATT?'))return;await api('/site/twitch/disconnect',{});await load();},'danger'));
  s.append(r);
  if(me.pendingTwitch){
   const b=el('div','mc-confirm');b.append(el('strong','','Potwierdź konto @'+me.pendingTwitch.login),p('Sprawdź, czy jest to Twój kanał. Zatwierdzenie zakończy poprzednie sesje.'));
   b.append(act('Potwierdzam ten kanał',async()=>{await api('/site/twitch/confirm',{link:me.pendingTwitch.link});await load();},'primary'));s.append(b);
  }else if(q.get('twitchResult')==='error')s.append(p('Autoryzacja Twitch nie powiodła się lub została anulowana.','mc-error'));
  return s;
 }
 async function pairing(me){
  if(!pair)return null;
  const s=section('Logowanie do aplikacji Windows');
  if(me.member.state==='pending'){s.append(p('Zatwierdzenie logowania na komputerze będzie możliwe po aktywacji licencji przez MatthevC i połączeniu konta Twitch. Jeżeli kod wygaśnie, wygeneruj nowy w aplikacji.'));return s;}
  if(me.member.state==='blocked'){s.append(p('Logowanie do aplikacji jest niedostępne. W sprawie dostępu skontaktuj się z MatthevC.'));return s;}
  if(me.member.state!=='active'||me.needsTwitch){s.append(p('Najpierw potwierdź połączenie z Twitch. Jeżeli kod wygaśnie, wygeneruj nowy w aplikacji.'));return s;}
  try{
   const r=await api('/site/pair?code='+encodeURIComponent(pair));
   s.append(el('strong','','Komputer: '+r.device));
   if(r.confirmed){sessionStorage.removeItem(pairKey);pair='';s.append(p('Logowanie zatwierdzone. Wróć do programu Windows.','mc-success'));}
   else if(r.trusted){
    const code=pair;
    // POST requires the authenticated site session; the server independently
    // verifies that this exact random device identity was previously paired.
    // Avoid duplicate requests if the site's auth event refreshes the panel.
    if(!autoPairing||autoPairing.code!==code){
     autoPairing={code,promise:api('/site/pair/resume',{code})};
    }
    try{await autoPairing.promise;if(pair===code){sessionStorage.removeItem(pairKey);pair='';}
     s.append(p('Zaufany komputer. Zalogowano automatycznie. Możesz wrócić do aplikacji Windows.','mc-success'));
    }catch(e){if(autoPairing?.code===code)autoPairing=null;throw e;}
   }
   else {
    s.append(p('Kod: '+r.code),p('Pierwsze logowanie na tym komputerze. Potwierdź wyłącznie logowanie, które samodzielnie rozpocząłeś. Kod wygaśnie o '+fmt(r.expires)+'.'));
    s.append(act('Zatwierdź ten komputer',async()=>{
    if(!confirm('Czy dane komputera i kod zgadzają się z Twoim oknem MATT?'))return;
    await api('/site/pair/approve',{code:pair});sessionStorage.removeItem(pairKey);pair='';
    await load();notify('Zatwierdzono. Wróć do aplikacji Windows.');
   },'primary'));}
  }catch(e){s.append(p(e.message,'mc-error'));s.append(act('Usuń stary kod',async()=>{pair='';sessionStorage.removeItem(pairKey);await load();}));}
  return s;
 }
 function admin(v){
  const s=section('Zarządzanie licencjami'),grid=el('div','mc-metrics');
  for(const [name,n] of [['Twórcy',v.counts.all_members],['Aktywne licencje',v.counts.active],['Online w aplikacji',v.counts.online],['Oczekujący',v.counts.pending],['Zablokowani',v.counts.blocked]]){
   const cell=el('div','mc-metric');cell.append(el('strong','',String(n||0)),el('span','',name));grid.append(cell);
  }
  s.append(grid,p('Online oznacza sygnał aplikacji z ostatnich 45 sekund. To nie jest monitoring aktywności innych aplikacji ani treści czatu.','mc-muted'));
  const search=el('input','mc-input');search.type='search';search.placeholder='Szukaj nazwy użytkownika lub Twitch…';search.setAttribute('aria-label','Szukaj twórców');s.append(search);
  const list=el('div','mc-memberlist');s.append(list);
  const paint=()=>{
   list.replaceChildren();let filtered=v.members.filter(m=>(m.label+' '+(m.twitch_login||'')).toLowerCase().includes(search.value.toLowerCase()));
   if(!filtered.length){list.append(p('Brak użytkowników.'));return;}
   for(const m of filtered){
    const row=el('article','mc-member');
    const main=el('div','mc-member-info'),head=el('div','mc-profile');head.append(el('strong','',m.label+(m.owner?' (właściciel)':'')),stateTag(m.state));main.append(head,p((m.twitch_login?'@'+m.twitch_login:'Twitch niepołączony')+' · '+(m.online?'Online':'Offline')+(m.device_label?' · '+m.device_label:'')),p('Ostatni sygnał: '+fmt(m.last_seen)+' | Ostatnia wizyta: '+fmt(m.last_login),'mc-muted'));row.append(main);
    if(!m.owner||m.device_label){
     const actions=el('div','mc-actions');
     const change=(op,question)=>async()=>{if(question&&!confirm(question))return;await api('/site/admin/change',{uid:m.uid,op});await load();notify('Zapisano zmianę dla '+m.label+'.');};
     if(!m.owner&&m.state!=='active')actions.append(act('Nadaj dostęp',change('approve','Nadać dostęp '+m.label+'?'),'primary'));
     if(!m.owner&&m.state!=='blocked')actions.append(act('Zablokuj',change('block','Zablokować wszystkie sesje MATT użytkownika '+m.label+'?'),'danger'));
     if(m.device_label)actions.append(act('Odłącz komputer',change('reset-device','Zakończyć sesje i umożliwić temu twórcy przypisanie innego komputera?')));
     row.append(actions);
    }
    list.append(row);
   }
  };
  search.addEventListener('input',paint);paint();
  const events=el('details','mc-events');events.append(el('summary','','Ostatnie zmiany dostępu'));
  const names=new Map(v.members.map(m=>[m.uid,m.label]));const labels={approve:'Nadano dostęp',block:'Zablokowano', 'reset-device':'Odłączono komputer',twitch_connected:'Połączono Twitch',twitch_disconnected:'Odłączono Twitch',device_approved:'Zatwierdzono komputer',session_started:'Logowanie do aplikacji'};
  for(const e of v.events)events.append(p(fmt(e.at)+' · '+(names.get(e.uid)||'Użytkownik')+' · '+(labels[e.action]||e.action)));
  s.append(events,p('Lista pokazuje do 500 ostatnio dodanych twórców i 50 ostatnich zmian dostępu.','mc-muted'));return s;
 }
 let generation=0;
 async function load(){
  const current=++generation;
  if(!root||closed)return;
  const content=root.querySelector('.mc-content');notify('Sprawdzam dostęp…');
  try{
   const me=await api('/site/me');if(current!==generation||!root)return;
   const nodes=[membership(me)],pairNode=await pairing(me);if(pairNode)nodes.push(pairNode);
   if(me.owner)nodes.push(admin(await api('/site/admin')));
   if(current!==generation||!root)return;content.replaceChildren(...nodes);notify('');
  }catch(e){if(current!==generation||!root)return;content.replaceChildren(p(e.message,'mc-error'),p('Jeśli nie jesteś zalogowany, zamknij panel, zaloguj się na matts-world.pl w standardowy sposób i otwórz go ponownie.'),button('Zamknij panel i wróć na stronę',close,'primary'));notify('');}
 }
 function mount(){
  if(root)return;
  previousFocus=document.activeElement;opening?.remove();opening=null;
  document.getElementById('userMenu')?.classList.remove('show');
  closed=false;root=el('div','mc-overlay');root.setAttribute('role','dialog');root.setAttribute('aria-modal','true');root.setAttribute('aria-labelledby','mc-title');
  const main=el('div','mc-shell');
  const h=el('div','mc-header'),branding=el('div','mc-brand');
  const title=el('h1','','CREATOR CENTER');title.id='mc-title';
  branding.append(el('span','mc-mark','MATT'),title,el('small','','MATT’S WORLD'));h.append(branding);
  const actions=el('div','mc-actions'),back=button('Wróć na stronę',close);actions.append(button('Odśwież',()=>{if(!busy)load();}),back);h.append(actions);
  const feedback=el('div','mc-feedback');feedback.setAttribute('aria-live','polite');
  main.append(h,p('MATT Creator Center 2.1: logowanie na zaufanym komputerze, licencje i połączenie Twitch.','mc-pilot'),feedback,el('div','mc-content'));
  root.append(main);document.body.append(root);document.body.classList.add('mc-open');back.focus();
  root.addEventListener('keydown',e=>{
   if(e.key==='Escape'){e.preventDefault();close();return;}
   if(e.key!=='Tab')return;
   const targets=[...root.querySelectorAll('button:not([disabled]),input:not([disabled]),summary,a[href]')].filter(n=>n.getClientRects().length);
   if(!targets.length)return;
   if(e.shiftKey&&document.activeElement===targets[0]){e.preventDefault();targets.at(-1).focus();}
   else if(!e.shiftKey&&document.activeElement===targets.at(-1)){e.preventDefault();targets[0].focus();}
  });
  load();
  refreshTimer=setInterval(()=>{if(!busy&&!document.hidden&&root?.querySelector('.mc-content')&&!root.contains(document.activeElement))load();},30000);
 }
 function start(){
  document.getElementById('mattCreatorMenuBtn')?.addEventListener('click',mount);
  if(direct)mount();
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
 window.addEventListener('matt-auth-change',()=>{if(root&&!closed){root.querySelector('.mc-content').replaceChildren();load();}});
})();
