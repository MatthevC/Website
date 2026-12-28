(() => {
  'use strict';
  const COLLECTION = 'matt_moderation_register';
  const OWNER = '6UYgp0Lj7NMDRbIK3UBr40oNRLq2';
  const VIEW = 'moderation.register.view', MANAGE = 'moderation.register.manage';
  const STATUS = {
    banned: {label:'Zbanowani', person:'Zbanowany/a', singular:'Ban', mark:'!', date:'bannedOn', reason:'banReason'},
    unwelcome: {label:'Niemile widziani', person:'Niemile widziany/a', singular:'Ostrzeżenie', mark:'!', date:'unwelcomeOn', reason:'unwelcomeReason'},
    unbanned: {label:'Odblokowani', person:'Odblokowany/a', singular:'Odblokowanie', mark:'✓', date:'unbannedOn', reason:'unbanReason'},
    observation: {label:'Do obserwacji', person:'Do obserwacji', singular:'Obserwacja', mark:'◉', date:'observedOn', reason:'observationReason'}
  };
  const PLATFORM = {twitch:'Twitch',discord:'Discord',both:'Twitch i Discord',community:'Społeczność / inne'};
  const MAX_OTHER_ACCOUNTS = 6, MAX_CATEGORY = 80;
  const NO_CATEGORY = 'none', NEW_CATEGORY = 'new';
  // Categories are derived from the already loaded, authorized register rows.
  // No additional Firestore document, listener or query is needed.
  const categoryText = value => typeof value === 'string' ? value.normalize('NFC').trim().replace(/\s+/g,' ') : '';
  const categoryKey = value => categoryText(value).toLocaleLowerCase('pl');
  const categoryValue = value => categoryKey(value) ? 'cat:'+categoryKey(value) : NO_CATEGORY;
  // Every status owns its own category namespace. Count only records on that list.
  function categories(rows,status) {
    const labels=new Map();
    for(const row of rows){
      if(row.status!==status)continue;
      const label=categoryText(row.category),key=categoryKey(label);
      if(!key)continue;
      const item=labels.get(key);
      if(item)item.count++;
      else labels.set(key,{value:'cat:'+key,label,count:1});
    }
    return [...labels.values()].sort((a,b)=>a.label.localeCompare(b.label,'pl'));
  }
  function canonicalCategory(rows,status,value) {
    const label=categoryText(value);
    return categories(rows,status).find(c=>c.value===categoryValue(label))?.label || label;
  }
  function matchesCategory(row,filter) {
    return !filter || categoryValue(row.category)===filter;
  }
  function categoryBadge(row,showEmpty=false) {
    const label=categoryText(row.category);
    return label?'<span class="mr-category-tag" title="'+esc(label)+'">'+esc(label)+'</span>'
      :showEmpty?'<span class="mr-category-empty">Bez kategorii</span>':'';
  }
  function categoryOptions(rows,status) {
    return '<option value="'+NO_CATEGORY+'">Bez kategorii</option>'+
      categories(rows,status).map(c=>'<option value="'+esc(c.value)+'">'+esc(c.label)+'</option>').join('')+
      '<option value="'+NEW_CATEGORY+'">＋ Utwórz nową kategorię</option>';
  }
  function categoryFilters(rows,status) {
    const current=rows.filter(r=>r.status===status);
    return [
      {value:'',label:'Wszystkie',count:current.length},
      ...categories(current,status),
      {value:NO_CATEGORY,label:'Bez kategorii',count:current.filter(r=>!categoryText(r.category)).length}
    ];
  }
  function resetCategoryForStatus(s,status) {
    if(s.status!==status){s.status=status;s.category='';}
  }
  function activeFilterCount(s) {
    return Number(Boolean(s.category))+Number(Boolean(s.platform))+Number(s.sort!=='recent');
  }
  function setFilterMenu(s,open,restoreFocus=false) {
    const panel=$(s.root,'[data-filter-panel]'),toggle=$(s.root,'[data-filter-toggle]');
    if(!panel||!toggle)return;
    const visible=Boolean(open&&s.ready&&authorized(s));
    panel.hidden=!visible;
    toggle.setAttribute('aria-expanded',String(visible));
    if(!visible&&restoreFocus&&!toggle.disabled)toggle.focus({preventScroll:true});
  }
  function syncCategoryFilter(s) {
    const panel=$(s.root,'[data-filter-panel]'),group=$(s.root,'[data-category-filters]');
    if(!panel||!group)return;
    const items=categoryFilters(s.rows,s.status);
    if(s.ready&&!items.some(c=>c.value===s.category))s.category='';
    panel.className='mr-filter-panel mr-'+s.status;
    const toolbar=$(s.root,'[data-filter-toolbar]'),toggle=$(s.root,'[data-filter-toggle]');
    const count=activeFilterCount(s);
    toolbar.className='mr-filter-toolbar mr-'+s.status;
    toggle.disabled=!s.ready;
    toggle.classList.toggle('is-filtered',s.ready&&count>0);
    toggle.setAttribute('aria-label',count?'Filtry i sortowanie: '+count+' zmienione ustawienia':'Filtry i sortowanie');
    toggle.title=count?'Filtry i sortowanie ('+count+')':'Filtry i sortowanie';
    const indicator=$(toggle,'[data-filter-count]');
    indicator.textContent=String(count);
    indicator.hidden=!s.ready||!count;
    if(!s.ready)setFilterMenu(s,false);
    $(panel,'[data-category-title]').textContent=STATUS[s.status].label;
    const markup=items.map(c=>'<button class="mr-filter-chip" type="button" data-category-filter="'+esc(c.value)+'" aria-pressed="false"'+(!s.ready?' disabled':'')+'><span class="mr-filter-chip-label">'+esc(c.label)+'</span><span class="mr-filter-count">'+(s.ready?c.count:'—')+'</span></button>').join('');
    // Keep focus while selecting a chip; rebuild only when its data changes.
    if(group._categoryMarkup!==markup){
      const focused=document.activeElement, key=group.contains(focused)?focused.dataset.categoryFilter:undefined;
      group.innerHTML=markup;group._categoryMarkup=markup;
      if(key!==undefined)Array.from(group.querySelectorAll('[data-category-filter]')).find(button=>button.dataset.categoryFilter===key)?.focus({preventScroll:true});
    }
    group.querySelectorAll('[data-category-filter]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.categoryFilter===s.category)));
    const reset=$(panel,'[data-reset-filters]');
    reset.disabled=!s.ready||!(s.search||s.platform||s.category||s.sort!=='recent');
  }
  const FIELDS = ['nickname','twitchNick','discordNick','platform','category','status','bannedOn','banReason','unwelcomeOn','unwelcomeReason','unbannedOn','unbanReason','observedOn','observationReason','notes'];
  const otherAccounts = row => Array.isArray(row?.otherAccounts) ? row.otherAccounts.filter(a=>a&&typeof a.platform==='string'&&typeof a.nickname==='string').slice(0,MAX_OTHER_ACCOUNTS).map(a=>({platform:a.platform,nickname:a.nickname})) : [];
  function accountList(row) {
    return [
      ...(row.twitchNick?[{platform:'Twitch',nickname:row.twitchNick}]:[]),
      ...(row.discordNick?[{platform:'Discord',nickname:row.discordNick}]:[]),
      ...otherAccounts(row)
    ];
  }
  function matchesSearch(row,search) {
    const query=norm(search).trim();
    return !query || [row.nickname,...accountList(row).flatMap(a=>[a.platform,a.nickname])].some(v=>norm(v).includes(query));
  }
  // Recognised platform identifiers are compared within their own platform.
  // Search is accent-insensitive; duplicate checks do not conflate distinct Unicode nicknames.
  const identity = value => String(value??'').trim().normalize('NFC').toLowerCase();
  function accountKeys(row) {
    return accountList(row).map(a=>identity(a.platform)+'\u0000'+identity(a.nickname).replace(/^@/,''));
  }
  function duplicateAccount(a,b) {
    const keys=new Set(accountKeys(a));
    if(accountKeys(b).some(k=>keys.has(k)))return true;
    return !accountList(a).length&&!accountList(b).length&&a.platform===b.platform&&identity(a.nickname)===identity(b.nickname);
  }
  const esc = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const $ = (root,sel) => root.querySelector(sel);
  const own = (obj,key) => Object.prototype.hasOwnProperty.call(obj,key);
  const norm = value => String(value ?? '').toLocaleLowerCase('pl').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/ł/g,'l');
  const today = () => new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Warsaw',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const dateOK = v => typeof v==='string' && (v==='' || (/^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v));
  const dateLabel = value => dateOK(value) && value ? value.split('-').reverse().join('.') : 'Nie podano';
  const timeLabel = v => {
    try {return new Intl.DateTimeFormat('pl-PL',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Warsaw'}).format(v.toDate());}
    catch (_) {return 'Nie podano';}
  };
  const millis = v => v?.toMillis?.() || 0;
  const isPreview = () => {
    try {return Boolean(sessionStorage.getItem('matt_preview_as_moderator'));} catch (_) {return false;}
  };
  const currentAccess = () => {
    const role=window.currentUserRole;
    if(role!=='admin' && role!=='moderator')return {read:false,write:false};
    const write=role==='admin'||window.mattHasPermission?.(MANAGE)===true;
    return {read:write||window.mattHasPermission?.(VIEW)===true,write};
  };
  function profileAccess(uid,p) {
    if(uid===OWNER)return {read:true,write:true};
    if(!p||p.must_complete_account===true||p.account_trashed_at||p.account_admin_blocked_at)return {read:false,write:false};
    if(p.role==='admin')return {read:true,write:true};
    const ids=Array.isArray(p.permissions)?p.permissions:[];
    const write=p.role==='moderator'&&ids.includes(MANAGE);
    return {read:write||(p.role==='moderator'&&ids.includes(VIEW)),write};
  }
  function blank(status) {
    return {nickname:'',twitchNick:'',discordNick:'',otherAccounts:[],platform:'twitch',category:'',status,bannedOn:'',banReason:'',unwelcomeOn:'',unwelcomeReason:'',unbannedOn:'',unbanReason:'',observedOn:'',observationReason:'',notes:'',[STATUS[status].date]:today()};
  }
  function moveDraft(row,status) {
    const out={...Object.fromEntries(FIELDS.map(k=>[k,String(row[k]??'')])),otherAccounts:otherAccounts(row)};
    if(row.status!==status){
      out.status=status;
      out.category=''; // The destination list has its own categories.
      out[STATUS[status].date]=today();
      out[STATUS[status].reason]='';
      // Nowy ban otwiera nową sprawę. Poprzedni unban jest zachowany w historii.
      if(status==='banned'){out.unbannedOn='';out.unbanReason='';}
    }
    return out;
  }
  function validate(d) {
    if(typeof d.nickname!=='string'||d.nickname.length>80)throw Error('Nick wyświetlany może mieć maksymalnie 80 znaków.');
    for(const k of ['twitchNick','discordNick'])if(typeof d[k]!=='string'||d[k].length>80)throw Error('Nick Twitcha lub Discorda może mieć maksymalnie 80 znaków.');
    if(!Array.isArray(d.otherAccounts)||d.otherAccounts.length>MAX_OTHER_ACCOUNTS)throw Error('Możesz dodać maksymalnie '+MAX_OTHER_ACCOUNTS+' innych kont.');
    for(const a of d.otherAccounts){
      if(!a||typeof a.platform!=='string'||!a.platform.trim()||a.platform.length>40||typeof a.nickname!=='string'||!a.nickname.trim()||a.nickname.length>80)throw Error('Uzupełnij nazwę platformy i nick każdego dodatkowego konta lub usuń pusty wiersz.');
    }
    const keys=accountKeys(d);
    if(new Set(keys).size!==keys.length)throw Error('To samo konto zostało wpisane więcej niż raz.');
    if(!d.nickname.trim())d.nickname=d.twitchNick.trim()||d.discordNick.trim()||d.otherAccounts[0]?.nickname||'';
    if(!d.nickname.trim())throw Error('Podaj przynajmniej jeden nick lub inne konto.');
    if(typeof d.category!=='string'||d.category.length>MAX_CATEGORY||/[\u0000-\u001f\u007f]/.test(d.category))throw Error('Kategoria może mieć maksymalnie '+MAX_CATEGORY+' znaków i nie może zawierać znaków sterujących.');
    if(!own(STATUS,d.status)||!own(PLATFORM,d.platform))throw Error('Wybierz prawidłową listę i miejsce.');
    for(const k of ['bannedOn','unwelcomeOn','unbannedOn','observedOn']){
      if(!dateOK(d[k])||d[k]>today())throw Error('Podaj prawidłowe daty nie późniejsze niż dziś lub pozostaw puste.');
    }
    for(const k of ['banReason','unwelcomeReason','unbanReason','observationReason','notes'])if(d[k].length>2000)throw Error('Powody i notatki mogą mieć maksymalnie 2000 znaków każde.');
    if(!d[STATUS[d.status].reason].trim())throw Error('Uzupełnij powód bieżącej decyzji.');
    if(d.bannedOn&&d.unbannedOn&&d.unbannedOn<d.bannedOn)throw Error('Data odblokowania nie może być przed datą bana.');
    return d;
  }
  function badge(status) {
    const meta=STATUS[status];
    return '<span class="mr-badge mr-'+status+'"><span aria-hidden="true">'+meta.mark+'</span> '+meta.person+'</span>';
  }
  const noteText = v => v ? esc(v) : '<span class="mr-muted">Nie podano</span>';
  const errText = e => e?.code==='permission-denied' ? 'Brak dostępu. Sprawdź uprawnienia konta i reguły Firestore.' :
    e?.code==='unavailable' ? 'Brak połączenia z bazą. Spróbuj ponownie.' : String(e?.message||'Nie udało się wykonać operacji.');
  let active=null;
  function live(s) {return active===s && s.root.isConnected && !s.stopped;}
  function authorized(s) {return live(s)&&!isPreview()&&currentAccess().read&&s.auth?.currentUser?.uid===s.uid&&s.access.read;}
  function editable(s) {return authorized(s)&&currentAccess().write&&s.access.write;}
  function mayAdd(s,status) {return own(STATUS,status)&&authorized(s)&&(editable(s)||status==='observation');}
  function mayWrite(s,row,status) {return own(STATUS,status)&&(row?editable(s):mayAdd(s,status));}
  function checkWrite(s,row,data) {
    if(!mayWrite(s,row,data.status))throw Error('Nie masz dostępu do tej operacji.');
    if(!editable(s)&&['bannedOn','banReason','unwelcomeOn','unwelcomeReason','unbannedOn','unbanReason'].some(k=>data[k]!==''))
      throw Error('Z uprawnieniem podglądu możesz dodać tylko nową obserwację.');
  }
  function closeDialog(s) {
    s.detailVersion++;
    const dialog=$(s.root,'.mr-dialog');
    if(dialog?.open)dialog.close();
    if(dialog)dialog.innerHTML='';
  }
  function stop(s) {
    s.stopped=true;s.detailVersion++;
    for(const unsub of s.unsubs.splice(0)){try{unsub();}catch(_){}}
    closeDialog(s);s.rows=[];s.profile=null;
    s.root.replaceChildren();
  }
  function unmount() {if(active){const s=active;active=null;stop(s);}}
  function fail(s,message) {
    if(!live(s))return;
    stop(s);
    s.root.innerHTML='<div class="mr-empty" role="status"><strong>Rejestr niedostępny</strong><p>'+esc(message)+'</p><button class="mr-btn" type="button" data-retry>Spróbuj ponownie</button></div>';
    $(s.root,'[data-retry]').onclick=()=>mount(s.root);
  }
  function shell(s) {
    s.root.innerHTML='<section class="mr-register" aria-label="Rejestr moderacji">'+
      '<div class="mr-head"><div><h3>Rejestr moderacji</h3><p>Wewnętrzne decyzje dotyczące osób w społeczności.</p></div>'+
      '<div class="mr-head-actions"><span class="mr-private">🔒 '+(editable(s)?'Pełne zarządzanie':'Podgląd i dodawanie do obserwacji')+'</span>'+
      '<button class="mr-btn mr-primary" type="button" data-add>＋ Dodaj osobę</button>'+'</div></div>'+
      '<div class="mr-tabs" role="group" aria-label="Listy osób">'+Object.entries(STATUS).map(([id,m])=>
        '<button class="mr-tab mr-'+id+'" type="button" data-list="'+id+'" aria-pressed="false"><span class="mr-tab-mark" aria-hidden="true">'+m.mark+'</span><span class="mr-tab-label">'+m.label+'</span><strong data-count="'+id+'">0</strong></button>').join('')+'</div>'+
      '<p class="mr-observation-hint" data-list-hint hidden>Osoby, którym warto się przyjrzeć z powodu dłuższej nieobecności, utraty zaufania lub sytuacji wymagającej wyjaśnienia. Obserwacja nie jest banem ani ostrzeżeniem.</p>'+
      '<div class="mr-filter-toolbar" data-filter-toolbar>'+
      '<label class="mr-search"><span aria-hidden="true">⌕</span><input type="search" data-search placeholder="Szukaj po nicku lub innym koncie…" aria-label="Szukaj po nicku lub innym koncie"></label>'+
      '<button class="mr-btn mr-filter-toggle" type="button" data-filter-toggle aria-controls="mr-filter-popup" aria-expanded="false" aria-label="Filtry i sortowanie" title="Filtry i sortowanie"><span class="mr-filter-glyph" aria-hidden="true"><i></i><i></i><i></i></span><span class="mr-filter-indicator" data-filter-count hidden aria-hidden="true"></span></button>'+
      '<section class="mr-filter-panel" id="mr-filter-popup" data-filter-panel aria-label="Filtry i sortowanie" hidden>'+
      '<div class="mr-filter-header"><h4>Filtry i sortowanie</h4><button class="mr-icon-btn mr-filter-close" type="button" data-filter-close aria-label="Zamknij filtry" title="Zamknij filtry">×</button></div>'+
      '<div class="mr-filter-category-heading"><strong>Kategoria</strong><span data-category-title></span></div>'+
      '<div class="mr-category-filters" role="group" aria-label="Kategorie bieżącej listy" data-category-filters></div>'+
      '<div class="mr-controls"><label class="mr-control-field"><span>Miejsce</span><select data-platform><option value="">Wszystkie miejsca</option>'+Object.entries(PLATFORM).map(([id,label])=>'<option value="'+id+'">'+label+'</option>').join('')+'</select></label>'+
      '<label class="mr-control-field"><span>Sortowanie</span><select data-sort><option value="recent">Ostatnio zmienione</option><option value="decision">Data decyzji</option><option value="nick">Nick A–Z</option></select></label></div>'+
      '<div class="mr-filter-footer"><button class="mr-btn mr-reset-filters" type="button" data-reset-filters>Wyczyść filtry</button><button class="mr-btn mr-filter-done" type="button" data-filter-done>Gotowe</button></div></section></div>'+
      '<div class="mr-list-meta"><span data-result aria-live="polite"></span><span data-sync class="mr-muted" role="status">Ładowanie…</span></div>'+
      '<div data-records></div><div class="mr-pager" data-pages></div>'+
      '<p class="mr-footer">Rejestr nie wykonuje automatycznych banów ani odbanowań na Twitchu lub Discordzie. Zapisuj tylko informacje potrzebne moderacji.</p>'+
      '<dialog class="mr-dialog" aria-label="Szczegóły wpisu"></dialog></section>';
    $(s.root,'[data-search]').value=s.search;
    $(s.root,'[data-platform]').value=s.platform;
    $(s.root,'[data-sort]').value=s.sort;
    const panel=$(s.root,'[data-filter-panel]'),toggle=$(s.root,'[data-filter-toggle]'),register=$(s.root,'.mr-register');
    toggle.onclick=()=>setFilterMenu(s,panel.hidden);
    $(panel,'[data-filter-close]').onclick=()=>setFilterMenu(s,false,true);
    $(panel,'[data-filter-done]').onclick=()=>setFilterMenu(s,false,true);
    // Handlers are attached to the newly rendered register; removing it removes them too.
    register.addEventListener('pointerdown',e=>{
      if(!panel.hidden&&!panel.contains(e.target)&&!toggle.contains(e.target))setFilterMenu(s,false);
    });
    register.addEventListener('focusin',e=>{
      if(!panel.hidden&&!panel.contains(e.target)&&!toggle.contains(e.target))setFilterMenu(s,false);
    });
    register.addEventListener('keydown',e=>{
      if(e.key==='Escape'&&!panel.hidden){e.preventDefault();e.stopPropagation();setFilterMenu(s,false,true);}
    });
    s.root.querySelectorAll('[data-list]').forEach(btn=>btn.onclick=()=>{setFilterMenu(s,false);resetCategoryForStatus(s,btn.dataset.list);s.page=1;renderList(s);});
    $(s.root,'[data-search]').oninput=e=>{s.search=e.target.value;s.page=1;renderList(s);};
    $(s.root,'[data-category-filters]').onclick=e=>{
      const button=e.target.closest('[data-category-filter]');
      if(!button||button.disabled||!s.ready||!authorized(s))return;
      s.category=button.dataset.categoryFilter;s.page=1;renderList(s);
    };
    $(s.root,'[data-reset-filters]').onclick=()=>{
      s.search='';s.platform='';s.category='';s.sort='recent';s.page=1;
      $(s.root,'[data-search]').value='';$(s.root,'[data-platform]').value='';$(s.root,'[data-sort]').value='recent';
      renderList(s);
    };
    $(s.root,'[data-platform]').onchange=e=>{s.platform=e.target.value;s.page=1;renderList(s);};
    $(s.root,'[data-sort]').onchange=e=>{s.sort=e.target.value;s.page=1;renderList(s);};
    $(s.root,'[data-add]')?.addEventListener('click',()=>showForm(s,null,s.status));
    const dialog=$(s.root,'.mr-dialog');
    dialog.addEventListener('cancel',e=>{e.preventDefault();if(!s.saving)closeDialog(s);});
    renderList(s);
  }
  function renderList(s) {
    if(!authorized(s))return;
    const records=$(s.root,'[data-records]');
    if(!records)return;
    for(const id of Object.keys(STATUS)){
      $(s.root,'[data-count="'+id+'"]').textContent=s.ready?s.rows.filter(r=>r.status===id).length:'—';
      $(s.root,'[data-list="'+id+'"]').setAttribute('aria-pressed',String(s.status===id));
    }
    const add=$(s.root,'[data-add]');
    if(add){
      add.hidden=!mayAdd(s,s.status);
      add.disabled=!s.ready||!mayAdd(s,s.status);
      add.textContent=s.status==='observation'?'＋ Dodaj do obserwacji':'＋ Dodaj osobę';
    }
    const meta=STATUS[s.status];
    const heading=$(s.root,'[data-list-hint]');if(heading){heading.hidden=s.status!=='observation';}
    syncCategoryFilter(s);
    let rows=s.rows.filter(r=>r.status===s.status&&(!s.platform||r.platform===s.platform)&&matchesCategory(r,s.category)&&matchesSearch(r,s.search));
    rows.sort((a,b)=>s.sort==='nick'?a.nickname.localeCompare(b.nickname,'pl'):s.sort==='decision'?String(b[meta.date]||'').localeCompare(String(a[meta.date]||''))||millis(b.updatedAt)-millis(a.updatedAt):millis(b.updatedAt)-millis(a.updatedAt));
    const limit=15, pages=Math.max(1,Math.ceil(rows.length/limit));s.page=Math.min(s.page,pages);
    const chosen=categoryFilters(s.rows,s.status).find(c=>c.value===s.category);
    const total=s.rows.filter(r=>r.status===s.status).length;
    const filtered=Boolean(s.search||s.platform||s.category);
    $(s.root,'[data-result]').textContent=s.ready?meta.label+(s.category&&chosen?' · '+chosen.label:'')+' · '+(filtered?rows.length+' z '+total:rows.length)+' '+(rows.length===1&&!filtered?'osoba':'osób'):'';
    $(s.root,'[data-sync]').textContent=s.ready?'Dane aktualne':'Oczekiwanie na bazę…';
    const pager=$(s.root,'[data-pages]');
    if(!s.ready||!rows.length){
      records.innerHTML='<div class="mr-empty"><span class="mr-empty-icon" aria-hidden="true">'+(s.ready?'☷':'…')+'</span><strong>'+(s.ready?(filtered?'Brak pasujących osób':'Brak osób na tej liście'):'Ładowanie rejestru…')+'</strong><p>'+(s.ready?(s.search||s.platform||s.category?'Zmień kryteria wyszukiwania lub kategorię.':'Tutaj pojawią się wpisy przypisane do tej listy.'):'Czekamy na potwierdzenie dostępu z serwera.')+'</p></div>';
      pager.innerHTML='';return;
    }
    records.innerHTML='<div class="mr-table"><div class="mr-table-head"><span>Osoba</span><span>Kategoria</span><span>Miejsce</span><span>Data decyzji</span><span>Akcje</span></div>'+
      rows.slice((s.page-1)*limit,s.page*limit).map(r=>'<article class="mr-row mr-'+r.status+'"><div class="mr-person"><span class="mr-avatar" aria-hidden="true">'+esc(r.nickname.slice(0,2).toLocaleUpperCase('pl'))+'</span><div><strong>'+esc(r.nickname)+'</strong><small>'+esc(meta.singular)+'</small>'+accountPreview(r)+'</div></div>'+
        '<div class="mr-category-cell">'+categoryBadge(r,true)+'</div><span class="mr-place">'+esc(PLATFORM[r.platform]||'Inne')+'</span><span class="mr-date">'+dateLabel(r[meta.date])+'</span><div class="mr-row-actions">'+
        '<button class="mr-icon-btn" data-info="'+esc(r.id)+'" type="button" title="Szczegóły i historia" aria-label="Informacje: '+esc(r.nickname)+'"><span aria-hidden="true">i</span></button>'+
        (editable(s)?'<button class="mr-btn" data-edit="'+esc(r.id)+'" type="button">Edytuj</button><button class="mr-btn mr-move" data-move="'+esc(r.id)+'" type="button" title="Przenieś do innej listy">Przenieś →</button>':'')+'</div></article>').join('')+'</div>';
    records.querySelectorAll('[data-info],[data-edit],[data-move]').forEach(btn=>btn.onclick=()=>{
      const row=s.rows.find(r=>r.id===(btn.dataset.info||btn.dataset.edit||btn.dataset.move));
      if(!row||!authorized(s))return;
      if(btn.hasAttribute('data-info'))showInfo(s,row);
      else if(btn.hasAttribute('data-edit'))showForm(s,row,row.status);
      else showMove(s,row);
    });
    pager.innerHTML=pages>1?'<button class="mr-btn" type="button" data-prev '+(s.page===1?'disabled':'')+'>‹ Poprzednia</button><span>Strona '+s.page+' z '+pages+'</span><button class="mr-btn" type="button" data-next '+(s.page===pages?'disabled':'')+'>Następna ›</button>':'';
    $(pager,'[data-prev]')?.addEventListener('click',()=>{s.page--;renderList(s);});
    $(pager,'[data-next]')?.addEventListener('click',()=>{s.page++;renderList(s);});
  }
  function dialogFrame(s,title,subtitle,body,footer='') {
    const dialog=$(s.root,'.mr-dialog');
    if(!dialog||!authorized(s))return null;
    setFilterMenu(s,false);
    s.detailVersion++;
    dialog.innerHTML='<div class="mr-dialog-head"><div><h3>'+esc(title)+'</h3>'+(subtitle?'<p>'+esc(subtitle)+'</p>':'')+'</div><button class="mr-icon-btn" type="button" data-close aria-label="Zamknij">×</button></div><div class="mr-dialog-body">'+body+'</div>'+
      (footer?'<div class="mr-dialog-foot">'+footer+'</div>':'');
    $(dialog,'[data-close]').onclick=()=>{if(!s.saving)closeDialog(s);};
    if(!dialog.open)dialog.showModal();
    return dialog;
  }
  function accountPreview(row) {
    const others=otherAccounts(row);
    const line=(platform,nick,style='')=>'<span class="mr-account-line '+style+'"><b>'+platform+'</b><span>'+esc(nick)+'</span></span>';
    return '<div class="mr-account-preview">'+(row.twitchNick?line('Twitch',row.twitchNick,'mr-twitch'):'')+
      (row.discordNick?line('Discord',row.discordNick,'mr-discord'):'')+
      (others.length?'<span class="mr-account-extra">Inne konta: '+others.length+'</span>':'')+'</div>';
  }
  function accountsPanel(row) {
    const other=otherAccounts(row);
    const cell=(label,nick,style='')=>'<div class="mr-account-cell '+style+'"><span>'+esc(label)+'</span><strong>'+noteText(nick)+'</strong></div>';
    return '<div class="mr-account-panel"><h4>Powiązane konta</h4><div class="mr-account-grid">'+
      cell('Twitch',row.twitchNick,'mr-twitch')+cell('Discord',row.discordNick,'mr-discord')+
      (other.length?other.map(a=>cell(a.platform,a.nickname)).join(''):cell('Inne konta',''))+'</div></div>';
  }
  function reasons(row) {
    const section=(title,date,reason)=>'<div class="mr-detail-card"><div><strong>'+title+'</strong><time>'+dateLabel(date)+'</time></div><p>'+noteText(reason)+'</p></div>';
    return '<div class="mr-details">'+
      ((row.status==='observation'||row.observedOn||row.observationReason)?section('Powód objęcia obserwacją',row.observedOn,row.observationReason):'')+
      section('Powód bana',row.bannedOn,row.banReason)+section('Powód wpisania na listę niemile widzianych',row.unwelcomeOn,row.unwelcomeReason)+section('Powód odblokowania',row.unbannedOn,row.unbanReason)+
      '<div class="mr-detail-card"><div><strong>Notatki wewnętrzne</strong></div><p>'+noteText(row.notes)+'</p></div></div>';
  }
  async function showInfo(s,row) {
    const dialog=dialogFrame(s,row.nickname,'Informacje o osobie',
      '<div class="mr-info-top">'+badge(row.status)+categoryBadge(row,true)+'<span>'+esc(PLATFORM[row.platform]||'Inne')+'</span><span class="mr-muted">Zmieniono: '+esc(timeLabel(row.updatedAt))+'</span></div>'+accountsPanel(row)+reasons(row)+
      '<div class="mr-history-head"><h4>Historia decyzji i edycji</h4><span class="mr-muted">Ostatnie 30 wpisów</span></div><div data-history role="status" class="mr-muted">Ładowanie historii…</div>',
      editable(s)?'<button class="mr-btn" type="button" data-info-edit>Edytuj notatki</button><button class="mr-btn mr-primary" type="button" data-info-move>Przenieś do innej listy</button>':'');
    if(!dialog)return;
    $(dialog,'[data-info-edit]')?.addEventListener('click',()=>showForm(s,row,row.status));
    $(dialog,'[data-info-move]')?.addEventListener('click',()=>showMove(s,row));
    const version=s.detailVersion;
    try {
      const {f,db}=s;
      const snap=await f.getDocsFromServer(f.query(f.collection(db,COLLECTION,row.id,'history'),f.orderBy('updatedAt','desc'),f.limit(30)));
      if(!authorized(s)||s.detailVersion!==version)return;
      const revisions=snap.docs.map(d=>d.data()).filter(r=>own(STATUS,r.status));
      $(dialog,'[data-history]').innerHTML=revisions.length?'<div class="mr-timeline">'+revisions.map((r,i)=>{
        const previous=revisions[i+1];
        const action=previous?(previous.status===r.status?(categoryKey(previous.category)!==categoryKey(r.category)?'Zmiana kategorii':'Edycja wpisu'):STATUS[previous.status].label+' → '+STATUS[r.status].label):(revisions.length<30?'Utworzono wpis':'Zmiana');
        return '<details class="mr-revision mr-'+r.status+'"><summary><span class="mr-timeline-dot" aria-hidden="true"></span><span><strong>'+esc(action)+'</strong><small>'+esc(r.updatedByName||'Moderator')+' · '+esc(timeLabel(r.updatedAt))+'</small></span>'+badge(r.status)+'</summary><div class="mr-revision-accounts"><p class="mr-muted">Nick wyświetlany: '+esc(r.nickname||'Nie podano')+'</p><div class="mr-history-category"><span class="mr-muted">Kategoria</span>'+categoryBadge(r,true)+'</div>'+accountsPanel(r)+'</div>'+reasons(r)+'</details>';
      }).join('')+'</div>':'Brak zapisanej historii.';
    }catch(e){if(authorized(s)&&s.detailVersion===version)$(dialog,'[data-history]').textContent=errText(e);}
  }
  function showMove(s,row) {
    if(!editable(s))return;
    const dialog=dialogFrame(s,'Przenieś '+row.nickname,'Wybierz nową listę. Poprzednie dane pozostaną w historii.',
      '<div class="mr-move-options">'+Object.entries(STATUS).filter(([id])=>id!==row.status).map(([id,m])=>'<button type="button" class="mr-move-option mr-'+id+'" data-target="'+id+'"><span class="mr-tab-mark">'+m.mark+'</span><strong>'+m.label+'</strong><span>→</span></button>').join('')+'</div>',
      '<button class="mr-btn" data-back type="button">Anuluj</button>');
    if(!dialog)return;
    $(dialog,'[data-back]').onclick=()=>closeDialog(s);
    dialog.querySelectorAll('[data-target]').forEach(btn=>btn.onclick=()=>showForm(s,row,btn.dataset.target));
  }
  function otherAccountRow(a={platform:'',nickname:''}) {
    return '<div class="mr-other-row" data-other-row><label>Platforma / serwis<input data-other-platform maxlength="40" autocomplete="off" placeholder="np. Steam, Kick" value="'+esc(a.platform)+'"></label>'+
      '<label>Nick / nazwa konta<input data-other-nick maxlength="80" autocomplete="off" placeholder="Nick" value="'+esc(a.nickname)+'"></label>'+
      '<button class="mr-icon-btn mr-other-remove" data-remove-other type="button" aria-label="Usuń dodatkowe konto" title="Usuń konto">×</button></div>';
  }
  function showForm(s,row,target) {
    if(!mayWrite(s,row,target)||!s.ready||s.saving)return;
    const draft=row?moveDraft(row,target):blank(target);
    if(!row&&target===s.status&&s.category?.startsWith('cat:'))draft.category=categories(s.rows,target).find(c=>c.value===s.category)?.label||'';
    const initialCategory=categoryValue(draft.category);
    const changing=row&&row.status!==target;
    const fullAccess=editable(s);
    const section=(label,dateKey,reasonKey)=>'<div class="mr-form-section"><label>'+label+' · data <input name="'+dateKey+'" type="date" max="'+today()+'" value="'+esc(draft[dateKey])+'"></label><label>Powód '+(STATUS[target].reason===reasonKey?' <span class="mr-required">*</span>':'')+'<textarea name="'+reasonKey+'" maxlength="2000" rows="3" '+(STATUS[target].reason===reasonKey?'required':'')+' placeholder="'+(reasonKey==='observationReason'?'Np. długa nieobecność, utrata zaufania lub sytuacja do wyjaśnienia…':'Opisz decyzję i okoliczności…')+'">'+esc(draft[reasonKey])+'</textarea></label></div>';
    const dialog=dialogFrame(s,changing?'Przenieś osobę':row?'Edytuj wpis':'Dodaj osobę',changing?STATUS[row.status].label+' → '+STATUS[target].label:'Lista: '+STATUS[target].label,
      '<form data-form id="mr-record-form"><div class="mr-form-grid"><label>Nick wyświetlany <span class="mr-muted">(opcjonalnie)</span><input name="nickname" maxlength="80" autocomplete="off" value="'+esc(draft.nickname)+'" placeholder="Automatycznie z podanego konta"></label><label>Miejsce decyzji<select name="platform">'+Object.entries(PLATFORM).map(([id,label])=>'<option value="'+id+'" '+(draft.platform===id?'selected':'')+'>'+label+'</option>').join('')+'</select></label></div>'+
      (!row&&fullAccess?'<label>Lista<select data-new-status>'+Object.entries(STATUS).map(([id,m])=>'<option value="'+id+'" '+(target===id?'selected':'')+'>'+m.label+'</option>').join('')+'</select></label>':'')+
      '<div class="mr-category-editor mr-'+target+'" data-category-editor><label>Kategoria <span class="mr-muted">(opcjonalnie)</span><select data-category-choice aria-describedby="mr-category-help">'+categoryOptions(s.rows,target)+'</select></label>'+
      '<label data-category-new hidden>Nazwa nowej kategorii<input name="newCategory" maxlength="'+MAX_CATEGORY+'" autocomplete="off" placeholder="np. Brak aktywności"></label>'+
      '<p id="mr-category-help" class="mr-muted">Kategorie listy: <strong data-category-list>'+STATUS[target].label+'</strong>. '+(changing?'Poprzednia kategoria pozostanie w historii. Wybierz kategorię na liście docelowej lub utwórz nową.':'Wybierz istniejącą kategorię lub utwórz nową tylko dla tej listy.')+'</p></div>'+
      '<section class="mr-accounts-editor"><h4>Powiązane konta</h4><div class="mr-form-grid"><label class="mr-twitch">Nick Twitch<input name="twitchNick" maxlength="80" autocomplete="off" value="'+esc(draft.twitchNick)+'" placeholder="Nazwa użytkownika Twitch"></label><label class="mr-discord">Nick Discord<input name="discordNick" maxlength="80" autocomplete="off" value="'+esc(draft.discordNick)+'" placeholder="Nazwa użytkownika Discord"></label></div>'+
      '<div class="mr-other-head"><strong>Inne konta</strong><button class="mr-btn" data-add-other type="button">＋ Dodaj konto</button></div><div class="mr-other-list" data-other-list>'+draft.otherAccounts.map(otherAccountRow).join('')+'</div>'+
      '<p class="mr-muted mr-date-tip">Podaj przynajmniej jeden nick. Pozostałe pola możesz zostawić puste. Zapisuj tylko wiarygodnie powiązane konta.</p></section>'+
      '<p class="mr-muted mr-date-tip">Jeśli dokładna data jest nieznana, pozostaw pole puste.</p>'+
      section('Obserwacja','observedOn','observationReason')+
      (fullAccess?section('Ban','bannedOn','banReason')+section('Niemile widziani','unwelcomeOn','unwelcomeReason')+section('Odblokowanie','unbannedOn','unbanReason'):'')+
      '<label>Notatki wewnętrzne<textarea name="notes" rows="4" maxlength="2000" placeholder="Dodatkowe ustalenia moderacji…">'+esc(draft.notes)+'</textarea></label>'+
      '<p class="mr-form-message" data-message role="alert"></p></form>',
      '<button class="mr-btn" type="button" data-cancel>Anuluj</button><button class="mr-btn mr-primary" type="submit" form="mr-record-form" data-submit>'+(changing?'Zapisz i przenieś':row?'Zapisz zmiany':'Dodaj do rejestru')+'</button>');
    if(!dialog)return;
    $(dialog,'[data-cancel]').onclick=()=>{if(!s.saving)closeDialog(s);};
    const form=$(dialog,'[data-form]');
    let selectedStatus=target;
    const categoryChoice=$(form,'[data-category-choice]'),categoryNew=$(form,'[data-category-new]'),categoryInput=form.elements.newCategory;
    categoryChoice.value=initialCategory;
    if(!categoryChoice.value&&draft.category){categoryChoice.value=NEW_CATEGORY;categoryInput.value=categoryText(draft.category);}
    const syncCategoryEditor=(focus=false)=>{
      const creating=categoryChoice.value===NEW_CATEGORY;
      categoryNew.hidden=!creating;categoryInput.required=creating;categoryInput.disabled=!creating||s.saving;
      if(creating&&focus)categoryInput.focus();
    };
    categoryChoice.onchange=()=>syncCategoryEditor(true);
    syncCategoryEditor();
    function selectedCategory(){
      if(categoryChoice.value===NEW_CATEGORY){
        const label=categoryText(categoryInput.value);
        if(!label)throw Error('Wpisz nazwę nowej kategorii lub wybierz „Bez kategorii”.');
        return canonicalCategory(s.rows,selectedStatus,label);
      }
      if(categoryChoice.value===NO_CATEGORY)return '';
      // Keep the selected text if the last matching entry changed while the form was open.
      return canonicalCategory(s.rows,selectedStatus,categoryChoice.selectedOptions[0]?.textContent||'');
    }
    const otherList=$(form,'[data-other-list]'),addOther=$(form,'[data-add-other]');
    const syncOther=()=>{addOther.disabled=otherList.querySelectorAll('[data-other-row]').length>=MAX_OTHER_ACCOUNTS||s.saving;};
    addOther.onclick=()=>{
      if(otherList.querySelectorAll('[data-other-row]').length>=MAX_OTHER_ACCOUNTS)return;
      otherList.insertAdjacentHTML('beforeend',otherAccountRow());syncOther();
      otherList.lastElementChild.querySelector('input').focus();
    };
    otherList.addEventListener('click',e=>{
      const button=e.target.closest('[data-remove-other]');
      if(button){button.closest('[data-other-row]').remove();syncOther();}
    });
    syncOther();
    $(dialog,'[data-new-status]')?.addEventListener('change',e=>{
      const next=e.target.value;
      if(!mayAdd(s,next)){e.target.value=selectedStatus;return;}
      const prev=STATUS[selectedStatus],nextMeta=STATUS[next];
      // Zmieniaj wymagane pola bez kasowania tekstu już wpisanego przez moderatora.
      form.elements[prev.reason].required=false;
      form.elements[nextMeta.reason].required=true;
      form.querySelectorAll('.mr-form-section .mr-required').forEach(el=>el.remove());
      form.elements[nextMeta.reason].insertAdjacentHTML('beforebegin','<span class="mr-required"> *</span>');
      if(form.elements[prev.date].value===today()&&!form.elements[prev.reason].value)form.elements[prev.date].value='';
      if(!form.elements[nextMeta.date].value)form.elements[nextMeta.date].value=today();
      selectedStatus=next;
      // Changing status never carries or creates a category on another list.
      const editor=$(form,'[data-category-editor]');
      editor.className='mr-category-editor mr-'+next;
      $(editor,'[data-category-list]').textContent=STATUS[next].label;
      categoryChoice.innerHTML=categoryOptions(s.rows,next);
      categoryChoice.value=NO_CATEGORY;categoryInput.value='';syncCategoryEditor();
      const subtitle=$(dialog,'.mr-dialog-head p');if(subtitle)subtitle.textContent='Lista: '+STATUS[next].label;
    });
    form.onsubmit=async e=>{
      e.preventDefault();if(!mayWrite(s,row,selectedStatus)||s.saving)return;
      const message=$(dialog,'[data-message]');
      const data=Object.fromEntries(FIELDS.map(k=>[k,k==='status'?selectedStatus:String(form.elements[k]?.value||'').trim()]));
      data.otherAccounts=Array.from(otherList.querySelectorAll('[data-other-row]'),el=>({platform:$(el,'[data-other-platform]').value.trim(),nickname:$(el,'[data-other-nick]').value.trim()})).filter(a=>a.platform||a.nickname);
      try{data.category=selectedCategory();validate(data);checkWrite(s,row,data);}catch(error){message.textContent=error.message;return;}
      if(s.rows.some(r=>r.id!==row?.id&&duplicateAccount(r,data))){
        message.textContent='Jedno z tych kont występuje już w rejestrze. '+(editable(s)?'Wyszukaj istniejący wpis i edytuj go lub przenieś.':'Wyszukaj istniejący wpis lub poproś osobę z uprawnieniem do zarządzania rejestrem o zmianę.');return;
      }
      s.saving=true;
      dialog.querySelectorAll('button,input,textarea,select').forEach(el=>el.disabled=true);
      message.textContent='Zapisywanie…';
      try {
        await save(s,row,data);
        if(!authorized(s))return;
        resetCategoryForStatus(s,data.status);s.search='';s.platform='';s.page=1;
        if(s.category&&!matchesCategory(data,s.category))s.category='';
        $(s.root,'[data-search]').value='';$(s.root,'[data-platform]').value='';
        closeDialog(s);renderList(s);
        const sync=$(s.root,'[data-sync]');if(sync)sync.textContent='Zapisano pomyślnie';
      } catch(error){if(authorized(s)&&dialog.open)message.textContent=errText(error);}
      finally{s.saving=false;if(dialog.open){dialog.querySelectorAll('button,input,textarea,select').forEach(el=>el.disabled=false);syncOther();syncCategoryEditor();}}
    };
  }
  async function save(s,row,data) {
    checkWrite(s,row,data);
    const {f,db,uid}=s;
    const ref=row?f.doc(db,COLLECTION,row.id):f.doc(f.collection(db,COLLECTION));
    const revision=f.doc(f.collection(ref,'history'));
    await f.runTransaction(db,async tx=>{
      checkWrite(s,row,data);
      const current=await tx.get(ref);
      if(row&&(!current.exists()||current.data().revision!==row.revision))throw Error('Ktoś zmienił ten wpis. Zamknij formularz i otwórz aktualny wpis ponownie.');
      if(!row&&current.exists())throw Error('Wpis już istnieje. Spróbuj ponownie.');
      const old=current.exists()?current.data():null;
      const next={...data,revision:revision.id,createdAt:old?old.createdAt:f.serverTimestamp(),createdBy:old?old.createdBy:uid,
        updatedAt:f.serverTimestamp(),updatedBy:uid,updatedByName:String(s.profile?.username ?? (uid===OWNER?'Właściciel':'')).slice(0,120)};
      tx.set(ref,next);tx.set(revision,next);
    });
  }
  async function mount(root) {
    unmount();
    const s={root,stopped:false,unsubs:[],rows:[],ready:false,status:'banned',search:'',platform:'',category:'',sort:'recent',page:1,detailVersion:0,saving:false,access:{read:false,write:false}};
    active=s;
    if(!currentAccess().read||isPreview()){
      root.innerHTML='<div class="mr-empty"><strong>'+(isPreview()?'Podgląd uprawnień':'Brak dostępu')+'</strong><p>'+(isPreview()?'Prawdziwe dane rejestru nie są wyświetlane w trybie symulacji konta.':'Rejestr wymaga osobnego uprawnienia w zarządzaniu kontami.')+'</p></div>';return;
    }
    root.innerHTML='<div class="mr-empty">Sprawdzanie dostępu do rejestru…</div>';
    try{
      const ctx=await window.mattBonusDB();
      if(!live(s))return;
      Object.assign(s,ctx);s.uid=s.auth.currentUser?.uid;
      if(!s.uid)throw Error('Zaloguj się ponownie.');
      const {f,db,uid}=s;
      const pref=f.doc(db,'profiles',uid);
      const profile=await f.getDocFromServer(pref);
      if(!live(s))return;
      s.profile=profile.data()||{};s.access=profileAccess(uid,s.profile);
      if(!authorized(s))throw Error('Twoje konto nie ma dostępu do rejestru.');
      if(!editable(s))s.status='observation';
      shell(s);
      // Listen for profile changes as well as records; never render cached records.
      s.unsubs.push(f.onSnapshot(pref,{includeMetadataChanges:true},snap=>{
        if(!live(s)||snap.metadata.fromCache||snap.metadata.hasPendingWrites)return;
        const oldWrite=s.access.write;
        s.profile=snap.data()||{};s.access=profileAccess(uid,s.profile);
        if(!authorized(s)){fail(s,'Dostęp został odebrany.');return;}
        if(oldWrite!==s.access.write){closeDialog(s);if(!editable(s))resetCategoryForStatus(s,'observation');shell(s);}
      },e=>fail(s,errText(e))));
      s.unsubs.push(f.onSnapshot(f.collection(db,COLLECTION),{includeMetadataChanges:true},snap=>{
        if(!authorized(s))return;
        if(snap.metadata.hasPendingWrites)return;
        if(snap.metadata.fromCache){
          s.ready=false;s.rows=[];closeDialog(s);renderList(s);return;
        }
        s.ready=true;
        s.rows=snap.docs.map(doc=>({...doc.data(),id:doc.id})).filter(r=>typeof r.nickname==='string'&&own(STATUS,r.status));
        renderList(s);
      },e=>fail(s,errText(e))));
    }catch(e){fail(s,errText(e));}
  }
  window.addEventListener('matt-auth-change',unmount);
  window.MattModerationRegister={mount,unmount};
})();


