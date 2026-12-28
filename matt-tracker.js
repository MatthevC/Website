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
  let root=null,state=null,tab='overview',period='all',search='',rank='messages',roleFilter='all',page=0,detail='',busy=false,timer=null,scope=0,alerts=0,lastBadge=0,badgeBusy=false;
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
    try{const x=await api('/panel');if(generation!==scope||!root)return;const completed=!!syncWatchId&&x.syncedRequest===syncWatchId;state=x;lastBadge=Date.now();setAlerts(x.alerts?.length||0);paint();watchSync();if(completed)feedback('Synchronizacja zakończona. Raport jest aktualny.');}
    catch(e){if(generation!==scope||!root)return;if(!state)root.innerHTML='<div class="mt-empty"><strong>Nie udało się otworzyć MATT TRACKER.</strong><p>'+esc(e.message)+'</p><button data-tr-action="refresh">Spróbuj ponownie</button></div>';else {updateSyncStatus();if(!quiet)feedback(e.message,true);}if(!state)root.querySelector('[data-tr-action]')?.addEventListener('click',()=>load());}
    finally{if(generation===scope)busy=false;}
  }
  async function mount(el){unmount();root=el;tab='overview';period='all';search='';rank='messages';roleFilter='all';page=0;root.innerHTML='<div class="mt-empty">Ładowanie MATT TRACKER…</div>';await load();if(root===el)timer=setInterval(()=>{if(!document.hidden&&!detail&&!syncTimer)load({quiet:true});},120000);}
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
        if(state.syncedRequest===target)feedback('Synchronizacja zakończona. Raport jest aktualny.');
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
  const lifetimeKeys=['watchtimeSeconds','followAge'];
  const watchDuration=v=>v==null?'Brak danych':Math.floor(v/3600).toLocaleString('pl-PL')+' h '+Math.floor(v%3600/60)+' min '+Math.floor(v%60)+' s';
  const followSeconds=u=>{
    const from=Date.parse(u.followedAt),now=Date.parse(state?.serverNow);
    return u.isFollowing===true&&Number.isFinite(from)&&Number.isFinite(now)?Math.max(0,Math.floor((now-from)/1000)):null;
  };
  const followAge=u=>u.isFollowing===false?'Nie obserwuje':followSeconds(u)==null?'Brak danych':Math.floor(followSeconds(u)/86400).toLocaleString('pl-PL')+' dni '+Math.floor(followSeconds(u)%86400/3600)+' h';
  const followDate=u=>u.isFollowing===false?'Nie obserwuje':u.isFollowing===true&&u.followedAt?fmt(u.followedAt):'Brak danych';
  function sourceNote(r){
    const w=r.watchtimeStatus==='ok'?'Ostatni eksport: '+fmtSignal(r.watchtimeExportedAt):r.watchtimeStatus==='error'?'Błąd eksportu. Zachowano poprzednie dane: '+fmtSignal(r.watchtimeExportedAt):'Brak pliku ze Streamer.bota. Ostatni dostępny eksport: '+fmtSignal(r.watchtimeExportedAt);
    const f=r.followageStatus==='ok'?'Ostatni odczyt: '+fmtSignal(r.followageCheckedAt):r.followageStatus==='permission'?'Wymagana dodatkowa zgoda Twitch. Ostatni odczyt: '+fmtSignal(r.followageCheckedAt):'Brak aktualnego odczytu. Ostatni dostępny: '+fmtSignal(r.followageCheckedAt);
    return '<div class="mt-note"><strong>Statystyki całkowite · Streamer.bot i Twitch</strong><p>!watchtime: '+esc(w)+'</p><p>Followage: '+esc(f)+'</p><p>Watchtime to zapisany licznik Streamer.bota, nie pomiar oglądania obrazu. Followage dotyczy aktualnego obserwowania kanału. Brak danych nie oznacza zera. Te statystyki nie podlegają filtrowaniu według miesiąca ani roku.</p></div>';
  }
  function viewerSourceNote(r){
    const wOK=r.watchtimeStatus==='ok',fOK=r.followageStatus==='ok';
    const w=wOK?fmtSignal(r.watchtimeExportedAt):'ostatni dostępny: '+fmtSignal(r.watchtimeExportedAt);
    const f=fOK?fmtSignal(r.followageCheckedAt):'ostatni dostępny: '+fmtSignal(r.followageCheckedAt);
    return '<details class="mt-note"'+(wOK&&fOK?'':' open')+'><summary><strong>Źródła danych</strong> · Watchtime: '+esc(w)+' · Followage: '+esc(f)+'</summary>'+
      (!wOK?'<p>Watchtime: '+(r.watchtimeStatus==='error'?'Błąd odczytu eksportu. Zachowano poprzednie dane.':'Brak aktualnego eksportu ze Streamer.bota.')+'</p>':'')+
      (!fOK?'<p>Followage: '+(r.followageStatus==='permission'?'Wymagana zgoda Twitch na odczyt obserwujących.':'Brak aktualnego odczytu z Twitcha.')+'</p>':'')+
      '<p>Watchtime (łącznie) pochodzi z !watchtime i nie zależy od wybranego okresu. Tracker pokazuje osobno szacowany czas na czacie w wybranym okresie; nie dodajemy tych wartości do siebie. Followage pokazuje staż aktualnego obserwowania. Daty obecności i wiadomości są dostępne od chwili uruchomienia Trackera.</p></details>';
  }
  function viewerTime(u){
    return '<td><strong style="font-size:13px;font-variant-numeric:tabular-nums;white-space:nowrap">'+esc(watchDuration(u.watchtimeSeconds))+'</strong><small>Tracker: '+esc(duration(metrics(u).seconds))+'</small></td>';
  }
  function viewerFollow(u){
    return '<td><strong style="font-size:13px;white-space:nowrap">'+esc(followAge(u))+'</strong>'+(u.isFollowing===true&&u.followedAt?'<small>'+esc(followDate(u))+'</small>':'')+'</td>';
  }
  const metricNames={watchtimeSeconds:'!watchtime (Streamer.bot)',followAge:'Followage (staż obserwowania)', messages:'Wiadomości',seconds:'Czas na czacie (szac.)',streams:'Transmisje',lurks:'Transmisje bez wiadomości',gifts:'Podarowane suby',bits:'Bitsy',subMonths:'Ujawniony staż suba',giftKnown:'Znane łączne gifty'};
  const metricValue=(u,k)=>k==='followAge'?followSeconds(u):k==='watchtimeSeconds'||k==='subMonths'||k==='giftKnown'?u[k]:metrics(u)[k];
  const options=(xs,value)=>xs.map(([v,l])=>'<option value="'+esc(v)+'" '+(v===value?'selected':'')+'>'+esc(l)+'</option>').join('');
  const pill=(name,cls='')=>'<span class="mt-pill '+cls+'">'+esc(name)+'</span>';
  function drawDetail(u){
    const support=state.access.support,ex=state.control.exceptions?.[u.id]||{},staff=['moderator','vip'].includes(u.role);
    return '<div class="mt-detail" role="dialog" aria-label="Informacje o użytkowniku"><div class="mt-detail-inner"><header><div><h3>'+esc(u.name||u.login)+'</h3><span>@'+esc(u.login)+' · '+esc(role(u.role))+'</span></div><button data-tr-action="close-detail" aria-label="Zamknij szczegóły">×</button></header><div class="mt-feedback" role="status" data-tr-feedback></div><div class="mt-details-grid">'+[
      ['Pierwsza wykryta obecność',fmt(u.firstSeen)],['Ostatnia wykryta obecność',fmt(u.lastSeen)],['Ostatnia wiadomość',fmt(u.lastMessage)],['Obecna ranga od wykrycia',fmt(u.roleSince)],['Dni od obecności',days(u)],['Pominięte transmisje z pełnym pomiarem',num(u.missedStreams)],['Wiadomości',num(metrics(u).messages)],['Czas na czacie (szac.)',duration(metrics(u).seconds)],['!watchtime (Streamer.bot)',watchDuration(u.watchtimeSeconds)],['Obserwuje od',followDate(u)],['Followage',followAge(u)],['Transmisje z wykryciem',num(metrics(u).streams)],['Transmisje bez wiadomości',num(metrics(u).lurks)],...(support?[['Subskrypcja',u.subActive==null?'Nieznana':u.subActive?'Aktywna '+(u.subTier||''):'Nieaktywna'],['Ujawniony staż suba',u.subMonths==null?'Nieznany':num(u.subMonths)+' mies.'],['Gifty zarejestrowane',num(metrics(u).gifts)],['Łączne gifty zgłoszone przez Twitch',num(u.giftKnown)],['Bitsy',num(metrics(u).bits)]]:[])
      ].map(([k,v])=>'<div><small>'+esc(k)+'</small><strong>'+esc(v)+'</strong></div>').join('')+'</div>'+
      (staff&&state.access.alerts?'<form data-tr-exception><h4>Alerty nieobecności</h4><label>Usprawiedliwienie do (włącznie)<input type="date" name="until" value="'+esc(ex.until||'')+'"></label><label class="mt-check"><input type="checkbox" name="disabled" '+(ex.disabled?'checked':'')+'> Wyłącz alerty dla tej osoby</label><p>Nie zmienia rangi ani zarejestrowanej aktywności.</p><button class="mt-primary" type="submit">Zapisz ustawienia</button><button type="button" data-tr-action="clear-exception">Usuń wyjątek</button></form>':'')+
      (state.access.admin?'<button class="mt-danger" data-tr-action="forget">Usuń i wyklucz dane z pomiaru</button>':'')+'</div></div>';
  }
  function paint(){
    if(!state||!root)return;
    const r=state.report,users=allUsers(),a=state.access,s=status(),list=state.alerts||[];
    const tabs=[['overview','Przegląd'],['people','Widzowie'],['lurkers','Lurkerzy'],['staff','Moderacja i VIP'],['alerts','Alerty'+(list.length?' ('+list.length+')':'')],...(a.support?[['support','Subskrypcje i wsparcie']]:[]),['rankings','Rankingi'],['streams','Transmisje']];
    if(tab==='watchtime')tab='people';
    if(!tabs.some(x=>x[0]===tab))tab='overview';
    root.innerHTML='<section class="mt"><header class="mt-head"><div><h2>MATT TRACKER</h2><p>Aktywność społeczności Twitch · MatthevC</p></div><div class="mt-actions"><button data-tr-action="refresh" title="Pobierz ostatni raport">↻ Odśwież widok</button>'+(a.control?'<button data-tr-action="sync" '+(!state.control.enabled||(pending()&&!timedOut())?'disabled':'')+'>⇄ '+(timedOut()?'Ponów synchronizację':pending()?'Synchronizacja oczekuje':'Synchronizuj teraz')+'</button><button class="'+(state.control.enabled?'mt-danger':'mt-primary')+'" data-tr-action="toggle">'+(state.control.enabled?'■ Zatrzymaj bota':'▶ Włącz bota')+'</button>':'')+'</div></header>'+
      '<div class="mt-status '+s[0]+'"><span class="mt-dot"></span><div><strong>'+esc(s[1])+'</strong><small>'+esc(s[2])+'</small></div><div class="mt-status-right"><small>Ostatni sygnał: '+fmtSignal(state.status?.at)+'</small><small>Raport: '+(state.publishedAt?fmtSignal(state.publishedAt):'Jeszcze nie opublikowano')+'</small><small>Stan sprawdzono: '+fmtSignal(state.serverNow)+'</small></div></div>'+
      '<div class="mt-feedback" role="status" data-tr-feedback></div><nav class="mt-tabs" aria-label="Statystyki">'+tabs.map(([k,t])=>'<button data-tr-tab="'+k+'" class="'+(tab===k?'active':'')+'" aria-pressed="'+(tab===k)+'">'+esc(t)+'</button>').join('')+'</nav><div data-tr-body></div>'+
      (detail&&users.some(u=>u.id===detail)?drawDetail(users.find(u=>u.id===detail)):'')+'</section>';
    const body=root.querySelector('[data-tr-body]');
    if(!r){body.innerHTML='<div class="mt-empty"><strong>Brak pierwszego raportu.</strong><p>Skonfiguruj kolektor na komputerze, włącz bota i prześlij raport po transmisji lub ręcznie.</p></div>';}
    else if(tab==='overview'){
      const sum=k=>users.reduce((n,u)=>n+(metrics(u)[k]||0),0);
      body.innerHTML='<div class="mt-period"><label>Okres <select data-tr-period>'+options([['all','Od uruchomienia'],['month','Bieżący miesiąc'],['year','Bieżący rok']],period)+'</select></label></div><div class="mt-cards">'+[
        ['Wykryci widzowie',num(users.filter(u=>metrics(u).streams||metrics(u).messages||metrics(u).seconds).length),'◉'],['Wiadomości',num(sum('messages')),'▤'],['Czas na czacie (szac.)',duration(sum('seconds')),'◷'],['Widzowie z lurkiem',num(users.filter(u=>metrics(u).lurks>0).length),'◌'],['Alerty moderatorów i VIP',num(list.length),'!'],...(a.support?[['Podarowane suby',num(sum('gifts')),'✦'],['Bitsy',num(sum('bits')),'◆']]:[])
      ].map(([k,v,i])=>'<div class="mt-card"><span>'+i+'</span><div><small>'+esc(k)+'</small><strong>'+esc(v)+'</strong></div></div>').join('')+'</div><div class="mt-note"><strong>Zakres danych</strong><p>Obecność oznacza wykrycie zalogowanego konta na czacie Twitch. Nie potwierdza oglądania obrazu ani słuchania transmisji. Lurk to wykrycie na czacie bez zarejestrowanej wiadomości w danej transmisji z pełnym pomiarem.</p><p>Pomiar od: '+fmt(r.startedAt)+'. Rangi: '+(r.rolesFresh?'sprawdzone przy raporcie':'niepotwierdzone; alerty wstrzymane')+'.</p></div><h3>Alerty do przejrzenia</h3>'+renderAlerts(list.slice(0,5));
    }else if(tab==='alerts'){body.innerHTML='<div class="mt-note"><strong>Moderatorzy: ponad 7 dni · VIP: ponad 21 dni</strong><p>Alert wyłącznie po pominięciu transmisji z pełnym pomiarem. Przerwa streamera, awaria i wyłączenie bota nie są podstawą nowych alertów. Rangi zmieniasz samodzielnie na Twitchu.</p></div>'+renderAlerts(list);}
    else if(tab==='streams'){
      body.innerHTML='<div class="mt-table-wrap"><table><thead><tr><th>Transmisja</th><th>Rozpoczęcie</th><th>Zakończenie</th><th>Osoby</th><th>Lurki</th><th>Wiadomości</th><th>Pomiar</th></tr></thead><tbody>'+r.streams.map(x=>'<tr><td>'+esc(x.title||'Transmisja')+'</td><td>'+fmt(x.start)+'</td><td>'+(x.end?fmt(x.end):'W toku')+'</td><td>'+num(x.users)+'</td><td>'+num(x.lurks)+'</td><td>'+num(x.messages)+'</td><td>'+pill(x.end?(x.complete?'Pełny':'Niepełny'):'W toku',x.complete?'good':'muted')+'</td></tr>').join('')+'</tbody></table></div>'+(r.streams.length?'':'<div class="mt-empty">Brak zakończonych transmisji.</div>');
    }else{
      const keys=['messages','seconds','streams','lurks',...(tab==='people'||tab==='rankings'?lifetimeKeys:[]),...(a.support?['gifts','bits','subMonths','giftKnown']:[])];
      if(!keys.includes(rank))rank='messages';
      if(tab==='lurkers')rank='lurks';
      if(tab==='support'&&!['gifts','bits','subMonths','giftKnown'].includes(rank))rank='gifts';
      const sortKeys=tab==='support'?keys.filter(k=>['gifts','bits','subMonths','giftKnown'].includes(k)):keys;
      if(tab==='staff'&&rank==='lurks')rank='streams';
      if(tab==='support')body.innerHTML='<div class="mt-note">Staż subskrypcji i łączna liczba prezentów mogą być nieznane, dopóki Twitch nie przekaże ich w zdarzeniu. Gifty i bitsy zebrane przez bota obejmują czas działania kolektora.</div>';
      const lifetime=tab==='rankings'&&lifetimeKeys.includes(rank);
      if(tab==='people')body.innerHTML=viewerSourceNote(r);
      else if(lifetime)body.innerHTML=sourceNote(r);
      body.innerHTML+='<div class="mt-filters"><label class="mt-search">Szukaj <input type="search" data-tr-search placeholder="Nick Twitch…" value="'+esc(search)+'"></label><label>Ranga <select data-tr-role>'+options([['all','Wszystkie'],['moderator','Moderator'],['vip','VIP'],['viewer','Widz']],roleFilter)+'</select></label>'+(lifetime? '':'<label>'+(tab==='people'?'Okres aktywności':'Okres')+' <select data-tr-period>'+options([['all','Od uruchomienia'],['month','Bieżący miesiąc'],['year','Bieżący rok']],period)+'</select></label>')+'<label>Sortuj według <select data-tr-rank>'+options(sortKeys.map(k=>[k,metricNames[k]]),rank)+'</select></label></div><div data-tr-results></div>';
      drawUsers();
    }
    bind();
  }
  function renderAlerts(list){return list.length?'<div class="mt-alerts">'+list.map(x=>'<button class="mt-alert" data-tr-person="'+esc(x.id)+'"><span class="mt-alert-icon">!</span><span><strong>'+esc(x.name||x.login)+'</strong><small>'+esc(role(x.role))+' · '+num(x.missedStreams)+' pominiętych transmisji · '+num(x.days)+' dni od punktu odniesienia</small></span><span>Informacje ›</span></button>').join('')+'</div>':'<div class="mt-empty">Brak aktywnych alertów.</div>';}
  function drawUsers(){
    const target=root?.querySelector('[data-tr-results]');if(!target)return;
    const staff=tab==='staff',support=tab==='support',ranking=tab==='rankings',people=tab==='people',historic=ranking&&lifetimeKeys.includes(rank);
    const rows=allUsers().filter(u=>(!ranking||!historic||metricValue(u,rank)!=null)&&(!staff||['moderator','vip'].includes(u.role))&&(tab!=='lurkers'||metrics(u).lurks>0)&&(!support||u.subActive===true||u.subMonths!=null||u.giftKnown!=null||metrics(u).gifts||metrics(u).bits)&&(roleFilter==='all'||u.role===roleFilter)&&((u.name+' '+u.login).toLocaleLowerCase().includes(search.toLocaleLowerCase()))).sort((a,b)=>(metricValue(b,rank)??-1)-(metricValue(a,rank)??-1)||a.login.localeCompare(b.login,'pl'));
    const pages=Math.max(1,Math.ceil(rows.length/25));page=Math.min(page,pages-1);
    const alertsSet=new Set(state.alerts.map(x=>x.id));
    target.innerHTML='<div class="mt-result-count">'+num(rows.length)+' osób · '+esc(metricNames[rank])+'</div><div class="mt-table-wrap"><table><thead><tr>'+(ranking?'<th>Pozycja</th>':'')+'<th>Użytkownik</th><th>Ranga</th>'+(historic?'<th>!watchtime</th><th>Obserwuje od</th><th>Followage</th>':support?'<th>Sub</th><th>Staż (mies.)</th><th>Gifty</th><th>Bitsy</th>':'<th>Ostatnio wykryty</th><th>Ostatnia wiadomość</th><th>Wiadomości</th>'+(people?'<th title="Łączna wartość !watchtime; pod spodem czas Trackera dla okresu">Watchtime łącznie</th><th title="Staż obserwowania i data rozpoczęcia">Followage</th>':'<th>Czas (szac.)</th>')+'<th>Lurki</th><th>Pominięte</th>')+(ranking&&['gifts','bits','subMonths','giftKnown','streams'].includes(rank)?'<th>'+esc(metricNames[rank])+'</th>':'')+'<th>Informacje</th></tr></thead><tbody>'+rows.slice(page*25,(page+1)*25).map((u,i)=>'<tr class="'+(alertsSet.has(u.id)?'mt-flagged':'')+'">'+(ranking?'<td>'+num(page*25+i+1)+'</td>':'')+'<td><strong>'+esc(u.name||u.login)+'</strong><small>@'+esc(u.login)+'</small></td><td>'+pill(role(u.role),u.role)+(alertsSet.has(u.id)?pill('Alert','warn'):'')+'</td>'+(historic?'<td>'+esc(watchDuration(u.watchtimeSeconds))+'</td><td>'+esc(followDate(u))+'</td><td>'+esc(followAge(u))+'</td>':support?'<td>'+pill(u.subActive==null?'Nieznany':u.subActive?'Aktywny':'Nieaktywny',u.subActive?'good':'muted')+'</td><td>'+num(u.subMonths)+'</td><td>'+num(metrics(u).gifts)+'</td><td>'+num(metrics(u).bits)+'</td>':'<td>'+fmt(u.lastSeen)+'<small>'+esc(days(u))+'</small></td><td>'+fmt(u.lastMessage)+'</td><td>'+num(metrics(u).messages)+'</td>'+(people?viewerTime(u)+viewerFollow(u):'<td>'+duration(metrics(u).seconds)+'</td>')+'<td>'+num(metrics(u).lurks)+'</td><td>'+num(u.missedStreams)+'</td>')+(ranking&&['gifts','bits','subMonths','giftKnown','streams'].includes(rank)?'<td>'+num(metricValue(u,rank))+'</td>':'')+'<td><button class="mt-info" data-tr-person="'+esc(u.id)+'" aria-label="Informacje o '+esc(u.login)+'">ⓘ</button></td></tr>').join('')+'</tbody></table></div>'+(rows.length?'':'<div class="mt-empty">Brak wyników.</div>')+'<div class="mt-pager"><button data-tr-action="prev" '+(!page?'disabled':'')+'>‹ Poprzednia</button><span>Strona '+(page+1)+' z '+pages+'</span><button data-tr-action="next" '+(page+1===pages?'disabled':'')+'>Następna ›</button></div>';
    target.querySelectorAll('[data-tr-person]').forEach(x=>x.onclick=()=>{detail=x.dataset.trPerson;paint();});
    target.querySelectorAll('[data-tr-action]').forEach(x=>x.onclick=()=>{page+=x.dataset.trAction==='prev'?-1:1;drawUsers();});
  }
  function bind(){
    root.querySelectorAll('[data-tr-tab]').forEach(x=>x.onclick=()=>{tab=x.dataset.trTab;page=0;search='';roleFilter='all';rank=tab==='people'?'watchtimeSeconds':tab==='lurkers'?'lurks':tab==='support'?'gifts':'messages';detail='';paint();});
    root.querySelectorAll('[data-tr-person]').forEach(x=>x.onclick=()=>{detail=x.dataset.trPerson;paint();});
    root.querySelector('[data-tr-search]')?.addEventListener('input',e=>{search=e.target.value;page=0;drawUsers();});
    root.querySelector('[data-tr-role]')?.addEventListener('change',e=>{roleFilter=e.target.value;page=0;drawUsers();});
    root.querySelector('[data-tr-rank]')?.addEventListener('change',e=>{rank=e.target.value;page=0;if(tab==='rankings')paint();else drawUsers();});
    root.querySelector('[data-tr-period]')?.addEventListener('change',e=>{period=e.target.value;page=0;paint();});
    root.querySelectorAll('[data-tr-action]').forEach(x=>{const action=x.dataset.trAction;if(['prev','next'].includes(action))return;x.onclick=async()=>{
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



