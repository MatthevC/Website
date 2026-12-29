(() => {
  'use strict';
  const URL='https://matt-world-tracker.mateuszchrusciel95.workers.dev';
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fmt=v=>v?new Date(v).toLocaleString('pl-PL',{timeZone:'Europe/Warsaw',dateStyle:'short',timeStyle:'short'}):'Nie wykryto';
  const fmtSignal=v=>v&&Number.isFinite(Date.parse(v))?new Date(v).toLocaleString('pl-PL',{timeZone:'Europe/Warsaw',dateStyle:'short',timeStyle:'medium'}):'Brak';
  const num=v=>v==null?'—':Number(v).toLocaleString('pl-PL');
  const duration=v=>v==null?'—':Math.floor(v/3600)+' h '+Math.floor(v%3600/60)+' min';
  const roleLabels={moderator:'Moderator',vip:'VIP',viewer:'Widz',broadcaster:'Twórca',bot:'Bot'};
  const role=r=>roleLabels[r]||'Widz';
  const preview=()=>!!sessionStorage.getItem('matt_preview_as_moderator');
  let root=null,state=null,tab='overview',period='all',search='',rank='messages',page=0,detail='',busy=false,timer=null,scope=0,alerts=0,lastBadge=0,badgeBusy=false;
  let syncTimer=null,syncWatchId="",syncDeadline=0;
  const SYNC_WAIT=150000,SYNC_INTERVAL=15000;
  const setAlerts=n=>{alerts=n;window.dispatchEvent(new CustomEvent('matt-tracker-alerts'));};
  async function api(path,body){
    if(preview())throw new Error('Dane prywatne są niedostępne w trybie podglądu konta.');
    const {data}=await window.firebaseClient.auth.getSession();
    const token=data?.session?.access_token;if(!token)throw new Error('Zaloguj się ponownie.');
    const r=await fetch(URL+path,{method:body===undefined?'GET':'POST',headers:{Authorization:'Bearer '+token,...(body===undefined?{}:{'Content-Type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body),cache:'no-store'});
    let x;try{x=await r.json();}catch(_){throw new Error('Nieprawidłowa odpowiedź serwera TRACKER.');}
    if(!r.ok||!x.ok)throw new Error(x.error||'Nie udało się wykonać operacji.');
    x.receivedMono=performance.now();
    return x;
  }
  async function refreshBadge(){
    if(preview()||document.hidden||badgeBusy||Date.now()-lastBadge<300000)return;
    badgeBusy=true;lastBadge=Date.now();const previous=scope;
    try{const x=await api('/status');if(previous===scope)setAlerts(x.alerts?.length||0);}catch(_){}finally{badgeBusy=false;}
  }
  function unmount(){scope++;clearInterval(timer);timer=null;clearTimeout(syncTimer);syncTimer=null;syncWatchId='';syncDeadline=0;if(root)root.replaceChildren();root=null;state=null;busy=false;detail='';}
  function reset(){unmount();lastBadge=0;setAlerts(0);}
  function feedback(msg,error=false){root?.querySelectorAll('[data-tr-feedback]').forEach(el=>{el.textContent=msg;el.classList.toggle('error',error);});}
  async function load({quiet=false}={}){
    if(!root||busy)return;
    const generation=scope;busy=true;
    try{const x=await api('/panel');if(generation!==scope||!root)return;const completed=!!syncWatchId&&x.syncedRequest===syncWatchId;state=x;lastBadge=Date.now();setAlerts(x.alerts?.length||0);paint();watchSync();if(completed)syncFeedback();}
    catch(e){if(generation!==scope||!root)return;if(!state)root.innerHTML='<div class="mt-empty"><strong>Nie udało się otworzyć MATT TRACKER.</strong><p>'+esc(e.message)+'</p><button data-tr-action="refresh">Spróbuj ponownie</button></div>';else {updateSyncStatus();if(!quiet)feedback(e.message,true);}if(!state)root.querySelector('[data-tr-action]')?.addEventListener('click',()=>load());}
    finally{if(generation===scope)busy=false;}
  }
  async function mount(el){unmount();root=el;tab='overview';period='all';search='';rank='messages';supportView='active';listPrefs={};filters={};draft={};filterOpen=false;direction='desc';rankMetric='watchtimeSeconds';page=0;root.innerHTML='<div class="mt-empty">Ładowanie MATT TRACKER…</div>';await load();if(root===el)timer=setInterval(()=>{if(!document.hidden&&!detail&&!syncTimer&&!filterOpen)load({quiet:true});},120000);}
  async function change(path,data,message){
    if(busy||!root)return;
    const generation=scope;busy=true;feedback('Zapisywanie…');
    try{const x=await api(path,data);if(generation!==scope||!root)return;state=x;setAlerts(x.alerts?.length||0);paint();watchSync();feedback(message);}
    catch(e){if(generation===scope)feedback(e.message,true);}
    finally{if(generation===scope)busy=false;}
  }
  const metrics=u=>u?.[period]||{};
  const allUsers=()=>state?.report?.users?.filter(u=>!['bot','broadcaster'].includes(u.role))||[];
  const days=u=>u.lastSeen?Math.max(0,Math.floor((Date.now()-Date.parse(u.lastSeen))/86400000))+' dni':'Brak danych';
  const pending=()=>!!(state?.control?.enabled&&state.control.syncId&&state.syncedRequest!==state.control.syncId);
  const timedOut=()=>pending()&&syncWatchId===state.control.syncId&&performance.now()>=syncDeadline;
  function updateSyncStatus(){
    if(!root||!state)return;
    const s=status(),box=root.querySelector('.mt-status'),b=root.querySelector('[data-tr-action="sync"]');
    if(box){box.className='mt-status '+s[0];box.querySelector('strong').textContent=s[1];box.querySelector('div small').textContent=s[2];const stamps=box.querySelectorAll('.mt-status-right small');stamps[0].textContent='Ostatni sygnał: '+fmtSignal(state.status?.at);stamps[1].textContent='Raport: '+(state.publishedAt?fmtSignal(state.publishedAt):'Jeszcze nie opublikowano');if(stamps[2])stamps[2].textContent='Stan sprawdzono: '+fmtSignal(state.serverNow);}
    if(b){b.disabled=!state.control.enabled||(pending()&&!timedOut());b.textContent='⇄ '+(timedOut()?'Ponów synchronizację':pending()?'Synchronizacja oczekuje':'Synchronizuj teraz');}
  }
  function watchSync(){
    if(!pending()){clearTimeout(syncTimer);syncTimer=null;syncWatchId='';syncDeadline=0;return;}
    if(syncWatchId!==state.control.syncId){clearTimeout(syncTimer);syncTimer=null;syncWatchId=state.control.syncId;syncDeadline=performance.now()+SYNC_WAIT;}
    if(timedOut()){
      updateSyncStatus();
      feedback('Brak potwierdzenia synchronizacji. Sprawdź sygnał kolektora na komputerze i ponów próbę.',true);
      return;
    }
    if(!syncTimer)syncTimer=setTimeout(pollSync,SYNC_INTERVAL);
  }
  async function pollSync(){
    syncTimer=null;
    if(!root||!pending())return;
    if(document.hidden||busy){watchSync();return;}
    const generation=scope,target=syncWatchId;busy=true;
    try{
      const x=await api('/status');
      if(generation!==scope||!root)return;
      // Download the full report only when the requested report arrives, the control
      // changes, or the user's access changes. Never keep a more privileged report.
      if(x.syncedRequest===target||x.control.syncId!==target||!x.control.enabled||
         x.publishedAt!==state.publishedAt||JSON.stringify(x.access)!==JSON.stringify(state.access)){
        const full=await api('/panel');
        if(generation!==scope||!root)return;state=full;
        setAlerts(state.alerts?.length||0);lastBadge=Date.now();paint();
        if(state.syncedRequest===target)syncFeedback();
      }else{
        state={...state,...x,report:state.report};
        updateSyncStatus();
        feedback(status()[0]==='offline'?'Kolektor nie odpowiada. Polecenie oczekuje na jego połączenie.':'Oczekiwanie na raport z komputera…');
      }
    }catch(e){if(generation===scope)feedback('Nie można sprawdzić synchronizacji: '+e.message,true);}
    finally{if(generation===scope){busy=false;watchSync();}}
  }
  function status(){
    const s=state.status,c=state.control;
    // Cloudflare timestamps must be compared with the same server's clock,
    // never with the viewer's potentially incorrect Windows/browser clock.
    const now=Date.parse(state.serverNow);
    if(!Number.isFinite(now))return ['waiting','Stan niepotwierdzony','Brak czasu serwera. Zaktualizuj Worker MATT TRACKER i odśwież widok.'];
    if(Number.isFinite(state.receivedMono)&&performance.now()-state.receivedMono>180000)
      return ['waiting','Stan wymaga odświeżenia','Brak świeżego odczytu stanu z serwera. Odśwież widok.'];
    const fresh=v=>{const t=Date.parse(v);return Number.isFinite(t)&&now-t>=-10000&&now-t<=120000;};
    const signalFresh=fresh(s?.at),reportFresh=fresh(state.publishedAt);
    // Either a recent heartbeat or a recent accepted upload proves contact.
    // A report alone does not establish a current Twitch/EventSub connection.
    if(!signalFresh&&!reportFresh)return ['offline','Komputer offline','Serwer nie odebrał sygnału ani raportu przez ponad 2 minuty.'];
    if(!signalFresh)return ['waiting','Komputer odpowiada','Odebrano świeży raport; oczekiwanie na aktualny sygnał stanu kolektora.'];
    if(s.epoch!==c.epoch||s.recording!==c.enabled)return ['waiting','Polecenie oczekuje','Bot zastosuje ustawienie przy kolejnym połączeniu.'];
    if(!c.enabled)return ['offline','Monitorowanie wyłączone','Komputer połączony. Dane historyczne pozostają dostępne.'];
    if(!s.connected||s.error)return ['waiting','Ograniczone działanie',s.error||'Komputer połączony; oczekiwanie na połączenie z Twitch.'];
    return ['online',s.live?'Transmisja trwa':'Bot gotowy',s.live?'Zbieranie danych lokalnie.':'Komputer połączony. Oczekiwanie na transmisję.'];
  }
  const lifetimeKeys=['watchtimeSeconds','followAge','subMonths','giftKnown','activeGifts','bitsKnown','subActive','subTier','subGifted'];
  const activityKeys=['messages','seconds','streams','lurks','missedStreams','lastSeen','lastMessage','watchtimeSeconds','followAge'];
  const supportKeys=['subActive','subTier','subGifted','subMonths','activeGifts','giftKnown','gifts','bitsKnown','bits'];
  const metricNames={name:'Użytkownik',role:'Ranga',lastSeen:'Ostatnio wykryty',lastMessage:'Ostatnia wiadomość',watchtimeSeconds:'Watchtime łącznie',followAge:'Followage',messages:'Wiadomości',seconds:'Czas na czacie (szac.)',streams:'Transmisje',lurks:'Lurki',missedStreams:'Pominięte transmisje',gifts:'Gifty zarejestrowane',bits:'Bitsy zarejestrowane',subMonths:'Ujawniony staż suba',giftKnown:'Znane łączne gifty',bitsKnown:'Bitsy łącznie (Twitch)',activeGifts:'Aktywne podarowane suby',subActive:'Subskrypcja',subTier:'Poziom suba',subGifted:'Sub podarowany',days:'Dni nieobecności',title:'Transmisja',start:'Rozpoczęcie',end:'Zakończenie',users:'Osoby',complete:'Pomiar',position:'Pozycja'};
  const watchDuration=v=>v==null?'Brak danych':Math.floor(v/3600).toLocaleString('pl-PL')+' h '+Math.floor(v%3600/60)+' min '+Math.floor(v%60)+' s';
  const dateValue=v=>{const t=Date.parse(v);return Number.isFinite(t)?t:null;};
  const followSeconds=u=>{
    const from=dateValue(u.followedAt),now=dateValue(state?.serverNow);
    return u.isFollowing===true&&from!==null&&now!==null?Math.max(0,Math.floor((now-from)/1000)):null;
  };
  const followAge=u=>u.isFollowing===false?'Nie obserwuje':followSeconds(u)==null?'Brak danych':Math.floor(followSeconds(u)/86400).toLocaleString('pl-PL')+' dni '+Math.floor(followSeconds(u)%86400/3600)+' h';
  const followDate=u=>u.isFollowing===false?'Nie obserwuje':u.isFollowing===true&&u.followedAt?fmt(u.followedAt):'Brak danych';
  const boolValue=v=>typeof v==='boolean'?(v?1:0):null;
  const numberValue=v=>typeof v==='number'&&Number.isFinite(v)?v:null;
  const metricValue=(u,k)=>{
    if(k==='name')return u.name||u.login||'';
    if(k==='role')return role(u.role);
    if(k==='title')return u.title||'Transmisja';
    if(['lastSeen','lastMessage','start','end'].includes(k))return dateValue(u[k]);
    if(k==='followAge')return followSeconds(u);
    if(['subActive','subGifted'].includes(k))return boolValue(u[k]);
    if(k==='subTier')return u.subTier?Number(u.subTier):null;
    if(k==='complete')return u.end?boolValue(u.complete):null;
    if(tab==='streams')return numberValue(u[k]);
    if(lifetimeKeys.includes(k)||['missedStreams','days'].includes(k))return numberValue(u[k]);
    return numberValue(metrics(u)[k]);
  };
  const options=(xs,value)=>xs.map(([v,l])=>'<option value="'+esc(v)+'" '+(v===value?'selected':'')+'>'+esc(l)+'</option>').join('');
  const pill=(name,cls='')=>'<span class="mt-pill '+cls+'">'+esc(name)+'</span>';
  const periods=[['all','Od uruchomienia'],['month','Bieżący miesiąc'],['year','Bieżący rok']];
  const roles=[['','Wszystkie'],['moderator','Moderator'],['vip','VIP'],['viewer','Widz']];
  const follows=[['','Wszyscy'],['yes','Obserwuje'],['no','Nie obserwuje'],['unknown','Brak danych']];
  const yesNo=[['','Wszystkie'],['yes','Tak'],['no','Nie'],['unknown','Brak danych']];
  let supportView='active',listPrefs={},filters={},draft={},filterOpen=false,direction='desc',rankMetric='watchtimeSeconds';
  const defaultSort=t=>({people:'watchtimeSeconds',lurkers:'lurks',staff:'lastSeen',support:'subActive',rankings:'metric',alerts:'days',streams:'start'}[t]||'messages');
  const currentMetric=()=>rankMetric==='metric'?'watchtimeSeconds':rankMetric;
  const sortLabel=k=>metricNames[k==='metric'?currentMetric():k]||k;
  const compare=(x,y,dir)=>{
    const a=x==null||x==='',b=y==null||y==='';
    if(a||b)return a===b?0:a?1:-1; // Unknowns remain last in BOTH directions.
    const delta=typeof x==='number'&&typeof y==='number'?x-y:String(x).localeCompare(String(y),'pl',{numeric:true,sensitivity:'base'});
    return dir==='asc'?delta:-delta;
  };
  const stable=(a,b)=>String(a.login||a.title||a.id).localeCompare(String(b.login||b.title||b.id),'pl')||String(a.id).localeCompare(String(b.id));
  const selectBool=(value,want)=>!want||want==='yes'&&value===true||want==='no'&&value===false||want==='unknown'&&value==null;
  const dayString=v=>dateValue(v)==null?null:new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Warsaw',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(v));
  const numericRange=(key,label,scale=1,step='1')=>({key,label,kind:'number',step,get:u=>{const v=metricValue(u,key);return v==null?null:v/scale;}});
  const dateRange=(key,label)=>({key,label,kind:'date',get:u=>dayString(u[key])});
  function rangeGroups(){
    if(tab==='streams')return [{title:'Transmisja',items:[dateRange('start','Data rozpoczęcia'),dateRange('end','Data zakończenia'),numericRange('users','Liczba osób'),numericRange('messages','Wiadomości'),numericRange('lurks','Lurki')]}];
    const groups=[
      {title:'Obserwowanie i czas',items:[numericRange('watchtimeSeconds','Watchtime łącznie (h)',3600,'any'),numericRange('followAge','Followage (dni)',86400,'any'),numericRange('seconds','Czas Trackera (h)',3600,'any')]},
      {title:'Aktywność',items:[dateRange('lastSeen','Ostatnio wykryty'),dateRange('lastMessage','Ostatnia wiadomość'),numericRange('messages','Wiadomości'),numericRange('streams','Transmisje'),numericRange('lurks','Lurki'),numericRange('missedStreams','Pominięte transmisje'),...(tab==='alerts'?[numericRange('days','Dni nieobecności')]:[])]}
    ];
    if(state.access.support)groups.push({title:'Subskrypcje i wsparcie',items:[numericRange('subMonths','Staż suba (mies.)'),numericRange('activeGifts','Aktywne podarowane suby'),numericRange('giftKnown','Znane łączne gifty'),numericRange('gifts','Gifty zarejestrowane'),numericRange('bitsKnown','Bitsy łącznie (ranking Twitch)'),numericRange('bits','Bitsy zarejestrowane')]});
    return groups;
  }
  function selectGroups(){
    if(tab==='streams')return [{key:'coverage',label:'Pomiar',values:[['','Wszystkie'],['full','Pełny'],['partial','Niepełny'],['live','W toku']]}];
    return [
      {key:'role',label:'Ranga',values:roles},
      {key:'follow',label:'Obserwowanie',values:follows},
      {key:'presence',label:'Wykrycie na czacie',values:[['','Wszyscy'],['yes','Wykryto'],['no','Jeszcze nie wykryto']]},
      {key:'messageState',label:'Wiadomość',values:[['','Wszyscy'],['yes','Ma wiadomość'],['no','Nie wykryto wiadomości']]},
      ...(state.access.support?[
        {key:'sub',label:'Subskrypcja',values:[['','Wszyscy'],['yes','Aktywna'],['no','Nieaktywna'],['unknown','Brak danych']]},
        {key:'tier',label:'Poziom suba',values:[['','Wszystkie'],['1000','Tier 1'],['2000','Tier 2'],['3000','Tier 3']]},
        {key:'gifted',label:'Rodzaj suba',values:[['','Wszystkie'],['yes','Podarowany'],['no','Niepodarowany'],['unknown','Brak danych']]},
        {key:'bitsState',label:'Ranking Bitsów Twitch',values:[['','Wszyscy'],['known','Jest w rankingu'],['unknown','Brak wpisu w rankingu']]}
      ]:[])
    ];
  }
  function sortKeys(){
    if(tab==='streams')return ['title','start','end','users','lurks','messages','complete'];
    if(tab==='rankings')return ['metric','position','name','role','lastSeen'];
    if(tab==='alerts')return ['name','role','lastSeen','days','missedStreams'];
    if(tab==='support')return ['name','role',...supportKeys,'lastSeen','watchtimeSeconds','followAge'];
    return ['name','role',...activityKeys];
  }
  function rankingKeys(){return [...activityKeys.filter(k=>!['lastSeen','lastMessage'].includes(k)),...(state.access.support?supportKeys.filter(k=>!['subActive','subTier','subGifted'].includes(k)):[])];}
  function sourceNote(r){
    const wOK=r.watchtimeStatus==='ok',fOK=r.followageStatus==='ok';
    const w=wOK?fmtSignal(r.watchtimeExportedAt):'ostatni dostępny: '+fmtSignal(r.watchtimeExportedAt);
    const f=fOK?fmtSignal(r.followageCheckedAt):'ostatni dostępny: '+fmtSignal(r.followageCheckedAt);
    return '<details class="mt-note"'+(wOK&&fOK?'':' open')+'><summary><strong>Źródła danych</strong> · Watchtime: '+esc(w)+' · Followage: '+esc(f)+'</summary>'+
      (!wOK?'<p>Watchtime: '+(r.watchtimeStatus==='error'?'Błąd odczytu eksportu. Zachowano poprzednie dane.':'Brak aktualnego eksportu ze Streamer.bota.')+'</p>':'')+
      (!fOK?'<p>Followage: '+(r.followageStatus==='permission'?'Wymagana zgoda Twitch na odczyt obserwujących.':'Brak aktualnego odczytu z Twitcha.')+'</p>':'')+
      '<p>Watchtime łącznie pochodzi ze Streamer.bota i nie zależy od wybranego okresu. Tracker pokazuje osobno szacowany czas na czacie. Followage dotyczy aktualnego obserwowania. Ostatnie wykrycie obejmuje również konta na czacie bez wiadomości; nie dowodzi oglądania obrazu. Daty obecności i wiadomości są dostępne od uruchomienia Trackera.</p></details>';
  }
  const supportReasons={auth:'Wymagana ponowna autoryzacja Twitch',format:'Nieprawidłowa odpowiedź Twitch API',pagination:'Niepełna lista z Twitcha',limit:'Limit lokalnego raportu',http400:'Twitch odrzucił zapytanie (HTTP 400)',http401:'Brak autoryzacji lub zgody Twitch (HTTP 401)',http403:'Brak dostępu Twitch (HTTP 403)',http404:'Nie znaleziono źródła (HTTP 404)',http429:'Limit zapytań Twitch (HTTP 429)',http5xx:'Chwilowy błąd serwera Twitch',http:'Błąd HTTP Twitch',network:'Błąd połączenia z Twitch',database:'Błąd lokalnej bazy',internal:'Błąd kolektora'};
  function sourceState(r,kind){
    const sub=kind==='subs',status=sub?(r.subsFresh===true?'ok':r.subsStatus||'unknown'):r.bitsStatus||'unknown';
    const at=sub?r.subsCheckedAt:r.bitsCheckedAt,code=sub?r.subsError:r.bitsError,previous=at?' · Ostatni odczyt: '+fmtSignal(at):'';
    if(status==='ok')return 'Odczyt: '+fmtSignal(at);
    if(status==='partial')return 'Częściowy ranking'+previous;
    if(status==='error')return (supportReasons[code]||'Nie udało się odczytać danych')+previous;
    return 'Brak potwierdzonego odczytu'+previous;
  }
  function supportNote(r){
    const current=r.subsFresh===true,ok=r.bitsStatus==='ok',version=state.status?.collectorVersion||r.collectorVersion||0,worker=state.workerVersion||0;
    const updated=version>=8&&worker>=8;
    let hint=(!updated?'<p class="mt-support-warning"><strong>Aktualizacja wymagana:</strong> '+(version<8?'kolektor nie potwierdził v8. Sprawdź plik tracker.py w folderze zadania MATT TRACKER i uruchom kolektor ponownie. ':'')+(worker<8?'Worker nie potwierdził v8. Podmień worker.mjs i kliknij Deploy.':'')+'</p>':'');
    if(updated&&(!current||!ok))hint+='<p class="mt-support-warning">Jeśli ponowna synchronizacja nie pomoże, uruchom Sprawdz-wsparcie.cmd na komputerze. '+(['auth','http401','http403'].includes(r.subsError)||['auth','http401','http403'].includes(r.bitsError)?'Sprawdź też uprawnienia Twitch do odczytu subskrypcji i Bitsów.':'')+'</p>';
    return '<details class="mt-note"'+(current&&ok&&updated?'':' open')+'><summary><strong>Źródła wsparcia</strong> · '+(current&&ok?'Dane aktualne':'Wymagają sprawdzenia')+'</summary><div class="mt-source-grid"><div><strong>Subskrypcje</strong><small>'+esc(sourceState(r,'subs'))+'</small></div><div><strong>Bitsy</strong><small>'+esc(sourceState(r,'bits'))+'</small></div></div>'+hint+'<p>Suby: aktualna dostępna lista z Twitcha. Staż łączny odczytujemy z odznaki przy wiadomości, resubskrypcji lub CSV z Twitcha (Importuj-staz-subow.cmd). Pokazujemy ostatni znany odczyt, nie wyliczamy go z wieku konta. Brak danych nie oznacza zera. Aktywne podarowane suby nie oznaczają wszystkich prezentów w historii. Bitsy łącznie: suma widocznych wpisów w rankingu Twitch z całej historii (do 100 pozycji). Nie jest to pełna suma kanału, jeśli ranking jest niepełny. Dane Trackera nie są dodawane ponownie.</p><p class="mt-support-version">Kolektor: '+(version?'v'+esc(version):'starsza wersja')+' · Worker: '+(worker?'v'+esc(worker):'starsza wersja')+'</p></details>';
  }
  function supportCards(r,users,sum){
    const subCount=users.filter(u=>u.subActive===true).length;
    const subKnown=r.subsFresh===true||!!r.subsCheckedAt&&users.some(u=>u.subActive!==null&&u.subActive!==undefined);
    const bitsRows=users.filter(u=>typeof u.bitsKnown==='number'&&Number.isFinite(u.bitsKnown));
    const bitsKnown=bitsRows.length>0||r.bitsStatus==='ok'&&r.bitsLeaderboardCount===0;
    const historical=bitsRows.reduce((n,u)=>n+u.bitsKnown,0);
    return [
      ['Aktywne suby',subKnown?num(subCount):'—','✦',r.subsFresh?'Aktualna lista Twitch':subKnown?'Ostatni znany odczyt':'Brak odczytu'],
      ['Bitsy (ranking Twitch)',bitsKnown?num(historical):'—','◆',r.bitsStatus==='ok'?bitsRows.length+' osób w rankingu':r.bitsStatus==='partial'?'Częściowy ranking':bitsKnown?'Ostatni znany odczyt':'Brak odczytu'],
      ['Podarowane suby (Tracker)',num(sum('gifts')),'✦',''],
      ['Bitsy zarejestrowane (Tracker)',num(sum('bits')),'◆','']
    ];
  }
  function syncFeedback(){
    const r=state.report;
    if(state.access?.support&&r&&(r.subsFresh!==true||r.bitsStatus!=='ok'||(r.collectorVersion||0)<8||(state.workerVersion||0)<8)){
      feedback('Raport przesłany. Sprawdź status źródeł wsparcia w Przeglądzie lub Subskrypcjach i wsparciu.',true);
    }else feedback('Synchronizacja zakończona. Raport jest aktualny.');
  }
  function activeCount(){return Object.values(filters).filter(v=>v!==''&&v!=null).length+(period!=='all'&&!['alerts','streams'].includes(tab)?1:0);}
  function fieldSelect(key,label,values,value){return '<label>'+esc(label)+'<select name="'+esc(key)+'">'+options(values,value??'')+'</select></label>';}
  function rangeField(r){
    return '<div class="mt-range"><span>'+esc(r.label)+'</span><div class="mt-range-pair"><label><span>Od</span><input aria-label="'+esc(r.label+' od')+'" name="'+r.key+'Min" type="'+r.kind+'" '+(r.kind==='number'?'min="0" step="'+r.step+'" placeholder="Dowolnie"':'')+' value="'+esc(draft[r.key+'Min']||'')+'"></label><label><span>Do</span><input aria-label="'+esc(r.label+' do')+'" name="'+r.key+'Max" type="'+r.kind+'" '+(r.kind==='number'?'min="0" step="'+r.step+'" placeholder="Dowolnie"':'')+' value="'+esc(draft[r.key+'Max']||'')+'"></label></div></div>';
  }
  function filterPanel(){
    if(!filterOpen)return '';
    const p=tab!=='streams'&&tab!=='alerts',selects=selectGroups().map(f=>fieldSelect(f.key,f.label,f.values,draft[f.key])).join('');
    return '<form data-tr-filter-form class="mt-filter-panel"><div class="mt-filter-head"><h3>Filtry i sortowanie</h3><button type="button" data-tr-action="filters" aria-label="Zamknij filtry">×</button></div><div class="mt-filter-grid">'+selects+
      (p?fieldSelect('period','Okres aktywności',periods,draft.period||period):'')+
      (tab==='rankings'?fieldSelect('rankMetric','Kategoria rankingu',rankingKeys().map(k=>[k,metricNames[k]]),draft.rankMetric||rankMetric):'')+
      fieldSelect('sort','Sortuj według',sortKeys().map(k=>[k,k==='metric'?'Wartość rankingu':sortLabel(k)]),draft.sort||rank)+fieldSelect('direction','Kierunek',[['asc','Rosnąco'],['desc','Malejąco']],draft.direction||direction)+'</div>'+
      rangeGroups().map(g=>'<details class="mt-filter-group" '+(g.items.some(r=>draft[r.key+'Min']||draft[r.key+'Max'])?'open':'')+'><summary>'+esc(g.title)+'</summary><div class="mt-filter-grid">'+g.items.map(rangeField).join('')+'</div></details>').join('')+
      '<div class="mt-filter-error" data-tr-filter-error role="alert"></div><footer><button type="button" data-tr-action="clear-filters">Wyczyść filtry</button><button type="submit" class="mt-primary">Zastosuj</button></footer></form>';
  }
  function listToolbar(){
    const n=activeCount();
    const users=allUsers(),active=users.filter(u=>u.subActive===true).length,all=users.filter(supportUser).length;
    const supportSelector=tab==='support'?'<div class="mt-support-switch" role="group" aria-label="Zakres wsparcia"><button data-tr-support-view="active" aria-pressed="'+(supportView==='active')+'" class="'+(supportView==='active'?'active':'')+'">Aktywni subskrybenci <span>'+num(active)+'</span></button><button data-tr-support-view="all" aria-pressed="'+(supportView==='all')+'" class="'+(supportView==='all'?'active':'')+'">Całe wsparcie <span>'+num(all)+'</span></button></div>':'';
    return supportSelector+'<div class="mt-list-toolbar"><label class="mt-search"><span>Szukaj</span><input type="search" data-tr-search placeholder="'+(tab==='streams'?'Tytuł transmisji…':'Nick Twitch…')+'" value="'+esc(search)+'"></label><div class="mt-filter-square-wrap"><button type="button" data-tr-action="filters" class="mt-filter-square '+(n||filterOpen?'active':'')+'" title="Filtry i sortowanie" aria-label="Filtry i sortowanie'+(n?', aktywne: '+n:'')+'" aria-expanded="'+filterOpen+'"><span class="mt-filter-icon" aria-hidden="true"><i></i><i></i><i></i></span>'+(n?'<span class="mt-filter-count">'+n+'</span>':'')+'</button></div></div>'+filterPanel();
  }
  function matchesFilters(u,groups){
    if(tab==='streams'){
      if(filters.coverage&&filters.coverage!==(u.end?(u.complete?'full':'partial'):'live'))return false;
    }else{
      if(filters.role&&u.role!==filters.role)return false;
      if(!selectBool(u.isFollowing,filters.follow))return false;
      if(!selectBool(!!u.lastSeen,filters.presence)||!selectBool(!!u.lastMessage,filters.messageState))return false;
      if(state.access.support){
        if(!selectBool(u.subActive,filters.sub)||!selectBool(u.subGifted,filters.gifted))return false;
        if(filters.tier&&u.subTier!==filters.tier)return false;
        if(filters.bitsState&&(filters.bitsState==='known')!==(u.bitsKnown!=null))return false;
      }
    }
    for(const g of groups)for(const r of g.items){
      const min=filters[r.key+'Min'],max=filters[r.key+'Max'];
      if(!min&&!max)continue;
      const v=r.get(u);if(v==null)return false;
      const a=r.kind==='number'?Number(min):min,b=r.kind==='number'?Number(max):max;
      if(min&&v<a||max&&v>b)return false;
    }
    return true;
  }
  function supportUser(u){return u.subActive===true||u.subMonths!=null||u.giftKnown!=null||u.bitsKnown!=null||(u.activeGifts||0)>0||metrics(u).gifts>0||metrics(u).bits>0||u.all?.gifts>0||u.all?.bits>0;}
  function getRows(){
    const users=allUsers();
    let rows=tab==='streams'?(state.report.streams||[]):tab==='alerts'?(state.alerts||[]).map(x=>({...users.find(u=>u.id===x.id),...x})):users;
    if(tab==='staff')rows=rows.filter(u=>['moderator','vip'].includes(u.role));
    if(tab==='lurkers')rows=rows.filter(u=>metrics(u).lurks>0);
    if(tab==='support')rows=rows.filter(u=>supportView==='active'?u.subActive===true:supportUser(u));
    if(tab==='rankings')rows=rows.filter(u=>metricValue(u,currentMetric())!=null);
    const groups=rangeGroups(),q=search.trim().toLocaleLowerCase('pl').replace(/^@/,'');
    rows=rows.filter(u=>(!q||String(tab==='streams'?u.title:(u.name||'')+' '+(u.login||'')).toLocaleLowerCase('pl').includes(q))&&matchesFilters(u,groups));
    if(tab==='rankings'){
      rows.sort((a,b)=>compare(metricValue(a,currentMetric()),metricValue(b,currentMetric()),'desc')||stable(a,b));
      rows=rows.map((u,i)=>({...u,position:i+1}));
    }
    return rows.sort((a,b)=>compare(rank==='position'?a.position:metricValue(a,rank==='metric'?currentMetric():rank),rank==='position'?b.position:metricValue(b,rank==='metric'?currentMetric():rank),direction)||stable(a,b));
  }
  function valueLabel(u,k){
    const v=metricValue(u,k);
    if(k==='watchtimeSeconds')return watchDuration(v);
    if(k==='followAge')return followAge(u);
    if(k==='seconds')return duration(v);
    if(k==='lastSeen'||k==='lastMessage')return fmt(u[k]);
    return num(v);
  }
  function cellTime(u){return '<strong class="mt-value">'+esc(watchDuration(u.watchtimeSeconds))+'</strong><small>Tracker: '+esc(duration(metrics(u).seconds))+'</small>';}
  function cellFollow(u){return '<strong class="mt-value">'+esc(followAge(u))+'</strong>'+(u.isFollowing===true&&u.followedAt?'<small>'+esc(followDate(u))+'</small>':'');}
  function cellSub(u){return pill(u.subActive===true?'Aktywny':u.subActive===false?'Nieaktywny':'Nieznany',u.subActive?'good':'muted')+(u.subActive?'<small>'+esc((u.subTier?'Tier '+Number(u.subTier)/1000:'Poziom nieznany')+(u.subGifted===true?' · Podarowany':u.subGifted===false?' · Niepodarowany':''))+'</small>':'');}
  function tenureSource(u){return {badge:'Odznaka czatu',resub:'Resubskrypcja',csv:'CSV Twitch'}[u.subMonthsSource]||'Wcześniejszy odczyt';}
  function cellTenure(u){return u.subMonths==null?'<span class="mt-tenure-unknown" title="Twitch nie zwraca stażu na liście subskrypcji. Oczekiwanie na odznakę, resubskrypcję lub CSV.">Brak danych</span>':'<strong class="mt-value">'+esc(num(u.subMonths))+'</strong><small>'+esc(tenureSource(u))+'</small>';}
  function cellBits(u){return '<strong class="mt-value">'+esc(num(u.bitsKnown))+'</strong>'+(u.bitsRank!=null?'<small>Pozycja '+esc(num(u.bitsRank))+' w Twitch</small>':'<small>Brak danych z rankingu</small>')+'<small>Tracker: '+esc(num(metrics(u).bits))+'</small>';}
  function cellGifts(u){return '<strong class="mt-value">'+esc(num(u.activeGifts))+'</strong>'+'<small>Tracker: '+esc(num(metrics(u).gifts))+'</small><small>Znane łącznie: '+esc(num(u.giftKnown))+'</small>';}
  function columns(){
    const c=(k,label,render,title='')=>({k,label,render,title});
    const basic=[c('name','Użytkownik',u=>'<strong>'+esc(u.name||u.login)+'</strong><small>@'+esc(u.login)+'</small>'),c('role','Ranga',u=>pill(role(u.role),u.role)+((state.alerts||[]).some(x=>x.id===u.id)?pill('Alert','warn'):''))];
    const seen=c('lastSeen','Ostatnio wykryty',u=>esc(fmt(u.lastSeen))+'<small>'+esc(days(u))+'</small>','Również konta wykryte na czacie bez wiadomości');
    const info=c(null,'Informacje',u=>'<button class="mt-info" data-tr-person="'+esc(u.id)+'" aria-label="Informacje o '+esc(u.login)+'">ⓘ</button>');
    if(tab==='streams')return [c('title','Transmisja',u=>esc(u.title||'Transmisja')),c('start','Rozpoczęcie',u=>esc(fmt(u.start))),c('end','Zakończenie',u=>esc(u.end?fmt(u.end):'W toku')),c('users','Osoby',u=>num(u.users)),c('lurks','Lurki',u=>num(u.lurks)),c('messages','Wiadomości',u=>num(u.messages)),c('complete','Pomiar',u=>pill(u.end?(u.complete?'Pełny':'Niepełny'):'W toku',u.complete?'good':'muted'))];
    if(tab==='alerts')return [...basic,seen,c('days','Dni nieobecności',u=>num(u.days)),c('missedStreams','Pominięte',u=>num(u.missedStreams)),info];
    if(tab==='rankings')return [c('position','Pozycja',u=>num(u.position)),...basic,c('metric',metricNames[currentMetric()],u=>'<strong>'+esc(valueLabel(u,currentMetric()))+'</strong>'),seen,info];
    if(tab==='support')return [...basic,c('subActive','Sub',cellSub),c('subMonths','Staż (mies.)',cellTenure),c('activeGifts','Aktywne gifty',cellGifts),c('bitsKnown','Bitsy łącznie',cellBits),info];
    return [...basic,seen,c('lastMessage','Ostatnia wiadomość',u=>esc(fmt(u.lastMessage))),c('messages','Wiadomości',u=>num(metrics(u).messages)),c('watchtimeSeconds','Watchtime łącznie',cellTime),c('followAge','Followage',cellFollow),c('lurks','Lurki',u=>num(metrics(u).lurks)),c('missedStreams','Pominięte',u=>num(u.missedStreams)),info];
  }
  function drawRows(){
    const target=root?.querySelector('[data-tr-results]');if(!target)return;
    const rows=getRows(),cols=columns(),pages=Math.max(1,Math.ceil(rows.length/25));page=Math.min(Math.max(0,page),pages-1);
    const alertSet=new Set((state.alerts||[]).map(x=>x.id));
    const header=cols.map(c=>c.k?'<th aria-sort="'+(rank===c.k?(direction==='asc'?'ascending':'descending'):'none')+'"><button class="mt-sort-head '+(rank===c.k?'active':'')+'" data-tr-sort="'+esc(c.k)+'" title="'+esc(c.title||('Sortuj: '+c.label))+'">'+esc(c.label)+' <span aria-hidden="true">'+(rank===c.k?(direction==='asc'?'↑':'↓'):'↕')+'</span></button></th>':'<th>'+esc(c.label)+'</th>').join('');
    const content=rows.slice(page*25,(page+1)*25).map(u=>'<tr class="'+(alertSet.has(u.id)?'mt-flagged':'')+'">'+cols.map(c=>'<td>'+c.render(u)+'</td>').join('')+'</tr>').join('');
    target.innerHTML='<div class="mt-result-count">'+num(rows.length)+' '+(tab==='streams'?'transmisji':'osób')+' · '+esc(sortLabel(rank))+' '+(direction==='asc'?'↑':'↓')+(activeCount()?' · Filtry: '+activeCount():'')+'</div><div class="mt-table-wrap"><table><thead><tr>'+header+'</tr></thead><tbody>'+content+'</tbody></table></div>'+(rows.length?'':'<div class="mt-empty">Brak wyników.</div>')+'<div class="mt-pager"><button data-tr-action="prev" '+(!page?'disabled':'')+'>‹ Poprzednia</button><span>Strona '+(page+1)+' z '+pages+'</span><button data-tr-action="next" '+(page+1===pages?'disabled':'')+'>Następna ›</button></div>';
    target.querySelectorAll('[data-tr-sort]').forEach(x=>x.onclick=()=>{const k=x.dataset.trSort;if(rank===k)direction=direction==='asc'?'desc':'asc';else{rank=k;direction='asc';}page=0;drawRows();});
    target.querySelectorAll('[data-tr-person]').forEach(x=>x.onclick=()=>{detail=x.dataset.trPerson;paint();});
    target.querySelectorAll('[data-tr-action]').forEach(x=>x.onclick=()=>{page+=x.dataset.trAction==='prev'?-1:1;drawRows();});
  }
  function openFilters(){
    if(filterOpen){filterOpen=false;}
    else{draft={...filters,period,sort:rank,direction,rankMetric};filterOpen=true;}
    paint();
  }
  function applyFilters(e){
    e.preventDefault();const f=new FormData(e.target),values=Object.fromEntries(f);
    for(const g of rangeGroups())for(const r of g.items){
      const a=values[r.key+'Min'],b=values[r.key+'Max'];if(a&&b&&(r.kind==='number'?Number(a)>Number(b):a>b)){
        e.target.querySelector('[data-tr-filter-error]').textContent='Nieprawidłowy zakres: '+r.label+'. Wartość od nie może być większa od do.';return;
      }
    }
    if(['all','month','year'].includes(values.period))period=values.period;
    if(tab==='rankings'&&rankingKeys().includes(values.rankMetric))rankMetric=values.rankMetric;
    if(sortKeys().includes(values.sort))rank=values.sort;
    if(['asc','desc'].includes(values.direction))direction=values.direction;
    delete values.period;delete values.sort;delete values.direction;delete values.rankMetric;
    if(tab==='support'&&values.sub&&values.sub!=='yes')supportView='all';
    filters=Object.fromEntries(Object.entries(values).filter(([,v])=>v!==''));filterOpen=false;page=0;paint();
  }
  function setSupportView(v){supportView=v==='all'?'all':'active';delete filters.sub;draft={};filterOpen=false;page=0;paint();}
  function clearFilters(){filters={};period='all';draft={period,sort:rank,direction,rankMetric};page=0;paint();}
  function switchTab(t){
    listPrefs[tab]={filters:{...filters},period,search,rank,direction,rankMetric};
    tab=t;const pref=listPrefs[t]||{};filters=pref.filters||{};period=pref.period||'all';search=pref.search||'';rank=pref.rank||defaultSort(t);direction=pref.direction||'desc';rankMetric=pref.rankMetric||'watchtimeSeconds';filterOpen=false;draft={};detail='';page=0;paint();
  }

  function drawDetail(u){
    const support=state.access.support,ex=state.control.exceptions?.[u.id]||{},staff=['moderator','vip'].includes(u.role);
    return '<div class="mt-detail" role="dialog" aria-label="Informacje o użytkowniku"><div class="mt-detail-inner"><header><div><h3>'+esc(u.name||u.login)+'</h3><span>@'+esc(u.login)+' · '+esc(role(u.role))+'</span></div><button data-tr-action="close-detail" aria-label="Zamknij szczegóły">×</button></header><div class="mt-feedback" role="status" data-tr-feedback></div><div class="mt-details-grid">'+[
      ['Pierwsza wykryta obecność',fmt(u.firstSeen)],['Ostatnia wykryta obecność',fmt(u.lastSeen)],['Ostatnia wiadomość',fmt(u.lastMessage)],['Obecna ranga od wykrycia',fmt(u.roleSince)],['Dni od obecności',days(u)],['Pominięte transmisje z pełnym pomiarem',num(u.missedStreams)],['Wiadomości',num(metrics(u).messages)],['Czas na czacie (szac.)',duration(metrics(u).seconds)],['Watchtime (Streamer.bot)',watchDuration(u.watchtimeSeconds)],['Obserwuje od',followDate(u)],['Followage',followAge(u)],['Transmisje z wykryciem',num(metrics(u).streams)],['Transmisje bez wiadomości',num(metrics(u).lurks)],...(support?[['Subskrypcja',u.subActive==null?'Nieznana':u.subActive?'Aktywna '+(u.subTier||''):'Nieaktywna'],['Ujawniony staż suba',u.subMonths==null?'Brak danych':num(u.subMonths)+' mies.'],['Źródło i data stażu',u.subMonths==null?'Brak odczytu':tenureSource(u)+(u.subMonthsAt?' · '+fmt(u.subMonthsAt):'')],['Ostatnia znana seria subskrypcji',u.subStreak==null?'Brak danych':num(u.subStreak)+' mies.'],['Gifty zarejestrowane',num(metrics(u).gifts)],['Łączne gifty zgłoszone przez Twitch',num(u.giftKnown)],['Aktywne podarowane suby',num(u.activeGifts)],['Rodzaj suba',u.subGifted===true?'Podarowany':u.subGifted===false?'Niepodarowany':'Nieznany'],['Bitsy łącznie (Twitch)',num(u.bitsKnown)],['Pozycja w rankingu Bitsów',num(u.bitsRank)],['Bitsy zarejestrowane',num(metrics(u).bits)]]:[])
      ].map(([k,v])=>'<div><small>'+esc(k)+'</small><strong>'+esc(v)+'</strong></div>').join('')+'</div>'+
      (staff&&state.access.alerts?'<form data-tr-exception><h4>Alerty nieobecności</h4><label>Usprawiedliwienie do (włącznie)<input type="date" name="until" value="'+esc(ex.until||'')+'"></label><label class="mt-check"><input type="checkbox" name="disabled" '+(ex.disabled?'checked':'')+'> Wyłącz alerty dla tej osoby</label><p>Nie zmienia rangi ani zarejestrowanej aktywności.</p><button class="mt-primary" type="submit">Zapisz ustawienia</button><button type="button" data-tr-action="clear-exception">Usuń wyjątek</button></form>':'')+
      (state.access.admin?'<button class="mt-danger" data-tr-action="forget">Usuń i wyklucz dane z pomiaru</button>':'')+'</div></div>';
  }
  function paint(){
    if(!state||!root)return;
    const r=state.report,users=allUsers(),a=state.access,s=status(),list=state.alerts||[];
    const tabs=[['overview','Przegląd'],['people','Widzowie'],['lurkers','Lurkerzy'],['staff','Moderacja i VIP'],['alerts','Alerty'+(list.length?' ('+list.length+')':'')],...(a.support?[['support','Subskrypcje i wsparcie']]:[]),['rankings','Rankingi'],['streams','Transmisje']];
    if(tab==='watchtime')tab='people';
    if(!tabs.some(x=>x[0]===tab)){tab='overview';filterOpen=false;filters={};draft={};period='all';}
    root.innerHTML='<section class="mt"><header class="mt-head"><div><h2>MATT TRACKER</h2><p>Aktywność społeczności Twitch · MatthevC</p></div><div class="mt-actions"><button data-tr-action="refresh" title="Pobierz ostatni raport">↻ Odśwież widok</button>'+(a.control?'<button data-tr-action="sync" '+(!state.control.enabled||(pending()&&!timedOut())?'disabled':'')+'>⇄ '+(timedOut()?'Ponów synchronizację':pending()?'Synchronizacja oczekuje':'Synchronizuj teraz')+'</button><button class="'+(state.control.enabled?'mt-danger':'mt-primary')+'" data-tr-action="toggle">'+(state.control.enabled?'■ Zatrzymaj bota':'▶ Włącz bota')+'</button>':'')+'</div></header>'+
      '<div class="mt-status '+s[0]+'"><span class="mt-dot"></span><div><strong>'+esc(s[1])+'</strong><small>'+esc(s[2])+'</small></div><div class="mt-status-right"><small>Ostatni sygnał: '+fmtSignal(state.status?.at)+'</small><small>Raport: '+(state.publishedAt?fmtSignal(state.publishedAt):'Jeszcze nie opublikowano')+'</small><small>Stan sprawdzono: '+fmtSignal(state.serverNow)+'</small></div></div>'+
      '<div class="mt-feedback" role="status" data-tr-feedback></div><nav class="mt-tabs" aria-label="Statystyki">'+tabs.map(([k,t])=>'<button data-tr-tab="'+k+'" class="'+(tab===k?'active':'')+'" aria-pressed="'+(tab===k)+'">'+esc(t)+'</button>').join('')+'</nav><div data-tr-body></div>'+
      (detail&&users.some(u=>u.id===detail)?drawDetail(users.find(u=>u.id===detail)):'')+'</section>';
    const body=root.querySelector('[data-tr-body]');
    if(!r){body.innerHTML='<div class="mt-empty"><strong>Brak pierwszego raportu.</strong><p>Skonfiguruj kolektor na komputerze, włącz bota i prześlij raport po transmisji lub ręcznie.</p></div>';}
    else if(tab==='overview'){
      const sum=k=>users.reduce((n,u)=>n+(metrics(u)[k]||0),0);
      body.innerHTML='<div class="mt-period"><label>Okres <select data-tr-period>'+options([['all','Od uruchomienia'],['month','Bieżący miesiąc'],['year','Bieżący rok']],period)+'</select></label></div><div class="mt-cards">'+[
        ['Wykryci widzowie',num(users.filter(u=>metrics(u).streams||metrics(u).messages||metrics(u).seconds).length),'◉'],['Wiadomości',num(sum('messages')),'▤'],['Czas na czacie (szac.)',duration(sum('seconds')),'◷'],['Widzowie z lurkiem',num(users.filter(u=>metrics(u).lurks>0).length),'◌'],['Alerty moderatorów i VIP',num(list.length),'!'],...(a.support?supportCards(r,users,sum):[])
      ].map(([k,v,i,note])=>'<div class="mt-card"><span>'+i+'</span><div class="mt-card-content"><small>'+esc(k)+'</small><strong>'+esc(v)+'</strong>'+(note?'<small class="mt-card-note">'+esc(note)+'</small>':'')+'</div></div>').join('')+'</div>'+(a.support?supportNote(r):'')+'<div class="mt-note"><strong>Zakres danych</strong><p>Obecność oznacza wykrycie zalogowanego konta na czacie Twitch. Nie potwierdza oglądania obrazu ani słuchania transmisji. Lurk to wykrycie na czacie bez zarejestrowanej wiadomości w danej transmisji z pełnym pomiarem.</p><p>Pomiar od: '+fmt(r.startedAt)+'. Rangi: '+(r.rolesFresh?'sprawdzone przy raporcie':'niepotwierdzone; alerty wstrzymane')+'.</p></div><h3>Alerty do przejrzenia</h3>'+renderAlerts(list.slice(0,5));
    }else{
      if(!a.support){const allowed=new Set([...selectGroups().map(f=>f.key),...rangeGroups().flatMap(g=>g.items.flatMap(f=>[f.key+'Min',f.key+'Max']))]);filters=Object.fromEntries(Object.entries(filters).filter(([k])=>allowed.has(k)));}
      if(!sortKeys().includes(rank))rank=defaultSort(tab);
      if(!rankingKeys().includes(rankMetric))rankMetric='watchtimeSeconds';
      let note=tab==='alerts'?'<div class="mt-note"><strong>Moderatorzy: ponad 7 dni · VIP: ponad 21 dni</strong><p>Alert wyłącznie po pominięciu transmisji z pełnym pomiarem. Przerwa streamera, awaria i wyłączenie bota nie są podstawą nowych alertów. Rangi zmieniasz samodzielnie na Twitchu.</p></div>':'';
      if(['people','lurkers','staff','rankings'].includes(tab))note+=sourceNote(r);
      if(tab==='support'||tab==='rankings'&&supportKeys.includes(rankMetric)&&a.support)note+=supportNote(r);
      body.innerHTML=note+listToolbar()+'<div data-tr-results></div>';
      drawRows();
    }
    bind();
  }
  function renderAlerts(list){return list.length?'<div class="mt-alerts">'+list.map(x=>'<button class="mt-alert" data-tr-person="'+esc(x.id)+'"><span class="mt-alert-icon">!</span><span><strong>'+esc(x.name||x.login)+'</strong><small>'+esc(role(x.role))+' · '+num(x.missedStreams)+' pominiętych transmisji · '+num(x.days)+' dni od punktu odniesienia</small></span><span>Informacje ›</span></button>').join('')+'</div>':'<div class="mt-empty">Brak aktywnych alertów.</div>';}
  function bind(){
    root.querySelectorAll('[data-tr-support-view]').forEach(x=>x.onclick=()=>setSupportView(x.dataset.trSupportView));
    root.querySelectorAll('[data-tr-tab]').forEach(x=>x.onclick=()=>switchTab(x.dataset.trTab));
    root.querySelectorAll('[data-tr-person]').forEach(x=>x.onclick=()=>{detail=x.dataset.trPerson;paint();});
    root.querySelector('[data-tr-search]')?.addEventListener('input',e=>{search=e.target.value;page=0;drawRows();});
    root.querySelector('[data-tr-period]')?.addEventListener('change',e=>{period=e.target.value;page=0;paint();});
    const form=root.querySelector('[data-tr-filter-form]');
    if(form){form.addEventListener('submit',applyFilters);form.addEventListener('input',e=>{if(e.target.name)draft[e.target.name]=e.target.value;});form.addEventListener('change',e=>{if(e.target.name)draft[e.target.name]=e.target.value;});}
    root.querySelectorAll('[data-tr-action]').forEach(x=>{const action=x.dataset.trAction;if(['prev','next'].includes(action))return;x.onclick=async()=>{
      if(action==='filters')return openFilters();
      if(action==='clear-filters')return clearFilters();
      if(action==='refresh')return load();
      if(action==='sync')return change('/sync',{},'Polecenie wysłane. Raport pojawi się po odpowiedzi komputera.');
      if(action==='toggle'){const enabled=!state.control.enabled;if(!enabled&&!confirm('Zatrzymać zbieranie danych? Transmisja z przerwanym pomiarem nie posłuży do alertów nieobecności.'))return;return change('/control',{enabled},'Ustawienie zapisane. Kolektor potwierdzi je przy następnym połączeniu.');}
      if(action==='close-detail'){detail='';paint();}
      if(action==='clear-exception')return change('/exception',{id:detail,until:'',disabled:false},'Usunięto wyjątek.');
      if(action==='forget'&&confirm('Trwale usunąć statystyki tej osoby i wykluczyć ją z dalszego pomiaru?')){const id=detail;detail='';return change('/forget',{id},'Osoba wykluczona. Kopia lokalna zostanie usunięta przy następnym połączeniu bota.');}
    };});
    root.querySelector('[data-tr-exception]')?.addEventListener('submit',e=>{e.preventDefault();const f=new FormData(e.target);change('/exception',{id:detail,until:String(f.get('until')||''),disabled:f.has('disabled')},'Zapisano ustawienia alertów.');});
  }
  window.MattTracker={mount,unmount,reset,refreshBadge,alertCount:()=>alerts};
})();



