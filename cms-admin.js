(() => {

  async function convertImageToBase64(file){
    return new Promise((resolve,reject)=>{
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  const CMS_MOBILE_PREVIEW = new URLSearchParams(window.location.search).get('mattMobilePreview') === '1';
  if (CMS_MOBILE_PREVIEW) {
    document.documentElement.classList.add('matt-mobile-preview-page');
    return;
  }

  let inlineEditing = false;
  let inlineSnapshot = new Map();
  let toolbar = null;
  let modal = null;
  let layoutEditing = false;
  let layoutDraft = null;
  let layoutGlobalDraft = null;
  let layoutSelectedId = null;
  let layoutController = null;
  let layoutDraggedId = null;
  let layoutFreeDrag = null;
  const TOOLBAR_COLLAPSE_KEY = 'matt_cms_toolbar_collapsed';
  const TOOLBAR_ORIENTATION_KEY = 'matt_cms_toolbar_orientation_v1';
  const TOOLBAR_POSITION_KEY = 'matt_cms_toolbar_position_v3';
  const TOOLBAR_POSITION_OLD_KEY = 'matt_cms_toolbar_position_v2';
  const TOOLBAR_DOCK_SNAP = 34;

  // Ustawienia paska są prywatne dla zalogowanego konta i tej przeglądarki.
  const MATT_CENTER_SHORTCUTS = [
    ['inbox','Wnioski / Kontakt','cms.inbox.view','📨'],
    ['lobby','MATT Lobby','lobby.conflicts.view','🎮'],
    ['history','Historia zmian','cms.history.view','🕘'],
    ['backups','Backupy','backups.view','🗄️'],
    ['trash','Kosz','cms.trash.view','🗑️'],
    ['alerts','Alerty','cms.notifications.view','🔔'],
    ['integrity','Integralność','cms.integrity.check','🛡️'],
    ['maintenance','Konserwacja','site.maintenance.manage','🛠️'],
    ['stats','Statystyki','statistics.view','📊'],
    ['links','Linki','cms.links.check','🔗'],
    ['search','Wyszukiwarka','cms.search','🔎']
  ];
  const MATT_PINNABLE = ['layout','mobile-preview','toolbar-orientation',...MATT_CENTER_SHORTCUTS.map(x=>'center-'+x[0])];
  const MATT_HEADER_PINS = ['mobile-preview','toolbar-orientation'];
  const MATT_DEFAULT_HIDDEN = MATT_CENTER_SHORTCUTS.map(x=>'center-'+x[0]);
  function mattCanShortcut(key) {
    const item=MATT_CENTER_SHORTCUTS.find(x=>'center-'+x[0]===key);
    if(!item)return true;
    if(window.currentUserRole==='admin')return true;
    return has(item[2]) || (item[0]==='backups'&&has('github.restore'));
  }
  function mattToolbarUserKey() {
    const profile=window.currentUserProfile || {};
    const id=profile.id || profile.user_id || window.currentUser?.id || window.currentUser?.email || 'unknown';
    return 'matt_toolbar_pins_v1_' + String(id);
  }
  function mattReadPins() {
    try {
      const saved=JSON.parse(localStorage.getItem(mattToolbarUserKey()) || 'null');
      if(saved && Array.isArray(saved.order) && Array.isArray(saved.hidden)) return {
        order:[...new Set([...saved.order.filter(x=>MATT_PINNABLE.includes(x)),...MATT_PINNABLE])],
        hidden:[...new Set([...saved.hidden.filter(x=>MATT_PINNABLE.includes(x)),...MATT_DEFAULT_HIDDEN.filter(x=>!saved.order.includes(x))])]
      };
    } catch (_) {}
    return {order:[...MATT_PINNABLE],hidden:[...MATT_DEFAULT_HIDDEN]};
  }
  function mattWritePins(state) {
    try { localStorage.setItem(mattToolbarUserKey(),JSON.stringify(state)); } catch (_) {}
  }
  function mattApplyPins() {
    if(!toolbar) return;
    const state=mattReadPins();
    // Ikony nagłówka mają stałe położenie, a przypięte narzędzia zachowują kolejność.
    const anchor=toolbar.querySelector('[data-cms-action="studio"]');
    if(anchor) for(const action of state.order) {
      if(MATT_HEADER_PINS.includes(action))continue;
      const button=toolbar.querySelector(`[data-cms-action="${action}"]`);
      if(button) toolbar.insertBefore(button,anchor);
    }
    for(const action of MATT_PINNABLE) {
      const button=toolbar.querySelector(`[data-cms-action="${action}"]`);
      if(button) button.classList.toggle('matt-user-unpinned',
        state.hidden.includes(action) || !mattCanShortcut(action));
    }
    const controls=$$('.cms-toolbar-drag-handle,.cms-toolbar-toggle,.cms-toolbar-preferences,.cms-toolbar-mobile-preview,.cms-toolbar-orientation',toolbar);
    const visibleControls=controls.filter(el=>!el.hidden&&!el.classList.contains('matt-user-unpinned')).length;
    toolbar.style.setProperty('--matt-toolbar-control-count',String(Math.max(2,visibleControls)));
  }
  function mattToolbarPreferences() {
    if(!toolbar)return;
    const state=mattReadPins();
    const iconOptions=[['mobile-preview','Podgląd mobilny'],['toolbar-orientation','Orientacja paska']];
    const options=[['layout','Układ strony'],
      ...MATT_CENTER_SHORTCUTS.filter(x=>mattCanShortcut('center-'+x[0])).map(x=>['center-'+x[0],x[3]+' '+x[1]])];
    const row=([key,label],movable)=>`<div class="matt-pin-row" data-pin-row="${key}"><label><input type="checkbox" data-pin-check="${key}" ${state.hidden.includes(key)?'':'checked'}> <span>${label}</span></label>${movable?`<div class="matt-pin-move"><button type="button" data-pin-up="${key}" aria-label="Przesuń wyżej ${label}">↑</button><button type="button" data-pin-down="${key}" aria-label="Przesuń niżej ${label}">↓</button></div>`:''}</div>`;
    const items=options.map(item=>row(item,true)).join('');
    const iconItems=iconOptions.map(item=>row(item,false)).join('');
    openModal('DOSTOSUJ PANEL ADMINISTRACYJNY',`<div class="matt-pin-settings"><p>Wybierz, które dodatkowe narzędzia mają być przypięte do Twojego paska. Zmiany dotyczą wyłącznie Twojego konta w tej przeglądarce i nie zmieniają uprawnień.</p><div class="matt-pin-fixed"><strong>ZAWSZE PRZYPIĘTE</strong><span>▣ MATT STUDIO</span><span>⚙ Ustawienia strony</span><span>◎ Centrum Moderacji</span></div><strong class="matt-pin-caption">IKONY PASKA</strong><div class="matt-pin-list">${iconItems}</div><strong class="matt-pin-caption">DODATKOWE NARZĘDZIA</strong><div class="matt-pin-list" data-pin-tools>${items}</div><div class="cms-form-actions"><button type="button" data-pin-reset>PRZYWRÓĆ DOMYŚLNE</button><button type="button" class="cms-primary" data-pin-save>ZAPISZ UKŁAD</button></div></div>`);
    const body=$('#cms-modal-body',modal);
    let order=state.order.filter(k=>!MATT_HEADER_PINS.includes(k));
    const list=$('[data-pin-tools]',body);
    function redraw(){order.forEach(k=>{const item=list.querySelector(`[data-pin-row="${k}"]`);if(item)list.appendChild(item);});}
    redraw();
    $$('[data-pin-up],[data-pin-down]',body).forEach(button=>button.addEventListener('click',()=>{
      const k=button.dataset.pinUp||button.dataset.pinDown;const index=order.indexOf(k);const target=index+(button.dataset.pinUp?-1:1);
      if(index<0||target<0||target>=order.length)return;
      [order[index],order[target]]=[order[target],order[index]];redraw();
    }));
    $('[data-pin-reset]',body).onclick=()=>{order=MATT_PINNABLE.filter(k=>!MATT_HEADER_PINS.includes(k));$$('[data-pin-check]',body).forEach(x=>x.checked=!MATT_DEFAULT_HIDDEN.includes(x.dataset.pinCheck));redraw();};
    $('[data-pin-save]',body).onclick=()=>{
      mattWritePins({order:[...MATT_HEADER_PINS,...order],hidden:$$('[data-pin-check]',body).filter(x=>!x.checked).map(x=>x.dataset.pinCheck)});
      closeModal();refreshToolbar();
    };
  }
  function mattStudioHome() {
    if (window.MattVisualStudio && (has('page.text.edit') || has('page.images.manage') || has('page.callouts.manage') || has('home.hero.manage') || has('contact.topics.manage'))) {
      closeModal();
      window.MattVisualStudio.open(currentRoute(), {
        blocks: () => window.MattStudioBlocks?.open(currentRoute()),
        images: () => openPageImagesManager(),
        callouts: () => openPageCalloutsManager(),
        special: (currentRoute()==='contact' && has('contact.topics.manage')) ? () => openTopicsManager() : (canConfig(configForRoute(currentRoute())) ? () => configForRoute(currentRoute())?.action() : null)
      });
      return;
    }

    const route=currentRoute();
    const canText=any('page.text.edit','page.callouts.manage')||(route==='moderator/team'&&has('moderation.people.manage'));
    const canImages=has('page.images.manage')||(route==='home'&&has('home.hero.manage'));
    const canTopics=route==='contact'&&has('contact.topics.manage');
    const config=configForRoute(route);
    const canRouteConfig=canConfig(config);
    const cards=[
      canText?['texts','✎','Treści i sekcje','Edytuj teksty, komunikaty i kreator sekcji.']:null,
      canImages?['images','▧','Grafiki','Zarządzaj zdjęciami i dekoracjami strony.']:null,
      canTopics?['topics','☷','Tematy formularza','Zarządzaj tematami formularza kontaktowego.']:null,
      canRouteConfig&&!canTopics?['config','⚙','Konfigurator podstrony',config.label]:null
    ].filter(Boolean);
    openModal('MATT STUDIO',`<div class="matt-studio-hub"><div class="matt-studio-hub-head"><small>JEDNO MIEJSCE DO EDYCJI</small><h3>MATT STUDIO</h3><p>Wybierz obszar, którym chcesz zarządzać na bieżącej podstronie. Dostępne narzędzia zależą od Twoich uprawnień.</p></div><div class="matt-studio-hub-grid">${cards.map(([id,icon,title,desc])=>`<button type="button" class="matt-studio-hub-card" data-studio-open="${id}"><span class="matt-studio-hub-icon">${icon}</span><strong>${title}</strong><small>${desc}</small><span class="matt-studio-hub-arrow">OTWÓRZ →</span></button>`).join('')||'<p>Brak dostępnych narzędzi na tej podstronie.</p>'}</div></div>`);
    const body=$('#cms-modal-body',modal);
    $$('[data-studio-open]',body).forEach(button=>button.onclick=()=>{
      const action=button.dataset.studioOpen;
      if(action==='texts')mattStudioHome();
      else if(action==='images')openPageImagesManager();
      else if(action==='topics')openTopicsManager();
      else if(action==='config')config?.action();
    });
  }


  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const clone = value => JSON.parse(JSON.stringify(value));

  function isToolbarCollapsed() {
    try { return localStorage.getItem(TOOLBAR_COLLAPSE_KEY) === '1'; }
    catch (_) { return false; }
  }

  function getToolbarOrientation() {
    try { return localStorage.getItem(TOOLBAR_ORIENTATION_KEY) === 'vertical' ? 'vertical' : 'horizontal'; }
    catch (_) { return 'horizontal'; }
  }

  function setToolbarOrientation(value) {
    const orientation = value === 'vertical' ? 'vertical' : 'horizontal';
    try { localStorage.setItem(TOOLBAR_ORIENTATION_KEY, orientation); }
    catch (_) {}
    // Pionowy pasek ma zawsze być przyklejony do lewej lub prawej krawędzi.
    if (orientation === 'vertical') {
      // Zachowaj wybraną krawędź, ale nie dziedzicz położenia swobodnego,
      // które potrafiło umieścić panel na środku strony.
      const saved = getToolbarPosition();
      const side = saved?.mode === 'dock-left' ? 'left' : 'right';
      const top = Math.max(8, Math.min(window.innerHeight - 80,
        Number.isFinite(saved?.top) ? saved.top : 90));
      saveToolbarDock(side, top);
    }
    if (orientation === 'horizontal') {
      const saved = getToolbarPosition();
      if (saved?.mode === 'dock-right' || saved?.mode === 'dock-left') {
        saveToolbarDock(saved.mode === 'dock-left' ? 'left' : 'right', saved.top);
      }
    }
    applyToolbarState();
  }

  function setToolbarCollapsed(value) {
    try { localStorage.setItem(TOOLBAR_COLLAPSE_KEY, value ? '1' : '0'); }
    catch (_) {}
    // Po zwinięciu uchwyt ma zawsze zostać przy lewej lub prawej krawędzi.
    if (value) ensureToolbarDocked();
    applyToolbarState();
  }

  function normalizeToolbarPosition(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const top = Number(raw.top);
    if (!Number.isFinite(top)) return null;
    if (raw.mode === 'dock-left' || raw.mode === 'dock-right') return { mode:raw.mode, top };
    const left = Number(raw.left);
    if (Number.isFinite(left)) return { mode:'free', left, top };
    return null;
  }

  function getToolbarPosition() {
    try {
      let raw = normalizeToolbarPosition(JSON.parse(localStorage.getItem(TOOLBAR_POSITION_KEY) || 'null'));
      if (raw) return raw;
      const old = normalizeToolbarPosition(JSON.parse(localStorage.getItem(TOOLBAR_POSITION_OLD_KEY) || 'null'));
      if (old) return old;
    } catch (_) {}
    return null;
  }

  function saveToolbarPosition(left, top) {
    try { localStorage.setItem(TOOLBAR_POSITION_KEY, JSON.stringify({ mode:'free', left:Math.round(left), top:Math.round(top) })); }
    catch (_) {}
  }

  function saveToolbarDock(side, top) {
    const mode = side === 'right' ? 'dock-right' : 'dock-left';
    try { localStorage.setItem(TOOLBAR_POSITION_KEY, JSON.stringify({ mode, top:Math.round(top) })); }
    catch (_) {}
  }

  function ensureToolbarDocked(preferredSide = null) {
    if (!toolbar) return;
    const current = getToolbarPosition();
    if (!preferredSide && (current?.mode === 'dock-left' || current?.mode === 'dock-right')) return;

    const rect = toolbar.getBoundingClientRect();
    const side = preferredSide === 'left' || preferredSide === 'right'
      ? preferredSide
      : ((rect.left + rect.width / 2) <= window.innerWidth / 2 ? 'left' : 'right');
    const maxTop = Math.max(8, window.innerHeight - Math.max(48, rect.height || toolbar.offsetHeight || 48) - 8);
    const top = Math.max(8, Math.min(maxTop, Number.isFinite(rect.top) ? rect.top : 18));
    saveToolbarDock(side, top);
  }

  function resetToolbarPosition() {
    try {
      localStorage.removeItem(TOOLBAR_POSITION_KEY);
      localStorage.removeItem(TOOLBAR_POSITION_OLD_KEY);
    } catch (_) {}
    applyToolbarState();
  }

  function applyToolbarPosition() {
    if (!toolbar) return;
    const pos = getToolbarPosition();
    toolbar.classList.remove('cms-docked-left','cms-docked-right');
    toolbar.style.removeProperty('left');
    toolbar.style.removeProperty('top');
    toolbar.style.removeProperty('right');
    toolbar.style.removeProperty('bottom');
    if (!pos) return;

    const maxTop = Math.max(8, window.innerHeight - Math.max(48, toolbar.offsetHeight) - 8);
    const top = Math.max(8, Math.min(maxTop, pos.top));

    if (pos.mode === 'dock-left') {
      toolbar.classList.add('cms-docked-left');
      toolbar.style.left = '0px';
      toolbar.style.right = 'auto';
      toolbar.style.top = `${top}px`;
      toolbar.style.bottom = 'auto';
      return;
    }
    if (pos.mode === 'dock-right') {
      toolbar.classList.add('cms-docked-right');
      toolbar.style.right = '0px';
      toolbar.style.left = 'auto';
      toolbar.style.top = `${top}px`;
      toolbar.style.bottom = 'auto';
      return;
    }

    const maxLeft = Math.max(8, window.innerWidth - Math.max(48, toolbar.offsetWidth) - 8);
    const left = Math.max(8, Math.min(maxLeft, Number(pos.left) || 8));
    toolbar.style.left = `${left}px`;
    toolbar.style.top = `${top}px`;
    toolbar.style.right = 'auto';
    toolbar.style.bottom = 'auto';
  }

  function bindToolbarDrag() {
    const handle = $('.cms-toolbar-drag-handle', toolbar);
    if (!handle || handle.dataset.bound === '1') return;
    handle.dataset.bound = '1';
    handle.addEventListener('dblclick', e => {
      e.preventDefault();
      resetToolbarPosition();
      notify('Przywrócono domyślne położenie paska administratora.');
    });
    handle.addEventListener('pointerdown', e => {
      if (e.button !== 0 || isToolbarCollapsed()) return;
      e.preventDefault();
      const rect = toolbar.getBoundingClientRect();
      const dx = e.clientX - rect.left;
      const dy = e.clientY - rect.top;
      let dockCandidate = null;
      toolbar.classList.add('cms-toolbar-dragging');
      toolbar.classList.remove('cms-docked-left','cms-docked-right');

      const move = ev => {
        const width = toolbar.offsetWidth;
        const height = toolbar.offsetHeight;
        const maxLeft = Math.max(0, window.innerWidth - width);
        const maxTop = Math.max(8, window.innerHeight - height - 8);
        const desiredLeft = ev.clientX - dx;
        const top = Math.max(8, Math.min(maxTop, ev.clientY - dy));
        const vertical = getToolbarOrientation() === 'vertical';

        if (vertical) {
          // W orientacji pionowej pasek zawsze jest dokowany. Przeciągnięcie przez
          // środek ekranu przełącza go pomiędzy lewą i prawą krawędzią.
          dockCandidate = ev.clientX <= window.innerWidth / 2 ? 'left' : 'right';
          toolbar.style.left = dockCandidate === 'left' ? '0px' : `${maxLeft}px`;
        } else if (desiredLeft <= TOOLBAR_DOCK_SNAP) {
          dockCandidate = 'left';
          toolbar.style.left = '0px';
        } else if (desiredLeft >= maxLeft - TOOLBAR_DOCK_SNAP) {
          dockCandidate = 'right';
          toolbar.style.left = `${maxLeft}px`;
        } else {
          dockCandidate = null;
          toolbar.style.left = `${Math.max(8, Math.min(Math.max(8,maxLeft-8), desiredLeft))}px`;
        }
        toolbar.style.top = `${top}px`;
        toolbar.style.right = 'auto';
        toolbar.style.bottom = 'auto';
        toolbar.classList.toggle('cms-dock-preview-left', dockCandidate === 'left');
        toolbar.classList.toggle('cms-dock-preview-right', dockCandidate === 'right');
      };

      const up = () => {
        document.removeEventListener('pointermove', move);
        toolbar.classList.remove('cms-toolbar-dragging','cms-dock-preview-left','cms-dock-preview-right');
        const end = toolbar.getBoundingClientRect();
        if (dockCandidate || getToolbarOrientation() === 'vertical') {
          const side = dockCandidate || (end.left + end.width/2 <= window.innerWidth/2 ? 'left' : 'right');
          saveToolbarDock(side, end.top);
          applyToolbarPosition();
          notify(`Pasek przypięty do ${side === 'right' ? 'prawej' : 'lewej'} krawędzi.`);
        } else {
          saveToolbarPosition(end.left, end.top);
        }
      };
      document.addEventListener('pointermove', move);
      document.addEventListener('pointerup', up, { once:true });
    });
  }

  function applyToolbarState() {
    if (!toolbar) return;
    const collapsed = isToolbarCollapsed();
    const orientation = getToolbarOrientation();
    if (collapsed || orientation === 'vertical') ensureToolbarDocked();
    toolbar.classList.toggle('cms-collapsed', collapsed);
    toolbar.classList.toggle('cms-toolbar-vertical', orientation === 'vertical');
    toolbar.classList.toggle('cms-toolbar-horizontal', orientation !== 'vertical');
    const toggleBtn = $('[data-cms-action="toggle-toolbar"]', toolbar);
    if (toggleBtn) {
      toggleBtn.innerHTML = collapsed ? '☰' : '−';
      toggleBtn.title = collapsed ? 'Pokaż pasek administratora' : 'Ukryj pasek administratora';
      toggleBtn.setAttribute('aria-label', toggleBtn.title);
    }
    const orientationBtn = $('[data-cms-action="toolbar-orientation"]', toolbar);
    if (orientationBtn) {
      orientationBtn.innerHTML = orientation === 'vertical' ? '↔' : '↕';
      orientationBtn.title = orientation === 'vertical' ? 'Zmień pasek na poziomy' : 'Zmień pasek na pionowy';
      orientationBtn.setAttribute('aria-label', orientationBtn.title);
    }
    applyToolbarPosition();
  }

  function currentRoute() {
    const raw = window.MattRoute.hash.replace(/^#\/?/, '').split('?')[0].replace(/^\/+|\/+$/g, '');
    return raw || 'home';
  }

  function slugify(value) {
    return String(value || 'kategoria').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || `kategoria-${Date.now()}`;
  }


  function cmsImageExtension(file) {
    const name = String(file?.name || '');
    const fromName = name.includes('.') ? name.split('.').pop().toLowerCase().replace(/[^a-z0-9]/g, '') : '';
    if (fromName && fromName.length <= 5) return fromName === 'jpeg' ? 'jpg' : fromName;
    const mime = String(file?.type || '').toLowerCase();
    if (mime === 'image/png') return 'png';
    if (mime === 'image/webp') return 'webp';
    if (mime === 'image/gif') return 'gif';
    return 'jpg';
  }

  function cmsImageLabel(value) {
    if (!value) return 'Nie wybrano pliku';
    try {
      const clean = decodeURIComponent(String(value).split('?')[0]);
      return clean.split('/').filter(Boolean).pop() || 'Aktualne zdjęcie';
    } catch (_) { return 'Aktualne zdjęcie'; }
  }

  function cmsCompactStamp() {
    const d = new Date();
    const pad = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}${pad(d.getMonth()+1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
  }

  function validateCmsImage(file) {
    if (!file) return;
    if (!String(file.type || '').startsWith('image/')) throw new Error('Wybierz plik graficzny (JPG, PNG, WEBP lub GIF).');
    if (file.size > 10 * 1024 * 1024) throw new Error('Zdjęcie jest za duże. Maksymalny rozmiar pliku to 10 MB.');
  }

  function cmsSleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  function cmsWithTimeout(promise, ms, message) {
    let timer;
    return Promise.race([
      promise.finally(() => clearTimeout(timer)),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(message || 'Przekroczono czas oczekiwania.')), ms);
      })
    ]);
  }

  function cmsIsTransientUploadError(error) {
    const msg = String(error?.message || error || '').toLowerCase();
    return msg.includes('failed to fetch') ||
      msg.includes('network') ||
      msg.includes('timeout') ||
      msg.includes('timed out') ||
      msg.includes('load failed') ||
      msg.includes('connection') ||
      msg.includes('502') || msg.includes('503') || msg.includes('504');
  }

  async function uploadCmsImage(file, itemLabel, folder = 'moderators', onAttempt) {
    validateCmsImage(file);
    if (!window.firebaseClient) throw new Error('Brak połączenia z Firebase.');
    // Moderator images are uploaded via the authenticated Worker and GitHub,
    // avoiding the browser's Firebase Storage CORS preflight failure.
    if (folder === 'moderators') {
      if (file.size > 4 * 1024 * 1024) throw new Error('Zdjęcie moderatora może mieć maksymalnie 4 MB.');
      if (!['image/png','image/jpeg','image/webp'].includes(file.type)) throw new Error('Wybierz PNG, JPG lub WebP.');
      const result = await window.firebaseClient.uploadModeratorToGitHub(file);
      if (result?.error) throw new Error(result.error.message || 'Błąd przesyłania zdjęcia.');
      if (!result?.data?.url) throw new Error('Serwer nie zwrócił adresu zdjęcia.');
      return result.data.url;
    }
    // Moderator images are uploaded via the authenticated Worker and GitHub,
    // avoiding the browser's Firebase Storage CORS preflight failure.
    if (folder === 'moderators') {
      if (file.size > 4 * 1024 * 1024) throw new Error('Zdjęcie moderatora może mieć maksymalnie 4 MB.');
      if (!['image/png','image/jpeg','image/webp'].includes(file.type)) throw new Error('Wybierz PNG, JPG lub WebP.');
      const result = await window.firebaseClient.uploadModeratorToGitHub(file);
      if (result?.error) throw new Error(result.error.message || 'Błąd przesyłania zdjęcia.');
      if (!result?.data?.url) throw new Error('Serwer nie zwrócił adresu zdjęcia.');
      return result.data.url;
    }
    const safeFolder = slugify(folder || 'obrazy');
    const safeName = slugify(itemLabel || 'zdjecie').slice(0, 48) || 'zdjecie';
    const unique = `${cmsCompactStamp()}-${Math.random().toString(36).slice(2, 8)}`;
    const path = `${safeFolder}/${safeName}-${unique}.${cmsImageExtension(file)}`;
    const bucket = window.firebaseClient.storage.from('cms-images');
    const maxAttempts = 4;
    let lastError = null;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      if (typeof onAttempt === 'function') onAttempt(attempt, maxAttempts);
      try {
        const response = await cmsWithTimeout(
          bucket.upload(path, file, {
            cacheControl: '3600',
            upsert: true,
            contentType: file.type || undefined
          }),
          30000,
          'Przekroczono 30 sekund oczekiwania na wysłanie grafiki.'
        );
        if (response?.error) throw response.error;
        const publicUrl = bucket.getPublicUrl(path)?.data?.publicUrl;
        if (!publicUrl) throw new Error('Firebase nie zwrócił adresu zapisanej grafiki.');
        return publicUrl;
      } catch (error) {
        lastError = error;
        if (!cmsIsTransientUploadError(error) || attempt === maxAttempts) break;
        await cmsSleep(700 * attempt);
      }
    }

    throw new Error(`Nie udało się wysłać zdjęcia po ${maxAttempts} próbach: ${lastError?.message || lastError || 'nieznany błąd'}`);
  }


  function cmsDownloadExtension(file) {
    const name = String(file?.name || '');
    const raw = name.includes('.') ? name.split('.').pop() : '';
    return String(raw || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 10) || 'bin';
  }

  function cmsPrettyBytes(bytes) {
    const n = Number(bytes || 0);
    if (!Number.isFinite(n) || n <= 0) return '';
    if (n < 1024) return `${Math.round(n)} B`;
    if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
    return `${(n / (1024 * 1024)).toFixed(n >= 10 * 1024 * 1024 ? 0 : 1).replace('.', ',')} MB`;
  }

  function validateCmsDownload(file) {
    if (!file) throw new Error('Wybierz plik z dysku.');
    if (file.size <= 0) throw new Error('Wybrany plik jest pusty.');
    if (file.size > 50 * 1024 * 1024) throw new Error('Plik jest za duży. Maksymalny rozmiar w konfiguratorze to 50 MB.');
  }

  async function uploadCmsDownload(file, itemLabel) {
    validateCmsDownload(file);
    if (!window.firebaseClient) throw new Error('Brak połączenia z Firebase.');
    const safeName = slugify(itemLabel || file.name || 'plik').slice(0, 55) || 'plik';
    const ext = cmsDownloadExtension(file);
    const path = `files/${safeName}-${cmsCompactStamp()}.${ext}`;
    const { error } = await window.firebaseClient.storage.from('cms-downloads').upload(path, file, {
      cacheControl: '3600',
      upsert: false,
      contentType: file.type || 'application/octet-stream'
    });
    if (error) {
      const raw = String(error.message || 'Nieznany błąd');
      if (/bucket|not found/i.test(raw)) throw new Error('Brakuje bucketu cms-downloads w Firebase. Sprawdź konfigurację Storage w Firebase.');
      throw new Error(`Nie udało się wysłać pliku: ${raw}`);
    }
    const publicUrl = window.firebaseClient.storage.from('cms-downloads').getPublicUrl(path).data.publicUrl;
    return {
      href: publicUrl,
      storagePath: path,
      fileName: file.name,
      type: ext.toUpperCase(),
      sizeLabel: cmsPrettyBytes(file.size)
    };
  }

  function isAdmin() { return window.currentUserRole === 'admin' || window.currentUserIsAdmin === true || (window.currentUserRole === 'moderator' && Array.isArray(window.currentUserPermissions) && window.currentUserPermissions.length > 0); }
  function has(permission) { return window.mattHasPermission?.(permission) === true; }
  function any(...permissions) { return permissions.some(has); }

  function formatBackupDate(value) {
    try { return new Intl.DateTimeFormat('pl-PL', { dateStyle:'medium', timeStyle:'short' }).format(new Date(value)); }
    catch (_) { return String(value || ''); }
  }

  function downloadJson(filename, data) {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type:'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function resetCmsKey(key, label = 'tę sekcję') {
    if (!has('github.restore')) { notify('Brak uprawnienia do przywracania wersji z GitHuba.', 'error'); return; }
    if (window.MattCMS?.get(key, null) == null) {
      notify('Ta sekcja już korzysta z treści bazowej z GitHuba.');
      return;
    }
    if (!confirm(`Przywrócić ${label} do wersji zapisanej w plikach na GitHubie? Obecna wersja CMS zostanie zachowana w automatycznym backupie.`)) return;
    try {
      await window.MattCMS.remove(key);
      notify('Przywrócono wersję bazową z GitHuba.');
      await rerender();
    } catch (error) { notify(`Nie udało się przywrócić: ${error.message}`, 'error'); }
  }

  function ensureModal() {
    if (modal) return modal;
    modal = document.createElement('div');
    modal.className = 'cms-modal-backdrop';
    modal.innerHTML = `<div class="cms-modal" role="dialog" aria-modal="true">
      <div class="cms-modal-head"><div><small>PANEL ADMINISTRATORA</small><h2 id="cms-modal-title">EDYCJA</h2></div><button type="button" class="cms-modal-close" aria-label="Zamknij">×</button></div>
      <div class="cms-modal-body" id="cms-modal-body"></div>
    </div>`;
    document.body.appendChild(modal);
    $('.cms-modal-close', modal).addEventListener('click', closeModal);
    modal.addEventListener('click', e => { if (e.target === modal) e.stopPropagation(); });
    return modal;
  }

  function openModal(title, html) {
    ensureModal();
    const kicker = $('.cms-modal-head small', modal);
    if (kicker) kicker.textContent = window.currentUserRole === 'admin' ? 'PANEL ADMINISTRATORA' : 'PANEL MODERATORA';
    $('.cms-modal', modal)?.classList.remove('cms-modal-discord','cms-modal-event');
    $('#cms-modal-title', modal).textContent = title;
    $('#cms-modal-body', modal).innerHTML = html;
    modal.classList.add('active');
  }

  function closeModal() { modal?.classList.remove('active'); }

  function notify(message, type = 'ok') {
    let el = document.getElementById('cms-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'cms-toast';
      document.body.appendChild(el);
    }
    el.className = `cms-toast ${type}`;
    el.textContent = message;
    requestAnimationFrame(() => el.classList.add('show'));
    clearTimeout(el._timer);
    el._timer = setTimeout(() => el.classList.remove('show'), 2800);
  }

  // Refresh the public view without navigating away from an active manager.
  async function rerender(redraw) {
    const keepOpen = typeof redraw === 'function';
    const originalBody = modal && $('#cms-modal-body', modal)?.firstElementChild;
    if (!keepOpen) closeModal();
    try {
      if (typeof window.render === 'function') await window.render();
      else window.MattCMS?.applyRoute?.(currentRoute());
    } catch (error) {
      console.warn('Odświeżanie widoku po zapisie:', error);
    }
    if (keepOpen && isAdmin() && modal && $('#cms-modal-body', modal)?.firstElementChild === originalBody) {
      await redraw();
    }
    refreshToolbar();
  }

  function configForRoute(route) {
    if (route === 'recommended') return { label: 'STREAMERZY', action: openStreamersManager, permission:'streamers.manage' };
    if (['moderator/benefits','moderator/how-to'].includes(route)) return { label: 'KORZYŚCI', action: openBenefitsManager, permission:'moderation.benefits.manage' };
    if (['viewer/commands','vip/commands','moderator/commands'].includes(route)) return { label: 'KOMENDY', action: openCommandsManager, permission:'commands.manage' };
    if (route === 'events' || route.startsWith('events/')) return { label: 'EVENTY', action: openEventsManager, permission:'events.any' };
    if (['viewer/downloads','downloads'].includes(route)) return { label: 'PLIKI DO POBRANIA', action: openDownloadsManager, permission:'downloads.any' };
    if (route === 'contact') return { label: 'TEMATY FORMULARZA', action: openTopicsManager, permission:'contact.topics.manage' };
    if (route === 'discord/channels') return { label: 'KANAŁY I KATEGORIE', action: openDiscordManager, permission:'discord.channels.manage' };
    if (route === 'discord/join') return { label: 'PODGLĄD / KOMUNIKATY', action: openDiscordJoinManager, permission:'discord.join.any' };
    if (route.startsWith('rules/') && route !== 'rules/game-picks') return { label: 'ZASADY REGULAMINU', action: openRulesManager, permission:'rules.manage' };
    return null;
  }

  function canConfig(config) {
    if (!config) return false;
    if (config.permission === 'downloads.any') return any(
      'downloads.create','downloads.edit','downloads.delete','downloads.reorder',
      'downloads.publish','downloads.notes.manage','downloads.bulk.manage'
    );
    if (config.permission === 'events.any') return any(
      'events.create','events.edit','events.delete','events.publish','events.duplicate',
      'events.notes.manage','events.history.view','events.history.restore','events.bulk.manage',
      'events.autoarchive.manage','events.schedule.manage','events.images.manage'
    );
    if (config.permission === 'discord.join.any') return any('discord.join.manage','discord.join.messages.manage','discord.join.members.manage','discord.join.members.bulk');
    return has(config.permission);
  }

  function normalizeLayoutDraft(value) {
    const data = clone(value || {});
    return {
      version: 2,
      offsets: data.offsets && typeof data.offsets === 'object' ? data.offsets : {},
      sizes: data.sizes && typeof data.sizes === 'object' ? data.sizes : {},
      orders: data.orders && typeof data.orders === 'object' ? data.orders : {}
    };
  }

  function layoutCandidates() {
    return window.MattCMS?.layoutElements?.(currentRoute()) || [];
  }

  function layoutCandidateById(id) {
    return layoutCandidates().find(el => el.dataset.cmsLayoutId === id) || null;
  }

  function layoutSectionForElement(el) {
    if (!el) return null;
    const primary = 'section,.site-header,.site-footer,[class*="-section"],[class*="-hero"],[class*="-panel"]';
    let node = el.parentElement;
    while (node && node !== document.body) {
      if (node.matches?.(primary) && node.dataset?.cmsLayoutId) return node;
      node = node.parentElement;
    }
    const fallback = 'article,aside,[class*="-card"],[class*="-grid"],[class*="-wrap"],[class*="-content"]';
    node = el.parentElement;
    while (node && node !== document.body) {
      if (node.matches?.(fallback) && node.dataset?.cmsLayoutId) return node;
      node = node.parentElement;
    }
    return null;
  }

  function selectLayoutWholeSection() {
    const selected = layoutCandidateById(layoutSelectedId);
    const section = layoutSectionForElement(selected);
    if (!section) {
      notify('Dla tego elementu nie znaleziono większej sekcji do zaznaczenia.', 'error');
      return;
    }
    layoutSelectedId = section.dataset.cmsLayoutId;
    updateLayoutDesignerSelection();
    section.scrollIntoView?.({ block:'nearest', inline:'nearest', behavior:'smooth' });
  }

  function layoutDraftForElement(el) {
    return el?.dataset?.cmsLayoutZone === 'global' ? layoutGlobalDraft : layoutDraft;
  }

  function layoutGroupElements(parentKey) {
    return layoutCandidates().filter(el => el.dataset.cmsLayoutParent === parentKey);
  }

  function layoutCurrentOrder(parentKey) {
    const group = layoutGroupElements(parentKey);
    const draft = layoutDraftForElement(group[0]);
    const saved = Array.isArray(draft?.orders?.[parentKey]) ? draft.orders[parentKey] : [];
    const ids = group.map(el => el.dataset.cmsLayoutId);
    return [...saved.filter(id => ids.includes(id)), ...ids.filter(id => !saved.includes(id))];
  }

  function applyDraftDataToElements(draft, elements) {
    const byId = new Map(elements.map(el => [el.dataset.cmsLayoutId, el]));
    Object.entries(draft?.offsets || {}).forEach(([id,pos]) => {
      const el = byId.get(id); if (!el) return;
      const x = Number(pos?.x || 0), y = Number(pos?.y || 0);
      if (x || y) { el.style.translate = `${x}px ${y}px`; el.classList.add('cms-layout-applied'); }
    });
    Object.entries(draft?.sizes || {}).forEach(([id,size]) => {
      const el = byId.get(id); if (!el) return;
      const w = Number(size?.width || 0), h = Number(size?.height || 0);
      if (w > 0) el.style.width = `${w}px`;
      if (h > 0) el.style.height = `${h}px`;
      if (w > 0 || h > 0) el.classList.add('cms-layout-sized');
    });
    Object.entries(draft?.orders || {}).forEach(([parentKey, ids]) => {
      if (!Array.isArray(ids)) return;
      const group = elements.filter(el => el.dataset.cmsLayoutParent === parentKey);
      const parent = group[0]?.parentElement;
      if (!parent || !/(grid|flex)/.test(getComputedStyle(parent).display)) return;
      const rank = new Map(ids.map((id,i)=>[id,i]));
      group.forEach((el,i)=>el.style.order=String(rank.has(el.dataset.cmsLayoutId)?rank.get(el.dataset.cmsLayoutId):ids.length+i));
    });
  }

  function applyLayoutDraftToDom() {
    const elements = layoutCandidates();
    elements.forEach(el => {
      el.style.removeProperty('translate');
      el.style.removeProperty('order');
      el.style.removeProperty('width');
      el.style.removeProperty('height');
      el.classList.remove('cms-layout-applied','cms-layout-sized');
    });
    applyDraftDataToElements(layoutGlobalDraft, elements.filter(el => el.dataset.cmsLayoutZone === 'global'));
    applyDraftDataToElements(layoutDraft, elements.filter(el => el.dataset.cmsLayoutZone !== 'global'));
  }

  function updateLayoutDesignerSelection() {
    const panel = document.getElementById('cms-layout-designer');
    if (!panel) return;
    const selected = layoutCandidateById(layoutSelectedId);
    const draft = layoutDraftForElement(selected);
    const label = $('[data-layout-selected]', panel);
    const pos = $('[data-layout-position]', panel);
    const zone = $('[data-layout-zone]', panel);
    if (label) label.textContent = selected ? (selected.dataset.cmsLayoutLabel || 'Wybrany element') : 'Kliknij dowolny element na stronie';
    const offset = selected ? (draft?.offsets?.[selected.dataset.cmsLayoutId] || {x:0,y:0}) : {x:0,y:0};
    const size = selected ? (draft?.sizes?.[selected.dataset.cmsLayoutId] || {}) : {};
    const rect = selected?.getBoundingClientRect?.();
    if (pos) pos.textContent = selected ? `X ${Number(offset.x||0)} px · Y ${Number(offset.y||0)} px · ${Math.round(Number(size.width || rect?.width || 0))}×${Math.round(Number(size.height || rect?.height || 0))} px` : 'Brak zaznaczenia';
    if (zone) zone.textContent = selected ? (selected.dataset.cmsLayoutZone === 'global' ? 'GLOBALNY · NAGŁÓWEK / STOPKA' : `PODSTRONA · ${currentRoute().toUpperCase()}`) : '—';
    panel.querySelectorAll('[data-layout-nudge],[data-layout-size],[data-layout-order],[data-layout-reset-element]').forEach(btn => btn.disabled = !selected);
    const sectionBtn = $('[data-layout-select-section]', panel);
    const section = layoutSectionForElement(selected);
    if (sectionBtn) {
      sectionBtn.disabled = !section;
      sectionBtn.textContent = section ? `ZAZNACZ CAŁĄ SEKCJĘ · ${String(section.dataset.cmsLayoutLabel || 'SEKCJA').slice(0,42)}` : 'ZAZNACZ CAŁĄ SEKCJĘ';
    }
    layoutCandidates().forEach(el => el.classList.toggle('cms-layout-selected', !!selected && el === selected));
  }

  function updateLayoutOrder(parentKey, ids) {
    const group = layoutGroupElements(parentKey);
    const draft = layoutDraftForElement(group[0]);
    if (!draft.orders) draft.orders = {};
    draft.orders[parentKey] = [...ids];
    applyLayoutDraftToDom();
  }

  function moveLayoutSelectedOrder(delta) {
    const el = layoutCandidateById(layoutSelectedId);
    if (!el) return;
    const parentKey = el.dataset.cmsLayoutParent;
    const group = layoutGroupElements(parentKey);
    if (group.length < 2 || !/(grid|flex)/.test(getComputedStyle(el.parentElement).display)) {
      notify('Tego elementu nie można przestawić kolejnością. Użyj strzałek położenia.', 'error');
      return;
    }
    const order = layoutCurrentOrder(parentKey);
    const index = order.indexOf(layoutSelectedId);
    const target = Math.max(0, Math.min(order.length - 1, index + delta));
    if (index < 0 || target === index) return;
    order.splice(index, 1); order.splice(target, 0, layoutSelectedId);
    updateLayoutOrder(parentKey, order);
  }

  function nudgeLayoutSelected(dx, dy) {
    const el = layoutCandidateById(layoutSelectedId); if (!el) return;
    const draft = layoutDraftForElement(el);
    if (!draft.offsets) draft.offsets = {};
    const old = draft.offsets[layoutSelectedId] || {x:0,y:0};
    draft.offsets[layoutSelectedId] = {
      x: Math.max(-1200, Math.min(1200, Number(old.x || 0) + dx)),
      y: Math.max(-1200, Math.min(1200, Number(old.y || 0) + dy))
    };
    applyLayoutDraftToDom(); updateLayoutDesignerSelection();
  }

  function resizeLayoutSelected(dw, dh) {
    const el = layoutCandidateById(layoutSelectedId); if (!el) return;
    const draft = layoutDraftForElement(el);
    if (!draft.sizes) draft.sizes = {};
    const old = draft.sizes[layoutSelectedId] || {};
    const rect = el.getBoundingClientRect();
    const currentW = Number(old.width || rect.width || 100);
    const currentH = Number(old.height || rect.height || 40);
    draft.sizes[layoutSelectedId] = {
      width: Math.max(24, Math.min(1800, currentW + dw)),
      height: Math.max(16, Math.min(1200, currentH + dh))
    };
    applyLayoutDraftToDom(); updateLayoutDesignerSelection();
  }

  function resetLayoutSelected() {
    const el = layoutCandidateById(layoutSelectedId); if (!el) return;
    const draft = layoutDraftForElement(el);
    delete draft.offsets?.[layoutSelectedId];
    delete draft.sizes?.[layoutSelectedId];
    Object.keys(draft.orders || {}).forEach(key => {
      draft.orders[key] = (draft.orders[key] || []).filter(id => id !== layoutSelectedId);
      if (!draft.orders[key].length) delete draft.orders[key];
    });
    applyLayoutDraftToDom(); updateLayoutDesignerSelection();
  }

  function resetLayoutDraftZone(zone) {
    if (zone === 'global') layoutGlobalDraft = normalizeLayoutDraft({});
    else layoutDraft = normalizeLayoutDraft({});
    applyLayoutDraftToDom(); updateLayoutDesignerSelection();
    notify(zone === 'global' ? 'Nagłówek i stopka wróciły do układu bazowego w projekcie. Kliknij ZAPISZ UKŁAD.' : 'Podstrona wróciła do układu bazowego w projekcie. Kliknij ZAPISZ UKŁAD.');
  }

  function cleanupLayoutDesigner() {
    layoutController?.abort(); layoutController = null;
    layoutEditing = false; layoutDraggedId = null; layoutFreeDrag = null;
    document.body.classList.remove('cms-layout-mode');
    document.getElementById('cms-layout-designer')?.remove();
    layoutCandidates().forEach(el => {
      el.removeAttribute('draggable');
      el.classList.remove('cms-layout-editable','cms-layout-selected','cms-layout-dragging','cms-layout-free-drag');
    });
    refreshToolbar();
  }

  async function cancelLayoutDesigner() {
    cleanupLayoutDesigner();
    if (typeof window.render === 'function') await window.render();
  }

  async function saveLayoutDesigner() {
    if (!has('page.layout.manage')) return;
    try {
      await window.MattCMS.createBackup(`AUTO: przed zmianą pełnego układu — ${currentRoute()}`);
      await window.MattCMS.save(`page_layout:${currentRoute()}`, layoutDraft, { backup:false });
      await window.MattCMS.save('page_layout:__global', layoutGlobalDraft, { backup:false });
      cleanupLayoutDesigner();
      notify('Pełny układ strony został zapisany.');
      if (typeof window.render === 'function') await window.render();
    } catch (error) { notify(`Nie udało się zapisać układu: ${error.message}`, 'error'); }
  }

  function startLayoutDesigner() {
    if (!has('page.layout.manage') || layoutEditing) return;
    layoutEditing = true; layoutSelectedId = null;
    layoutDraft = normalizeLayoutDraft(window.MattCMS?.get(`page_layout:${currentRoute()}`, {}) || {});
    layoutGlobalDraft = normalizeLayoutDraft(window.MattCMS?.get('page_layout:__global', {}) || {});
    layoutController = new AbortController();
    const signal = layoutController.signal;
    document.body.classList.add('cms-layout-mode');

    const panel = document.createElement('aside');
    panel.id = 'cms-layout-designer';
    panel.innerHTML = `
      <div class="cms-layout-panel-head"><div><small>PEŁNY TRYB GRAFICZNY</small><strong>PROJEKTOWANIE CAŁEJ STRONY</strong></div><button type="button" data-layout-close>×</button></div>
      <p class="cms-layout-help">Kliknięcie wybiera teraz pojedynczy element — np. samo logo, napis, obraz, przycisk lub tekst. Przeciągając przesuwasz tylko ten element. Jeśli chcesz przesunąć cały większy blok, najpierw wybierz jeden z jego elementów i użyj przycisku „ZAZNACZ CAŁĄ SEKCJĘ”. Kolejność w siatce lub menu zmieniaj przyciskami WCZEŚNIEJ / PÓŹNIEJ.</p>
      <div class="cms-layout-selected-box"><small>WYBRANY ELEMENT</small><strong data-layout-selected>Kliknij pojedynczy element na stronie</strong><span data-layout-zone>—</span><span data-layout-position>Brak zaznaczenia</span></div>
      <button type="button" class="cms-layout-select-section" data-layout-select-section disabled>ZAZNACZ CAŁĄ SEKCJĘ</button>
      <div class="cms-layout-control-title">POŁOŻENIE · 8 PX</div>
      <div class="cms-layout-nudge-grid">
        <button type="button" data-layout-nudge="0,-8">↑</button><button type="button" data-layout-nudge="-8,0">←</button><button type="button" data-layout-nudge="8,0">→</button><button type="button" data-layout-nudge="0,8">↓</button>
      </div>
      <div class="cms-layout-control-title">ROZMIAR · 16 PX</div>
      <div class="cms-layout-size-actions"><button type="button" data-layout-size="-16,0">− SZER.</button><button type="button" data-layout-size="16,0">+ SZER.</button><button type="button" data-layout-size="0,-16">− WYS.</button><button type="button" data-layout-size="0,16">+ WYS.</button></div>
      <div class="cms-layout-control-title">KOLEJNOŚĆ W SIATCE / MENU</div>
      <div class="cms-layout-order-actions"><button type="button" data-layout-order="-1">← WCZEŚNIEJ</button><button type="button" data-layout-order="1">PÓŹNIEJ →</button></div>
      <button type="button" class="cms-layout-reset-element" data-layout-reset-element>RESETUJ WYBRANY ELEMENT</button>
      <div class="cms-layout-reset-zones"><button type="button" data-layout-reset-page>RESETUJ PODSTRONĘ</button><button type="button" data-layout-reset-global>RESETUJ NAGŁÓWEK / STOPKĘ</button></div>
      <div class="cms-layout-panel-actions"><button type="button" data-layout-cancel>ANULUJ</button><button type="button" class="cms-primary" data-layout-save>ZAPISZ UKŁAD</button></div>`;
    document.body.appendChild(panel);

    const candidates = layoutCandidates();
    candidates.forEach(el => {
      el.classList.add('cms-layout-editable','cms-layout-free-drag');
      el.setAttribute('draggable','false');
      el.addEventListener('pointerdown', e => {
        if (e.button !== 0 || e.target.closest('#cms-layout-designer,#cms-admin-toolbar')) return;
        // Kluczowe: reaguje wyłącznie najgłębszy element pod kursorem.
        // Rodzic (np. cały nagłówek/sekcja) nie może przejąć przeciągania dziecka.
        const nearest = e.target.closest('[data-cms-layout-id]');
        if (nearest !== el) return;
        const draft = layoutDraftForElement(el);
        const old = draft?.offsets?.[el.dataset.cmsLayoutId] || {x:0,y:0};
        layoutSelectedId = el.dataset.cmsLayoutId;
        layoutFreeDrag = { id:el.dataset.cmsLayoutId, pointerId:e.pointerId, startX:e.clientX, startY:e.clientY, baseX:Number(old.x||0), baseY:Number(old.y||0) };
        try { el.setPointerCapture(e.pointerId); } catch (_) {}
        el.classList.add('cms-layout-dragging');
        updateLayoutDesignerSelection();
        e.preventDefault();
        e.stopPropagation();
      }, {signal});
      el.addEventListener('pointermove', e => {
        if (!layoutFreeDrag || layoutFreeDrag.id !== el.dataset.cmsLayoutId || layoutFreeDrag.pointerId !== e.pointerId) return;
        const draft = layoutDraftForElement(el);
        if (!draft.offsets) draft.offsets = {};
        draft.offsets[el.dataset.cmsLayoutId] = {
          x: Math.max(-1200, Math.min(1200, layoutFreeDrag.baseX + (e.clientX - layoutFreeDrag.startX))),
          y: Math.max(-1200, Math.min(1200, layoutFreeDrag.baseY + (e.clientY - layoutFreeDrag.startY)))
        };
        applyLayoutDraftToDom();
        updateLayoutDesignerSelection();
        e.preventDefault();
      }, {signal});
      const finishFreeDrag = e => {
        if (!layoutFreeDrag || layoutFreeDrag.id !== el.dataset.cmsLayoutId) return;
        try { el.releasePointerCapture(layoutFreeDrag.pointerId); } catch (_) {}
        layoutFreeDrag = null;
        el.classList.remove('cms-layout-dragging');
      };
      el.addEventListener('pointerup', finishFreeDrag, {signal});
      el.addEventListener('pointercancel', finishFreeDrag, {signal});
    });

    document.addEventListener('click', e => {
      if (e.target.closest('#cms-layout-designer,#cms-admin-toolbar')) return;
      const el = e.target.closest('[data-cms-layout-id]');
      if (!el) return;
      e.preventDefault(); e.stopPropagation();
      layoutSelectedId = el.dataset.cmsLayoutId;
      updateLayoutDesignerSelection();
    }, { capture:true, signal });

    panel.querySelector('[data-layout-close]').addEventListener('click', cancelLayoutDesigner, {signal});
    panel.querySelector('[data-layout-cancel]').addEventListener('click', cancelLayoutDesigner, {signal});
    panel.querySelector('[data-layout-save]').addEventListener('click', saveLayoutDesigner, {signal});
    panel.querySelector('[data-layout-reset-page]').addEventListener('click', ()=>resetLayoutDraftZone('page'), {signal});
    panel.querySelector('[data-layout-reset-global]').addEventListener('click', ()=>resetLayoutDraftZone('global'), {signal});
    panel.querySelector('[data-layout-select-section]').addEventListener('click', selectLayoutWholeSection, {signal});
    panel.querySelector('[data-layout-reset-element]').addEventListener('click', resetLayoutSelected, {signal});
    panel.querySelectorAll('[data-layout-nudge]').forEach(btn=>btn.addEventListener('click',()=>{const [dx,dy]=btn.dataset.layoutNudge.split(',').map(Number);nudgeLayoutSelected(dx,dy);},{signal}));
    panel.querySelectorAll('[data-layout-size]').forEach(btn=>btn.addEventListener('click',()=>{const [dw,dh]=btn.dataset.layoutSize.split(',').map(Number);resizeLayoutSelected(dw,dh);},{signal}));
    panel.querySelectorAll('[data-layout-order]').forEach(btn=>btn.addEventListener('click',()=>moveLayoutSelectedOrder(Number(btn.dataset.layoutOrder)),{signal}));

    applyLayoutDraftToDom(); updateLayoutDesignerSelection(); refreshToolbar();
    const globalCount=candidates.filter(el=>el.dataset.cmsLayoutZone==='global').length;
    notify(`Pełny projektant: ${candidates.length} elementów (${globalCount} globalnych + ${candidates.length-globalCount} na podstronie).`);
  }

  function closeMobilePreview() {
    const overlay = document.getElementById('cms-mobile-preview-overlay');
    if (!overlay) return;
    overlay.remove();
    document.documentElement.classList.remove('cms-mobile-preview-open');
  }

  function mobilePreviewUrl() {
    const url = new URL(window.location.href);
    url.searchParams.set('mattMobilePreview', '1');
    url.hash = "";
    return url.toString();
  }

  function openMobilePreview() {
    const existing = document.getElementById('cms-mobile-preview-overlay');
    if (existing) { closeMobilePreview(); return; }

    const overlay = document.createElement('div');
    overlay.id = 'cms-mobile-preview-overlay';
    overlay.innerHTML = `
      <div class="cms-mobile-preview-shell" role="dialog" aria-modal="true" aria-label="Podgląd mobilny strony">
        <div class="cms-mobile-preview-topbar">
          <div>
            <small>PODGLĄD RESPONSYWNY</small>
            <strong id="cms-preview-title">WERSJA MOBILNA</strong>
            <span id="cms-preview-info">390 px • możesz normalnie klikać i przechodzić po całej stronie</span>
            <div class="cms-preview-controls">
              <button type="button" data-preview-mode="mobile">📱 MOBILE</button>
              <button type="button" data-preview-mode="desktop">🖥 DESKTOP</button>
              <label>Szerokość <input id="cms-preview-width" type="number" value="390" min="320" max="1920"> px</label>
            </div>
          </div>
          <button type="button" class="cms-mobile-preview-close" aria-label="Zamknij podgląd mobilny" title="Zamknij">×</button>
        </div>
        <div class="cms-mobile-preview-device" aria-label="Symulowany ekran telefonu">
          <div class="cms-mobile-preview-speaker" aria-hidden="true"></div>
          <iframe title="Mobilny podgląd strony" src="${mobilePreviewUrl()}" loading="eager"></iframe>
          <div class="cms-mobile-preview-home" aria-hidden="true"></div>
        </div>
      </div>`;

    document.body.appendChild(overlay);
    document.documentElement.classList.add('cms-mobile-preview-open');

    overlay.addEventListener('click', e => {
      if (e.target === overlay || e.target.closest('.cms-mobile-preview-close')) closeMobilePreview();
    });
    const onKey = e => {
      if (e.key !== 'Escape') return;
      closeMobilePreview();
      document.removeEventListener('keydown', onKey);
    };
    document.addEventListener('keydown', onKey);
    const frame = overlay.querySelector('iframe');
    const widthInput = overlay.querySelector('#cms-preview-width');
    const applyPreview = mode => {
      const device = overlay.querySelector('.cms-mobile-preview-device');
      const title = overlay.querySelector('#cms-preview-title');
      const info = overlay.querySelector('#cms-preview-info');
      const width = Number(widthInput?.value || (mode === 'desktop' ? 1280 : 390));
      device.style.width = `${Math.min(Math.max(width, 320), 1920)}px`;
      device.classList.toggle('cms-preview-desktop', mode === 'desktop');
      title.textContent = mode === 'desktop' ? 'WERSJA KOMPUTEROWA' : 'WERSJA MOBILNA';
      info.textContent = `${width}px • ustawienia podglądu nie zmieniają wersji publicznej`;
    };
    overlay.querySelectorAll('[data-preview-mode]').forEach(btn => btn.addEventListener('click', () => applyPreview(btn.dataset.previewMode)));
    widthInput?.addEventListener('change', () => applyPreview(overlay.querySelector('[data-preview-mode].active')?.dataset.previewMode || 'mobile'));
    overlay.querySelector('[data-preview-mode="mobile"]')?.classList.add('active');
    frame?.focus();
  }

  function ensureToolbar() {
    if (toolbar) return toolbar;
    toolbar = document.createElement('div');
    toolbar.id = 'cms-admin-toolbar';
    toolbar.innerHTML = `
      <button type="button" class="cms-toolbar-drag-handle" aria-label="Przeciągnij pasek" title="Przeciągnij pasek. Dosuń do lewej lub prawej krawędzi, aby go przypiąć. Dwuklik przywraca położenie domyślne.">⠿</button>
      <button type="button" class="cms-toolbar-toggle" data-cms-action="toggle-toolbar" aria-label="Ukryj pasek administratora" title="Ukryj pasek administratora">−</button>
      <button type="button" class="cms-toolbar-preferences" data-cms-action="pins" aria-label="Dostosuj panel" title="Dostosuj panel">⚙</button>
      <button type="button" class="cms-toolbar-mobile-preview" data-cms-action="mobile-preview" aria-label="Podgląd mobilny strony" title="Podgląd mobilny strony"><span class="cms-toolbar-phone-icon" aria-hidden="true"></span></button>
      <button type="button" class="cms-toolbar-orientation" data-cms-action="toolbar-orientation" aria-label="Zmień pasek na pionowy" title="Zmień pasek na pionowy">↕</button>
      <div class="cms-toolbar-title"><span>ADMIN</span><strong>EDYCJA STRONY</strong></div>
      <button type="button" data-cms-action="layout">✣ UKŁAD</button>
      <button type="button" data-cms-action="studio">▣ MATT STUDIO</button>
      <button type="button" data-cms-action="content" hidden>✎ TREŚĆ</button>
      <button type="button" data-cms-action="config" hidden>⚙ KONFIGURATOR</button>
      <button type="button" data-cms-action="images" hidden>▧ GRAFIKI</button>
      <button type="button" data-cms-action="site">⚙ USTAWIENIA STRONY</button>
      <button type="button" data-cms-action="lobby" hidden>🎮 MATT LOBBY</button>
      <button type="button" data-cms-action="backups" hidden>⛁ BACKUPY</button>
      ${MATT_CENTER_SHORTCUTS.map(([id,label,,icon])=>`<button type="button" class="matt-center-shortcut" data-cms-action="center-${id}" title="Otwórz ${label} w Centrum Moderacji"><span class="matt-shortcut-icon" aria-hidden="true">${icon}</span><span class="matt-shortcut-label">${label.toUpperCase()}</span></button>`).join('')}
      <button type="button" class="cms-save" data-cms-action="save" hidden>✓ ZAPISZ</button>
      <button type="button" class="cms-cancel" data-cms-action="cancel" hidden>× ANULUJ</button>`;
    document.body.appendChild(toolbar);
    bindToolbarDrag();
    applyToolbarState();
    mattApplyPins();
    toolbar.addEventListener('click', e => {
      const action = e.target.closest('[data-cms-action]')?.dataset.cmsAction;
      if (action === 'toggle-toolbar') { setToolbarCollapsed(!isToolbarCollapsed()); syncToolbarMenu(); return; }
      if (action === 'toolbar-orientation') {
        setToolbarOrientation(getToolbarOrientation() === 'vertical' ? 'horizontal' : 'vertical');
        return;
      }
      if (action === 'mobile-preview') { openMobilePreview(); return; }
      if (action === 'pins') { mattToolbarPreferences(); return; }
      if (action?.startsWith('center-')) {
        const tab=action.slice(7);
        if(mattCanShortcut(action))window.MattSuite?.openCenter?.(tab);
        return;
      }
      if (action === 'studio') { mattStudioHome(); return; }
      if (action === 'layout' && has('page.layout.manage')) startLayoutDesigner();
      if (action === 'content' && isAdmin()) mattStudioHome();
      if (action === 'save') saveInlineEdit();
      if (action === 'cancel') cancelInlineEdit();
      if (action === 'config') { const c=configForRoute(currentRoute()); if (canConfig(c)) c?.action(); }
      if (action === 'images' && has('page.images.manage') && currentRoute() !== 'viewer/rewards') openPageImagesManager();
      if (action === 'site' && any('site.navigation.manage','site.links.manage')) openSiteSettingsManager();
      if (action === 'lobby' && (window.currentUserRole === 'admin' || has('lobby.conflicts.view'))) { openModal('MATT LOBBY — KONFLIKTY', '<div id="matt-lobby-panel">Sprawdzanie uprawnień...</div>'); window.MattLobbyPanel?.mount(); }
      if (action === 'backups' && any('backups.view','github.restore')) openBackupsManager();
    });
    return toolbar;
  }

  const toolbarVisibilityKey = 'matt_cms_toolbar_hidden_v1';
  let toolbarHidden = false;
  try { toolbarHidden = localStorage.getItem(toolbarVisibilityKey) === '1'; } catch (_) {}
  function syncToolbarMenu() {
    const menu = document.getElementById('userMenu');
    if (!menu) return;
    let button = document.getElementById('mattToggleManagementPanel');
    if (!button) {
      button = document.createElement('button');
      button.id = 'mattToggleManagementPanel';
      button.type = 'button';
      menu.insertBefore(button, document.getElementById('logoutBtn'));
      button.onclick = () => {
        if (!isAdmin()) return;
        toolbarHidden = !(toolbarHidden || !toolbar || isToolbarCollapsed());
        try { localStorage.setItem(toolbarVisibilityKey, toolbarHidden ? '1' : '0'); } catch (_) {}
        if (!toolbarHidden) {
          refreshToolbar();
          setToolbarCollapsed(false);
          resetToolbarPosition();
        } else refreshToolbar();
        menu.classList.remove('show');
      };
    }
    button.hidden = !isAdmin();
    button.style.display = isAdmin() ? '' : 'none';
    button.textContent = toolbarHidden || !toolbar || isToolbarCollapsed() ? 'Pokaż panel zarządzania' : 'Ukryj panel zarządzania';
  }
  function refreshToolbar() {
    syncToolbarMenu();
    if (!isAdmin()) {
      toolbar?.remove(); toolbar = null;
      return;
    }
    if (toolbarHidden && !inlineEditing && !layoutEditing) {
      if (toolbar) toolbar.style.setProperty('display','none','important');
      return;
    }
    ensureToolbar();
    toolbar.style.removeProperty('display');
    const roleBadge = $('.cms-toolbar-title span', toolbar);
    const roleTitle = $('.cms-toolbar-title strong', toolbar);
    if (roleBadge) roleBadge.textContent = window.currentUserRole === 'admin' ? (window.currentUserIsOwner?'👑 WŁAŚCICIEL':'ADMIN') : 'MOD';
    if (roleTitle) roleTitle.textContent = window.currentUserRole === 'admin' ? 'EDYCJA STRONY' : 'NARZĘDZIA MODERATORA';
    const config = configForRoute(currentRoute());
    const configBtn = $('[data-cms-action="config"]', toolbar);
    configBtn.hidden = !config || !canConfig(config) || inlineEditing || layoutEditing;
    if (config) configBtn.textContent = `⚙ ${config.label}`;
    configBtn.hidden=true;
    const baseCalloutCount = window.MattCMS?.calloutInfo?.(currentRoute())?.length || 0;
    const customCalloutCount = window.MattCMS?.customPageCallouts?.(currentRoute())?.length || 0;
    const calloutCount = baseCalloutCount + customCalloutCount;
    const contentBtn = $('[data-cms-action="content"]', toolbar);
    if (contentBtn) {
      const canModerationPeople = currentRoute() === 'moderator/team' && has('moderation.people.manage');
      contentBtn.hidden = inlineEditing || layoutEditing || !(any('page.text.edit','page.callouts.manage') || canModerationPeople);
      contentBtn.textContent = `✎ TREŚĆ${has('page.callouts.manage') && calloutCount ? ` (${calloutCount})` : ''}`;
      contentBtn.hidden=true;
    }
    const layoutBtn = $('[data-cms-action="layout"]', toolbar);
    if (layoutBtn) layoutBtn.hidden = inlineEditing || layoutEditing || !has('page.layout.manage');
    const imagesBtn = $('[data-cms-action="images"]', toolbar);
    if (imagesBtn) {
      const canGraphics = currentRoute() !== 'viewer/rewards' && (has('page.images.manage') || (currentRoute() === 'home' && has('home.hero.manage')));
      imagesBtn.hidden = true;
    }
    $('[data-cms-action="site"]', toolbar).hidden = inlineEditing || layoutEditing || !any('site.navigation.manage','site.links.manage');
    $('[data-cms-action="lobby"]', toolbar).hidden = inlineEditing || layoutEditing || !(window.currentUserRole === 'admin' || has('lobby.conflicts.view'));
    $('[data-cms-action="backups"]', toolbar).hidden = true;
    $('[data-cms-action="save"]', toolbar).hidden = !inlineEditing;
    $('[data-cms-action="cancel"]', toolbar).hidden = !inlineEditing;
    const studio=$('[data-cms-action="studio"]',toolbar);
    if(studio)studio.hidden=inlineEditing||layoutEditing||!(any('page.text.edit','page.callouts.manage','page.images.manage','home.hero.manage','contact.topics.manage','moderation.people.manage')||canConfig(config));
    const pinButton=$('[data-cms-action="pins"]',toolbar);
    if(pinButton)pinButton.hidden=inlineEditing||layoutEditing;
    for(const [id] of MATT_CENTER_SHORTCUTS){
      const btn=toolbar.querySelector(`[data-cms-action="center-${id}"]`);
      if(btn)btn.hidden=inlineEditing||layoutEditing||!mattCanShortcut('center-'+id);
    }
    mattApplyPins();
    applyToolbarState();
    syncToolbarMenu();
  }

  // MATT STUDIO: wspólny punkt edycji treści i komunikatów.
  // Zachowuje istniejące klucze CMS, uprawnienia i mechanizm zapisu do Firebase.
  function openContentManager() {
    if (!isAdmin()) return;
    const route = currentRoute();
    const canTexts = has('page.text.edit');
    const canCallouts = has('page.callouts.manage');
    const canModerators = route === 'moderator/team' && has('moderation.people.manage');
    if (!(canTexts || canCallouts || canModerators)) return;
    const esc = value => window.MattCMS.escape(String(value ?? ''));
    const elements = canTexts ? (window.MattCMS?.decorateEditable(route) || []) : [];
    const key = `page:${route}`;
    const textData = Object.assign({}, window.MattCMS?.get(key, {}) || {});
    let search = '';
    let active = -1;
    let dirty = false;
    const plain = html => { const d=document.createElement('div'); d.innerHTML=window.MattCMS.sanitizeHtml(String(html||'')); return (d.textContent||'').trim(); };
    const getHtml = (el) => Object.prototype.hasOwnProperty.call(textData, el.dataset.cmsTextId) ? textData[el.dataset.cmsTextId] : el.innerHTML;
    const original = el => window.MattCMS.sanitizeHtml(window.MattCMS.baseHtml(el));
    const current = el => window.MattCMS.sanitizeHtml(getHtml(el));
    const saveText = async (el, value) => {
      const id = el.dataset.cmsTextId;
      const html = window.MattCMS.sanitizeHtml(value);
      if (html === original(el)) delete textData[id]; else textData[id] = html;
      try {
        if (Object.keys(textData).length) await window.MattCMS.save(key, textData);
        else if (window.MattCMS.get(key, null) != null) await window.MattCMS.remove(key);
        el.innerHTML = html;
        dirty = false;
        notify('Tekst zapisany w Firebase.');
        draw();
      } catch (error) { notify(`Błąd zapisu: ${error.message}`, 'error'); }
    };
    const guard = () => !dirty || confirm('Masz niezapisane zmiany. Odrzucić je?');
    const draw = () => {
      active = -1; dirty = false;
      const callouts = canCallouts ? (window.MattCMS?.calloutInfo?.(route)?.length || 0) + (window.MattCMS?.customPageCallouts?.(route)?.length || 0) : 0;
      openModal('MATT STUDIO — EDYCJA TREŚCI', `<div class="matt-studio">
        <div class="matt-studio-top"><div><small>EDYTOR PODSTRONY</small><strong>${esc(route.toUpperCase())}</strong><p>Wybierz element z listy, zmień treść i zapisz. Nie musisz edytować tekstów bezpośrednio na stronie.</p></div><span>${elements.length} pól tekstowych</span></div>
        <div class="matt-studio-tabs">${canTexts?'<button class="is-active" data-studio-tab="texts">✎ TEKSTY</button><button data-studio-tab="blocks">▦ KREATOR SEKCJI 3</button>':''}${canCallouts?`<button data-studio-tab="callouts">▰ KOMUNIKATY (${callouts})</button>`:''}${route==='viewer/rewards'?'<button data-studio-tab="rewards">🎁 NAGRODY</button>':''}${canModerators?'<button data-studio-tab="moderators">👥 MODERACJA</button>':''}</div>
        ${canTexts?`<div class="matt-studio-search"><input type="search" placeholder="Szukaj nagłówka, opisu lub fragmentu tekstu…" data-studio-search value="${esc(search)}"><span>Wybierz EDYTUJ przy wybranym elemencie</span></div><div class="matt-studio-list" data-studio-list></div>`:'<p>Wybierz zakładkę, aby edytować treść.</p>'}
      </div>`);
      const body=$('#cms-modal-body',modal);
      const renderList = () => {
        const list=$('[data-studio-list]',body); if(!list) return;
        const matches=elements.map((el,i)=>({el,i,label:plain(getHtml(el))||'(pusty tekst)'})).filter(x=>!search || x.label.toLocaleLowerCase('pl').includes(search.toLocaleLowerCase('pl')));
        list.innerHTML=matches.length?matches.map(({el,i,label})=>`<article class="matt-studio-item"><span class="matt-studio-index">${String(i+1).padStart(2,'0')}</span><div><small>${esc(el.tagName)} · ${Object.prototype.hasOwnProperty.call(textData,el.dataset.cmsTextId)?'ZMIENIONY':'Z GITHUBA'}</small><strong>${esc(label.slice(0,190))}${label.length>190?'…':''}</strong></div><button type="button" data-studio-edit="${i}">EDYTUJ</button></article>`).join(''):'<div class="cms-empty">Nie znaleziono pasujących tekstów.</div>';
        $$('[data-studio-edit]',list).forEach(btn=>btn.addEventListener('click',()=>editText(Number(btn.dataset.studioEdit))));
      };
      $('[data-studio-search]',body)?.addEventListener('input',e=>{search=e.target.value;renderList();});
      $$('[data-studio-tab]',body).forEach(btn=>btn.addEventListener('click',()=>{
        if(btn.dataset.studioTab==='blocks') { closeModal(); window.MattStudioBlocks?.open(route); }
        if(btn.dataset.studioTab==='callouts') openPageCalloutsManager();
        if(btn.dataset.studioTab==='moderators') openModeratorsManager();
        if(btn.dataset.studioTab==='rewards') openRewardsManager();
      }));
      renderList();
    };
    const editText = index => {
      const el=elements[index]; if(!el) return draw();
      active=index; dirty=false;
      const safe = current(el);
      openModal('MATT STUDIO — EDYTUJ TEKST', `<div class="matt-studio matt-studio-edit">
        <div class="matt-studio-top"><div><small>ELEMENT ${String(index+1).padStart(2,'0')} / ${elements.length} · ${esc(el.tagName)}</small><strong>${esc(plain(safe).slice(0,90)||'Nowy tekst')}</strong><p>Edytuj wizualnie jak w edytorze tekstu. Podgląd pokazuje wygląd przed zapisaniem.</p></div></div>
        <div class="matt-studio-format" data-studio-toolbar>
          <button type="button" data-cmd="bold" title="Pogrubienie"><b>B</b></button><button type="button" data-cmd="italic" title="Kursywa"><i>I</i></button><button type="button" data-cmd="underline" title="Podkreślenie"><u>U</u></button>
          <button type="button" data-cmd="insertUnorderedList" title="Lista punktowana">☷ Lista</button><button type="button" data-cmd="insertOrderedList" title="Lista numerowana">1. Lista</button>
          <button type="button" data-cmd="createLink" title="Dodaj link">🔗 Link</button><button type="button" data-cmd="unlink" title="Usuń link">Usuń link</button><button type="button" data-cmd="removeFormat" title="Wyczyść formatowanie">Wyczyść styl</button>
        </div>
        <div class="matt-studio-editable" data-studio-editor contenteditable="true" spellcheck="true" role="textbox" aria-multiline="true">${safe}</div>
        <div class="matt-studio-preview"><small>PODGLĄD NA ŻYWO</small><div data-studio-preview></div></div>
        <div class="matt-studio-actions"><button type="button" data-studio-back>← LISTA TEKSTÓW</button><button type="button" data-studio-original>↶ PRZYWRÓĆ Z GITHUBA</button><button type="button" class="cms-primary" data-studio-save>ZAPISZ ZMIANY</button></div>
      </div>`);
      const body=$('#cms-modal-body',modal);
      const editor=$('[data-studio-editor]',body), preview=$('[data-studio-preview]',body);
      const update=()=>{dirty=true;preview.innerHTML=window.MattCMS.sanitizeHtml(editor.innerHTML);};
      preview.innerHTML=safe;
      editor.addEventListener('input',update);
      $$('[data-cmd]',body).forEach(btn=>{
        btn.addEventListener('mousedown',e=>e.preventDefault());
        btn.addEventListener('click',()=>{
          editor.focus();
          if(btn.dataset.cmd==='createLink'){
            const url=prompt('Podaj adres linku (https://… lub #/ścieżka):','https://');
            if(!url)return;
            if(!/^https:\/\//i.test(url)&&!/^#\/[a-z0-9/_-]+$/i.test(url)){notify('Dozwolone są linki HTTPS lub wewnętrzne #/…','error');return;}
            document.execCommand('createLink',false,url);
          } else document.execCommand(btn.dataset.cmd,false,null);
          update();
        });
      });
      $('[data-studio-back]',body)?.addEventListener('click',()=>{if(guard())draw();});
      $('[data-studio-original]',body)?.addEventListener('click',()=>{editor.innerHTML=original(el);update();});
      $('[data-studio-save]',body)?.addEventListener('click',()=>saveText(el,editor.innerHTML));
    };
    draw();
  }

  function openRewardsManager(){
    if(currentRoute() !== 'viewer/rewards'){
      notify('Zarządzanie nagrodami jest dostępne tylko na stronie Dla widza / Nagrody.');
      return;
    }
    const client = window.firebaseClient;
    if(!client){ alert('Brak połączenia z Firebase'); return; }

    openModal('NAGRODY', `<div id="cmsRewardsManager"></div>`);
    const root=document.getElementById('cmsRewardsManager');
    const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[c]));

    const githubRewards = [
      {id:'gh-obecny',title:'Obecny',cost:'10 COINS',category:'ogolne',icon:'🎁',description:'Nagroda, która pokazuje, że jesteś aktualnie na transmisji.'},
      {id:'gh-wiadomosc',title:'Wyróżnij moją wiadomość',cost:'100 COINS',category:'ogolne',icon:'💬',description:'Podkreśla Twoją wiadomość na chacie.'},
      {id:'gh-skip',title:'Skip piosenki',cost:'1,5K COINS',category:'ogolne',icon:'⏭️',description:'Pomija aktualnie odtwarzany utwór.'},
      {id:'gh-banicja',title:'Banicja',cost:'10K COINS',category:'ogolne',icon:'🔨',description:'Nakładasz 24h t/o na wybraną osobę.'}
    ];

    const rewardCategories = {
      ogolne:'OGÓLNE',
      dixper_bingo:'DIXPER ORAZ STREAM BOUNTY (BINGO)',
      dbd:'NAGRODY ZWIĄZANE Z DBD',
      uniwersalne:'NAGRODY UNIWERSALNE DO GIER',
      premium:'NAGRODY PREMIUM'
    };
    const normalizedRewardCategory=r=>{
      const cat=String(r?.category||'ogolne').toLowerCase();
      return (cat==='bingo'||cat==='dixper')?'dixper_bingo':cat;
    };

    async function saveCategoryOrder(category, orderedItems){
      // sort_order jest kolejnością wewnątrz kategorii. Nie pobieramy całej tabeli
      // i nie przesuwamy rekordów z innych kategorii.
      const rows=orderedItems.filter(x=>x.id&&!String(x.id).startsWith('gh-'));
      for(let i=0;i<rows.length;i++){
        const wanted=i+1;
        if(Number(rows[i].sort_order)===wanted) continue;
        const {error}=await client.from('rewards').update({sort_order:wanted}).eq('id',rows[i].id);
        if(error) throw error;
        rows[i].sort_order=wanted;
      }
    }

    async function load(){
      let query=await client.from('rewards').select('*').order('sort_order',{ascending:true});
      if(query.error && String(query.error.message||'').toLowerCase().includes('sort_order')) query=await client.from('rewards').select('*');
      if(query.error){ root.innerHTML='<p>Błąd ładowania nagród</p>'; return; }

      const custom=query.data||[];
      const map=new Map(custom.map(x=>[String(x.title).toLowerCase(),x]));
      const rewards=[
        ...githubRewards.map((x,index)=>map.get(x.title.toLowerCase())||{...x,sort_order:index+1}),
        ...custom.filter(x=>!githubRewards.some(g=>g.title.toLowerCase()===String(x.title).toLowerCase()))
      ].sort((a,b)=>{
        const ao=Number(a.sort_order);
        const bo=Number(b.sort_order);
        const av=Number.isFinite(ao)?ao:Number.MAX_SAFE_INTEGER;
        const bv=Number.isFinite(bo)?bo:Number.MAX_SAFE_INTEGER;
        return av-bv;
      });

      root.innerHTML=`
      <div class="reward-manager-hero">
        <div><small>PANEL ADMINISTRATORA</small><h3>ZARZĄDZANIE NAGRODAMI</h3><p>Nagrody są podzielone na kategorie. Użyj strzałek przy nagrodzie, aby przesunąć ją wyżej lub niżej w danej kategorii.</p></div>
        <button class="cms-primary reward-add-prominent" id="addReward">＋ DODAJ NAGRODĘ</button>
      </div>
      <div class="reward-manager-categories">
      ${Object.entries(rewardCategories).map(([cat,label])=>{
        const items=rewards.filter(r=>normalizedRewardCategory(r)===cat);
        return `<section class="reward-manager-category">
          <div class="reward-manager-category-head"><h3>${label}</h3><span>${items.length} ${items.length===1?'nagroda':'nagród'}</span></div>
          ${items.length?`<div class="cms-manager-list">${items.map((r,index)=>`
            <article class="cms-manager-item reward-manager-item">
              <div class="reward-manager-position"><span>KOLEJNOŚĆ</span><div class="reward-order-buttons"><button type="button" data-move="up" data-reward-id="${esc(r.id)}" data-category="${cat}" ${index===0?'disabled':''} aria-label="Przesuń ${esc(r.title)} w górę">↑</button><button type="button" data-move="down" data-reward-id="${esc(r.id)}" data-category="${cat}" ${index===items.length-1?'disabled':''} aria-label="Przesuń ${esc(r.title)} w dół">↓</button></div></div>
              <div class="reward-manager-copy"><strong>${esc(r.title)}</strong><p>${esc(r.cost||'')}</p>${cat==='dixper_bingo'?`<small>${esc(String(r.family||'').toLowerCase()==='dixper'?'Dixper':'Bingo / Stream Bounty')}</small>`:''}</div>
              <div class="reward-manager-actions"><button data-edit="${esc(r.id)}">EDYTUJ</button>${r.id&&!String(r.id).startsWith('gh-')?`<button class="danger" data-del="${esc(r.id)}">USUŃ</button>`:''}</div>
            </article>`).join('')}</div>`:'<div class="cms-empty">Brak nagród w tej kategorii.</div>'}
        </section>`;
      }).join('')}
      </div><div id="rewardForm"></div>`;

      root.querySelector('#addReward').onclick=()=>form({});
      root.querySelectorAll('[data-del]').forEach(b=>b.onclick=async()=>{
        if(!confirm('Przenieść nagrodę do kosza?'))return;
        b.disabled=true;
        try{
          if(!window.MattSuite?.trashRecord)throw new Error('Moduł kosza jest niedostępny. Odśwież stronę.');
          await window.MattSuite.trashRecord('reward',b.dataset.del);
          notify('Nagroda przeniesiona do kosza.');await load();
        }catch(e){notify(e.message||'Nie udało się przenieść nagrody do kosza.','error');b.disabled=false;}
      });
      root.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>{
        form(rewards.find(x=>String(x.id)===String(b.dataset.edit)));
      });
      root.querySelectorAll('[data-move]').forEach(button=>button.onclick=async()=>{
        const cat=button.dataset.category;
        const items=rewards.filter(r=>normalizedRewardCategory(r)===cat);
        const from=items.findIndex(x=>String(x.id)===String(button.dataset.rewardId));
        const to=button.dataset.move==='up'?from-1:from+1;
        if(from<0||to<0||to>=items.length) return;
        [items[from],items[to]]=[items[to],items[from]];
        root.querySelectorAll('[data-move]').forEach(b=>b.disabled=true);
        try{
          await saveCategoryOrder(cat,items);
          notify(`Nagroda przesunięta ${button.dataset.move==='up'?'w górę':'w dół'}.`,'success');
          await load();
          if(typeof window.reloadFirebaseRewards==='function') window.reloadFirebaseRewards();
        }catch(error){
          console.error('[REWARD ORDER]',error);
          notify(`Nie udało się zmienić kolejności: ${error.message||error}`,'error');
          await load();
        }
      });
    }

    function form(r){
      const oldTitle=r.id?'EDYTUJ NAGRODĘ':'NOWA NAGRODA';
      root.innerHTML=`
      <div class="cms-form-card reward-full-editor">
        <div class="cms-modal-head">
          <small>PANEL ADMINISTRATORA</small>
          <h2>${oldTitle}</h2>
        </div>

        <button class="cms-secondary" id="backRewards">← WRÓĆ</button>

        <div class="reward-settings-layout">
          <section class="reward-editor-panel">
            <h3>DANE NAGRODY</h3>

            <div class="cms-form-grid">
              <label>Nazwa nagrody
                <input id="rTitle" placeholder="np. Skip piosenki" value="${esc(r.title||'')}">
              </label>

              <label>Koszt COINS
                <input id="rCost" placeholder="np. 500" value="${esc(r.cost||'')}">
              </label>

              <label>Kategoria
                <select id="rCat">
                  <option value="ogolne">Ogólne</option>
                  <option value="dixper_bingo">Dixper oraz Stream Bounty (Bingo)</option>
                  <option value="dbd">Nagrody związane z DBD</option>
                  <option value="uniwersalne">Uniwersalne do gier</option>
                  <option value="premium">Premium</option>
                </select>
              </label>

              <label>Rodzina
                <select id="rFamily">
                  <option value="">Brak</option>
                  <option value="bingo">Bingo / Stream Bounty</option>
                  <option value="dixper">Dixper</option>
                </select>
              </label>
            </div>

            <label>Opis nagrody
              <textarea id="rDesc" placeholder="Opis nagrody">${esc(r.description||'')}</textarea>
            </label>

            <h3>IKONA / GRAFIKA NAGRODY</h3>

            <div class="reward-image-box">
              <label>Emoji
                <input id="rIcon" placeholder="🎁" value="${esc(r.icon||'🎁')}">
              </label>

              <label>Kolor tła ikonki
                <select id="rIconColor">
                  <option value="">Domyślny</option>
                  <option value="gold">Gold</option>
                  <option value="purple">Purple</option>
                  <option value="red">Red</option>
                  <option value="blue">Blue</option>
                  <option value="green">Green</option>
                  <option value="dark">Dark</option>
                </select>
              </label>

              <label>Własna grafika
                <input id="rImage" type="file" accept="image/png,image/jpeg,image/webp,image/gif">
              </label>

              <div id="rewardImagePreviewWrap"></div>

              <div id="rewardImageControls" class="reward-image-controls">
                <label>Przybliżenie <strong id="rImageScaleValue">100%</strong>
                  <input id="rImageScale" type="range" min="50" max="250" step="5" value="${esc(String(r.image_scale||100))}">
                </label>
                <div class="reward-image-position-grid">
                  <label>Pozycja pozioma <strong id="rImageXValue">50%</strong>
                    <input id="rImageX" type="range" min="0" max="100" step="1" value="${esc(String(r.image_x??50))}">
                  </label>
                  <label>Pozycja pionowa <strong id="rImageYValue">50%</strong>
                    <input id="rImageY" type="range" min="0" max="100" step="1" value="${esc(String(r.image_y??50))}">
                  </label>
                </div>
                <label>Dopasowanie
                  <select id="rImageFit">
                    <option value="cover">Wypełnij pole</option>
                    <option value="contain">Pokaż całą grafikę</option>
                  </select>
                </label>
                <button type="button" class="cms-secondary" id="resetRewardImageView">RESETUJ USTAWIENIE GRAFIKI</button>
              </div>
            </div>
          </section>

          <section class="reward-live-preview">
            <small>PODGLĄD NA ŻYWO</small>
            <h3>TAK NAGRODA BĘDZIE WYGLĄDAŁA NA STRONIE</h3>

            <article class="reward-card reward-preview-card">
              <div class="reward-card-top">
                <div class="reward-graphic" id="previewRewardIcon">${esc(r.icon||'🎁')}</div>
                <span class="reward-cost" id="previewRewardCost">${esc(r.cost||'0 COINS')}</span>
              </div>
              <h3 id="previewRewardTitle">${esc(r.title||'Nowa nagroda')}</h3>
              <p id="previewRewardDesc">${esc(r.description||'Opis nagrody')}</p>
            </article>
          </section>
        </div>

        <div class="cms-form-actions">
          <button class="cms-secondary" id="backBottom">← WRÓĆ</button>
          <button class="cms-primary" id="saveReward">ZAPISZ NAGRODĘ</button>
        </div>
      </div>`;

      const normalizedCategory=['bingo','dixper'].includes(String(r.category||'').toLowerCase())?'dixper_bingo':(r.category||'ogolne');
      const inferredFamily=String(r.family||'').toLowerCase() || (String(r.category||'').toLowerCase()==='dixper'?'dixper':String(r.category||'').toLowerCase()==='bingo'?'bingo':'');
      root.querySelector('#rCat').value=normalizedCategory;
      root.querySelector('#rFamily').value=inferredFamily;
      const syncFamilyField=()=>{
        const familySelect=root.querySelector('#rFamily');
        const isCombined=root.querySelector('#rCat').value==='dixper_bingo';
        familySelect.disabled=!isCombined;
        if(!isCombined) familySelect.value='';
      };
      root.querySelector('#rCat').addEventListener('change',syncFamilyField);
      syncFamilyField();

      const goBack=()=>load();
      root.querySelector('#backRewards').onclick=goBack;
      root.querySelector('#backBottom').onclick=goBack;

      let selectedRewardImageFile=null;
      let selectedRewardImagePreview='';
      const currentRewardImage=String(r.image_data||r.image||'');
      root.querySelector('#rImageFit').value=['cover','contain'].includes(String(r.image_fit||''))?String(r.image_fit):'cover';

      const imageView=()=>({
        scale:Number(root.querySelector('#rImageScale').value||100),
        x:Number(root.querySelector('#rImageX').value||50),
        y:Number(root.querySelector('#rImageY').value||50),
        fit:root.querySelector('#rImageFit').value||'cover'
      });
      const updateImageControlLabels=()=>{
        const v=imageView();
        root.querySelector('#rImageScaleValue').textContent=`${v.scale}%`;
        root.querySelector('#rImageXValue').textContent=`${v.x}%`;
        root.querySelector('#rImageYValue').textContent=`${v.y}%`;
      };
      const paintRewardGraphic=()=>{
        const holder=root.querySelector('#previewRewardIcon');
        const colorClass=root.querySelector('#rIconColor')?.value||r.icon_color||'';
        const imageUrl=selectedRewardImagePreview||currentRewardImage;
        holder.className='reward-graphic '+colorClass+(imageUrl?' has-custom-reward-image':'');
        if(imageUrl){
          const v=imageView();
          holder.innerHTML=`<img class="reward-custom-image" src="${esc(imageUrl)}" alt="" style="object-fit:${v.fit};object-position:${v.x}% ${v.y}%;transform:scale(${v.scale/100});transform-origin:${v.x}% ${v.y}%">`;
        }else{
          holder.textContent=root.querySelector('#rIcon').value||'🎁';
        }
        updateImageControlLabels();
      };

      if(currentRewardImage){
        root.querySelector('#rewardImagePreviewWrap').innerHTML=`<img class="reward-image-preview" src="${esc(currentRewardImage)}" alt="Aktualna grafika nagrody">`;
      }

      const updatePreview=()=>{
        root.querySelector('#previewRewardTitle').textContent=root.querySelector('#rTitle').value||'Nowa nagroda';
        root.querySelector('#previewRewardCost').textContent=root.querySelector('#rCost').value||'0 COINS';
        root.querySelector('#previewRewardDesc').textContent=root.querySelector('#rDesc').value||'Opis nagrody';
        paintRewardGraphic();
      };

      root.querySelectorAll('input,textarea,select').forEach(x=>x.addEventListener('input',updatePreview));
      ['#rImageScale','#rImageX','#rImageY','#rImageFit','#rIconColor'].forEach(sel=>root.querySelector(sel)?.addEventListener('change',paintRewardGraphic));
      root.querySelector('#resetRewardImageView').onclick=()=>{
        root.querySelector('#rImageScale').value='100';
        root.querySelector('#rImageX').value='50';
        root.querySelector('#rImageY').value='50';
        root.querySelector('#rImageFit').value='cover';
        paintRewardGraphic();
      };
      paintRewardGraphic();

      root.querySelector('#rImage').onchange=e=>{
        const file=e.target.files[0];
        if(!file)return;
        try{ validateCmsImage(file); }catch(error){ notify(error.message,'error'); e.target.value=''; return; }
        if(selectedRewardImagePreview) URL.revokeObjectURL(selectedRewardImagePreview);
        selectedRewardImageFile=file;
        selectedRewardImagePreview=URL.createObjectURL(file);
        root.querySelector('#rewardImagePreviewWrap').innerHTML=`<img class="reward-image-preview" src="${selectedRewardImagePreview}" alt="Podgląd grafiki nagrody">`;
        paintRewardGraphic();
      };

      root.querySelector('#saveReward').onclick=async()=>{
        const saveButton=root.querySelector('#saveReward');
        const oldLabel=saveButton.textContent;
        saveButton.disabled=true;
        saveButton.textContent=selectedRewardImageFile?'WYSYŁANIE GRAFIKI…':'ZAPISYWANIE…';
        try{
          let imageUrl=currentRewardImage||null;
          let imageData=null;
          if(selectedRewardImageFile){
            saveButton.textContent='PRZETWARZANIE GRAFIKI…';
            imageData=await convertImageToBase64(selectedRewardImageFile);
          }
          const obj={
            title:root.querySelector('#rTitle').value,
            description:root.querySelector('#rDesc').value,
            cost:root.querySelector('#rCost').value,
            category:root.querySelector('#rCat').value||'ogolne',
            family:root.querySelector('#rCat').value==='dixper_bingo'?(root.querySelector('#rFamily').value||null):null,
            icon:root.querySelector('#rIcon').value||'🎁',
            image:imageUrl,
            image_data:imageData,
            image_fit:root.querySelector('#rImageFit').value||'cover',
            image_scale:Number(root.querySelector('#rImageScale').value||100),
            image_x:Number(root.querySelector('#rImageX').value||50),
            image_y:Number(root.querySelector('#rImageY').value||50),
            icon_color:root.querySelector('#rIconColor')?.value||null,
            active:true
          };
          const result=(r.id && !String(r.id).startsWith('gh-'))
            ? await client.from('rewards').update(obj).eq('id',r.id)
            : await client.from('rewards').insert(obj);
          if(result.error) throw result.error;
          if(selectedRewardImagePreview) URL.revokeObjectURL(selectedRewardImagePreview);
          if(typeof window.reloadFirebaseRewards==='function') window.reloadFirebaseRewards();
          notify('Nagroda została zapisana.','success');
          load();
        }catch(error){
          console.error('[REWARD SAVE]',error);
          notify(`Nie udało się zapisać nagrody: ${error.message||error}`,'error');
          saveButton.disabled=false;
          saveButton.textContent=oldLabel;
        }
      };
    }

    load();
  }

  function startInlineEdit() {
    if (!has('page.text.edit') || inlineEditing) return;
    const items = window.MattCMS?.decorateEditable(currentRoute()) || [];
    inlineSnapshot = new Map(items.map(el => [el, el.innerHTML]));
    items.forEach(el => {
      el.contentEditable = 'true';
      el.spellcheck = true;
      el.classList.add('cms-inline-editable');
    });
    inlineEditing = true;
    document.body.classList.add('cms-inline-mode');
    refreshToolbar();
    notify(`Tryb edycji: ${items.length} pól tekstowych. Kliknij tekst i wpisz nową treść.`);
  }

  async function saveInlineEdit() {
    if (!inlineEditing || !has('page.text.edit')) return;
    try {
      const key = `page:${currentRoute()}`;
      const data = {};
      (window.MattCMS?.editableElements() || []).forEach(el => {
        if (!el.dataset.cmsTextId) return;
        const value = window.MattCMS.sanitizeHtml(el.innerHTML);
        const base = window.MattCMS.sanitizeHtml(window.MattCMS.baseHtml(el));
        // Do Firebase trafiają wyłącznie realne nadpisania. Reszta nadal pochodzi z GitHuba.
        if (value !== base) data[el.dataset.cmsTextId] = value;
      });
      if (Object.keys(data).length) await window.MattCMS.save(key, data);
      else if (window.MattCMS.get(key, null) != null) await window.MattCMS.remove(key);
      finishInlineEdit();
      notify('Zmiany zapisane. Nieedytowane teksty nadal są pobierane z plików GitHuba.');
    } catch (error) {
      notify(`Nie udało się zapisać: ${error.message}`, 'error');
    }
  }

  function cancelInlineEdit() {
    inlineSnapshot.forEach((html, el) => { if (el.isConnected) el.innerHTML = html; });
    finishInlineEdit();
  }

  function finishInlineEdit() {
    inlineSnapshot.forEach((_, el) => {
      if (!el.isConnected) return;
      el.contentEditable = 'false';
      el.classList.remove('cms-inline-editable');
    });
    inlineSnapshot.clear();
    inlineEditing = false;
    document.body.classList.remove('cms-inline-mode');
    refreshToolbar();
  }

  function extractStreamers() {
    return $$('.recommended-card').map(card => {
      const iframe = $('iframe', card);
      let clipSlug = '';
      try { clipSlug = new URL(iframe?.src || '', location.href).searchParams.get('clip') || ''; } catch (_) {}
      return {
        login: card.dataset.streamerLogin || '',
        displayName: card.dataset.streamerName || $('[data-streamer-name-target]', card)?.textContent.trim() || '',
        channelUrl: $('.recommended-avatar-link', card)?.href || '',
        clipSlug,
        clipUrl: $$('.recommended-actions a', card)[1]?.href || '',
        tagline: $('.recommended-meta p', card)?.textContent.trim() || '',
        description: '',
        games: $$('.recommended-game-chip strong', card).map(el => el.textContent.trim())
      };
    });
  }

  function extractModerators() {
    return $$('.moderator-card').map(card => ({
      name: $('.moderator-name-row h2', card)?.textContent.trim() || '',
      role: $('.moderator-role', card)?.textContent.trim() || '',
      description: $('.moderator-card-body > p', card)?.textContent.trim() || '',
      twitch: $('.moderator-twitch', card)?.href || '',
      discord: $('.moderator-discord strong', card)?.textContent.trim() || '',
      image: $('.moderator-photo', card)?.getAttribute('src') || ''
    }));
  }

  function extractBenefits() {
    return $$('.moderator-benefit-card').map(card => ({
      title: $('h3', card)?.textContent.trim() || '',
      description: $('p', card)?.textContent.trim() || ''
    }));
  }

  function extractTopics() {
    return $$('#contact-topic option').filter(o => o.value).map(o => o.textContent.trim());
  }

  function extractDiscordCategories() {
    return $$('.discord-channel-section').map((section,index) => ({
      id: section.id?.replace(/^discord-(?:role|cms)-/, '') || `category-${index+1}`,
      icon: $$('.discord-channels-tags .discord-channel-jump')[index]?.textContent.trim().split(/\s+/)[0] || '📁',
      title: $('.discord-section-heading h2', section)?.textContent.trim() || `KATEGORIA ${index+1}`,
      description: $('.discord-section-heading > p', section)?.textContent.trim() || '',
      channels: $$('.discord-channel-row', section).map(row => ({
        icon: $('.discord-channel-symbol', row)?.textContent.trim() || '#',
        name: $('.discord-channel-name strong', row)?.textContent.trim() || '',
        description: $('p', row)?.textContent.trim() || '',
        featured: row.classList.contains('featured')
      }))
    }));
  }


  function extractDiscordJoinBubbles() {
    return $$('#discord-custom-bubbles .discord-configure-section').map((card,index) => {
      const h2 = $('.discord-configure-copy h2', card);
      const strong = h2?.querySelector('strong');
      let title = h2?.textContent.trim() || '';
      if (h2 && strong) {
        const copy = h2.cloneNode(true);
        copy.querySelector('strong')?.remove();
        title = copy.textContent.trim();
      }
      let style = 'red';
      ['discord','dark','green'].forEach(v => { if (card.classList.contains(`discord-callout-${v}`)) style = v; });
      const button = $('.discord-configure-button', card);
      return {
        id: card.id || `dymek-${index+1}`,
        icon: $('.discord-configure-icon', card)?.textContent.trim() || '⚙',
        kicker: $('.discord-configure-copy > span', card)?.textContent.trim() || '',
        title,
        highlight: strong?.textContent.trim() || '',
        description: $('.discord-configure-copy > p:not(.discord-configure-highlight)', card)?.textContent.trim() || '',
        emphasis: $('.discord-configure-highlight', card)?.textContent.trim() || '',
        buttonText: button?.textContent.replace(/→\s*$/, '').trim() || '',
        buttonUrl: button?.dataset.siteLink === 'discordUrl' ? '' : (button?.getAttribute('href') || ''),
        style
      };
    });
  }

  function extractDiscordJoinPreview() {
    const section = $('#discord-preview');
    if (!section) return {};
    const titleBox = $('.discord-section-title', section);
    const note = $('.discord-showcase-note', section);
    const categories = $$('.discord-app-channels .discord-app-channel-section', section).map(cat => ({
      title: $('.discord-app-category', cat)?.childNodes?.[0]?.textContent?.trim() || $('.discord-app-category', cat)?.textContent.replace('＋','').trim() || 'KATEGORIA',
      channels: $$('.discord-app-channel', cat).map(ch => ({
        icon: $('span', ch)?.textContent.trim() || '＃',
        name: ch.textContent.replace($('span',ch)?.textContent || '', '').trim(),
        href: ch.getAttribute('href') || '#/discord/channels',
        active: ch.classList.contains('active'),
        vip: ch.classList.contains('vip')
      }))
    }));
    const messages = [];
    let currentDate = '';
    $$('.discord-alert-feed > *', section).forEach(node => {
      if (node.classList.contains('discord-app-date')) { currentDate = node.textContent.trim(); return; }
      if (!node.classList.contains('discord-message')) return;
      messages.push({
        date: currentDate,
        avatar: $('.discord-avatar', node)?.textContent.trim() || 'M',
        author: $('.discord-message-meta strong', node)?.textContent.trim() || '',
        time: $('.discord-message-meta span', node)?.textContent.trim() || '',
        text: $(':scope > div > p', node)?.textContent.trim() || '',
        embedTitle: $('.discord-live-embed-copy > strong', node)?.textContent.trim() || '',
        embedLinkText: $('.discord-live-embed-copy > a', node)?.textContent.trim() || '',
        embedDescription: $('.discord-live-embed-copy > span', node)?.textContent.trim() || '',
        viewers: $('.discord-live-embed-copy > small', node)?.textContent.trim() || '',
        thumbnail: $('.discord-live-embed > img', node)?.getAttribute('src') || ''
      });
      currentDate = '';
    });
    const memberGroups = [];
    let currentGroup = null;
    $$('.discord-app-members > *', section).forEach(node => {
      if (node.classList.contains('discord-member-group')) {
        currentGroup = { title: node.textContent.replace(/—\s*\d+\s*$/, '').trim(), members: [] };
        memberGroups.push(currentGroup);
        return;
      }
      if (!node.classList.contains('discord-member') || !currentGroup) return;
      const strong = $('strong', node);
      const role = strong?.classList.contains('role-streamer') ? 'streamer' : strong?.classList.contains('role-mod') ? 'moderator' : strong?.classList.contains('role-vip') ? 'vip' : 'viewer';
      const twitch = node.matches('a[href]') ? (node.getAttribute('href') || '') : '';
      const twitchLogin = String(node.dataset.twitchLogin || window.MattCMS?.twitchLoginFromUrl?.(twitch) || '').trim();
      currentGroup.members.push({
        name: strong?.textContent.trim() || '',
        status: $('small', node)?.textContent.trim() || '',
        kind: role,
        image: $('img.member-avatar', node)?.getAttribute('src') || '',
        initial: $('span.member-avatar', node)?.textContent.trim() || '',
        twitch,
        twitchLogin
      });
    });
    return {
      kicker: $('.discord-section-title span', section)?.textContent.trim() || '03 / PODGLĄD SERWERA',
      title: $('.discord-section-title h2', section)?.textContent.trim() || "TAK WYGLĄDA MATT'S WORLD",
      description: titleBox?.querySelector(':scope > p')?.textContent.trim() || '',
      noteBadge: $(':scope > span', note)?.textContent.trim() || "PODGLĄD MATT'S WORLD",
      noteTitle: $(':scope > strong', note)?.textContent.trim() || '',
      noteText: $(':scope > p', note)?.textContent.trim() || '',
      boostLabel: $('.discord-app-boost span', section)?.textContent.trim() || 'cel dot. wzmocnienia',
      boostValue: $('.discord-app-boost b', section)?.textContent.trim() || '2/3',
      activeChannel: $('.discord-app-chat-head strong', section)?.textContent.trim() || 'live-alert',
      composerText: $('.discord-app-composer span', section)?.textContent.trim() || 'Napisz na # live-alert',
      categories, messages, memberGroups
    };
  }

  async function fetchTwitchAvatarProfile(rawLogin) {
    const login = window.MattCMS?.normalizeTwitchLogin?.(rawLogin) || String(rawLogin || '').trim().replace(/^@/, '').toLowerCase();
    if (!login || !/^[a-z0-9_]{1,25}$/i.test(login)) throw new Error('Wpisz poprawny nick Twitch, np. kitty_lovecraft.');

    const errors = [];
    const rememberError = (source, error) => {
      const text = error instanceof Error ? error.message : String(error || 'nieznany błąd');
      errors.push(`${source}: ${text}`);
    };

    const normalizeAvatarUrl = value => {
      const url = String(value || '').trim();
      return /^https?:\/\//i.test(url) ? url : '';
    };

    const readUser = data => {
      const list = Array.isArray(data) ? data : (Array.isArray(data?.data) ? data.data : [data]);
      const user = list.find(Boolean) || null;
      if (!user) return null;
      const avatar = normalizeAvatarUrl(
        user.logo || user.profileImageUrl || user.profile_image_url || user.profilePictureUrl ||
        user.profile_picture_url || user.avatar || user.profilePic || user.profile_pic || ''
      );
      const displayName = String(user.displayName || user.display_name || user.name || user.login || login).trim();
      const resolvedLogin = String(user.login || login).trim().toLowerCase();
      return avatar ? { login: resolvedLogin, displayName, avatar, source: 'IVR' } : null;
    };

    // 1) Najpewniejsza ścieżka dla tej strony: istniejąca Edge Function Firebase.
    // Funkcja wykonuje zapytanie do oficjalnego Twitch Helix po stronie serwera,
    // więc GitHub Pages nie wpada w ograniczenia CORS z zewnętrznych API.
    if (window.firebaseClient?.functions?.invoke) {
      try {
        const channelUrl = `https://www.twitch.tv/${login}`;
        const { data, error } = await window.firebaseClient.functions.invoke('twitch-streamer-autofill', {
          body: { channelUrl }
        });
        if (error) {
          let message = error.message || 'Błąd Edge Function.';
          try {
            const context = error.context;
            if (context && typeof context.json === 'function') {
              const payload = await context.json();
              if (payload?.error) message = payload.error;
            }
          } catch (_) {}
          throw new Error(message);
        }
        if (data?.ok === false) throw new Error(data.error || 'Twitch API odrzuciło żądanie.');
        const avatar = normalizeAvatarUrl(data?.profileImageUrl || data?.profile_image_url || data?.avatarUrl || data?.avatar || '');
        if (avatar) {
          return {
            login: String(data?.login || login).trim().toLowerCase(),
            displayName: String(data?.displayName || data?.login || login).trim(),
            avatar,
            source: 'Twitch API / Firebase'
          };
        }
        if (data?.ok) throw new Error('Profil został znaleziony, ale funkcja nie zwróciła adresu avatara.');
      } catch (error) {
        rememberError('Firebase/Twitch', error);
      }
    }

    // 2) Fallback IVR. Działa bez tokenu, ale w przeglądarce może zostać zablokowany
    // przez CORS / politykę sieciową, dlatego nie jest już głównym źródłem.
    const endpoints = [
      `https://api.ivr.fi/v2/twitch/user?login=${encodeURIComponent(login)}`,
      `https://api.ivr.fi/v2/twitch/user/${encodeURIComponent(login)}`
    ];
    for (const endpoint of endpoints) {
      try {
        const response = await fetch(endpoint, { cache: 'no-store', headers: { Accept: 'application/json' } });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const profile = readUser(await response.json());
        if (profile) return profile;
        throw new Error('Profil bez adresu avatara.');
      } catch (error) {
        rememberError('IVR', error);
      }
    }

    // 3) Ostatni fallback DecAPI. Endpoint zwraca sam URL jako text/plain.
    try {
      const response = await fetch(`https://decapi.me/twitch/avatar/${encodeURIComponent(login)}`, {
        cache: 'no-store',
        headers: { Accept: 'text/plain,*/*' }
      });
      const body = String(await response.text()).trim();
      if (!response.ok) throw new Error(`HTTP ${response.status}${body ? ` — ${body.slice(0,120)}` : ''}`);
      const avatar = normalizeAvatarUrl(body);
      if (avatar) return { login, displayName: login, avatar, source: 'DecAPI' };
      throw new Error(body || 'Brak adresu avatara w odpowiedzi.');
    } catch (error) {
      rememberError('DecAPI', error);
    }

    const details = errors.slice(0, 4).join(' | ');
    throw new Error(`Nie udało się pobrać avatara @${login}.${details ? ` ${details}` : ''}`);
  }

  function fieldHtml(field, value) {
    const esc = window.MattCMS?.escape || (v => String(v || ''));
    const val = value ?? '';
    if (field.type === 'image-file') return `<div class="cms-field cms-image-field" data-cms-image-field="${esc(field.name)}">
      <span>${esc(field.label)}</span>
      <input type="hidden" name="${esc(field.name)}" value="${esc(val)}" data-image-current>
      <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" data-image-file hidden>
      <div class="cms-image-upload-row"><button type="button" data-image-pick>📁 WYBIERZ ZDJĘCIE Z DYSKU</button><span data-image-name>${esc(cmsImageLabel(val))}</span></div>
      <div class="cms-image-preview${val ? '' : ' is-empty'}" data-image-preview><img ${val ? `src="${esc(val)}"` : ''} alt="Podgląd zdjęcia"></div>
      <div class="cms-image-tools"><small>JPG, PNG, WEBP lub GIF • maks. 10 MB. Adres pliku zapisze się automatycznie.</small><button type="button" data-image-remove ${val ? '' : 'hidden'}>USUŃ ZDJĘCIE</button></div>
    </div>`;
    if (field.type === 'textarea') return `<label class="cms-field"><span>${esc(field.label)}</span><textarea name="${esc(field.name)}" ${field.placeholder?`placeholder="${esc(field.placeholder)}"`:''} ${field.required?'required':''}>${esc(val)}</textarea>${field.help?`<small class="cms-field-help">${esc(field.help)}</small>`:''}</label>`;
    if (field.type === 'range') return `<label class="cms-field cms-range-field"><span>${esc(field.label)} <b data-range-value>${esc(val)}%</b></span><input type="range" name="${esc(field.name)}" min="${field.min||0}" max="${field.max||100}" step="${field.step||1}" value="${esc(val)}">${field.help?`<small class="cms-field-help">${esc(field.help)}</small>`:''}</label>`;
    if (field.type === 'select') return `<label class="cms-field"><span>${esc(field.label)}</span><select name="${esc(field.name)}" ${field.required?'required':''}>${(field.options||[]).map(opt=>{const o=typeof opt==='string'?{value:opt,label:opt}:opt;return `<option value="${esc(o.value)}" ${String(o.value)===String(val)?'selected':''}>${esc(o.label)}</option>`;}).join('')}</select>${field.help?`<small class="cms-field-help">${esc(field.help)}</small>`:''}</label>`;
    if (field.type === 'csv') return `<label class="cms-field"><span>${esc(field.label)}</span><input name="${esc(field.name)}" value="${esc(Array.isArray(val)?val.join(', '):val)}" placeholder="oddziel przecinkami"></label>`;
    if (field.type === 'roles') {
      const roles = Array.isArray(val) ? val : [];
      return `<fieldset class="cms-field cms-roles"><legend>${esc(field.label)}</legend>${[['viewer','WIDZ'],['vip','VIP'],['moderator','MODERACJA']].map(([v,l])=>`<label><input type="checkbox" name="roles" value="${v}" ${roles.includes(v)?'checked':''}> ${l}</label>`).join('')}</fieldset>`;
    }
    if (field.type === 'checkbox') return `<label class="cms-field cms-check"><input type="checkbox" name="${esc(field.name)}" ${val?'checked':''}> <span>${esc(field.label)}</span></label>`;
    return `<label class="cms-field"><span>${esc(field.label)}</span><input type="${field.type || 'text'}" name="${esc(field.name)}" value="${esc(val)}" ${field.placeholder?`placeholder="${esc(field.placeholder)}"`:''} ${field.required?'required':''} ${field.type==='date'?'min="0001-01-01" max="9999-12-31"':''}>${field.help?`<small class="cms-field-help">${esc(field.help)}</small>`:''}</label>`;
  }

  function bindImageFileFields(form, fields) {
    fields.filter(field => field.type === 'image-file').forEach(field => {
      const wrap = form.querySelector(`[data-cms-image-field="${field.name}"]`);
      if (!wrap) return;
      const input = $('[data-image-file]', wrap);
      const pick = $('[data-image-pick]', wrap);
      const remove = $('[data-image-remove]', wrap);
      const hidden = $('[data-image-current]', wrap);
      const name = $('[data-image-name]', wrap);
      const preview = $('[data-image-preview]', wrap);
      const img = $('img', preview);
      let objectUrl = '';

      pick?.addEventListener('click', () => input?.click());
      input?.addEventListener('change', () => {
        const file = input.files?.[0];
        if (!file) return;
        try { validateCmsImage(file); }
        catch (error) { input.value = ''; notify(error.message, 'error'); return; }
        if (objectUrl) URL.revokeObjectURL(objectUrl);
        objectUrl = URL.createObjectURL(file);
        img.src = objectUrl;
        preview.classList.remove('is-empty');
        name.textContent = file.name;
        if (remove) remove.hidden = false;
      });
      remove?.addEventListener('click', () => {
        input.value = '';
        hidden.value = '';
        if (objectUrl) { URL.revokeObjectURL(objectUrl); objectUrl = ''; }
        img.removeAttribute('src');
        preview.classList.add('is-empty');
        name.textContent = 'Nie wybrano pliku';
        remove.hidden = true;
      });
    });
  }

  function parseFields(form, fields) {
    const obj = {};
    fields.forEach(field => {
      if (field.type === 'roles') obj[field.name] = $$('input[name="roles"]:checked', form).map(i => i.value);
      else if (field.type === 'checkbox') obj[field.name] = Boolean(form.elements[field.name]?.checked);
      else if (field.type === 'csv') obj[field.name] = String(form.elements[field.name]?.value || '').split(',').map(v => v.trim()).filter(Boolean);
      else obj[field.name] = String(form.elements[field.name]?.value || '').trim();
    });
    return obj;
  }

  function cmsLivePreviewShell(title = 'PODGLĄD NA ŻYWO', note = 'Zmiany w podglądzie nie zapisują się do momentu kliknięcia ZAPISZ.') {
    return `<section class="cms-generic-live-preview"><header><div><small>PODGLĄD NA ŻYWO</small><strong>${window.MattCMS.escape(title)}</strong></div><span>${window.MattCMS.escape(note)}</span></header><div class="cms-generic-live-stage" data-cms-generic-live></div></section>`;
  }

  function cmsFormPreviewValue(form, fields, current = {}) {
    const value = { ...clone(current), ...parseFields(form, fields) };
    fields.filter(field => field.type === 'image-file').forEach(field => {
      const wrap = form.querySelector(`[data-cms-image-field="${field.name}"]`);
      const img = wrap?.querySelector('[data-image-preview] img');
      const src = String(img?.getAttribute('src') || '').trim();
      if (src) value[field.name] = src;
    });
    return value;
  }

  function bindCmsLivePreview(form, fields, current, renderer) {
    const host = $('[data-cms-generic-live]', form);
    if (!host || typeof renderer !== 'function') return;
    const refresh = () => {
      try {
        const value = cmsFormPreviewValue(form, fields, current);
        host.innerHTML = renderer(value) || '<div class="cms-empty">Brak danych do podglądu.</div>';
      } catch (error) {
        host.innerHTML = `<div class="cms-empty">Nie udało się zbudować podglądu: ${window.MattCMS.escape(error?.message || 'nieznany błąd')}</div>`;
      }
    };
    form.addEventListener('input', refresh);
    form.addEventListener('change', refresh);
    refresh();
  }

  function openArrayManager({ key, title, singular, fields, fallback, label, normalizeItem, beforeSave, onFormReady, livePreview, deletePermission = '' }) {
    const allowDelete = !deletePermission || has(deletePermission);
    let items = clone(window.MattCMS?.get(key, null) || fallback() || []);
    if (typeof normalizeItem === 'function') items = items.map(item => normalizeItem(clone(item)));
    const esc = window.MattCMS.escape;

    const moveItem = (from, to) => {
      if (to < 0 || to >= items.length || from === to) return;
      const [moved] = items.splice(from, 1);
      items.splice(to, 0, moved);
      drawList();
    };

    const saveOrder = async () => {
      try {
        await window.MattCMS.save(key, items);
        notify('Kolejność została zapisana.');
        await rerender(drawList);
      } catch (e) { notify(`Nie udało się zapisać kolejności: ${e.message}`, 'error'); }
    };

    const drawList = () => {
      openModal(title, `<div class="cms-manager-actions"><div class="cms-manager-action-group"><button class="cms-primary" type="button" data-add>+ DODAJ ${esc(singular.toUpperCase())}</button><button type="button" data-save-order>✓ ZAPISZ KOLEJNOŚĆ</button><button type="button" data-reset>↶ PRZYWRÓĆ Z GITHUBA</button></div><p>Strzałkami możesz ustawić kolejność wyświetlania. Firebase przechowuje tylko nadpisanie tej sekcji.</p></div>
        <div class="cms-manager-list">${items.length ? items.map((item,index)=>`<article class="cms-manager-item"><div><small>${String(index+1).padStart(2,'0')}</small><strong>${esc(label(item) || `${singular} ${index+1}`)}</strong></div><div><button type="button" data-up="${index}" ${index===0?'disabled':''} title="Przesuń wyżej">↑</button><button type="button" data-down="${index}" ${index===items.length-1?'disabled':''} title="Przesuń niżej">↓</button><button type="button" data-edit="${index}">EDYTUJ</button>${has('cms.history.view')&&window.MattSuite?.showCmsArrayItemHistory?`<button type="button" data-history="${index}">HISTORIA</button>`:''}${allowDelete?`<button class="danger" type="button" data-delete="${index}">DO KOSZA</button>`:''}</div></article>`).join('') : '<div class="cms-empty">Brak elementów. Dodaj pierwszy.</div>'}</div>`);
      const body = $('#cms-modal-body', modal);
      $('[data-add]', body)?.addEventListener('click', () => drawForm(-1));
      $('[data-save-order]', body)?.addEventListener('click', saveOrder);
      $('[data-reset]', body)?.addEventListener('click', () => resetCmsKey(key, title.toLowerCase()));
      $$('[data-up]', body).forEach(btn => btn.addEventListener('click', () => moveItem(Number(btn.dataset.up), Number(btn.dataset.up)-1)));
      $$('[data-down]', body).forEach(btn => btn.addEventListener('click', () => moveItem(Number(btn.dataset.down), Number(btn.dataset.down)+1)));
      $$('[data-edit]', body).forEach(btn => btn.addEventListener('click', () => drawForm(Number(btn.dataset.edit))));
      $$('[data-history]', body).forEach(btn => btn.addEventListener('click', () => { const i=Number(btn.dataset.history); window.MattSuite?.showCmsArrayItemHistory?.(key,i,items[i],label(items[i]) || `${singular} ${i+1}`); }));
      $$('[data-delete]', body).forEach(btn => btn.addEventListener('click', async () => {
        if (!allowDelete) return;
        const index = Number(btn.dataset.delete);
        if (!confirm(`Przenieść do kosza: ${label(items[index])}?`)) return;
        const removedItem = clone(items[index]);
        try {
          if (window.MattSuite?.trashCmsArrayItem) await window.MattSuite.trashCmsArrayItem(key, removedItem, index, label(removedItem));
          items.splice(index, 1);
          await window.MattCMS.save(key, items); notify('Element przeniesiony do kosza.'); await rerender(drawList);
        }
        catch (e) { notify(e.message, 'error'); }
      }));
    };

    const drawForm = index => {
      const current = index >= 0 ? items[index] : {};
      const preview = typeof livePreview === 'function' ? cmsLivePreviewShell('TAK ELEMENT BĘDZIE WYGLĄDAŁ NA STRONIE') : '';
      openModal(index >= 0 ? `EDYTUJ — ${title}` : `DODAJ — ${title}`, `<form id="cms-item-form" class="cms-form">${preview}${fields.map(f=>fieldHtml(f,current[f.name])).join('')}<div class="cms-form-actions"><button type="button" data-back>← WRÓĆ</button><button class="cms-primary" type="submit">ZAPISZ</button></div></form>`);
      const form = $('#cms-item-form', modal);
      const editLockResource = index >= 0 ? `${key}:${index}` : '';
      if (editLockResource && window.MattSuite?.acquireEditLock) {
        window.MattSuite.acquireEditLock(editLockResource, label(current) || singular).then(ok => { if (!ok) drawList(); });
      }
      bindImageFileFields(form, fields);
      if (typeof livePreview === 'function') bindCmsLivePreview(form, fields, current, value => livePreview(value, { index, items: clone(items) }));
      if (typeof onFormReady === 'function') {
        try { onFormReady(form, { current: clone(current), index, items: clone(items), drawList }); }
        catch (error) { console.error('[MATT CMS] Błąd inicjalizacji formularza:', error); }
      }
      window.MattSuite?.attachFormAutosave?.(form,`${key}:${index>=0?index:'new'}`,{label:index>=0?`Edycja: ${label(current)||singular}`:`Nowy: ${singular}`});
      $('[data-back]', form).addEventListener('click', async () => {
        if (editLockResource && window.MattSuite?.releaseEditLock) await window.MattSuite.releaseEditLock(editLockResource);
        drawList();
      });
      form.addEventListener('submit', async e => {
        e.preventDefault();
        const submit = $('button[type="submit"]', form);
        if (submit) { submit.disabled = true; submit.textContent = 'ZAPISYWANIE…'; }
        try {
          let value = { ...clone(current), ...parseFields(form, fields) };
          if (typeof beforeSave === 'function') value = (await beforeSave(value, { current: clone(current), index, items: clone(items) })) || value;
          const imageFields = fields.filter(field => field.type === 'image-file');
          const pendingUploads = imageFields.map(field => ({
            field,
            file: form.querySelector(`[data-cms-image-field="${field.name}"] [data-image-file]`)?.files?.[0] || null
          })).filter(entry => entry.file);

          let backupAlreadyMade = false;
          if (pendingUploads.length) {
            await window.MattCMS.createBackup(`AUTO: przed zmianą CMS — ${key}`);
            backupAlreadyMade = true;
            for (const entry of pendingUploads) {
              value[entry.field.name] = await uploadCmsImage(
                entry.file,
                value.name || value.displayName || value.title || singular,
                entry.field.folder || key
              );
            }
          }

          const nextItems = clone(items);
          if (index >= 0) nextItems[index] = value; else nextItems.push(value);
          await window.MattCMS.save(key, nextItems, backupAlreadyMade ? { backup:false } : {});
          items = nextItems;
          window.MattSuite?.clearFormAutosave?.(form);
          if (editLockResource && window.MattSuite?.releaseEditLock) await window.MattSuite.releaseEditLock(editLockResource);
          notify('Zapisano zmiany.');
          await rerender(drawList);
        } catch (error) {
          notify(`Błąd zapisu: ${error.message}`, 'error');
          if (submit) { submit.disabled = false; submit.textContent = 'ZAPISZ'; }
        }
      });
    };

    drawList();
  }


  function extractRules() {
    return $$('.rules-card-grid .rule-card').map((card, index) => {
      const copy = card.cloneNode(true);
      copy.querySelector('.rule-card-top')?.remove();
      copy.querySelector('.rule-card-label')?.remove();
      copy.querySelector('h2')?.remove();
      copy.querySelector('p')?.remove();
      return {
        id: card.id || `rule-${index + 1}`,
        icon: $('.rule-card-icon', card)?.textContent.trim() || '📌',
        label: $('.rule-card-label', card)?.textContent.trim() || `ZASADA ${index + 1}`,
        title: $('h2', card)?.textContent.trim() || 'Nowa zasada',
        description: $('p', card)?.textContent.trim() || '',
        descriptionHtml: $('p', card)?.innerHTML || '',
        extraHtml: copy.innerHTML.trim(),
        wide: card.classList.contains('event-rule-card-wide')
      };
    });
  }

  function openRulesManager() {
    if (!isAdmin()) return;
    const route = currentRoute();
    const key = `rules:${route}`;
    let items = clone(window.MattCMS?.get(key, null) || extractRules());
    const esc = window.MattCMS.escape;

    const applyBehind = () => window.MattCMS?.renderRules?.(items, route);

    const saveRules = async (message, { close = false } = {}) => {
      try {
        await window.MattCMS.save(key, items);
        applyBehind();
        notify(message);
        if (close) await rerender(drawList); else drawList();
      } catch (e) { notify(`Błąd zapisu: ${e.message}`, 'error'); }
    };

    const move = (from, to) => {
      if (to < 0 || to >= items.length) return;
      const [moved] = items.splice(from, 1);
      items.splice(to, 0, moved);
      drawList();
    };

    const drawList = () => {
      openModal('REGULAMIN — ZASADY', `<div class="cms-manager-actions"><div class="cms-manager-action-group">
        <button class="cms-primary" data-add-rule>+ DODAJ ZASADĘ</button>
        <button data-save-rule-order>✓ ZAPISZ KOLEJNOŚĆ</button>
        <button data-reset-rules>↶ PRZYWRÓĆ Z GITHUBA</button>
      </div><p>Każda zasada to osobny dymek. Numeracja jest automatyczna — pierwszy element zawsze otrzymuje numer 01.</p></div>
      <div class="cms-manager-list">${items.length ? items.map((item,index)=>`<article class="cms-manager-item"><div><small>${String(index+1).padStart(2,'0')}</small><strong>${esc(item.label || item.title || `ZASADA ${index+1}`)}</strong></div><div>
        <button data-rule-up="${index}" ${index===0?'disabled':''} title="Przesuń wyżej">↑</button>
        <button data-rule-down="${index}" ${index===items.length-1?'disabled':''} title="Przesuń niżej">↓</button>
        <button data-edit-rule="${index}">EDYTUJ</button>
        ${has('cms.history.view')&&window.MattSuite?.showCmsArrayItemHistory?`<button data-history-rule="${index}">HISTORIA</button>`:''}
        ${has('rules.delete')?`<button class="danger" data-delete-rule="${index}">DO KOSZA</button>`:''}
      </div></article>`).join('') : '<div class="cms-empty">Regulamin nie ma jeszcze żadnych zasad.</div>'}</div>`);
      const body = $('#cms-modal-body', modal);
      $('[data-add-rule]', body)?.addEventListener('click', () => editRule(-1));
      $('[data-save-rule-order]', body)?.addEventListener('click', () => saveRules('Kolejność zasad została zapisana.', { close:true }));
      $('[data-reset-rules]', body)?.addEventListener('click', () => resetCmsKey(key, 'zasady tego regulaminu'));
      $$('[data-rule-up]', body).forEach(b => b.addEventListener('click', () => move(Number(b.dataset.ruleUp), Number(b.dataset.ruleUp)-1)));
      $$('[data-rule-down]', body).forEach(b => b.addEventListener('click', () => move(Number(b.dataset.ruleDown), Number(b.dataset.ruleDown)+1)));
      $$('[data-edit-rule]', body).forEach(b => b.addEventListener('click', () => editRule(Number(b.dataset.editRule))));
      $$('[data-history-rule]', body).forEach(b => b.addEventListener('click', () => { const i=Number(b.dataset.historyRule); window.MattSuite?.showCmsArrayItemHistory?.(key,i,items[i],items[i]?.label||items[i]?.title||`Zasada ${i+1}`); }));
      $$('[data-delete-rule]', body).forEach(b => b.addEventListener('click', async () => {
        if(!has('rules.delete')) return;
        const i = Number(b.dataset.deleteRule); const removed=clone(items[i]);
        if (!confirm(`Przenieść zasadę „${removed?.label || removed?.title}” do kosza na 30 dni?`)) return;
        if(window.MattSuite?.trashCmsArrayItem) await window.MattSuite.trashCmsArrayItem(key,removed,i,removed?.label||removed?.title||'Zasada');
        items.splice(i, 1);
        await saveRules('Zasada została przeniesiona do kosza. Numeracja została przeliczona.');
      }));
    };

    const editRule = index => {
      const current = index >= 0 ? items[index] : { icon:'📌', label:'', title:'', description:'', extraHtml:'', wide:false };
      const fields = [
        {name:'icon',label:'Ikona / emoji'},
        {name:'label',label:'Krótka etykieta komunikatu',required:true},
        {name:'title',label:'Tytuł zasady',required:true},
        {name:'description',label:'Treść zasady',type:'textarea',required:true},
        {name:'wide',label:'Wyświetl dymek na pełną szerokość',type:'checkbox'}
      ];
      openModal(index >= 0 ? 'EDYTUJ ZASADĘ' : 'DODAJ ZASADĘ', `<form id="cms-rule-form" class="cms-form">${cmsLivePreviewShell('TAK BĘDZIE WYGLĄDAŁ DYMEK ZASADY')}${fields.map(f=>fieldHtml(f,current[f.name])).join('')}
        <div class="cms-form-actions"><button type="button" data-back>← WRÓĆ</button><button class="cms-primary" type="submit">ZAPISZ</button></div></form>`);
      const form = $('#cms-rule-form', modal);
      bindCmsLivePreview(form, fields, current, value => `<section class="rule-card${value.wide?' event-rule-card-wide':''} cms-live-rule-card"><div class="rule-card-top"><div class="rule-card-number">${String((index>=0?index:items.length)+1).padStart(2,'0')}</div><div class="rule-card-icon">${esc(value.icon||'📌')}</div></div><div class="rule-card-label">${esc(value.label||'ZASADA')}</div><h2>${esc(value.title||'Nowa zasada')}</h2><p>${esc(value.description||'Treść zasady pojawi się tutaj.')}</p></section>`);
      $('[data-back]', form)?.addEventListener('click', drawList);
      form.addEventListener('submit', async e => {
        e.preventDefault();
        const value = { ...current, ...parseFields(form, fields) };
        // Po świadomej edycji treści używamy tekstu z formularza; przy samym przesuwaniu
        // zachowujemy oryginalne formatowanie HTML pochodzące z GitHuba.
        delete value.descriptionHtml;
        if (index >= 0) items[index] = value; else items.push(value);
        await saveRules(index >= 0 ? 'Zasada została zmieniona.' : 'Nowa zasada została dodana.');
      });
    };

    drawList();
  }

  function openHomeHeroManager(backAction = null) {
    if (!has('home.hero.manage')) return;
    const baseImg = document.querySelector('.hero-main.hero-main-image > img');
    const override = clone(window.MattCMS?.get('home_hero_image', null) || {});
    const displayUrl = override.url || baseImg?.getAttribute('src') || '';
    const displayAlt = override.alt || baseImg?.getAttribute('alt') || "Witaj w Matt's World";

    const fields = [
      {name:'url',label:'Grafika „WITAJ W MATT\'S WORLD”',type:'image-file',folder:'home'},
      {name:'alt',label:'Opis grafiki (ALT)'}
    ];
    openModal('STRONA GŁÓWNA — GRAFIKA POWITALNA', `<div class="cms-manager-actions"><div class="cms-manager-action-group"><button type="button" data-reset-hero>↶ PRZYWRÓĆ GRAFIKĘ Z GITHUBA</button></div><p>Wybierz nową grafikę bezpośrednio z dysku. Plik zostanie zapisany w Firebase Storage tylko przez konto administratora.</p></div>
      <form id="cms-hero-form" class="cms-form">${fieldHtml(fields[0], displayUrl)}${fieldHtml(fields[1], displayAlt)}
      <div class="cms-form-actions"><button type="button" data-back>← ANULUJ</button><button class="cms-primary" type="submit">ZAPISZ GRAFIKĘ</button></div></form>`);
    const body = $('#cms-modal-body', modal);
    const form = $('#cms-hero-form', modal);
    bindImageFileFields(form, fields);
    $('[data-reset-hero]', body)?.addEventListener('click', () => resetCmsKey('home_hero_image', 'grafikę powitalną'));
    $('[data-back]', form)?.addEventListener('click', () => typeof backAction === 'function' ? backAction() : closeModal());
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const submit = $('button[type="submit"]', form);
      if (submit) { submit.disabled = true; submit.textContent = 'ZAPISYWANIE…'; }
      try {
        const file = form.querySelector('[data-cms-image-field="url"] [data-image-file]')?.files?.[0] || null;
        const hiddenUrl = form.elements.url?.value || '';
        const alt = String(form.elements.alt?.value || '').trim();
        let next = {};
        let backupMade = false;

        if (file) {
          await window.MattCMS.createBackup('AUTO: przed zmianą grafiki powitalnej');
          backupMade = true;
          next.url = await uploadCmsImage(file, 'witaj-w-matts-world', 'home');
        } else if (override.url && hiddenUrl) {
          next.url = hiddenUrl;
        }
        if (alt && alt !== (baseImg?.getAttribute('alt') || '')) next.alt = alt;

        if (Object.keys(next).length) await window.MattCMS.save('home_hero_image', next, backupMade ? {backup:false} : {});
        else if (window.MattCMS.get('home_hero_image', null) != null) await window.MattCMS.remove('home_hero_image');

        notify('Grafika powitalna została zapisana.');
        await rerender();
      } catch (error) {
        notify(`Nie udało się zapisać grafiki: ${error.message}`, 'error');
        if (submit) { submit.disabled = false; submit.textContent = 'ZAPISZ GRAFIKĘ'; }
      }
    });
  }

  function openSiteSettingsManager() {
    if (!isAdmin()) return;
    openModal('USTAWIENIA STRONY', `<div class="cms-site-settings-grid">
      ${has('site.navigation.manage')?'<button class="cms-site-setting-card" type="button" data-open-navigation><strong>☰ KATEGORIE I PODKATEGORIE</strong><span>Dodawanie, edycja, usuwanie i zmiana kolejności pozycji w górnym menu.</span></button>':''}
      ${has('site.links.manage')?'<button class="cms-site-setting-card" type="button" data-open-links><strong>↗ LINKI SOCIAL MEDIA</strong><span>Zmień adres Twitch, Discord, Instagram i TikTok używany przez ikony oraz przyciski strony.</span></button>':''}
    </div>`);
    const body = $('#cms-modal-body', modal);
    $('[data-open-navigation]', body)?.addEventListener('click', openNavigationManager);
    $('[data-open-links]', body)?.addEventListener('click', openSiteLinksManager);
  }

  function openNavigationManager() {
    if (!isAdmin()) return;
    let items = clone(window.MattCMS?.extractNavigationFromDom?.() || window.MattCMS?.get('navigation', null) || []);
    const esc = window.MattCMS.escape;
    const navPreviewHtml = draft => `<nav class="main-nav cms-live-main-nav">${draft.map(item=>{const children=Array.isArray(item.children)?item.children:[];return children.length?`<div class="nav-dropdown"><button type="button">${esc(item.label||'KATEGORIA')} <span>⌄</span></button><div class="dropdown-menu">${children.map(child=>`<a href="#">${esc(child.label||'PODKATEGORIA')}</a>`).join('')}</div></div>`:`<a href="#">${esc(item.label||'KATEGORIA')}</a>`;}).join('')}</nav>`;
    const bindNavFormPreview = (form, fields, current, makeDraft) => {
      const host=$('[data-cms-generic-live]',form); if(!host)return;
      const refresh=()=>{const value={...current,...parseFields(form,fields)};host.innerHTML=navPreviewHtml(makeDraft(value));};
      form.addEventListener('input',refresh);form.addEventListener('change',refresh);refresh();
    };

    const apply = () => {
      window.MattCMS?.renderNavigation?.(items);
      if (typeof window.updateLinks === 'function') window.updateLinks();
    };

    const save = async (message, redraw = true) => {
      try {
        await window.MattCMS.save('navigation', items);
        apply();
        notify(message);
        if (redraw) draw();
      } catch (e) { notify(`Błąd zapisu menu: ${e.message}`, 'error'); }
    };

    const move = (arr, from, to) => {
      if (to < 0 || to >= arr.length) return;
      const [moved] = arr.splice(from, 1);
      arr.splice(to, 0, moved);
      draw();
    };

    const draw = () => {
      openModal('MENU — KATEGORIE I PODKATEGORIE', `<div class="cms-manager-actions"><div class="cms-manager-action-group">
        <button class="cms-primary" data-add-nav>+ DODAJ KATEGORIĘ</button>
        <button data-save-nav-order>✓ ZAPISZ KOLEJNOŚĆ</button>
        <button data-reset-nav>↶ PRZYWRÓĆ Z GITHUBA</button>
        <button data-site-back>← USTAWIENIA STRONY</button>
      </div><p>Kategoria bez podkategorii działa jak zwykły link. Po dodaniu podkategorii automatycznie staje się rozwijanym menu.</p></div>
      <div class="cms-discord-list">${items.map((cat,ci)=>`<section class="cms-discord-category"><header><div><small>KATEGORIA ${String(ci+1).padStart(2,'0')}</small><strong>${esc(cat.label || 'BEZ NAZWY')}</strong><p>${cat.children?.length ? `${cat.children.length} podkategorii` : esc(cat.href || 'Brak linku')}</p></div><div>
        <button data-nav-up="${ci}" ${ci===0?'disabled':''}>↑</button><button data-nav-down="${ci}" ${ci===items.length-1?'disabled':''}>↓</button>
        <button data-edit-nav="${ci}">EDYTUJ</button>${has('cms.history.view')&&window.MattSuite?.showCmsArrayItemHistory?`<button data-history-nav="${ci}">HISTORIA</button>`:''}<button class="danger" data-delete-nav="${ci}">DO KOSZA</button>
      </div></header>
      <div class="cms-channel-admin-list">${(cat.children||[]).map((child,hi)=>`<article><div><span>↳</span><strong>${esc(child.label || 'PODKATEGORIA')}</strong><small>${esc(child.href || '#')}</small></div><div>
        <button data-sub-up="${ci}:${hi}" ${hi===0?'disabled':''}>↑</button><button data-sub-down="${ci}:${hi}" ${hi===(cat.children||[]).length-1?'disabled':''}>↓</button>
        <button data-edit-sub="${ci}:${hi}">EDYTUJ</button><button class="danger" data-delete-sub="${ci}:${hi}">DO KOSZA</button>
      </div></article>`).join('')}<button class="cms-add-subitem" data-add-sub="${ci}">+ DODAJ PODKATEGORIĘ</button></div></section>`).join('')}</div>`);
      const body = $('#cms-modal-body', modal);
      $('[data-add-nav]', body)?.addEventListener('click', () => editCategory(-1));
      $('[data-save-nav-order]', body)?.addEventListener('click', () => save('Kolejność menu została zapisana.'));
      $('[data-reset-nav]', body)?.addEventListener('click', () => resetCmsKey('navigation', 'menu główne'));
      $('[data-site-back]', body)?.addEventListener('click', openSiteSettingsManager);
      $$('[data-nav-up]', body).forEach(b => b.addEventListener('click', () => move(items, Number(b.dataset.navUp), Number(b.dataset.navUp)-1)));
      $$('[data-nav-down]', body).forEach(b => b.addEventListener('click', () => move(items, Number(b.dataset.navDown), Number(b.dataset.navDown)+1)));
      $$('[data-edit-nav]', body).forEach(b => b.addEventListener('click', () => editCategory(Number(b.dataset.editNav))));
      $$('[data-history-nav]', body).forEach(b => b.addEventListener('click', () => { const i=Number(b.dataset.historyNav); window.MattSuite?.showCmsArrayItemHistory?.('navigation',i,items[i],items[i]?.label||`Kategoria ${i+1}`); }));
      $$('[data-delete-nav]', body).forEach(b => b.addEventListener('click', async () => {
        const i = Number(b.dataset.deleteNav); const removed=clone(items[i]);
        if (!confirm(`Przenieść kategorię „${removed?.label}” razem z jej podkategoriami do kosza?`)) return;
        if(window.MattSuite?.trashCmsArrayItem) await window.MattSuite.trashCmsArrayItem('navigation',removed,i,removed?.label||'Kategoria menu');
        items.splice(i,1); await save('Kategoria została przeniesiona do kosza.');
      }));
      $$('[data-add-sub]', body).forEach(b => b.addEventListener('click', () => editSub(Number(b.dataset.addSub), -1)));
      $$('[data-edit-sub]', body).forEach(b => b.addEventListener('click', () => { const [ci,hi]=b.dataset.editSub.split(':').map(Number); editSub(ci,hi); }));
      $$('[data-delete-sub]', body).forEach(b => b.addEventListener('click', async () => {
        const [ci,hi]=b.dataset.deleteSub.split(':').map(Number); const removed=clone(items[ci]?.children?.[hi]);
        if (!confirm(`Przenieść podkategorię „${removed?.label}” do kosza?`)) return;
        if(window.MattSuite?.trashNestedCmsArrayItem) await window.MattSuite.trashNestedCmsArrayItem('navigation',ci,'children',removed,hi,removed?.label||'Podkategoria menu');
        items[ci].children.splice(hi,1); await save('Podkategoria została przeniesiona do kosza.');
      }));
      $$('[data-sub-up]', body).forEach(b => b.addEventListener('click', () => { const [ci,hi]=b.dataset.subUp.split(':').map(Number); move(items[ci].children, hi, hi-1); }));
      $$('[data-sub-down]', body).forEach(b => b.addEventListener('click', () => { const [ci,hi]=b.dataset.subDown.split(':').map(Number); move(items[ci].children, hi, hi+1); }));
    };

    const editCategory = index => {
      const current = index >= 0 ? items[index] : {label:'',href:'#/',children:[]};
      const fields = [{name:'label',label:'Nazwa kategorii',required:true},{name:'href',label:'Link kategorii (używany, gdy nie ma podkategorii)',required:false}];
      openModal(index>=0?'EDYTUJ KATEGORIĘ MENU':'DODAJ KATEGORIĘ MENU', `<form id="cms-nav-form" class="cms-form">${cmsLivePreviewShell('PODGLĄD GÓRNEGO MENU')}${fields.map(f=>fieldHtml(f,current[f.name])).join('')}
        <div class="cms-form-context">Dla podstrony strony wpisz np. <strong>#/events</strong>. Możesz też użyć pełnego adresu https://…</div>
        <div class="cms-form-actions"><button type="button" data-back>← WRÓĆ</button><button class="cms-primary" type="submit">ZAPISZ</button></div></form>`);
      const form = $('#cms-nav-form', modal);
      bindNavFormPreview(form,fields,current,value=>{const draft=clone(items);const next={...current,...value,children:current.children||[]};if(index>=0)draft[index]=next;else draft.push(next);return draft;});
      $('[data-back]', form)?.addEventListener('click', draw);
      form.addEventListener('submit', async e => {
        e.preventDefault();
        const value = { ...current, ...parseFields(form, fields), children: current.children || [] };
        if (index>=0) items[index]=value; else items.push(value);
        await save('Kategoria menu została zapisana.');
      });
    };

    const editSub = (ci,hi) => {
      const current = hi>=0 ? items[ci].children[hi] : {label:'',href:'#/'};
      const fields = [{name:'label',label:'Nazwa podkategorii',required:true},{name:'href',label:'Link / ścieżka',required:true}];
      openModal(hi>=0?'EDYTUJ PODKATEGORIĘ':'DODAJ PODKATEGORIĘ', `<form id="cms-sub-form" class="cms-form"><div class="cms-form-context">Kategoria: <strong>${esc(items[ci].label)}</strong></div>${cmsLivePreviewShell('PODGLĄD ROZWIJANEGO MENU')}${fields.map(f=>fieldHtml(f,current[f.name])).join('')}
        <div class="cms-form-actions"><button type="button" data-back>← WRÓĆ</button><button class="cms-primary" type="submit">ZAPISZ</button></div></form>`);
      const form = $('#cms-sub-form', modal);
      bindNavFormPreview(form,fields,current,value=>{const draft=clone(items);draft[ci].children ||= [];if(hi>=0)draft[ci].children[hi]=value;else draft[ci].children.push(value);return draft;});
      $('[data-back]', form)?.addEventListener('click', draw);
      form.addEventListener('submit', async e => {
        e.preventDefault();
        const value = parseFields(form, fields);
        items[ci].children ||= [];
        if (hi>=0) items[ci].children[hi]=value; else items[ci].children.push(value);
        await save('Podkategoria została zapisana.');
      });
    };

    draw();
  }

  function openSiteLinksManager() {
    if (!isAdmin()) return;
    const current = { ...SITE_CONFIG, ...(window.MattCMS?.get('site_links', {}) || {}) };
    const fields = [
      {name:'twitchUrl',label:'Twitch — link przy ikonie / TWITCH.TV',type:'url',required:true},
      {name:'discordUrl',label:'Discord — link do serwera',type:'url',required:true},
      {name:'instagramUrl',label:'Instagram',type:'url',required:true},
      {name:'tiktokUrl',label:'TikTok',type:'url',required:true}
    ];
    openModal('LINKI SOCIAL MEDIA', `<div class="cms-manager-actions"><div class="cms-manager-action-group"><button data-reset-links>↶ PRZYWRÓĆ Z CONFIG.JS</button><button data-site-back>← USTAWIENIA STRONY</button></div><p>Zmiana jest stosowana we wszystkich oznaczonych ikonach i oficjalnych przyciskach strony korzystających z tych adresów.</p></div>
      <form id="cms-links-form" class="cms-form">${fields.map(f=>fieldHtml(f,current[f.name])).join('')}<div class="cms-form-actions"><button class="cms-primary" type="submit">ZAPISZ LINKI</button></div></form>`);
    const body=$('#cms-modal-body',modal), form=$('#cms-links-form',modal);
    $('[data-site-back]',body)?.addEventListener('click',openSiteSettingsManager);
    $('[data-reset-links]',body)?.addEventListener('click',()=>resetCmsKey('site_links','linki social media'));
    form.addEventListener('submit',async e=>{
      e.preventDefault();
      try {
        await window.MattCMS.save('site_links',parseFields(form,fields));
        if (typeof window.updateLinks === 'function') window.updateLinks();
        notify('Linki zostały zapisane.');
        openSiteSettingsManager();
      } catch(err){notify(`Nie udało się zapisać linków: ${err.message}`,'error');}
    });
  }

  function openStreamersManager() {
    const esc = window.MattCMS.escape;
    const normalizeStreamer = item => window.MattCMS?.normalizeStreamer ? window.MattCMS.normalizeStreamer(item) : item;

    const setFormValue = (form, name, value) => {
      const input = form.elements?.[name];
      if (!input || value == null) return;
      input.value = Array.isArray(value) ? value.join(', ') : String(value);
      input.dispatchEvent(new Event('input', { bubbles:true }));
      input.dispatchEvent(new Event('change', { bubbles:true }));
    };

    const bindTwitchAutofill = form => {
      const channelField = form.elements?.channelUrl?.closest('.cms-field');
      if (!channelField || channelField.querySelector('[data-twitch-autofill]')) return;

      const box = document.createElement('div');
      box.className = 'cms-twitch-autofill';
      box.innerHTML = `<button type="button" class="cms-twitch-autofill-btn" data-twitch-autofill>⚡ AUTOMATYCZNA KONFIGURACJA</button>
        <small data-twitch-autofill-status>Wklej link do kanału Twitch i kliknij przycisk. Dane zostaną pobrane z Twitcha.</small>`;
      channelField.insertAdjacentElement('afterend', box);

      const button = $('[data-twitch-autofill]', box);
      const status = $('[data-twitch-autofill-status]', box);

      button.addEventListener('click', async () => {
        const channelUrl = String(form.elements?.channelUrl?.value || '').trim();
        const login = window.MattCMS?.twitchLoginFromUrl?.(channelUrl) || '';
        if (!login) {
          notify('Najpierw wklej poprawny link do kanału Twitch, np. https://www.twitch.tv/wazzzupek', 'error');
          form.elements?.channelUrl?.focus();
          return;
        }
        if (!window.firebaseClient?.functions) {
          notify('Brak połączenia z funkcjami Firebase.', 'error');
          return;
        }

        const originalText = button.textContent;
        button.disabled = true;
        button.textContent = '⚡ POBIERANIE DANYCH…';
        status.textContent = 'Łączenie z Twitch API…';
        status.classList.remove('is-error','is-ok');

        try {
          const { data, error } = await window.firebaseClient.functions.invoke('twitch-streamer-autofill', {
            body: { channelUrl }
          });
          if (error) {
            let message = error.message || 'Nie udało się pobrać danych z Twitcha.';
            try {
              const context = error.context;
              if (context && typeof context.json === 'function') {
                const payload = await context.json();
                if (payload?.error) message = payload.error;
              }
            } catch (_) {}
            throw new Error(message);
          }
          if (!data || data.ok === false) throw new Error(data?.error || 'Twitch nie zwrócił danych kanału.');

          if (data.displayName) setFormValue(form, 'displayName', data.displayName);
          if (data.channelUrl) setFormValue(form, 'channelUrl', data.channelUrl);
          if (data.tagline) setFormValue(form, 'tagline', data.tagline);
          if (Array.isArray(data.games) && data.games.length) setFormValue(form, 'games', data.games);
          if (data.clipUrl) setFormValue(form, 'clipUrl', data.clipUrl);

          const filled = [];
          if (data.displayName) filled.push('nazwa');
          if (data.tagline) filled.push('opis');
          if (data.games?.length) filled.push(`${data.games.length} ${data.games.length === 1 ? 'gra' : 'gry'}`);
          if (data.clipUrl) filled.push('najlepszy klip');
          status.textContent = filled.length
            ? `Gotowe: ${filled.join(', ')}.${data.warning ? ` ${data.warning}` : ''}`
            : (data.warning || 'Kanał został znaleziony, ale Twitch nie zwrócił dodatkowych danych.');
          status.classList.add('is-ok');
          notify('Automatyczna konfiguracja Twitch została uzupełniona. Sprawdź dane i kliknij ZAPISZ.');
        } catch (error) {
          status.textContent = `Nie udało się pobrać danych: ${error.message}`;
          status.classList.add('is-error');
          notify(`Automatyczna konfiguracja: ${error.message}`, 'error');
        } finally {
          button.disabled = false;
          button.textContent = originalText;
        }
      });
    };

    openArrayManager({
      key:'streamers', title:'POLECANI STREAMERZY', singular:'streamera', fallback:extractStreamers, deletePermission:'streamers.delete',
      label:item=>item.displayName || item.login,
      normalizeItem:normalizeStreamer,
      onFormReady:bindTwitchAutofill,
      livePreview:(value,{index})=>{
        const login = window.MattCMS?.twitchLoginFromUrl?.(value.channelUrl) || String(value.login||'streamer').trim().toLowerCase() || 'streamer';
        const name = value.displayName || login || 'NOWY STREAMER';
        const games = Array.isArray(value.games) ? value.games : String(value.games||'').split(',').map(x=>x.trim()).filter(Boolean);
        return `<article class="recommended-card cms-live-recommended-card"><div class="recommended-head"><a class="recommended-avatar-link" href="#" tabindex="-1"><span class="recommended-avatar-wrap"><img class="recommended-avatar" src="https://unavatar.io/twitch/${encodeURIComponent(login)}" alt=""></span><span class="recommended-avatar-hover">TWITCH ↗</span></a><div class="recommended-meta"><span class="recommended-index">${String((index>=0?index:0)+1).padStart(2,'0')} / POLECANY TWÓRCA</span><h2>${esc(name)}</h2><p>${esc(value.tagline||'Krótki opis twórcy pojawi się tutaj.')}</p></div><div class="recommended-actions"><span class="recommended-action primary">TWITCH ↗</span><span class="recommended-action">OTWÓRZ KLIP ↗</span></div></div><div class="recommended-body"><div class="recommended-clip-frame cms-live-media-placeholder"><strong>KLIP TWITCH</strong><span>Podgląd odtwarzacza jest wyłączony w edytorze.</span></div><div class="recommended-side"><div class="recommended-note-box"><h3>NAJCZĘŚCIEJ OGRYWANE</h3><div class="recommended-games">${games.length?games.map(game=>`<span class="recommended-game-chip"><strong>${esc(game)}</strong></span>`).join(''):'<span class="cms-live-muted">Dodaj gry, aby zobaczyć je tutaj.</span>'}</div></div></div></div></article>`;
      },
      beforeSave:(value,{current})=>{
        const login = window.MattCMS?.twitchLoginFromUrl?.(value.channelUrl) || '';
        if (!login) {
          throw new Error('Nie udało się rozpoznać loginu Twitch z linku do kanału. Wklej pełny link, np. https://www.twitch.tv/matthevc');
        }
        const clipSlug = window.MattCMS?.twitchClipSlugFromUrl?.(value.clipUrl) || '';
        if (!clipSlug) {
          throw new Error('Nie udało się rozpoznać klipu Twitch. Wklej link z clips.twitch.tv albo link typu twitch.tv/nick/clip/...');
        }
        if (!has('streamers.publish')) {
          value._visibility = current?._visibility || 'draft';
          value._publishAt = current?._publishAt || '';
        }
        if (!has('streamers.notes.manage')) value._moderatorNote = current?._moderatorNote || '';
        const visibility = String(value._visibility || 'public');
        if (visibility === 'scheduled' && !String(value._publishAt || '').trim()) throw new Error('Dla zaplanowanej publikacji podaj datę i godzinę.');
        return { ...value, login, clipSlug };
      },
      fields:[
        {name:'displayName',label:'Wyświetlana nazwa',required:true,placeholder:'np. Wazzzupek'},
        {name:'channelUrl',label:'Link do kanału Twitch',type:'url',required:true,placeholder:'https://www.twitch.tv/wazzzupek',help:'Login Twitch zostanie automatycznie odczytany z tego linku.'},
        {name:'clipUrl',label:'Link do klipu Twitch',type:'url',required:true,placeholder:'https://clips.twitch.tv/...',help:'Możesz wkleić go ręcznie albo użyć Automatycznej konfiguracji.'},
        {name:'tagline',label:'Krótki opis',type:'textarea',help:'Automatyczna konfiguracja pobiera publiczny opis kanału Twitch.'},
        {name:'games',label:'Ostatnio / najczęściej ogrywane gry',type:'csv',help:'Automatyczna konfiguracja ustala je na podstawie aktualnej kategorii kanału i ostatnich klipów.'},
        ...(has('streamers.publish') ? [
          {name:'_visibility',label:'Widoczność wpisu',type:'select',options:[{value:'public',label:'Publiczny'},{value:'draft',label:'Szkic'},{value:'hidden',label:'Ukryty'},{value:'scheduled',label:'Zaplanowana publikacja'}],help:'Szkic i ukryty nie pojawiają się publicznie. Zaplanowany pojawi się po wskazanej dacie.'},
          {name:'_publishAt',label:'Publikacja zaplanowana',type:'datetime-local',help:'Wymagane tylko przy statusie „Zaplanowana publikacja”.'}
        ] : []),
        ...(has('streamers.notes.manage') ? [
          {name:'_moderatorNote',label:'Notatka wewnętrzna',type:'textarea',help:'Widoczna tylko w panelu CMS. Nie pojawia się na stronie publicznej.'}
        ] : [])
      ]
    });
  }

  function openModeratorsManager() {
    if (currentRoute() !== 'moderator/team') {
      notify('Edycja osób z moderacji jest dostępna tylko na stronie Moderacja / Nasza moderacja.');
      return;
    }
    if (!has('moderation.people.manage')) return;
    const esc = window.MattCMS.escape;
    openArrayManager({
      key:'moderators', title:'NASZA MODERACJA', singular:'osobę', fallback:extractModerators, label:item=>item.name, deletePermission:'moderation.people.delete',
      livePreview:(m,{index})=>`<article class="moderator-card cms-live-moderator-card"><div class="moderator-photo-wrap">${m.image?`<img class="moderator-photo" src="${esc(m.image)}" alt="">`:'<div class="cms-live-photo-placeholder">BRAK ZDJĘCIA</div>'}<div class="moderator-photo-index">${String((index>=0?index:0)+1).padStart(2,'0')}</div></div><div class="moderator-card-body"><div class="moderator-name-row"><h2>${esc(m.name||'NOWA OSOBA')}</h2><span class="moderator-role">${esc(m.role||'ROLA')}</span></div><p>${esc(m.description||'Opis moderatora pojawi się w tym miejscu.')}</p><div class="moderator-links"><span class="moderator-social moderator-twitch"><span>TWITCH</span><strong>${esc(m.name||'nick')}</strong><b>↗</b></span><div class="moderator-social moderator-discord"><span>DISCORD</span><strong>${esc(m.discord||'nick_discord')}</strong></div></div></div></article>`,
      onFormReady:(form,{items})=>{
        const role=form.querySelector('[name="role"]');if(!role)return;
        const list=document.createElement('datalist');list.id='matt-moderator-roles';
        const names=[...new Set(['MODERATOR GŁÓWNY','MODERATOR TRANSMISJI','MODERATOR DISCORDA','KOORDYNATOR EVENTÓW','OPIEKUN SPOŁECZNOŚCI','STRAŻNIK DISCORDA',...items.map(x=>String(x.role||'').trim()).filter(Boolean)])];
        names.forEach(name=>{const option=document.createElement('option');option.value=name;list.appendChild(option)});
        role.setAttribute('list',list.id);role.after(list);
        role.placeholder='Wybierz z podpowiedzi lub wpisz własną rolę';
      },
      fields:[
        {name:'name',label:'Nick / nazwa',required:true},{name:'role',label:'Rola / stanowisko',required:true},
        {name:'description',label:'Opis osoby',type:'textarea',required:true},{name:'twitch',label:'Link Twitch',type:'url'},
        {name:'discord',label:'Nick Discord'},{name:'image',label:'Zdjęcie moderatora',type:'image-file',folder:'moderators'}
      ]
    });
  }

  // Public entry point for the dedicated moderator creator in MATT STUDIO.
  window.MattOpenModeratorsManager = openModeratorsManager;

  function openBenefitsManager() {
    const esc = window.MattCMS.escape;
    openArrayManager({
      key:'moderator_benefits', title:'MODERACJA / KORZYŚCI', singular:'korzyść', fallback:extractBenefits, label:item=>item.title, deletePermission:'moderation.benefits.delete',
      livePreview:(b,{index})=>`<article class="moderator-benefit-card cms-live-benefit-card"><span class="moderator-benefit-number">${String((index>=0?index:0)+1).padStart(2,'0')}</span><div><h3>${esc(b.title||'NOWA KORZYŚĆ')}</h3><p>${esc(b.description||'Opis korzyści pojawi się tutaj.')}</p></div></article>`,
      fields:[{name:'title',label:'Nazwa korzyści',required:true},{name:'description',label:'Opis korzyści',type:'textarea',required:true}]
    });
  }

  function openCommandsManager() {
    const key = 'commands';
    const defaults = clone(window.MATT_COMMANDS_DEFAULT || []);
    let items = clone(window.MattCMS?.get(key, null) || defaults);
    const esc = window.MattCMS.escape;

    const cleanCategory = value => String(value || '').trim();
    const availableCategories = () => {
      const out = [];
      [...items, ...defaults].forEach(item => {
        const category = cleanCategory(item?.category);
        if (category && !out.includes(category)) out.push(category);
      });
      return out;
    };

    const normalizeCommand = value => {
      const next = { ...value };
      next.command = String(next.command || '').trim();
      next.description = String(next.description || '').trim();
      next.category = cleanCategory(next.category);
      next.subcategory = String(next.subcategory || '').trim();
      next.roles = Array.isArray(next.roles) ? [...new Set(next.roles)] : [];
      if (!next.command) throw new Error('Wpisz komendę.');
      if (!next.description) throw new Error('Wpisz opis komendy.');
      const categories = availableCategories();
      if (!next.category || !categories.includes(next.category)) throw new Error('Wybierz kategorię z listy.');
      if (!next.roles.length) throw new Error('Zaznacz przynajmniej jedną grupę dostępu: WIDZ, VIP lub MODERACJA.');
      return next;
    };

    const categoryGroups = () => {
      const map = new Map();
      items.forEach((item, index) => {
        const category = cleanCategory(item?.category) || 'BEZ KATEGORII';
        if (!map.has(category)) map.set(category, []);
        map.get(category).push({ item, index });
      });
      return [...map.entries()].map(([category, entries]) => ({ category, entries }));
    };

    const persistOrder = async message => {
      try {
        // Kolejność jest zapisywana od razu po strzałce. Nie tworzymy osobnego
        // backupu po każdym kliknięciu, żeby nie zapełniać 10 automatycznych kopii.
        await window.MattCMS.save(key, items, { backup:false });
        notify(message || 'Kolejność komend została zapisana.');
        if (typeof window.render === 'function') await window.render();
        refreshToolbar();
      } catch (error) {
        notify(`Nie udało się zapisać kolejności: ${error.message}`, 'error');
      }
    };

    const moveCommand = async (absoluteIndex, direction) => {
      const current = items[absoluteIndex];
      if (!current) return;
      const category = cleanCategory(current.category);
      const categoryIndices = items.map((item, index) => cleanCategory(item?.category) === category ? index : -1).filter(index => index >= 0);
      const localIndex = categoryIndices.indexOf(absoluteIndex);
      const targetLocal = localIndex + direction;
      if (localIndex < 0 || targetLocal < 0 || targetLocal >= categoryIndices.length) return;
      const targetIndex = categoryIndices[targetLocal];
      [items[absoluteIndex], items[targetIndex]] = [items[targetIndex], items[absoluteIndex]];
      drawList();
      await persistOrder('Kolejność komend w kategorii została zapisana.');
    };

    const moveCategory = async (category, direction) => {
      const groups = categoryGroups();
      const from = groups.findIndex(group => group.category === category);
      const to = from + direction;
      if (from < 0 || to < 0 || to >= groups.length) return;
      [groups[from], groups[to]] = [groups[to], groups[from]];
      items = groups.flatMap(group => group.entries.map(entry => entry.item));
      drawList();
      await persistOrder('Kolejność kategorii została zapisana.');
    };

    const roleSummary = item => {
      const roles = Array.isArray(item?.roles) ? item.roles : [];
      if (roles.includes('viewer')) return 'WIDZ / VIP / MOD';
      if (roles.includes('vip')) return roles.includes('moderator') ? 'VIP + MOD' : 'VIP';
      if (roles.includes('moderator')) return 'MOD';
      return 'BRAK ROLI';
    };

    const drawList = () => {
      const groups = categoryGroups();
      openModal('KOMENDY', `<div class="cms-manager-actions"><div class="cms-manager-action-group"><button class="cms-primary" type="button" data-command-add>+ DODAJ KOMENDĘ</button><button type="button" data-command-reset>↶ PRZYWRÓĆ Z GITHUBA</button></div><p>Kolejność zapisuje się automatycznie. Komendy przesuwasz tylko wewnątrz swojej kategorii, a całe kategorie możesz przesuwać osobnymi strzałkami.</p></div>
        <div class="cms-command-order-list">${groups.length ? groups.map((group, groupIndex) => `<section class="cms-command-order-category">
          <header><div><small>KATEGORIA ${String(groupIndex+1).padStart(2,'0')}</small><strong>${esc(group.category)}</strong><span>${group.entries.length} ${group.entries.length === 1 ? 'komenda' : 'komendy'}</span></div><div><button type="button" data-category-up="${esc(group.category)}" ${groupIndex===0?'disabled':''} title="Przesuń kategorię wyżej">↑ KATEGORIA</button><button type="button" data-category-down="${esc(group.category)}" ${groupIndex===groups.length-1?'disabled':''} title="Przesuń kategorię niżej">↓ KATEGORIA</button></div></header>
          <div class="cms-manager-list">${group.entries.map((entry, localIndex) => `<article class="cms-manager-item cms-command-order-item"><div><small>${String(localIndex+1).padStart(2,'0')}</small><div><strong>${esc(entry.item.command || 'Komenda')}</strong><span>${esc(entry.item.description || '')}</span><em>${esc(roleSummary(entry.item))}</em></div></div><div><button type="button" data-command-up="${entry.index}" ${localIndex===0?'disabled':''} title="Przesuń wyżej w tej kategorii">↑</button><button type="button" data-command-down="${entry.index}" ${localIndex===group.entries.length-1?'disabled':''} title="Przesuń niżej w tej kategorii">↓</button><button type="button" data-command-edit="${entry.index}">EDYTUJ</button>${has('cms.history.view')&&window.MattSuite?.showCmsArrayItemHistory?`<button type="button" data-command-history="${entry.index}">HISTORIA</button>`:''}${has('commands.delete')?`<button class="danger" type="button" data-command-delete="${entry.index}">DO KOSZA</button>`:''}</div></article>`).join('')}</div>
        </section>`).join('') : '<div class="cms-empty">Brak komend.</div>'}</div>`);

      const body = $('#cms-modal-body', modal);
      $('[data-command-add]', body)?.addEventListener('click', () => drawForm(-1));
      $('[data-command-reset]', body)?.addEventListener('click', () => resetCmsKey(key, 'komendy'));
      $$('[data-command-up]', body).forEach(btn => btn.addEventListener('click', () => moveCommand(Number(btn.dataset.commandUp), -1)));
      $$('[data-command-down]', body).forEach(btn => btn.addEventListener('click', () => moveCommand(Number(btn.dataset.commandDown), 1)));
      $$('[data-category-up]', body).forEach(btn => btn.addEventListener('click', () => moveCategory(btn.dataset.categoryUp, -1)));
      $$('[data-category-down]', body).forEach(btn => btn.addEventListener('click', () => moveCategory(btn.dataset.categoryDown, 1)));
      $$('[data-command-edit]', body).forEach(btn => btn.addEventListener('click', () => drawForm(Number(btn.dataset.commandEdit))));
      $$('[data-command-history]', body).forEach(btn => btn.addEventListener('click', () => { const i=Number(btn.dataset.commandHistory); window.MattSuite?.showCmsArrayItemHistory?.(key,i,items[i],items[i]?.command||`Komenda ${i+1}`); }));
      $$('[data-command-delete]', body).forEach(btn => btn.addEventListener('click', async () => {
        if(!has('commands.delete')) return;
        const index = Number(btn.dataset.commandDelete);
        const item = clone(items[index]);
        if (!item || !confirm(`Przenieść komendę ${item.command || ''} do kosza?`)) return;
        const next = clone(items);
        if(window.MattSuite?.trashCmsArrayItem) await window.MattSuite.trashCmsArrayItem(key,item,index,item.command||'Komenda');
        next.splice(index, 1);
        try {
          await window.MattCMS.save(key, next);
          items = next;
          notify('Komenda została przeniesiona do kosza.');
          await rerender(drawList);
        } catch (error) { notify(`Błąd usuwania: ${error.message}`, 'error'); }
      }));
    };

    const drawForm = index => {
      const isEdit = index >= 0;
      const current = isEdit ? clone(items[index]) : {};
      const categories = availableCategories();
      const fields = [
        {name:'command',label:'Komenda',required:true,placeholder:'np. !discord'},
        {name:'description',label:'Opis',type:'textarea',required:true},
        {name:'category',label:'Kategoria',type:'select',required:true,options:[{value:'',label:'— WYBIERZ KATEGORIĘ —'},...categories.map(category=>({value:category,label:category}))]},
        {name:'subcategory',label:'Podkategoria (opcjonalnie)'},
        {name:'roles',label:'Dostęp dla',type:'roles'}
      ];

      openModal(isEdit ? 'EDYTUJ KOMENDĘ' : 'DODAJ KOMENDĘ', `<form id="cms-command-form" class="cms-form cms-command-form">${fields.map(field=>fieldHtml(field,current[field.name])).join('')}
        <section class="cms-command-live-preview"><div class="cms-command-live-preview-head"><div><small>PODGLĄD NA ŻYWO</small><strong>Tak komenda będzie wyglądała na stronie</strong></div><span>Zmiany w podglądzie nie zapisują się do momentu kliknięcia ZAPISZ.</span></div><div class="cms-command-preview-stage" data-command-preview></div></section>
        <div class="cms-form-actions"><button type="button" data-back>← WRÓĆ</button><button class="cms-primary" type="submit">ZAPISZ</button></div></form>`);

      const form = $('#cms-command-form', modal);
      if (!isEdit) {
        const route = currentRoute();
        const roleInputs = [...form.querySelectorAll('input[name="roles"]')];
        roleInputs.forEach(input => {
          input.checked = route === 'moderator/commands' ? input.value === 'moderator' : true;
        });
      }

      const renderPreview = () => {
        const value = {
          command: String(form.elements.command?.value || '!komenda').trim() || '!komenda',
          description: String(form.elements.description?.value || 'Tutaj pojawi się opis komendy.').trim() || 'Tutaj pojawi się opis komendy.',
          category: String(form.elements.category?.value || '').trim(),
          subcategory: String(form.elements.subcategory?.value || '').trim(),
          roles: $$('input[name="roles"]:checked', form).map(input => input.value)
        };
        const stage = $('[data-command-preview]', form);
        if (!stage) return;
        if (window.MattCommandUI?.commandCard) {
          stage.innerHTML = window.MattCommandUI.commandCard(value);
        } else {
          const tier = value.roles.includes('viewer') ? 'shared' : value.roles.includes('vip') ? 'vip' : value.roles.includes('moderator') ? 'moderator' : 'shared';
          stage.innerHTML = `<article class="command command-${tier}"><div class="command-top"><code>${esc(value.command)}</code><div class="command-badges"></div></div><span>${esc(value.description)}</span></article>`;
        }
      };

      form.addEventListener('input', renderPreview);
      form.addEventListener('change', renderPreview);
      renderPreview();
      window.MattSuite?.attachFormAutosave?.(form,`commands:${isEdit?index:'new'}`,{label:isEdit?`Edycja ${current.command||'komendy'}`:'Nowa komenda'});
      $('[data-back]', form)?.addEventListener('click', drawList);

      form.addEventListener('submit', async event => {
        event.preventDefault();
        const submit = $('button[type="submit"]', form);
        if (submit) { submit.disabled = true; submit.textContent = 'ZAPISYWANIE…'; }
        try {
          const value = normalizeCommand(parseFields(form, fields));
          let next = clone(items);

          if (isEdit) {
            // Jeśli zmieniono kategorię, komenda trafia na koniec nowej kategorii,
            // dzięki czemu kategorie nigdy się nie przeplatają w tablicy danych.
            const oldCategory = cleanCategory(next[index]?.category);
            if (oldCategory !== value.category) {
              next.splice(index, 1);
              let lastTarget = -1;
              next.forEach((item, itemIndex) => { if (cleanCategory(item?.category) === value.category) lastTarget = itemIndex; });
              if (lastTarget >= 0) next.splice(lastTarget + 1, 0, value);
              else next.push(value);
            } else {
              next[index] = value;
            }
          } else {
            // Nowa komenda pojawia się na końcu wybranej kategorii, a nie na końcu
            // całej tablicy. To naprawia przypadki, w których była zapisana,
            // ale trafiała w nieoczekiwane miejsce na stronie.
            let lastTarget = -1;
            next.forEach((item, itemIndex) => { if (cleanCategory(item?.category) === value.category) lastTarget = itemIndex; });
            if (lastTarget >= 0) next.splice(lastTarget + 1, 0, value);
            else next.push(value);
          }

          await window.MattCMS.save(key, next);
          items = next;
          window.MattSuite?.clearFormAutosave?.(form);
          notify(isEdit ? 'Komenda została zapisana.' : 'Nowa komenda została dodana.');
          await rerender(drawList);
        } catch (error) {
          notify(`Błąd zapisu: ${error.message}`, 'error');
          if (submit) { submit.disabled = false; submit.textContent = 'ZAPISZ'; }
        }
      });
    };

    drawList();
  }


  function openDownloadsManager() {
    if (!isAdmin() && !has('downloads.create') && !has('downloads.edit') && !has('downloads.reorder') && !has('downloads.publish')) return;
    const esc = window.MattCMS?.escape || (v => String(v || ''));
    const baseItems = clone(window.MattDownloads?.baseItems || []);
    let config = clone(window.MattDownloads?.getConfig?.() || { order: [], overrides: {}, hidden: [], custom: [], visibility: {}, notes: {} });
    config.order = Array.isArray(config.order) ? config.order.map(String) : [];
    config.overrides = config.overrides && typeof config.overrides === 'object' ? config.overrides : {};
    config.hidden = Array.isArray(config.hidden) ? config.hidden.map(String) : [];
    config.custom = Array.isArray(config.custom) ? config.custom : [];
    config.visibility = config.visibility && typeof config.visibility === 'object' && !Array.isArray(config.visibility) ? config.visibility : {};
    config.notes = config.notes && typeof config.notes === 'object' && !Array.isArray(config.notes) ? config.notes : {};
    const canCreate = has('downloads.create');
    const canEdit = has('downloads.edit');
    const canDelete = has('downloads.delete');
    const canReorder = has('downloads.reorder');
    const canPublish = has('downloads.publish');
    const canNotes = has('downloads.notes.manage');

    const baseMap = new Map(baseItems.map(item => [String(item.id), item]));
    const customMap = () => new Map(config.custom.map(item => [String(item.id), item]));
    const hiddenSet = () => new Set(config.hidden.map(String));

    const visibleItems = () => {
      const hidden = hiddenSet();
      const list = [];
      baseItems.forEach(base => {
        if (hidden.has(String(base.id))) return;
        list.push({ ...base, ...(config.overrides[String(base.id)] || {}), id:String(base.id), source:'github' });
      });
      config.custom.forEach(item => {
        if (!item || hidden.has(String(item.id))) return;
        list.push({ ...item, id:String(item.id), source:'cms' });
      });
      const order = new Map(config.order.map((id,index)=>[String(id),index]));
      list.sort((a,b)=>(order.has(a.id)?order.get(a.id):100000)-(order.has(b.id)?order.get(b.id):100000));
      return list;
    };

    const normalizeOrder = () => {
      const ids = visibleItems().map(item => String(item.id));
      config.order = [...ids, ...config.order.filter(id => !ids.includes(String(id)))];
    };

    const save = async (message, redraw = true) => {
      try {
        normalizeOrder();
        await window.MattCMS.save('downloads_config', config);
        notify(message);
        if (redraw) draw(); else await rerender(draw);
      } catch (error) { notify(`Błąd zapisu: ${error.message}`, 'error'); }
    };


    const draw = () => {
      const visible = visibleItems();
      const hiddenBase = baseItems.filter(item => hiddenSet().has(String(item.id)));
      openModal('DO POBRANIA — PLIKI', `<div class="cms-manager-actions"><div class="cms-manager-action-group">
        ${canCreate?'<button class="cms-primary" type="button" data-add-download>+ DODAJ PLIK</button>':''}
        ${canReorder?'<button type="button" data-save-order>✓ ZAPISZ KOLEJNOŚĆ</button>':''}
        ${canEdit?'<button type="button" data-reset-downloads>↶ WSZYSTKO Z GITHUBA</button>':''}
      </div><p>Nowe pliki wybierasz z dysku. Możesz też zmienić opis, kategorię, podmienić istniejący plik lub zmienić kolejność wyświetlania.</p></div>
      <div class="cms-manager-list">${visible.length ? visible.map((item,index)=>`<article class="cms-manager-item cms-download-manager-item"><div><small>${String(index+1).padStart(2,'0')} / ${esc(String(item.type || window.MattDownloads?.typeFromHref?.(item.href) || 'PLIK').toUpperCase())} / ${item.source==='github'?'GITHUB':'CMS'}</small><div><strong>${esc(item.title || 'Plik')}</strong><span>${esc([item.sizeLabel,item.category].filter(Boolean).join(' • '))} · ${esc(String(config.visibility?.[String(item.id)]?.visibility || 'public').toUpperCase())}</span></div></div><div>${canReorder?`<button type="button" data-download-up="${esc(item.id)}" ${index===0?'disabled':''}>↑</button><button type="button" data-download-down="${esc(item.id)}" ${index===visible.length-1?'disabled':''}>↓</button>`:''}${canEdit?`<button type="button" data-edit-download="${esc(item.id)}">EDYTUJ</button>`:''}${item.source==='github'&&canEdit?`<button type="button" data-reset-download="${esc(item.id)}" ${config.overrides[item.id]?'':'disabled'}>↶ GITHUB</button>`:''}${canDelete?`<button class="danger" type="button" data-delete-download="${esc(item.id)}">DO KOSZA</button>`:''}</div></article>`).join('') : '<div class="cms-empty">Brak plików do pobrania. Dodaj pierwszy.</div>'}</div>
      ${hiddenBase.length?`<section class="cms-download-hidden"><header><strong>UKRYTE PLIKI Z GITHUBA</strong></header><div class="cms-manager-list">${hiddenBase.map(item=>`<article class="cms-manager-item"><div><small>UKRYTY</small><strong>${esc(item.title)}</strong></div><div>${canDelete?`<button type="button" data-restore-download="${esc(item.id)}">PRZYWRÓĆ</button>`:'<span class="cms-muted">Brak uprawnienia</span>'}</div></article>`).join('')}</div></section>`:''}`);

      $('[data-add-download]', modal)?.addEventListener('click', () => edit(null));
      $('[data-save-order]', modal)?.addEventListener('click', () => save('Kolejność plików została zapisana.', false));
      $('[data-reset-downloads]', modal)?.addEventListener('click', async () => {
        if (!canEdit) return notify('Brak uprawnienia do edycji plików.', 'error');
        if (!confirm('Przywrócić całą sekcję plików do wersji z GitHuba? Własne pliki CMS znikną z listy, ale backup zachowa konfigurację.')) return;
        try { await window.MattCMS.remove('downloads_config'); notify('Przywrócono pliki z GitHuba.'); await rerender(draw); }
        catch(error){ notify(error.message,'error'); }
      });

      $$('[data-download-up]', modal).forEach(btn => btn.addEventListener('click', () => move(btn.dataset.downloadUp, -1)));
      $$('[data-download-down]', modal).forEach(btn => btn.addEventListener('click', () => move(btn.dataset.downloadDown, 1)));
      $$('[data-edit-download]', modal).forEach(btn => btn.addEventListener('click', () => edit(btn.dataset.editDownload)));
      $$('[data-reset-download]', modal).forEach(btn => btn.addEventListener('click', async () => {
        const id=String(btn.dataset.resetDownload); delete config.overrides[id]; config.hidden=config.hidden.filter(x=>String(x)!==id); await save('Przywrócono dane pliku z GitHuba.');
      }));
      $$('[data-delete-download]', modal).forEach(btn => btn.addEventListener('click', async () => {
        if (!canDelete) return;
        const id=String(btn.dataset.deleteDownload); const base=baseMap.has(id);
        const item=visibleItems().find(x=>String(x.id)===id);
        if (!confirm(`Przenieść „${item?.title || 'ten plik'}” do kosza?`)) return;
        if (window.MattSuite?.trashDownloadItem) await window.MattSuite.trashDownloadItem(item, { base, config: clone(config) });
        if (base) {
          if (!config.hidden.includes(id)) config.hidden.push(id);
        } else {
          config.custom=config.custom.filter(x=>String(x.id)!==id);
        }
        config.order=config.order.filter(x=>String(x)!==id);
        delete config.visibility[id]; delete config.notes[id];
        await save('Plik został przeniesiony do kosza.');
      }));
      $$('[data-restore-download]', modal).forEach(btn => btn.addEventListener('click', async () => {
        if (!canDelete) return notify('Brak uprawnienia do przywracania usuniętych plików.', 'error');
        const id=String(btn.dataset.restoreDownload); config.hidden=config.hidden.filter(x=>String(x)!==id); if(!config.order.includes(id))config.order.push(id); await save('Plik został przywrócony.');
      }));
    };

    const move = (id, direction) => {
      const list=visibleItems(); const index=list.findIndex(x=>String(x.id)===String(id)); const target=index+direction;
      if(index<0||target<0||target>=list.length)return;
      [list[index],list[target]]=[list[target],list[index]];
      config.order=list.map(x=>String(x.id));
      draw();
    };

    const downloadPreviewIcon = type => { const t=String(type||'PLIK').toUpperCase(); if(t==='ZIP')return '🗜'; if(t==='INI')return '⚙'; if(t==='TXT')return '≡'; if(t==='PDF')return 'PDF'; return '↓'; };
    const downloadPreviewHtml = item => { const meta=[item.sizeLabel,item.category].filter(Boolean).join(' • '); return `<article class="downloads-card cms-live-download-card"><div class="downloads-card-icon">${esc(downloadPreviewIcon(item.type))}</div><div class="downloads-card-main"><div class="downloads-card-topline"><span class="downloads-type">${esc(String(item.type||'PLIK').toUpperCase())}</span><span class="downloads-meta">${esc(meta)}</span></div><h2>${esc(item.title||'NOWY PLIK')}</h2><p>${esc(item.description||'Opis pliku pojawi się tutaj.')}</p><div class="downloads-actions"><span class="downloads-primary">POBIERZ PLIK ↓</span>${item.secondaryHref||item.secondaryLabel?`<span class="downloads-secondary">${esc(item.secondaryLabel||'ZOBACZ WIĘCEJ')} →</span>`:''}</div></div><div class="downloads-card-number">01</div></article>`; };

    const edit = (id) => {
      id = id ? String(id) : '';
      if ((id && !canEdit) || (!id && !canCreate)) return;
      const base = id ? baseMap.get(id) : null;
      const custom = id ? customMap().get(id) : null;
      const current = clone(base ? { ...base, ...(config.overrides[id] || {}) } : (custom || {
        id:'', title:'', description:'', category:'', type:'', sizeLabel:'', href:'', storagePath:'', fileName:'', secondaryHref:'', secondaryLabel:''
      }));
      const isNew=!id;
      const editLockResource = !isNew ? `downloads:${id}` : '';
      if (editLockResource && window.MattSuite?.acquireEditLock) {
        window.MattSuite.acquireEditLock(editLockResource, current.title || 'Plik do pobrania').then(ok => { if (!ok) draw(); });
      }
      openModal(isNew?'DODAJ PLIK DO POBRANIA':'EDYTUJ PLIK DO POBRANIA', `<form id="cms-download-form" class="cms-form">
        ${cmsLivePreviewShell('TAK KARTA PLIKU BĘDZIE WYGLĄDAŁA NA STRONIE')}
        <label class="cms-field"><span>Nazwa wyświetlana</span><input name="title" required maxlength="120" value="${esc(current.title||'')}"></label>
        <label class="cms-field"><span>Opis</span><textarea name="description" rows="5" maxlength="700" required>${esc(current.description||'')}</textarea></label>
        <div class="cms-form-grid two">
          <label class="cms-field"><span>Kategoria</span><input name="category" maxlength="80" placeholder="Np. TWITCH, DBD, RESHADE" value="${esc(current.category||'')}"></label>
          <label class="cms-field"><span>Typ pliku</span><input name="type" maxlength="10" placeholder="Uzupełni się z pliku" value="${esc(current.type||'')}"></label>
        </div>
        <label class="cms-field"><span>${isNew?'Plik z dysku':'Podmień plik (opcjonalnie)'}</span><div class="cms-download-file-row"><label class="cms-download-file-button">📁 WYBIERZ PLIK<input type="file" name="file" ${isNew?'required':''} hidden></label><span data-download-file-name>${esc(current.fileName || (current.href ? decodeURIComponent(String(current.href).split('?')[0].split('/').pop()||'Aktualny plik') : 'Nie wybrano pliku'))}</span></div><small>Maksymalnie 50 MB. Przy edycji możesz zostawić obecny plik bez zmian.</small></label>
        <div class="cms-form-grid two">
          <label class="cms-field"><span>Dodatkowy przycisk — tekst (opcjonalnie)</span><input name="secondaryLabel" maxlength="40" placeholder="Np. ZOBACZ REGULAMIN" value="${esc(current.secondaryLabel||'')}"></label>
          <label class="cms-field"><span>Dodatkowy przycisk — link (opcjonalnie)</span><input name="secondaryHref" placeholder="#/rules/twitch lub https://..." value="${esc(current.secondaryHref||'')}"></label>
        </div>
        <section class="cms-workflow-box">
          <div class="cms-form-grid two">
            <label class="cms-field"><span>Widoczność</span><select name="visibility" ${canPublish?'':'disabled'}>${[['public','Publiczny'],['draft','Szkic'],['hidden','Ukryty'],['scheduled','Zaplanowany']].map(([v,l])=>`<option value="${v}" ${String(config.visibility?.[id]?.visibility||'public')===v?'selected':''}>${l}</option>`).join('')}</select></label>
            <label class="cms-field"><span>Publikacja zaplanowana</span><input type="datetime-local" name="workflowPublishAt" value="${esc(config.visibility?.[id]?.publishAt||'')}" ${canPublish?'':'disabled'}></label>
          </div>
          <label class="cms-field"><span>Notatka wewnętrzna</span><textarea name="moderatorNote" ${canNotes?'':'disabled'} placeholder="Informacja tylko dla moderatorów i administratora">${esc(config.notes?.[id]||'')}</textarea></label>
        </section>
        ${current.href?`<div class="cms-download-current"><small>AKTUALNY PLIK</small><a href="${esc(current.href)}" target="_blank" rel="noopener">${esc(current.fileName || current.href)}</a></div>`:''}
        <div class="cms-form-actions"><button type="button" data-back>← WRÓĆ</button><button class="cms-primary" type="submit">${isNew?'DODAJ PLIK':'ZAPISZ ZMIANY'}</button></div>
      </form>`);
      const form=$('#cms-download-form',modal); const input=form.elements.file; const label=$('[data-download-file-name]',form);
      const refreshDownloadPreview=()=>{const host=$('[data-cms-generic-live]',form);if(!host)return;const value={...current,title:String(form.elements.title?.value||'').trim(),description:String(form.elements.description?.value||'').trim(),category:String(form.elements.category?.value||'').trim(),type:String(form.elements.type?.value||'').trim().toUpperCase(),secondaryLabel:String(form.elements.secondaryLabel?.value||'').trim(),secondaryHref:String(form.elements.secondaryHref?.value||'').trim()};const file=input?.files?.[0];if(file&&!value.type)value.type=String(file.name.split('.').pop()||'PLIK').toUpperCase();if(file)value.sizeLabel=cmsPrettyBytes(file.size);host.innerHTML=downloadPreviewHtml(value);};
      form.addEventListener('input',refreshDownloadPreview);form.addEventListener('change',refreshDownloadPreview);
      input?.addEventListener('change',()=>{const file=input.files?.[0];if(file)label.textContent=`${file.name} • ${cmsPrettyBytes(file.size)}`;refreshDownloadPreview();});
      refreshDownloadPreview();
      $('[data-back]',form)?.addEventListener('click',async()=>{
        if(editLockResource && window.MattSuite?.releaseEditLock) await window.MattSuite.releaseEditLock(editLockResource);
        draw();
      });
      form.addEventListener('submit',async e=>{
        e.preventDefault(); const submit=$('button[type="submit"]',form); submit.disabled=true; submit.textContent='ZAPISYWANIE…';
        try {
          const file=input.files?.[0]||null;
          let next={...current,
            title:String(form.elements.title.value||'').trim(),
            description:String(form.elements.description.value||'').trim(),
            category:String(form.elements.category.value||'').trim()||'PLIK',
            type:String(form.elements.type.value||'').trim().toUpperCase(),
            secondaryLabel:String(form.elements.secondaryLabel.value||'').trim(),
            secondaryHref:String(form.elements.secondaryHref.value||'').trim()
          };
          if(isNew && !file)throw new Error('Wybierz plik z dysku.');
          if(file){
            submit.textContent='WYSYŁANIE PLIKU…';
            const uploaded=await uploadCmsDownload(file,next.title||file.name);
            next={...next,...uploaded};
            if(!String(form.elements.type.value||'').trim())next.type=uploaded.type;
          }
          if(!next.href)throw new Error('Brakuje pliku do pobrania.');
          if(!next.type)next.type=window.MattDownloads?.typeFromHref?.(next.href)||'PLIK';
          let finalId = id;
          if(base){
            const override={};
            ['title','description','category','type','sizeLabel','href','storagePath','fileName','secondaryHref','secondaryLabel'].forEach(key=>{
              const bv=base[key]??''; const nv=next[key]??''; if(String(bv)!==String(nv))override[key]=nv;
            });
            if(Object.keys(override).length)config.overrides[id]=override; else delete config.overrides[id];
            config.hidden=config.hidden.filter(x=>String(x)!==id);
          }else{
            const itemId=id||`download-${slugify(next.title||next.fileName||'plik')}-${Date.now()}`;
            finalId=itemId; next.id=itemId; const idx=config.custom.findIndex(x=>String(x.id)===itemId);
            if(idx>=0)config.custom[idx]=next;else config.custom.push(next);
            if(!config.order.includes(itemId))config.order.push(itemId);
          }
          if (canPublish) {
            const visibility=String(form.elements.visibility?.value||'public');
            const publishAt=String(form.elements.workflowPublishAt?.value||'');
            if(visibility==='scheduled'&&!publishAt) throw new Error('Dla zaplanowanej publikacji podaj datę i godzinę.');
            config.visibility[String(finalId)]={visibility,publishAt};
          } else if (isNew) {
            config.visibility[String(finalId)]={visibility:'draft',publishAt:''};
          }
          if (canNotes) config.notes[String(finalId)]=String(form.elements.moderatorNote?.value||'').trim();
          await save(isNew?'Plik został dodany.':'Plik został zaktualizowany.',false);
          if (editLockResource && window.MattSuite?.releaseEditLock) await window.MattSuite.releaseEditLock(editLockResource);
        }catch(error){notify(error.message,'error');submit.disabled=false;submit.textContent=isNew?'DODAJ PLIK':'ZAPISZ ZMIANY';}
      });
    };

    draw();
  }

  function openTopicsManager() {
    let topics = clone(window.MattCMS?.get('contact_topics', null) || extractTopics());
    const draw = () => {
      openModal('WNIOSKI / KONTAKT — TEMATY', `<div class="cms-manager-actions"><div class="cms-manager-action-group"><button class="cms-primary" data-add-topic>+ DODAJ TEMAT</button><button data-reset-topics>↶ PRZYWRÓĆ Z GITHUBA</button></div><p>Tematy pojawiają się w polu wyboru formularza kontaktowego.</p></div><div class="cms-manager-list">${topics.map((topic,index)=>`<article class="cms-manager-item"><div><small>${String(index+1).padStart(2,'0')}</small><strong>${window.MattCMS.escape(topic)}</strong></div><div><button data-edit-topic="${index}">EDYTUJ</button>${has('cms.history.view')&&window.MattSuite?.showCmsArrayItemHistory?`<button data-history-topic="${index}">HISTORIA</button>`:''}${has('contact.topics.delete')?`<button class="danger" data-delete-topic="${index}">DO KOSZA</button>`:''}</div></article>`).join('')}</div>`);
      const body = $('#cms-modal-body', modal);
      $('[data-add-topic]', body).addEventListener('click', () => editTopic(-1));
      $('[data-reset-topics]', body).addEventListener('click', () => resetCmsKey('contact_topics', 'tematy formularza'));
      $$('[data-edit-topic]', body).forEach(b=>b.addEventListener('click',()=>editTopic(Number(b.dataset.editTopic))));
      $$('[data-history-topic]', body).forEach(b=>b.addEventListener('click',()=>{const i=Number(b.dataset.historyTopic);window.MattSuite?.showCmsArrayItemHistory?.('contact_topics',i,topics[i],String(topics[i]||`Temat ${i+1}`));}));
      $$('[data-delete-topic]', body).forEach(b=>b.addEventListener('click',async()=>{
        if(!has('contact.topics.delete')) return;
        const i=Number(b.dataset.deleteTopic); const removed=topics[i]; if(!confirm(`Przenieść temat „${removed}” do kosza?`)) return;
        if(window.MattSuite?.trashCmsArrayItem) await window.MattSuite.trashCmsArrayItem('contact_topics',removed,i,String(removed||'Temat kontaktu')); topics.splice(i,1);
        try{await window.MattCMS.save('contact_topics',topics); notify('Temat przeniesiony do kosza.'); await rerender(draw);}catch(e){notify(e.message,'error');}
      }));
    };
    const editTopic = index => {
      const value=index>=0?topics[index]:'';
      openModal(index>=0?'EDYTUJ TEMAT':'DODAJ TEMAT', `<form id="cms-topic-form" class="cms-form">${cmsLivePreviewShell('TAK BĘDZIE WYGLĄDAŁO POLE WYBORU TEMATU')}<label class="cms-field"><span>Nazwa tematu</span><input name="topic" required value="${window.MattCMS.escape(value)}"></label><div class="cms-form-actions"><button type="button" data-back>← WRÓĆ</button><button class="cms-primary" type="submit">ZAPISZ</button></div></form>`);
      const form=$('#cms-topic-form',modal);
      const refreshTopicPreview=()=>{const draft=[...topics];const v=String(form.elements.topic?.value||'').trim()||'Nowy temat';if(index>=0)draft[index]=v;else draft.push(v);const host=$('[data-cms-generic-live]',form);if(host)host.innerHTML=`<div class="contact-form cms-live-contact-preview"><label><span>TEMAT WIADOMOŚCI</span><select><option>Wybierz temat</option>${draft.map(t=>`<option${t===v?' selected':''}>${window.MattCMS.escape(t)}</option>`).join('')}</select></label></div>`;};
      form.addEventListener('input',refreshTopicPreview);refreshTopicPreview();
      $('[data-back]',form).addEventListener('click',draw); form.addEventListener('submit',async e=>{e.preventDefault();const v=form.elements.topic.value.trim();if(index>=0)topics[index]=v;else topics.push(v);try{await window.MattCMS.save('contact_topics',topics);notify('Tematy zapisane.');await rerender(draw);}catch(err){notify(err.message,'error');}});
    };
    draw();
  }


  function openDiscordJoinManager() {
    const esc = window.MattCMS.escape;
    const canJoinBase = () => has('discord.join.manage');
    const canJoinMessages = () => has('discord.join.messages.manage');
    const canJoinMembers = () => has('discord.join.members.manage');
    const canJoinMembersBulk = () => canJoinMembers() && has('discord.join.members.bulk');
    const canJoinPreview = () => canJoinBase() || canJoinMessages() || canJoinMembers();
    if (!canJoinPreview()) return;
    const openDiscordModal = (title, html) => {
      openModal(title, html);
      $('.cms-modal', modal)?.classList.add('cms-modal-discord');
    };

    const buildDiscordServerPreviewHtml = draft => {
      const pagePreview = document.getElementById('discord-preview');
      if (pagePreview) pagePreview.id = 'discord-preview-page-source';
      const temp = document.createElement('section');
      temp.id = 'discord-preview';
      temp.className = 'discord-preview-section';
      temp.setAttribute('aria-hidden', 'true');
      temp.style.cssText = 'position:fixed;left:-20000px;top:0;width:1100px;visibility:hidden;pointer-events:none';
      document.body.appendChild(temp);
      try {
        window.MattCMS?.renderDiscordJoinPreview?.(clone(draft));
        return temp.innerHTML;
      } catch (error) {
        return `<div class="cms-empty">Nie udało się zbudować podglądu: ${esc(error?.message || 'nieznany błąd')}</div>`;
      } finally {
        temp.remove();
        if (pagePreview) pagePreview.id = 'discord-preview';
      }
    };

    const renderDiscordServerLive = (root, draft) => {
      const host = $('[data-discord-server-live]', root);
      if (!host) return;
      host.innerHTML = buildDiscordServerPreviewHtml(draft);
    };

    const buildDiscordBubblePreviewHtml = item => {
      const pageWrap = document.getElementById('discord-custom-bubbles');
      if (pageWrap) pageWrap.id = 'discord-custom-bubbles-page-source';
      const temp = document.createElement('div');
      temp.id = 'discord-custom-bubbles';
      temp.className = 'discord-custom-bubbles';
      temp.setAttribute('aria-hidden', 'true');
      temp.style.cssText = 'position:fixed;left:-20000px;top:0;width:900px;visibility:hidden;pointer-events:none';
      document.body.appendChild(temp);
      try {
        window.MattCMS?.renderDiscordJoinBubbles?.([clone(item)]);
        return temp.innerHTML;
      } catch (error) {
        return `<div class="cms-empty">Nie udało się zbudować podglądu: ${esc(error?.message || 'nieznany błąd')}</div>`;
      } finally {
        temp.remove();
        if (pageWrap) pageWrap.id = 'discord-custom-bubbles';
      }
    };

    const liveServerPanel = (compact = false) => `<section class="cms-discord-live-panel${compact ? ' is-compact' : ''}">
      <header><div><small>PODGLĄD NA ŻYWO</small><strong>TAK BĘDZIE WYGLĄDAŁ PODGLĄD DISCORDA</strong></div><span>Zmiany w formularzu są tylko podglądem, dopóki nie klikniesz ZAPISZ.</span></header>
      <div class="cms-discord-live-stage"><section class="discord-preview-section" data-discord-server-live></section></div>
    </section>`;
    const drawHub = () => {
      openDiscordModal('DISCORD — PODGLĄD I KOMUNIKATY', `<div class="cms-manager-actions"><div class="cms-manager-action-group">${canJoinBase()?'<button class="cms-primary" data-open-bubbles>▰ KOMUNIKATY</button>':''}${canJoinPreview()?'<button class="cms-primary" data-open-preview>◫ PODGLĄD DISCORDA</button>':''}</div><p>Zakres edycji zależy od przydzielonych uprawnień. Wiadomości i lista osób mogą być delegowane niezależnie od pozostałych ustawień podglądu.</p></div>
      <div class="cms-feature-grid">${canJoinBase()?'<article class="cms-feature-card"><span>01</span><div><strong>KOMUNIKATY NAD PODGLĄDEM</strong><p>Dodawaj komunikaty, zmieniaj ich kolejność, kolor, ikonę, treść i przycisk.</p></div><button data-open-bubbles>EDYTUJ →</button></article>':''}${canJoinPreview()?'<article class="cms-feature-card"><span>02</span><div><strong>PODGLĄD SERWERA</strong><p>Kategorie, wiadomości i osoby są dostępne zgodnie z osobnymi uprawnieniami moderatora.</p></div><button data-open-preview>EDYTUJ →</button></article>':''}</div>`);
      const body=$('#cms-modal-body',modal);
      $$('[data-open-bubbles]',body).forEach(b=>b.addEventListener('click',openBubbles));
      $$('[data-open-preview]',body).forEach(b=>b.addEventListener('click',openPreview));
    };

    const openBubbles = () => {
      if (!canJoinBase()) return drawHub();
      let items = clone(window.MattCMS?.get('discord_join_bubbles', null) || extractDiscordJoinBubbles());
      const move=(from,to)=>{if(to<0||to>=items.length)return;const [x]=items.splice(from,1);items.splice(to,0,x);draw();};
      const save=async(message)=>{try{await window.MattCMS.save('discord_join_bubbles',items);window.MattCMS.renderDiscordJoinBubbles(items);notify(message);draw();}catch(e){notify(`Błąd zapisu: ${e.message}`,'error');}};
      const draw=()=>{
        openDiscordModal('DISCORD — KOMUNIKATY', `<div class="cms-manager-actions"><div class="cms-manager-action-group"><button data-hub>← PODGLĄD / KOMUNIKATY</button><button class="cms-primary" data-add>+ DODAJ KOMUNIKAT</button><button data-save-order>✓ ZAPISZ KOLEJNOŚĆ</button><button data-reset>↶ Z GITHUBA</button></div><p>Każdy komunikat może mieć własny kolor, ikonę, tekst wyróżniony i przycisk. Pusty link przycisku oznacza główny link Discord z ustawień strony.</p></div><div class="cms-manager-list">${items.length?items.map((x,i)=>`<article class="cms-manager-item"><div><small>${String(i+1).padStart(2,'0')} / ${esc(String(x.style||'red').toUpperCase())}</small><strong>${esc(x.title||'KOMUNIKAT')} ${x.highlight?`<em>${esc(x.highlight)}</em>`:''}</strong></div><div><button data-up="${i}" ${i===0?'disabled':''}>↑</button><button data-down="${i}" ${i===items.length-1?'disabled':''}>↓</button><button data-edit="${i}">EDYTUJ</button><button class="danger" data-delete="${i}">DO KOSZA</button></div></article>`).join(''):'<div class="cms-empty">Brak komunikatów. Dodaj pierwszy.</div>'}</div>`);
        const body=$('#cms-modal-body',modal);
        $('[data-hub]',body).addEventListener('click',drawHub);$('[data-add]',body).addEventListener('click',()=>edit(-1));$('[data-save-order]',body).addEventListener('click',()=>save('Kolejność komunikatów zapisana.'));$('[data-reset]',body).addEventListener('click',()=>resetCmsKey('discord_join_bubbles','komunikaty strony Discord'));
        $$('[data-up]',body).forEach(b=>b.addEventListener('click',()=>move(Number(b.dataset.up),Number(b.dataset.up)-1)));$$('[data-down]',body).forEach(b=>b.addEventListener('click',()=>move(Number(b.dataset.down),Number(b.dataset.down)+1)));$$('[data-edit]',body).forEach(b=>b.addEventListener('click',()=>edit(Number(b.dataset.edit))));$$('[data-delete]',body).forEach(b=>b.addEventListener('click',async()=>{const i=Number(b.dataset.delete);if(!confirm(`Usunąć komunikat „${items[i]?.title||''}”?`))return;items.splice(i,1);await save('Komunikat usunięty.');}));
      };
      const edit=index=>{
        const cur=index>=0?{accentColor:'#ef2b2d',backgroundColor:'#241315',textColor:'#c9cbd1',...items[index]}:{icon:'⚙',kicker:'',title:'',highlight:'',description:'',emphasis:'',buttonText:'',buttonUrl:'',style:'red',accentColor:'#ef2b2d',backgroundColor:'#241315',textColor:'#c9cbd1'};
        const fields=[
          {name:'style',label:'Wygląd komunikatu',type:'select',options:[
            {value:'red',label:'Czerwony / MATT\'S WORLD'},
            {value:'discord',label:'Fioletowy / Discord'},
            {value:'dark',label:'Ciemny / neutralny'},
            {value:'green',label:'Zielony / pozytywny'},
            {value:'custom',label:'WŁASNE KOLORY'}
          ]},
          {name:'accentColor',label:'Własny kolor akcentu',type:'color',help:'Używany po wybraniu „WŁASNE KOLORY”.'},
          {name:'backgroundColor',label:'Własny kolor tła',type:'color',help:'Używany po wybraniu „WŁASNE KOLORY”.'},
          {name:'textColor',label:'Własny kolor tekstu',type:'color',help:'Używany po wybraniu „WŁASNE KOLORY”.'},
          {name:'icon',label:'Ikona / emoji'},
          {name:'kicker',label:'Mały nagłówek'},
          {name:'title',label:'Tytuł',required:true},
          {name:'highlight',label:'Wyróżniony fragment tytułu',help:'Np. #konfiguracja-tickets — będzie w kolorze akcentu.'},
          {name:'description',label:'Główny opis',type:'textarea',required:true},
          {name:'emphasis',label:'Dodatkowe wyróżnienie na dole',type:'textarea'},
          {name:'buttonText',label:'Tekst przycisku'},
          {name:'buttonUrl',label:'Link przycisku',help:'Zostaw puste, aby użyć głównego linku do Discorda.'}
        ];
        openDiscordModal(index>=0?'EDYTUJ KOMUNIKAT':'DODAJ KOMUNIKAT',`<section class="cms-discord-live-panel is-bubble"><header><div><small>PODGLĄD NA ŻYWO</small><strong>WYGLĄD KOMUNIKATU</strong></div><span>Kolory, treść, ikona i przycisk aktualizują się bez zapisywania.</span></header><div class="cms-discord-bubble-live" data-discord-bubble-live></div></section><form id="cms-discord-bubble-form" class="cms-form">${fields.map(f=>fieldHtml(f,cur[f.name])).join('')}<div class="cms-form-actions"><button type="button" data-back>← WRÓĆ</button><button class="cms-primary" type="submit">ZAPISZ</button></div></form>`);
        const form=$('#cms-discord-bubble-form',modal);
        const bubbleLive=$('[data-discord-bubble-live]',modal);
        const renderBubbleLive=()=>{
          const previewValue={...cur,...parseFields(form,fields),id:cur.id||'podglad-komunikatu'};
          if(bubbleLive) bubbleLive.innerHTML=buildDiscordBubblePreviewHtml(previewValue);
        };
        const colorNames=['accentColor','backgroundColor','textColor'];
        const syncColors=()=>{
          const custom=form.elements.style?.value==='custom';
          colorNames.forEach(name=>{
            const input=form.elements[name], field=input?.closest('.cms-field');
            if(field) field.classList.toggle('cms-color-disabled',!custom);
            if(input) input.disabled=!custom;
          });
        };
        syncColors();
        renderBubbleLive();
        form.addEventListener('input',renderBubbleLive);
        form.addEventListener('change',()=>{syncColors();renderBubbleLive();});
        $('[data-back]',form).addEventListener('click',draw);
        form.addEventListener('submit',async e=>{
          e.preventDefault();
          colorNames.forEach(name=>{if(form.elements[name]) form.elements[name].disabled=false;});
          const v={...cur,...parseFields(form,fields),id:cur.id||`komunikat-${Date.now()}`};
          if(index>=0)items[index]=v;else items.push(v);
          await save('Komunikat zapisany.');
        });
      };
      draw();
    };

    const openPreview = () => {
      if (!canJoinPreview()) return drawHub();
      let data = clone(window.MattCMS?.get('discord_join_preview', null) || extractDiscordJoinPreview());
      data.categories = Array.isArray(data.categories) ? data.categories : [];
      data.messages = Array.isArray(data.messages) ? data.messages : [];
      data.memberGroups = Array.isArray(data.memberGroups) ? data.memberGroups : [];

      const save = async (message, redraw = true) => {
        try {
          await window.MattCMS.save('discord_join_preview', data);
          window.MattCMS.renderDiscordJoinPreview(data);
          notify(message);
          if (redraw) draw();
        } catch (e) { notify(`Błąd zapisu: ${e.message}`, 'error'); }
      };

      const move = (arr, from, to) => {
        if (to < 0 || to >= arr.length || from === to) return;
        const [x] = arr.splice(from, 1);
        arr.splice(to, 0, x);
        draw();
      };

      const draw = () => {
        openDiscordModal('DISCORD — EDYCJA PODGLĄDU', `
          <div class="cms-manager-actions cms-discord-editor-toolbar">
            <div class="cms-manager-action-group">
              <button data-hub>← PODGLĄD / KOMUNIKATY</button>
              ${canJoinBase()?'<button class="cms-primary" data-general>✎ NAGŁÓWEK / USTAWIENIA</button>':''}
              ${canJoinBase()?'<button data-import>⇄ POBIERZ KANAŁY Z „OPIS KANAŁÓW”</button>':''}
              <button data-save-order>✓ ZAPISZ KOLEJNOŚĆ</button>
              ${canJoinBase()?'<button data-reset>↶ Z GITHUBA</button>':''}
            </div>
            <p>Edytor korzysta z tego samego wyglądu co strona. Podgląd poniżej pokazuje aktualny stan kategorii, kanałów, wiadomości i listy osób.</p>
          </div>
          ${liveServerPanel(false)}
          <div class="cms-preview-admin-grid cms-discord-editor-sections">
            <section>
              <header><div><small>01 / STRUKTURA SERWERA</small><strong>KATEGORIE I KANAŁY</strong></div>${canJoinBase()?'<button class="cms-primary" data-add-cat>+ KATEGORIA</button>':'<span class="cms-permission-readonly">TYLKO PODGLĄD</span>'}</header>
              ${data.categories.length ? data.categories.map((c,ci)=>`<article class="cms-preview-admin-card"><div class="cms-preview-admin-head"><div><small>KATEGORIA ${String(ci+1).padStart(2,'0')}</small><strong>${esc(c.title||'KATEGORIA')}</strong><span>${(c.channels||[]).length} kanałów</span></div><div>${canJoinBase()?`<button data-cat-up="${ci}" ${ci===0?'disabled':''}>↑</button><button data-cat-down="${ci}" ${ci===data.categories.length-1?'disabled':''}>↓</button><button data-edit-cat="${ci}">EDYTUJ</button><button class="danger" data-del-cat="${ci}">DO KOSZA</button>`:''}</div></div><div class="cms-channel-admin-list">${(c.channels||[]).map((ch,hi)=>`<article><div><span>${esc(ch.icon||'#')}</span><strong>${esc(ch.name||'kanał')}</strong><small>${ch.active?'AKTYWNY • ':''}${ch.vip?'VIP • ':''}${esc(ch.href||'')}</small></div><div>${canJoinBase()?`<button data-ch-up="${ci}:${hi}" ${hi===0?'disabled':''}>↑</button><button data-ch-down="${ci}:${hi}" ${hi===(c.channels||[]).length-1?'disabled':''}>↓</button><button data-edit-ch="${ci}:${hi}">EDYTUJ</button><button class="danger" data-del-ch="${ci}:${hi}">DO KOSZA</button>`:''}</div></article>`).join('')}${canJoinBase()?`<button class="cms-add-subitem" data-add-ch="${ci}">+ DODAJ KANAŁ</button>`:''}</div></article>`).join('') : '<div class="cms-empty">Brak kategorii. Dodaj pierwszą kategorię.</div>'}
            </section>
            <section>
              <header><div><small>02 / CZAT</small><strong>WIADOMOŚCI W PODGLĄDZIE</strong></div>${canJoinMessages()?'<button class="cms-primary" data-add-msg>+ WIADOMOŚĆ</button>':'<span class="cms-permission-readonly">TYLKO PODGLĄD</span>'}</header>
              <div class="cms-manager-list">${data.messages.length ? data.messages.map((m,i)=>`<article class="cms-manager-item"><div><small>${esc(m.date||'BEZ DATY')} • ${esc(m.time||'')}</small><strong>${esc(m.author||'Użytkownik')}</strong></div><div>${canJoinMessages()?`<button data-msg-up="${i}" ${i===0?'disabled':''}>↑</button><button data-msg-down="${i}" ${i===data.messages.length-1?'disabled':''}>↓</button><button data-edit-msg="${i}">EDYTUJ</button><button class="danger" data-del-msg="${i}">DO KOSZA</button>`:''}</div></article>`).join('') : '<div class="cms-empty">Brak wiadomości w podglądzie.</div>'}</div>
            </section>
            <section>
              <header><div><small>03 / SPOŁECZNOŚĆ</small><strong>LISTA OSÓB</strong></div>${canJoinMembers()?'<button class="cms-primary" data-add-group>+ GRUPA</button>':'<span class="cms-permission-readonly">TYLKO PODGLĄD</span>'}</header>
              ${canJoinMembersBulk() && data.memberGroups.length ? `<div class="matt-bulk-bar cms-discord-members-bulk"><strong>MASOWE OPERACJE NA OSOBACH</strong><select data-member-bulk-target aria-label="Grupa docelowa">${data.memberGroups.map((g,gi)=>`<option value="${gi}">${esc(g.title||`GRUPA ${gi+1}`)}</option>`).join('')}</select><button type="button" data-member-bulk-move>PRZENIEŚ DO GRUPY</button><button type="button" class="danger" data-member-bulk-trash>DO KOSZA</button></div>` : ''}
              ${data.memberGroups.length ? data.memberGroups.map((g,gi)=>`<article class="cms-preview-admin-card"><div class="cms-preview-admin-head"><div><small>GRUPA ${String(gi+1).padStart(2,'0')}</small><strong>${esc(g.title||'UŻYTKOWNICY')}</strong><span>${(g.members||[]).length} osób</span></div><div>${canJoinMembers()?`<button data-group-up="${gi}" ${gi===0?'disabled':''}>↑</button><button data-group-down="${gi}" ${gi===data.memberGroups.length-1?'disabled':''}>↓</button><button data-edit-group="${gi}">EDYTUJ</button><button class="danger" data-del-group="${gi}">DO KOSZA</button>`:''}</div></div><div class="cms-channel-admin-list">${(g.members||[]).map((m,mi)=>{const tm=window.MattCMS?.normalizeDiscordMember?.(m)||m;return `<article>${canJoinMembersBulk()?`<input class="matt-bulk-check" type="checkbox" data-discord-member-select="${gi}:${mi}" aria-label="Zaznacz ${esc(tm.name||'osobę')}">`:''}<div><span>${esc(tm.initial||String(tm.name||'?').charAt(0))}</span><strong>${esc(tm.name||'osoba')}</strong><small>${esc(tm.status||'')}${tm.twitchLogin?` • Twitch: @${esc(tm.twitchLogin)}`:''}</small></div><div>${canJoinMembers()?`<button data-member-up="${gi}:${mi}" ${mi===0?'disabled':''}>↑</button><button data-member-down="${gi}:${mi}" ${mi===(g.members||[]).length-1?'disabled':''}>↓</button><button data-edit-member="${gi}:${mi}">EDYTUJ</button><button class="danger" data-del-member="${gi}:${mi}">DO KOSZA</button>`:''}</div></article>`;}).join('')}${canJoinMembers()?`<button class="cms-add-subitem" data-add-member="${gi}">+ DODAJ OSOBĘ</button>`:''}</div></article>`).join('') : '<div class="cms-empty">Brak grup użytkowników.</div>'}
            </section>
          </div>`);

        const body = $('#cms-modal-body', modal);
        renderDiscordServerLive(body, data);
        $('[data-hub]',body)?.addEventListener('click',drawHub);
        $('[data-general]',body)?.addEventListener('click',()=>{if(canJoinBase())editGeneral();});
        $('[data-reset]',body)?.addEventListener('click',()=>{if(canJoinBase())resetCmsKey('discord_join_preview','podgląd Discorda');});
        $('[data-save-order]',body)?.addEventListener('click',()=>save('Kolejność elementów podglądu została zapisana.'));
        $('[data-import]',body)?.addEventListener('click',async()=>{
          if(!canJoinBase()) return;
          const cmsSource=window.MattCMS?.get('discord_channels',null);
          const source=clone(cmsSource||extractDiscordCategories());
          if(!source.length)return notify('Brak kanałów do zaimportowania.','error');
          if(!confirm('Zastąpić kategorie i kanały w podglądzie danymi z „OPIS KANAŁÓW”? Wiadomości i lista osób pozostaną bez zmian.'))return;
          data.categories=source.map(c=>({title:c.title,channels:(c.channels||[]).map(ch=>({icon:ch.icon,name:ch.name,href:`#/discord/channels?jump=${cmsSource?'discord-cms-':'discord-role-'}${c.id||slugify(c.title)}`,active:false,vip:/vip/i.test(ch.name)}))}));
          await save('Kanały podglądu zsynchronizowane.');
        });

        $('[data-add-cat]',body)?.addEventListener('click',()=>{if(canJoinBase())editCat(-1);});
        $$('[data-cat-up]',body).forEach(b=>b.addEventListener('click',()=>{if(canJoinBase())move(data.categories,Number(b.dataset.catUp),Number(b.dataset.catUp)-1);}));
        $$('[data-cat-down]',body).forEach(b=>b.addEventListener('click',()=>move(data.categories,Number(b.dataset.catDown),Number(b.dataset.catDown)+1)));
        $$('[data-edit-cat]',body).forEach(b=>b.addEventListener('click',()=>editCat(Number(b.dataset.editCat))));
        $$('[data-del-cat]',body).forEach(b=>b.addEventListener('click',async()=>{const i=Number(b.dataset.delCat);if(!confirm(`Usunąć kategorię ${data.categories[i]?.title}?`))return;data.categories.splice(i,1);await save('Kategoria usunięta.');}));

        $$('[data-add-ch]',body).forEach(b=>b.addEventListener('click',()=>editCh(Number(b.dataset.addCh),-1)));
        $$('[data-edit-ch]',body).forEach(b=>b.addEventListener('click',()=>{const [ci,hi]=b.dataset.editCh.split(':').map(Number);editCh(ci,hi);}));
        $$('[data-del-ch]',body).forEach(b=>b.addEventListener('click',async()=>{const [ci,hi]=b.dataset.delCh.split(':').map(Number);data.categories[ci].channels.splice(hi,1);await save('Kanał usunięty.');}));
        $$('[data-ch-up]',body).forEach(b=>b.addEventListener('click',()=>{const [ci,hi]=b.dataset.chUp.split(':').map(Number);move(data.categories[ci].channels,hi,hi-1);}));
        $$('[data-ch-down]',body).forEach(b=>b.addEventListener('click',()=>{const [ci,hi]=b.dataset.chDown.split(':').map(Number);move(data.categories[ci].channels,hi,hi+1);}));

        $('[data-add-msg]',body)?.addEventListener('click',()=>{if(canJoinMessages())editMsg(-1);});
        $$('[data-msg-up]',body).forEach(b=>b.addEventListener('click',()=>{if(canJoinMessages())move(data.messages,Number(b.dataset.msgUp),Number(b.dataset.msgUp)-1);}));
        $$('[data-msg-down]',body).forEach(b=>b.addEventListener('click',()=>move(data.messages,Number(b.dataset.msgDown),Number(b.dataset.msgDown)+1)));
        $$('[data-edit-msg]',body).forEach(b=>b.addEventListener('click',()=>editMsg(Number(b.dataset.editMsg))));
        $$('[data-del-msg]',body).forEach(b=>b.addEventListener('click',async()=>{data.messages.splice(Number(b.dataset.delMsg),1);await save('Wiadomość usunięta.');}));

        $('[data-add-group]',body)?.addEventListener('click',()=>{if(canJoinMembers())editGroup(-1);});
        $$('[data-group-up]',body).forEach(b=>b.addEventListener('click',()=>{if(canJoinMembers())move(data.memberGroups,Number(b.dataset.groupUp),Number(b.dataset.groupUp)-1);}));
        $$('[data-group-down]',body).forEach(b=>b.addEventListener('click',()=>move(data.memberGroups,Number(b.dataset.groupDown),Number(b.dataset.groupDown)+1)));
        $$('[data-edit-group]',body).forEach(b=>b.addEventListener('click',()=>editGroup(Number(b.dataset.editGroup))));
        $$('[data-del-group]',body).forEach(b=>b.addEventListener('click',async()=>{data.memberGroups.splice(Number(b.dataset.delGroup),1);await save('Grupa usunięta.');}));

        $$('[data-add-member]',body).forEach(b=>b.addEventListener('click',()=>editMember(Number(b.dataset.addMember),-1)));
        $$('[data-edit-member]',body).forEach(b=>b.addEventListener('click',()=>{const [gi,mi]=b.dataset.editMember.split(':').map(Number);editMember(gi,mi);}));
        $$('[data-del-member]',body).forEach(b=>b.addEventListener('click',async()=>{const [gi,mi]=b.dataset.delMember.split(':').map(Number);data.memberGroups[gi].members.splice(mi,1);await save('Osoba usunięta.');}));
        $$('[data-member-up]',body).forEach(b=>b.addEventListener('click',()=>{const [gi,mi]=b.dataset.memberUp.split(':').map(Number);move(data.memberGroups[gi].members,mi,mi-1);}));
        $$('[data-member-down]',body).forEach(b=>b.addEventListener('click',()=>{const [gi,mi]=b.dataset.memberDown.split(':').map(Number);move(data.memberGroups[gi].members,mi,mi+1);}));

        const selectedMembers=()=>$$('[data-discord-member-select]:checked',body).map(cb=>{const [gi,mi]=cb.dataset.discordMemberSelect.split(':').map(Number);return {gi,mi,member:data.memberGroups[gi]?.members?.[mi]};}).filter(x=>x.member);
        $('[data-member-bulk-move]',body)?.addEventListener('click',async()=>{
          if(!canJoinMembersBulk()) return;
          const selected=selectedMembers(); if(!selected.length) return notify('Zaznacz co najmniej jedną osobę.','error');
          const target=Number($('[data-member-bulk-target]',body)?.value); if(!data.memberGroups[target]) return notify('Wybierz grupę docelową.','error');
          const ordered=[...selected].sort((a,b)=>a.gi-b.gi||a.mi-b.mi).map(x=>clone(x.member));
          [...selected].sort((a,b)=>b.gi-a.gi||b.mi-a.mi).forEach(x=>data.memberGroups[x.gi]?.members?.splice(x.mi,1));
          data.memberGroups[target].members=Array.isArray(data.memberGroups[target].members)?data.memberGroups[target].members:[];
          data.memberGroups[target].members.push(...ordered);
          await save(`Przeniesiono ${ordered.length} osób do grupy „${data.memberGroups[target].title||'UŻYTKOWNICY'}”.`);
        });
        $('[data-member-bulk-trash]',body)?.addEventListener('click',async()=>{
          if(!canJoinMembersBulk()) return;
          const selected=selectedMembers(); if(!selected.length) return notify('Zaznacz co najmniej jedną osobę.','error');
          if(!confirm(`Przenieść ${selected.length} zaznaczonych osób do kosza?`)) return;
          for(const x of [...selected].sort((a,b)=>b.gi-a.gi||b.mi-a.mi)){
            if(window.MattSuite?.addTrash) await window.MattSuite.addTrash({kind:'discord-preview-member',sourceKey:'discord_join_preview',label:x.member?.name||'Osoba',payload:clone(x.member),meta:{parentIndex:x.gi,index:x.mi}});
            data.memberGroups[x.gi]?.members?.splice(x.mi,1);
          }
          await save(`Przeniesiono ${selected.length} osób do kosza.`);
        });
      };

      const formEdit = (title, current, fields, onSave, makeDraft) => {
        const hasTwitchAvatar = fields.some(field => field.name === 'twitchLogin');
        const avatarUrl = String(current?.image || '').trim();
        const avatarTools = hasTwitchAvatar ? `<section class="cms-twitch-avatar-tools" data-twitch-avatar-tools>
          <div class="cms-twitch-avatar-tools-head"><div><small>AVATAR TWITCH</small><strong>Pobierz aktualne zdjęcie profilowe</strong></div><span>Twitch API przez Firebase</span></div>
          <button class="cms-primary cms-twitch-avatar-fetch" type="button" data-fetch-twitch-avatar>↓ POBIERZ AVATAR Z TWITCHA</button>
          <div class="cms-twitch-avatar-result${avatarUrl?' is-ready':''}" data-twitch-avatar-result>
            <div class="cms-twitch-avatar-preview"><img ${avatarUrl?`src="${esc(avatarUrl)}"`:''} alt="Podgląd avatara Twitch" data-twitch-avatar-preview></div>
            <div><strong data-twitch-avatar-title>${avatarUrl?'Avatar zapisany':'Brak pobranego avatara'}</strong><small data-twitch-avatar-status>${avatarUrl?'Możesz pobrać ponownie, aby odświeżyć zdjęcie.':'Wpisz nick powyżej i kliknij przycisk.'}</small></div>
          </div>
        </section>` : '';
        openDiscordModal(title, `${liveServerPanel(true)}<form id="cms-preview-form" class="cms-form">${fields.map(f=>fieldHtml(f,current[f.name])).join('')}${avatarTools}<div class="cms-form-actions"><button type="button" data-back>← WRÓĆ</button><button class="cms-primary" type="submit">ZAPISZ</button></div></form>`);
        const body=$('#cms-modal-body',modal);
        const form=$('#cms-preview-form',modal);
        const updateLive=()=>{
          const values={...current,...parseFields(form,fields)};
          const draft=typeof makeDraft==='function'?makeDraft(values):clone(data);
          renderDiscordServerLive(body,draft);
        };

        if (hasTwitchAvatar) {
          const loginInput = form.elements.twitchLogin;
          const fetchButton = $('[data-fetch-twitch-avatar]', form);
          const result = $('[data-twitch-avatar-result]', form);
          const preview = $('[data-twitch-avatar-preview]', form);
          const titleEl = $('[data-twitch-avatar-title]', form);
          const statusEl = $('[data-twitch-avatar-status]', form);
          let avatarLogin = window.MattCMS?.normalizeTwitchLogin?.(current?.twitchLogin || current?.twitch || '') || '';

          const setAvatarState = (url, login, message) => {
            current.image = String(url || '');
            current.imageSource = url ? 'twitch' : '';
            avatarLogin = login || '';
            if (preview) {
              if (url) preview.src = url; else preview.removeAttribute('src');
            }
            result?.classList.toggle('is-ready', !!url);
            if (titleEl) titleEl.textContent = url ? `Avatar @${login}` : 'Brak pobranego avatara';
            if (statusEl) statusEl.textContent = message || (url ? 'Awatar zostanie zapisany razem z użytkownikiem.' : 'Wpisz nick i pobierz awatar.');
            updateLive();
          };

          preview?.addEventListener('error', () => {
            result?.classList.remove('is-ready');
            if (statusEl) statusEl.textContent = 'Adres avatara został pobrany, ale przeglądarka nie może wyświetlić obrazu. Spróbuj pobrać ponownie.';
          });

          loginInput?.addEventListener('input', () => {
            const nextLogin = window.MattCMS?.normalizeTwitchLogin?.(loginInput.value) || '';
            if (avatarLogin && nextLogin !== avatarLogin && current.imageSource === 'twitch') {
              setAvatarState('', '', 'Nick został zmieniony — pobierz avatar dla nowego konta.');
            }
          });

          fetchButton?.addEventListener('click', async () => {
            const login = window.MattCMS?.normalizeTwitchLogin?.(loginInput?.value || '') || '';
            if (!login) { notify('Wpisz poprawny nick Twitch, np. kitty_lovecraft.', 'error'); return; }
            const oldText = fetchButton.textContent;
            fetchButton.disabled = true;
            fetchButton.textContent = 'POBIERANIE…';
            if (titleEl) titleEl.textContent = `Szukam @${login}…`;
            if (statusEl) statusEl.textContent = 'Łączenie z profilem Twitch…';
            try {
              const profile = await fetchTwitchAvatarProfile(login);
              if (loginInput) loginInput.value = profile.login || login;
              setAvatarState(profile.avatar, profile.login || login, `Pobrano profil ${profile.displayName || '@'+login} przez ${profile.source || 'Twitch API'}. Kliknij ZAPISZ, aby zachować avatar.`);
              notify(`Pobrano avatar z Twitcha: @${profile.login || login}.`);
            } catch (error) {
              setAvatarState('', '', error.message);
              notify(error.message, 'error');
            } finally {
              fetchButton.disabled = false;
              fetchButton.textContent = oldText;
            }
          });
        }

        updateLive();
        form.addEventListener('input',updateLive);
        form.addEventListener('change',updateLive);
        $('[data-back]',form)?.addEventListener('click',draw);
        form.addEventListener('submit',async e=>{e.preventDefault();await onSave({...current,...parseFields(form,fields)});});
      };

      const editGeneral=()=>{
        if(!canJoinBase()) return draw();
        const fields=[{name:'kicker',label:'Mały nagłówek sekcji'},{name:'title',label:'Tytuł sekcji'},{name:'description',label:'Opis sekcji',type:'textarea'},{name:'noteBadge',label:'Etykieta nad podglądem'},{name:'noteTitle',label:'Tytuł informacji nad podglądem'},{name:'noteText',label:'Opis informacji nad podglądem',type:'textarea'},{name:'boostLabel',label:'Tekst celu boostów'},{name:'boostValue',label:'Wartość celu boostów'},{name:'activeChannel',label:'Aktywny kanał w czacie'},{name:'composerText',label:'Tekst w polu wpisywania'}];
        formEdit('PODGLĄD — USTAWIENIA',data,fields,async v=>{Object.assign(data,v);await save('Ustawienia podglądu zapisane.');},v=>({...clone(data),...v}));
      };
      const editCat=i=>{
        if(!canJoinBase()) return draw();
        const cur=i>=0?data.categories[i]:{title:'NOWA KATEGORIA',channels:[]};
        const fields=[{name:'title',label:'Nazwa kategorii',required:true}];
        const makeDraft=v=>{const d=clone(data);const next={...cur,...v,channels:cur.channels||[]};if(i>=0)d.categories[i]=next;else d.categories.push(next);return d;};
        formEdit(i>=0?'EDYTUJ KATEGORIĘ':'DODAJ KATEGORIĘ',cur,fields,async v=>{v.channels=cur.channels||[];if(i>=0)data.categories[i]=v;else data.categories.push(v);await save('Kategoria zapisana.');},makeDraft);
      };
      const editCh=(ci,hi)=>{
        if(!canJoinBase()) return draw();
        const cur=hi>=0?data.categories[ci].channels[hi]:{icon:'＃',name:'',href:'#/discord/channels',active:false,vip:false};
        const fields=[{name:'icon',label:'Ikona / emoji'},{name:'name',label:'Nazwa kanału',required:true},{name:'href',label:'Link po kliknięciu'},{name:'active',label:'Oznacz jako aktywny',type:'checkbox'},{name:'vip',label:'Styl VIP',type:'checkbox'}];
        const makeDraft=v=>{const d=clone(data);if(v.active){d.categories.forEach(c=>(c.channels||[]).forEach(ch=>ch.active=false));d.activeChannel=v.name;}const arr=d.categories[ci].channels||[];if(hi>=0)arr[hi]=v;else arr.push(v);return d;};
        formEdit(hi>=0?'EDYTUJ KANAŁ PODGLĄDU':'DODAJ KANAŁ PODGLĄDU',cur,fields,async v=>{if(v.active){data.categories.forEach(c=>(c.channels||[]).forEach(ch=>ch.active=false));data.activeChannel=v.name;}if(hi>=0)data.categories[ci].channels[hi]=v;else data.categories[ci].channels.push(v);await save('Kanał zapisany.');},makeDraft);
      };
      const editMsg=i=>{
        if(!canJoinMessages()) return draw();
        const cur=i>=0?data.messages[i]:{date:'',avatar:'M',author:'',time:'',text:'',embedTitle:'',embedLinkText:'',embedDescription:'',viewers:'',thumbnail:'assets/pictures/logo/matthevc-monkey.png'};
        const fields=[{name:'date',label:'Data / separator'},{name:'avatar',label:'Litera / znak avatara'},{name:'author',label:'Autor',required:true},{name:'time',label:'Godzina'},{name:'text',label:'Treść wiadomości',type:'textarea',required:true},{name:'embedTitle',label:'Nazwa w embedzie Twitch'},{name:'embedLinkText',label:'Tytuł transmisji / link'},{name:'embedDescription',label:'Opis embedu',type:'textarea'},{name:'viewers',label:'Tekst widzów, np. Viewers 20'}];
        const makeDraft=v=>{const d=clone(data);if(i>=0)d.messages[i]=v;else d.messages.push(v);return d;};
        formEdit(i>=0?'EDYTUJ WIADOMOŚĆ':'DODAJ WIADOMOŚĆ',cur,fields,async v=>{if(i>=0)data.messages[i]=v;else data.messages.push(v);await save('Wiadomość zapisana.');},makeDraft);
      };
      const editGroup=i=>{
        if(!canJoinMembers()) return draw();
        const cur=i>=0?data.memberGroups[i]:{title:'NOWA GRUPA',members:[]};
        const fields=[{name:'title',label:'Nazwa grupy',required:true}];
        const makeDraft=v=>{const d=clone(data);const next={...cur,...v,members:cur.members||[]};if(i>=0)d.memberGroups[i]=next;else d.memberGroups.push(next);return d;};
        formEdit(i>=0?'EDYTUJ GRUPĘ':'DODAJ GRUPĘ',cur,fields,async v=>{v.members=cur.members||[];if(i>=0)data.memberGroups[i]=v;else data.memberGroups.push(v);await save('Grupa zapisana.');},makeDraft);
      };
      const editMember=(gi,mi)=>{
        if(!canJoinMembers()) return draw();
        const source=mi>=0?data.memberGroups[gi].members[mi]:{name:'',status:'● online',kind:'viewer',initial:'',image:'',twitch:'',twitchLogin:''};
        const cur=window.MattCMS?.normalizeDiscordMember?.(source)||source;
        const fields=[
          {name:'name',label:'Nick / nazwa',required:true},
          {name:'status',label:'Status / opis'},
          {name:'kind',label:'Typ użytkownika',type:'select',options:[{value:'viewer',label:'Widz'},{value:'vip',label:'VIP'},{value:'moderator',label:'Moderator'},{value:'streamer',label:'Streamer'}]},
          {name:'initial',label:'Litera avatara',help:'Używana tylko wtedy, gdy nie podasz nicku Twitch.'},
          {name:'twitchLogin',label:'Nazwa użytkownika na Twitchu (opcjonalnie)',placeholder:'np. wazzzupek',help:'Wpisz sam nick, bez twitch.tv. Awatar zostanie pobrany z Twitcha, a kliknięcie użytkownika otworzy jego kanał w nowej karcie. Po najechaniu pokaże się dymek z adresem kanału.'}
        ];
        const prepareMember=(v,strict=false)=>{
          const next={...cur,...v};
          const rawLogin=String(v.twitchLogin||'').trim();
          const login=window.MattCMS?.normalizeTwitchLogin?.(rawLogin)||'';
          if(rawLogin && !login && strict) throw new Error('Nieprawidłowy nick Twitch. Wpisz sam nick, np. wazzzupek.');
          if(!login){
            next.twitchLogin='';
            next.twitch='';
            if(next.imageSource==='twitch' || /^https:\/\/unavatar\.io\/twitch\//i.test(String(next.image||''))) next.image='';
            next.imageSource='';
          }else{
            next.twitchLogin=login;
            next.twitch=`https://www.twitch.tv/${login}`;
          }
          return window.MattCMS?.normalizeDiscordMember?.(next)||next;
        };
        const makeDraft=v=>{const member=prepareMember(v);const d=clone(data);const arr=d.memberGroups[gi].members||[];if(mi>=0)arr[mi]=member;else arr.push(member);return d;};
        formEdit(mi>=0?'EDYTUJ OSOBĘ':'DODAJ OSOBĘ',cur,fields,async v=>{const member=prepareMember(v,true);if(mi>=0)data.memberGroups[gi].members[mi]=member;else data.memberGroups[gi].members.push(member);await save('Osoba zapisana.');},makeDraft);
      };
      draw();
    };

    drawHub();
  }

  function openDiscordManager() {
    let categories = clone(window.MattCMS?.get('discord_channels', null) || extractDiscordCategories());
    const esc = window.MattCMS.escape;
    const discordCategoryPreviewHtml = (cat,index=0) => `<section class="discord-channel-section cms-live-discord-channel-section"><div class="discord-section-heading"><div><span class="discord-section-number">${String(index+1).padStart(2,'0')}</span><h2>${esc(cat.title||'NOWA KATEGORIA')}</h2></div><p>${esc(cat.description||'Opis kategorii pojawi się tutaj.')}</p></div><div class="discord-channel-list">${(cat.channels||[]).length?(cat.channels||[]).map(ch=>`<article class="discord-channel-row${ch.featured?' featured':''}"><div class="discord-channel-name"><span class="discord-channel-symbol">${esc(ch.icon||'#')}</span><strong>${esc(ch.name||'kanał')}</strong></div><p>${esc(ch.description||'Opis kanału')}</p></article>`).join(''):'<article class="discord-channel-row"><div class="discord-channel-name"><span class="discord-channel-symbol">#</span><strong>kanał</strong></div><p>Dodaj kanał, aby zobaczyć go w tej kategorii.</p></article>'}</div></section>`;

    const applyBehind = () => window.MattCMS?.renderDiscordChannels?.(categories);

    const saveAndRender = async (message, redraw = false) => {
      try {
        await window.MattCMS.save('discord_channels', categories);
        applyBehind();
        notify(message);
        if (redraw) draw(); else await rerender(draw);
      } catch (e) { notify(`Błąd zapisu: ${e.message}`, 'error'); }
    };

    const move = (arr, from, to) => {
      if (to < 0 || to >= arr.length) return;
      const [moved] = arr.splice(from, 1);
      arr.splice(to, 0, moved);
      draw();
    };

    const draw = () => {
      openModal('DISCORD — KANAŁY I KATEGORIE', `<div class="cms-manager-actions"><div class="cms-manager-action-group">
        <button class="cms-primary" data-add-category>+ DODAJ KATEGORIĘ</button>
        <button data-save-discord-order>✓ ZAPISZ KOLEJNOŚĆ</button>
        <button data-reset-discord>↶ PRZYWRÓĆ Z GITHUBA</button>
      </div><p>Możesz zmieniać nazwę, ikonę, opis i wyróżnienie każdego komunikatu kanału, dodawać nowe kanały oraz całe kategorie.</p></div>
        <div class="cms-discord-list">${categories.map((cat,ci)=>`<section class="cms-discord-category"><header><div><small>${esc(cat.icon || '📁')} KATEGORIA ${String(ci+1).padStart(2,'0')}</small><strong>${esc(cat.title)}</strong><p>${esc(cat.description || '')}</p></div><div>
          <button data-cat-up="${ci}" ${ci===0?'disabled':''}>↑</button><button data-cat-down="${ci}" ${ci===categories.length-1?'disabled':''}>↓</button>
          <button data-edit-cat="${ci}">EDYTUJ</button>${has('discord.channels.delete')?`<button class="danger" data-delete-cat="${ci}">USUŃ</button>`:''}
        </div></header><div class="cms-channel-admin-list">${(cat.channels||[]).map((ch,hi)=>`<article><div><span>${esc(ch.icon || '#')}</span><strong>${esc(ch.name)}</strong><small>${esc(ch.description || '')}</small></div><div>
          <button data-channel-up="${ci}:${hi}" ${hi===0?'disabled':''}>↑</button><button data-channel-down="${ci}:${hi}" ${hi===(cat.channels||[]).length-1?'disabled':''}>↓</button>
          <button data-edit-channel="${ci}:${hi}">EDYTUJ</button>${has('discord.channels.delete')?`<button class="danger" data-delete-channel="${ci}:${hi}">USUŃ</button>`:''}
        </div></article>`).join('')}<button class="cms-add-subitem" data-add-channel="${ci}">+ DODAJ KANAŁ / OPIS</button></div></section>`).join('')}</div>`);
      const body=$('#cms-modal-body',modal);
      $('[data-add-category]',body).addEventListener('click',()=>editCategory(-1));
      $('[data-save-discord-order]',body).addEventListener('click',()=>saveAndRender('Kolejność kategorii i kanałów została zapisana.'));
      $('[data-reset-discord]',body).addEventListener('click',()=>resetCmsKey('discord_channels', 'kanały i kategorie Discorda'));
      $$('[data-cat-up]',body).forEach(b=>b.addEventListener('click',()=>move(categories,Number(b.dataset.catUp),Number(b.dataset.catUp)-1)));
      $$('[data-cat-down]',body).forEach(b=>b.addEventListener('click',()=>move(categories,Number(b.dataset.catDown),Number(b.dataset.catDown)+1)));
      $$('[data-edit-cat]',body).forEach(b=>b.addEventListener('click',()=>editCategory(Number(b.dataset.editCat))));
      $$('[data-delete-cat]',body).forEach(b=>b.addEventListener('click',async()=>{if(!has('discord.channels.delete'))return;const i=Number(b.dataset.deleteCat);if(!confirm(`Usunąć kategorię ${categories[i].title} razem z kanałami?`))return;categories.splice(i,1);await saveAndRender('Kategoria usunięta.');}));
      $$('[data-add-channel]',body).forEach(b=>b.addEventListener('click',()=>editChannel(Number(b.dataset.addChannel),-1)));
      $$('[data-edit-channel]',body).forEach(b=>b.addEventListener('click',()=>{const [ci,hi]=b.dataset.editChannel.split(':').map(Number);editChannel(ci,hi);}));
      $$('[data-delete-channel]',body).forEach(b=>b.addEventListener('click',async()=>{if(!has('discord.channels.delete'))return;const [ci,hi]=b.dataset.deleteChannel.split(':').map(Number);if(!confirm(`Usunąć kanał ${categories[ci].channels[hi].name}?`))return;categories[ci].channels.splice(hi,1);await saveAndRender('Kanał usunięty.');}));
      $$('[data-channel-up]',body).forEach(b=>b.addEventListener('click',()=>{const [ci,hi]=b.dataset.channelUp.split(':').map(Number);move(categories[ci].channels,hi,hi-1);}));
      $$('[data-channel-down]',body).forEach(b=>b.addEventListener('click',()=>{const [ci,hi]=b.dataset.channelDown.split(':').map(Number);move(categories[ci].channels,hi,hi+1);}));
    };

    const editCategory = index => {
      const c=index>=0?categories[index]:{icon:'📁',title:'',description:'',channels:[]};
      const fields=[{name:'icon',label:'Ikona / emoji'},{name:'title',label:'Nazwa kategorii',required:true},{name:'description',label:'Opis kategorii',type:'textarea'}];
      openModal(index>=0?'EDYTUJ KATEGORIĘ':'DODAJ KATEGORIĘ',`<form id="cms-cat-form" class="cms-form">${cmsLivePreviewShell('TAK KATEGORIA BĘDZIE WYGLĄDAŁA NA STRONIE')}${fields.map(f=>fieldHtml(f,c[f.name])).join('')}<div class="cms-form-actions"><button type="button" data-back>← WRÓĆ</button><button class="cms-primary" type="submit">ZAPISZ</button></div></form>`);
      const form=$('#cms-cat-form',modal);bindCmsLivePreview(form,fields,c,v=>discordCategoryPreviewHtml({...c,...v,channels:c.channels||[]},index>=0?index:categories.length));$('[data-back]',form).addEventListener('click',draw);form.addEventListener('submit',async e=>{e.preventDefault();const v=parseFields(form,fields);const next={...c,...v,id:c.id||slugify(v.title),channels:c.channels||[]};if(index>=0)categories[index]=next;else categories.push(next);await saveAndRender('Kategoria zapisana.');});
    };

    const editChannel = (ci,hi) => {
      const ch=hi>=0?categories[ci].channels[hi]:{icon:'#',name:'',description:'',featured:false};
      const fields=[
        {name:'icon',label:'Ikona / emoji'},
        {name:'name',label:'Nazwa kanału',required:true},
        {name:'description',label:'Pełny opis kanału / treść komunikatu',type:'textarea',required:true},
        {name:'featured',label:'Wyróżniony kanał',type:'checkbox'}
      ];
      openModal(hi>=0?'EDYTUJ KANAŁ / KOMUNIKAT':'DODAJ KANAŁ / KOMUNIKAT',`<form id="cms-channel-form" class="cms-form"><div class="cms-form-context">Kategoria: <strong>${esc(categories[ci].title)}</strong></div>${cmsLivePreviewShell('PODGLĄD KANAŁU W KATEGORII')}${fields.map(f=>fieldHtml(f,ch[f.name])).join('')}<div class="cms-form-actions"><button type="button" data-back>← WRÓĆ</button><button class="cms-primary" type="submit">ZAPISZ</button></div></form>`);
      const form=$('#cms-channel-form',modal);bindCmsLivePreview(form,fields,ch,v=>{const cat=clone(categories[ci]);cat.channels ||= [];if(hi>=0)cat.channels[hi]={...ch,...v};else cat.channels.push({...ch,...v});return discordCategoryPreviewHtml(cat,ci);});$('[data-back]',form).addEventListener('click',draw);form.addEventListener('submit',async e=>{e.preventDefault();const v=parseFields(form,fields);if(hi>=0)categories[ci].channels[hi]={...ch,...v};else categories[ci].channels.push(v);await saveAndRender('Kanał zapisany.');});
    };

    draw();
  }


  async function saveOverrideMap(key, data, message) {
    const clean = data && typeof data === 'object' ? data : {};
    try {
      if (Object.keys(clean).length) await window.MattCMS.save(key, clean);
      else if (window.MattCMS.get(key, null) != null) await window.MattCMS.remove(key);
      notify(message || 'Zmiany zostały zapisane.');
      await rerender();
    } catch (error) { notify(`Nie udało się zapisać: ${error.message}`, 'error'); }
  }

  function openPageCalloutsManager() {
    if (!isAdmin()) return;
    const route = currentRoute();
    const baseKey = `page_callouts:${route}`;
    const customKey = `page_custom_callouts:${route}`;
    let overrides = clone(window.MattCMS?.get(baseKey, {}) || {});
    let customItems = clone(window.MattCMS?.get(customKey, []) || []);
    const esc = window.MattCMS.escape;

    const getBaseItems = () => window.MattCMS?.calloutInfo?.(route) || [];
    const normalizedCustom = () => customItems.map((item,index)=>window.MattCMS?.normalizeCustomPageCallout?.(item,index) || item);

    const saveBase = async (message) => {
      await saveOverrideMap(baseKey, overrides, message);
    };

    const saveCustom = async (message) => {
      try {
        if (customItems.length) await window.MattCMS.save(customKey, customItems);
        else if (window.MattCMS.get(customKey, null) != null) await window.MattCMS.remove(customKey);
        notify(message || 'Komunikaty zostały zapisane.');
        await rerender(draw);
      } catch (error) { notify(`Nie udało się zapisać: ${error.message}`, 'error'); }
    };

    const styleLabel = style => ({red:'CZERWONY',discord:'DISCORD',dark:'CIEMNY',green:'ZIELONY',blue:'NIEBIESKI',orange:'POMARAŃCZOWY',custom:'WŁASNY KOLOR'}[style] || String(style || 'CZERWONY').toUpperCase());

    const draw = () => {
      const baseItems = getBaseItems();
      const custom = normalizedCustom();
      openModal(`KOMUNIKATY — ${route.toUpperCase()}`, `
        <div class="cms-manager-actions cms-bubbles-main-actions">
          <div class="cms-manager-action-group">
            <button type="button" data-content-back>← TREŚĆ</button>
            <button class="cms-primary" type="button" data-add-custom>+ DODAJ NOWY KOMUNIKAT</button>
            <button type="button" data-reset-base>↶ KOMUNIKATY Z GITHUBA</button>
            <button type="button" data-remove-custom ${custom.length?'':'disabled'}>USUŃ WŁASNE KOMUNIKATY</button>
          </div>
          <p>Kreator działa na każdej podstronie. Możesz edytować komunikaty istniejące w plikach GitHuba albo tworzyć własne bez zmiany kodu.</p>
        </div>

        <section class="cms-bubble-manager-section">
          <header><div><small>01 / KOMUNIKATY Z PLIKÓW GITHUB</small><strong>ISTNIEJĄCE ELEMENTY NA TEJ PODSTRONIE</strong></div><span>${baseItems.length}</span></header>
          <div class="cms-manager-list">${baseItems.length ? baseItems.map((item,index)=>{
            const raw = overrides[item.id];
            const state = raw && typeof raw === 'object' && raw.hidden === true ? 'USUNIĘTY ZE STRONY' : (raw != null ? 'ZMODYFIKOWANY' : 'Z GITHUBA');
            return `<article class="cms-manager-item cms-callout-manager-item"><div><small>${String(index+1).padStart(2,'0')} / ${state}</small><strong>${esc((item.text || 'Komunikat').slice(0,100))}${(item.text||'').length>100?'…':''}</strong></div><div><button type="button" data-edit-base="${esc(item.id)}">EDYTUJ</button><button class="danger" type="button" data-hide-base="${esc(item.id)}">${state==='USUNIĘTY ZE STRONY'?'PRZYWRÓĆ':'USUŃ ZE STRONY'}</button><button type="button" data-reset-one="${esc(item.id)}" ${raw!=null?'':'disabled'}>↶ GITHUB</button></div></article>`;
          }).join('') : '<div class="cms-empty">W plikach GitHuba nie ma wykrytego komunikatu na tej podstronie. Nadal możesz utworzyć własny poniżej.</div>'}</div>
        </section>

        <section class="cms-bubble-manager-section">
          <header><div><small>02 / KREATOR</small><strong>WŁASNE KOMUNIKATY NA TEJ PODSTRONIE</strong></div><span>${custom.length}</span></header>
          <div class="cms-manager-list">${custom.length ? custom.map((item,index)=>`<article class="cms-manager-item cms-callout-manager-item"><div><small>${String(index+1).padStart(2,'0')} / ${styleLabel(item.style)}</small><strong>${esc(item.title || 'KOMUNIKAT')}</strong></div><div><button type="button" data-custom-up="${index}" ${index===0?'disabled':''}>↑</button><button type="button" data-custom-down="${index}" ${index===custom.length-1?'disabled':''}>↓</button><button type="button" data-edit-custom="${index}">EDYTUJ</button><button class="danger" type="button" data-delete-custom="${index}">DO KOSZA</button></div></article>`).join('') : '<div class="cms-empty">Nie utworzono jeszcze własnych komunikatów. Kliknij „+ DODAJ NOWY KOMUNIKAT”.</div>'}</div>
        </section>`);

      const body = $('#cms-modal-body', modal);
      $('[data-content-back]',body)?.addEventListener('click',openContentManager);
      $('[data-add-custom]',body)?.addEventListener('click',()=>editCustom(-1));
      $('[data-reset-base]',body)?.addEventListener('click',()=>resetCmsKey(baseKey,'wszystkie komunikaty pochodzące z GitHuba na tej podstronie'));
      $('[data-remove-custom]',body)?.addEventListener('click',async()=>{
        if(!customItems.length) return;
        if(!confirm('Usunąć wszystkie własne komunikaty z tej podstrony? Przed zmianą zostanie wykonany backup.')) return;
        customItems=[]; await saveCustom('Własne komunikaty zostały usunięte.');
      });
      $$('[data-edit-base]',body).forEach(btn=>btn.addEventListener('click',()=>editBase(btn.dataset.editBase)));
      $$('[data-hide-base]',body).forEach(btn=>btn.addEventListener('click',async()=>{
        const id=btn.dataset.hideBase;
        const item=getBaseItems().find(x=>x.id===id); if(!item) return;
        const current=overrides[id];
        const isHidden=current && typeof current==='object' && current.hidden===true;
        if(isHidden){ delete overrides[id]; await saveBase('Komunikat został przywrócony na stronę.'); return; }
        if(!confirm('Usunąć ten komunikat z widoku strony? Będzie można go później przywrócić z GitHuba.')) return;
        const html=typeof current==='string'?current:(current?.html || item.baseHtml);
        overrides[id]={html,hidden:true}; await saveBase('Komunikat został ukryty na stronie.');
      }));
      $$('[data-reset-one]',body).forEach(btn=>btn.addEventListener('click',async()=>{
        const id=btn.dataset.resetOne; if(overrides[id]==null) return;
        if(!confirm('Przywrócić ten komunikat dokładnie do wersji z GitHuba?')) return;
        delete overrides[id]; await saveBase('Komunikat przywrócony z GitHuba.');
      }));
      $$('[data-custom-up]',body).forEach(btn=>btn.addEventListener('click',()=>moveCustom(Number(btn.dataset.customUp),-1)));
      $$('[data-custom-down]',body).forEach(btn=>btn.addEventListener('click',()=>moveCustom(Number(btn.dataset.customDown),1)));
      $$('[data-edit-custom]',body).forEach(btn=>btn.addEventListener('click',()=>editCustom(Number(btn.dataset.editCustom))));
      $$('[data-delete-custom]',body).forEach(btn=>btn.addEventListener('click',async()=>{
        const index=Number(btn.dataset.deleteCustom); if(!customItems[index]) return; const removed=clone(customItems[index]);
        if(!confirm(`Przenieść komunikat „${removed.title || 'bez nazwy'}” do kosza?`)) return;
        if(window.MattSuite?.trashCmsArrayItem) await window.MattSuite.trashCmsArrayItem(customKey,removed,index,removed.title||'Komunikat strony');
        customItems.splice(index,1); await saveCustom('Komunikat został przeniesiony do kosza.');
      }));
    };

    const moveCustom = async (index, direction) => {
      const target=index+direction;
      if(index<0 || target<0 || index>=customItems.length || target>=customItems.length) return;
      [customItems[index],customItems[target]]=[customItems[target],customItems[index]];
      await saveCustom('Kolejność komunikatów została zmieniona.');
    };

    const editBase = id => {
      const item=getBaseItems().find(x=>x.id===id); if(!item) return draw();
      const raw=overrides[id];
      const current=typeof raw==='string'?raw:(raw?.html || item.html);
      openModal('EDYTUJ KOMUNIKAT Z GITHUBA', `<div class="cms-manager-actions"><p>Kliknij poniższą treść, aby edytować ją wizualnie. Ten element nadal zachowa swój obecny wygląd i położenie na podstronie.</p></div>
        <div class="cms-rich-callout-editor" contenteditable="true" spellcheck="true" data-rich-editor>${current}</div>
        <div class="cms-form-actions"><button type="button" data-back>← WRÓĆ</button><button type="button" data-base>↶ TREŚĆ Z GITHUBA</button><button class="cms-primary" type="button" data-save>ZAPISZ</button></div>`);
      const body=$('#cms-modal-body',modal), editor=$('[data-rich-editor]',body);
      $('[data-back]',body)?.addEventListener('click',draw);
      $('[data-base]',body)?.addEventListener('click',()=>{editor.innerHTML=item.baseHtml;});
      $('[data-save]',body)?.addEventListener('click',async()=>{
        const value=window.MattCMS.sanitizeHtml(editor.innerHTML);
        const base=window.MattCMS.sanitizeHtml(item.baseHtml);
        if(value===base) delete overrides[id];
        else overrides[id]={html:value,hidden:false};
        await saveBase('Komunikat został zapisany.');
      });
    };

    const editCustom = index => {
      const isEdit=index>=0;
      const cur=isEdit ? clone(window.MattCMS?.normalizeCustomPageCallout?.(customItems[index],index) || customItems[index]) : {
        style:'red',
        accentColor:'#ef2b2d',
        backgroundColor:'#241315',
        textColor:'#c9cbd1',
        icon:'i',
        kicker:'WAŻNE',
        title:'NOWY KOMUNIKAT',
        text:'Wpisz treść komunikatu.',
        buttonLabel:'',
        buttonUrl:''
      };
      const fields=[
        {name:'style',label:'Kolor / styl komunikatu',type:'select',options:[
          {value:'red',label:'Czerwony — MATT’S WORLD'},
          {value:'discord',label:'Fioletowy — Discord'},
          {value:'dark',label:'Ciemny'},
          {value:'green',label:'Zielony'},
          {value:'blue',label:'Niebieski'},
          {value:'orange',label:'Pomarańczowy'},
          {value:'custom',label:'WŁASNE KOLORY'}
        ]},
        {name:'accentColor',label:'Własny kolor akcentu',type:'color',help:'Używany po wybraniu „WŁASNE KOLORY”.'},
        {name:'backgroundColor',label:'Własny kolor tła',type:'color',help:'Używany po wybraniu „WŁASNE KOLORY”.'},
        {name:'textColor',label:'Własny kolor tekstu',type:'color',help:'Używany po wybraniu „WŁASNE KOLORY”.'},
        {name:'icon',label:'Ikona / emoji',placeholder:'np. !, i, ⚠️, 🎮'},
        {name:'kicker',label:'Mały nagłówek',placeholder:'np. WAŻNE / WSKAZÓWKA'},
        {name:'title',label:'Tytuł komunikatu',required:true},
        {name:'text',label:'Treść komunikatu',type:'textarea',required:true},
        {name:'buttonLabel',label:'Tekst przycisku (opcjonalnie)',placeholder:'np. PRZEJDŹ DALEJ'},
        {name:'buttonUrl',label:'Link przycisku (opcjonalnie)',placeholder:'https://... lub #/discord/join'}
      ];
      openModal(isEdit?'EDYTUJ WŁASNY KOMUNIKAT':'DODAJ NOWY KOMUNIKAT', `<form id="cms-custom-page-callout-form" class="cms-form">${fields.map(f=>fieldHtml(f,cur[f.name])).join('')}<div class="cms-callout-live-preview"><small>PODGLĄD</small><div data-bubble-preview></div></div><div class="cms-form-actions"><button type="button" data-back>← WRÓĆ</button><button class="cms-primary" type="submit">ZAPISZ KOMUNIKAT</button></div></form>`);
      const form=$('#cms-custom-page-callout-form',modal);
      const preview=$('[data-bubble-preview]',form);
      const colorNames=['accentColor','backgroundColor','textColor'];
      const updateColorFields=()=>{
        const custom=form.elements.style?.value==='custom';
        colorNames.forEach(name=>{
          const input=form.elements[name];
          const field=input?.closest('.cms-field');
          if(field) field.classList.toggle('cms-color-disabled',!custom);
          if(input) input.disabled=!custom;
        });
      };
      const valuesForPreview=()=>{
        const values={};
        fields.forEach(field=>{
          if(field.type==='checkbox') values[field.name]=Boolean(form.elements[field.name]?.checked);
          else values[field.name]=String(form.elements[field.name]?.value || '').trim();
        });
        return values;
      };
      const renderPreview=()=>{
        const v=valuesForPreview();
        const style=esc(v.style||'red');
        const customCss=v.style==='custom'
          ? ` style="--bubble-accent:${esc(v.accentColor||'#ef2b2d')};--bubble-bg:${esc(v.backgroundColor||'#241315')};--bubble-text:${esc(v.textColor||'#c9cbd1')}"`
          : '';
        preview.innerHTML=`<article class="cms-page-callout cms-page-callout-${style}"${customCss}><div class="cms-page-callout-icon">${esc(v.icon||'i')}</div><div class="cms-page-callout-copy">${v.kicker?`<small>${esc(v.kicker)}</small>`:''}<h2>${esc(v.title||'NOWY KOMUNIKAT')}</h2>${v.text?`<p>${esc(v.text).replace(/\\n/g,'<br>')}</p>`:''}${v.buttonLabel?`<span class="cms-page-callout-button">${esc(v.buttonLabel)}</span>`:''}</div></article>`;
      };
      form.addEventListener('input',()=>{updateColorFields();renderPreview();});
      form.addEventListener('change',()=>{updateColorFields();renderPreview();});
      updateColorFields(); renderPreview();
      $('[data-back]',form)?.addEventListener('click',draw);
      form.addEventListener('submit',async e=>{
        e.preventDefault();
        colorNames.forEach(name=>{ if(form.elements[name]) form.elements[name].disabled=false; });
        const v=parseFields(form,fields);
        const item={...cur,...v,id:cur.id || `komunikat-${Date.now()}`};
        if(isEdit) customItems[index]=item; else customItems.push(item);
        await saveCustom(isEdit?'Komunikat został zaktualizowany.':'Nowy komunikat został dodany.');
      });
    };
    draw();
  }

  function openPageImagesManager() {
    const route = currentRoute();
    // Grafiki nagrod sa zarzadzane wylacznie przez TRESC > Nagrody.
    if (route === 'viewer/rewards') return;
    if (!has('page.images.manage') && !(route === 'home' && has('home.hero.manage'))) return;
    const key = `page_images:${route}`;
    const decorKey = `page_decor_graphics:${route}`;
    const bannerKey = `page_banner:${route}`;
    const rewardKey = `reward_graphics:${route}`;
    let overrides = clone(window.MattCMS?.get(key, {}) || {});
    let decorOverrides = clone(window.MattCMS?.get(decorKey, {}) || {});
    let rewardOverrides = clone(window.MattCMS?.get(rewardKey, {}) || {});
    const esc = window.MattCMS.escape;

    const currentImages = () => window.MattCMS?.pageImageInfo?.(route) || [];
    const currentDecorItems = () => window.MattCMS?.pageDecorGraphicInfo?.(route) || [];
    const currentRewardItems = () => route === 'viewer/rewards' ? (window.MattCMS?.rewardGraphicInfo?.(route) || []) : [];

    const draw = () => {
      const images = currentImages();
      const decorItems = currentDecorItems();
      const rewardItems = currentRewardItems();
      const banner = clone(window.MattCMS?.get(bannerKey, null) || null);
      const heroOverride = clone(window.MattCMS?.get('home_hero_image', null) || {});
      const heroImg = document.querySelector('.hero-main.hero-main-image > img');
      const heroUrl = heroOverride.url || heroImg?.getAttribute('src') || '';
      const heroAlt = heroOverride.alt || heroImg?.getAttribute('alt') || "Witaj w Matt's World";
      const heroBlock = route === 'home' && has('home.hero.manage') ? `<section class="cms-graphics-banner-card"><div><small>GRAFIKA POWITALNA</small><strong>WITAJ W MATT'S WORLD</strong><p>Grafika główna strony została połączona z pozostałymi ustawieniami grafik.</p></div>${heroUrl?`<img src="${esc(heroUrl)}" alt="${esc(heroAlt)}">`:''}<div><button class="cms-primary" data-home-hero-edit>ZMIEŃ GRAFIKĘ POWITALNĄ</button></div></section>` : '';
      const bannerBlock = route === 'home' || !has('page.images.manage') ? '' : `<section class="cms-graphics-banner-card"><div><small>GRAFIKA NAGŁÓWKOWA PODSTRONY</small><strong>${banner?.url ? 'Własna grafika jest aktywna' : 'Brak dodatkowej grafiki nagłówkowej'}</strong><p>Możesz dodać grafikę nawet na podstronie, która w wersji GitHub nie ma żadnego obrazu.</p></div>${banner?.url?`<img src="${esc(banner.url)}" alt="${esc(banner.alt||'Grafika podstrony')}">`:''}<div><button class="cms-primary" data-banner-edit>${banner?.url?'ZMIEŃ':'DODAJ'} GRAFIKĘ</button>${banner?.url?'<button class="danger" data-banner-remove>USUŃ</button>':''}</div></section>`;
      const rewardSection = route === 'viewer/rewards' && has('page.images.manage') ? `<section class="cms-reward-graphics-section">
        <div class="cms-manager-actions"><div class="cms-manager-action-group"><button type="button" data-reset-reward-images>↶ PRZYWRÓĆ WSZYSTKIE IKONY</button></div><p><strong>GRAFIKI NAGRÓD:</strong> tutaj podmieniasz emoji widoczne w lewym górnym rogu każdego kafelka nagrody. Wgraj własny JPG, PNG, WEBP lub GIF z dysku. Oryginalną ikonę możesz przywrócić w dowolnym momencie.</p></div>
        <div class="cms-image-manager-grid cms-reward-graphics-grid">${rewardItems.length?rewardItems.map((item,index)=>{const saved=window.MattCMS?.normalizeRewardGraphicItem?.(rewardOverrides[item.id]||{})||rewardOverrides[item.id]||{};return `<article class="cms-image-manager-card cms-reward-graphic-card"><div class="cms-image-manager-thumb cms-reward-graphic-thumb${saved.url?'':' is-empty'}">${saved.url?`<img src="${esc(saved.url)}" alt="${esc(saved.alt||item.label)}" style="object-fit:${esc(saved.fit||'cover')};object-position:${esc(saved.position||'center')};transform:scale(${Math.max(50,Math.min(200,Number(saved.scale||100)))/100});transform-origin:center;border-radius:${Math.max(0,Math.min(30,Number(saved.radius??18)))}px">`:`<div class="cms-reward-default-icon">${esc(item.baseText||'🎁')}</div>`}</div><div class="cms-image-manager-copy"><small>${String(index+1).padStart(2,'0')} / NAGRODA</small><strong>${esc(item.label||`Nagroda ${index+1}`)}</strong><span>${esc(item.cost||'')} ${saved.url?`• własna grafika • ${saved.fit==='contain'?'cała grafika':'wypełnienie'}`:'• domyślna ikona'}</span></div><div class="cms-image-manager-actions"><button class="cms-primary" data-reward-image-edit="${esc(item.id)}">${saved.url?'ZMIEŃ GRAFIKĘ':'DODAJ GRAFIKĘ'}</button><button data-reward-image-reset="${esc(item.id)}" ${Object.prototype.hasOwnProperty.call(rewardOverrides,item.id)?'':'disabled'}>↶ IKONA DOMYŚLNA</button></div></article>`;}).join(''):'<div class="cms-empty">Nie znaleziono kafelków nagród na tej podstronie.</div>'}</div>
      </section>` : '';

      const imageSection = has('page.images.manage') ? `<div class="cms-manager-actions"><div class="cms-manager-action-group"><button type="button" data-reset-images>↶ WSZYSTKIE OBRAZY Z GITHUBA</button></div><p>Poniżej są istniejące grafiki tej podstrony. Każdą możesz podmienić plikiem z dysku. Dynamiczne avatary, eventy i dane streamerów pozostają w swoich konfiguratorach.</p></div>
        <div class="cms-image-manager-grid">${images.length?images.map((item,index)=>`<article class="cms-image-manager-card"><div class="cms-image-manager-thumb"><img src="${esc(item.src)}" alt="${esc(item.alt||'Podgląd')}"></div><div class="cms-image-manager-copy"><small>${String(index+1).padStart(2,'0')} / GRAFIKA</small><strong>${esc(item.label||`Grafika ${index+1}`)}</strong><span>${esc(cmsImageLabel(item.src))}</span></div><div class="cms-image-manager-actions"><button class="cms-primary" data-image-edit="${esc(item.id)}">ZMIEŃ</button><button data-image-reset="${esc(item.id)}" ${Object.prototype.hasOwnProperty.call(overrides,item.id)?'':'disabled'}>↶ Z GITHUBA</button></div></article>`).join(''):'<div class="cms-empty">Ta podstrona nie ma dodatkowych statycznych obrazów.</div>'}</div>` : '';
      const decorSection = has('page.images.manage') ? `<div class="cms-manager-actions"><div class="cms-manager-action-group"><button type="button" data-reset-decor>↶ WSZYSTKIE GRAFIKI KAFELKÓW</button></div><p>Te ustawienia dotyczą grafik dekoracyjnych w kafelkach i dymkach. Możesz wgrać własny obraz, przełączyć tryb „dostosuj kolor do strony”, przesuwać grafikę, obracać ją i powiększać.</p></div>
        <div class="cms-image-manager-grid">${decorItems.length?decorItems.map((item,index)=>{const saved=window.MattCMS?.normalizeDecorGraphicItem?.(decorOverrides[item.id]||{}, item.defaultMode)||decorOverrides[item.id]||{}; return `<article class="cms-image-manager-card"><div class="cms-image-manager-thumb${saved.url?'':' is-empty'}">${saved.url?`<img src="${esc(saved.url)}" alt="${esc(saved.alt||item.label)}">`:'<div class="cms-empty">BRAK</div>'}</div><div class="cms-image-manager-copy"><small>${String(index+1).padStart(2,'0')} / KAFELEK</small><strong>${esc(item.label||`Kafelek ${index+1}`)}</strong><span>${saved.url?`Tryb: ${saved.mode==='normal'?'normalne kolory':'dostosuj kolor do strony'} • obrót ${Number(saved.rotation||0)}° • przesunięcie ${Number(saved.offsetX||0)} / ${Number(saved.offsetY||0)} px`:'Brak własnej grafiki dekoracyjnej'}</span></div><div class="cms-image-manager-actions"><button class="cms-primary" data-decor-edit="${esc(item.id)}">USTAW GRAFIKĘ</button><button data-decor-reset="${esc(item.id)}" ${Object.prototype.hasOwnProperty.call(decorOverrides,item.id)?'':'disabled'}>USUŃ / RESET</button></div></article>`;}).join(''):'<div class="cms-empty">Na tej podstronie nie wykryto kafelków z obsługą dekoracyjnej grafiki.</div>'}</div>` : '';
      openModal(`GRAFIKI — ${route.toUpperCase()}`, `${heroBlock}${bannerBlock}${rewardSection}${imageSection}${decorSection}`);
      const body=$('#cms-modal-body',modal);
      $('[data-home-hero-edit]',body)?.addEventListener('click',()=>openHomeHeroManager(draw));
      $('[data-reset-images]',body)?.addEventListener('click',()=>resetCmsKey(key,'wszystkie grafiki tej podstrony'));
      $('[data-reset-reward-images]',body)?.addEventListener('click',()=>resetCmsKey(rewardKey,'wszystkie grafiki nagród'));
      $('[data-reset-decor]',body)?.addEventListener('click',()=>resetCmsKey(decorKey,'wszystkie grafiki dekoracyjne tej podstrony'));
      $$('[data-reward-image-edit]',body).forEach(btn=>btn.addEventListener('click',()=>editRewardImage(btn.dataset.rewardImageEdit)));
      $$('[data-reward-image-reset]',body).forEach(btn=>btn.addEventListener('click',async()=>{
        const id=btn.dataset.rewardImageReset;
        if(!Object.prototype.hasOwnProperty.call(rewardOverrides,id)) return;
        if(!confirm('Przywrócić domyślną ikonę tej nagrody?')) return;
        delete rewardOverrides[id];
        await saveOverrideMap(rewardKey,rewardOverrides,'Przywrócono domyślną ikonę nagrody.');
      }));
      $$('[data-image-edit]',body).forEach(btn=>btn.addEventListener('click',()=>editImage(btn.dataset.imageEdit)));
      $$('[data-image-reset]',body).forEach(btn=>btn.addEventListener('click',async()=>{
        const id=btn.dataset.imageReset;
        if(!Object.prototype.hasOwnProperty.call(overrides,id)) return;
        if(!confirm('Przywrócić tę grafikę do wersji z GitHuba?')) return;
        delete overrides[id];
        await saveOverrideMap(key,overrides,'Grafika została przywrócona z GitHuba.');
      }));
      $$('[data-decor-edit]',body).forEach(btn=>btn.addEventListener('click',()=>editDecor(btn.dataset.decorEdit)));
      $$('[data-decor-reset]',body).forEach(btn=>btn.addEventListener('click',async()=>{
        const id=btn.dataset.decorReset;
        if(!Object.prototype.hasOwnProperty.call(decorOverrides,id)) return;
        if(!confirm('Usunąć własną grafikę dekoracyjną dla tego kafelka?')) return;
        delete decorOverrides[id];
        await saveOverrideMap(decorKey,decorOverrides,'Grafika dekoracyjna została usunięta.');
      }));
      $('[data-banner-edit]',body)?.addEventListener('click',editBanner);
      $('[data-banner-remove]',body)?.addEventListener('click',async()=>{
        if(!confirm('Usunąć dodatkową grafikę nagłówkową tej podstrony?')) return;
        try { await window.MattCMS.remove(bannerKey); notify('Grafika nagłówkowa została usunięta.'); await rerender(); }
        catch(e){notify(e.message,'error');}
      });
    };

    const editRewardImage = id => {
      const item=currentRewardItems().find(x=>x.id===id);
      if(!item) return draw();
      const current=window.MattCMS?.normalizeRewardGraphicItem?.(rewardOverrides[id]||{}) || rewardOverrides[id] || {url:'',alt:item.label||'',fit:'cover',position:'center',scale:100,radius:18};
      const graphicClass=String(item.graphicClass||'').replace(/[^a-zA-Z0-9 _-]/g,'').trim();
      const defaultIcon=String(item.baseText||'🎁');
      const description=String(item.description||'');
      const imageField={name:'image',label:`Grafika nagrody — ${item.label}`,type:'image-file'};
      const altField={name:'alt',label:'Opis grafiki (ALT)',help:'Krótki opis obrazu dla dostępności.'};
      const fitField={name:'fit',label:'Dopasowanie grafiki',type:'select',options:[{value:'cover',label:'Wypełnij całe pole (cover)'},{value:'contain',label:'Pokaż całą grafikę (contain)'},{value:'fill',label:'Rozciągnij grafikę (fill)'}],help:'Cover przycina krawędzie, contain pokazuje cały obraz, fill rozciąga.'};
      const posField={name:'position',label:'Pozycja grafiki',type:'select',options:[{value:'center',label:'Środek'},{value:'top',label:'Góra'},{value:'bottom',label:'Dół'},{value:'left',label:'Lewo'},{value:'right',label:'Prawo'}]};
      const initialScale=Math.max(50,Math.min(200,Number(current.scale||100)));
      const initialRadius=Math.max(0,Math.min(30,Number(current.radius??18)));
      openModal(`GRAFIKA NAGRODY — ${item.label}`,`<form id="cms-reward-image-form" class="cms-form cms-reward-image-editor-form" data-matt-skip-autosave="1">
        <div class="cms-form-context">Podmieniasz ikonę w kafelku <strong>${esc(item.label)}</strong>${item.cost?` • ${esc(item.cost)}`:''}. Zmiany w podglądzie są natychmiastowe, ale na stronie pojawią się dopiero po kliknięciu <strong>ZAPISZ GRAFIKĘ</strong>.</div>
        <div class="cms-reward-editor-grid">
          <section class="cms-reward-editor-settings">
            ${fieldHtml(imageField,current.url||'')}
            <div class="cms-reward-settings-grid">
              ${fieldHtml(altField,current.alt??item.label)}
              ${fieldHtml(fitField,current.fit||'cover')}
              ${fieldHtml(posField,current.position||'center')}
              <label class="cms-field cms-reward-scale-field"><span>Skala grafiki <b data-reward-scale-value>${initialScale}%</b></span><div class="cms-reward-scale-control"><button type="button" data-scale-minus aria-label="Pomniejsz grafikę">−</button><input type="range" name="scale" min="50" max="200" step="5" value="${initialScale}"><button type="button" data-scale-plus aria-label="Powiększ grafikę">+</button></div><small class="cms-field-help">Pomniejsz lub powiększ obraz w zakresie 50–200%. Nie zmienia to rozmiaru kafelka.</small></label>
              <label class="cms-field cms-reward-radius-field"><span>Rogi grafiki <b data-reward-radius-value>${initialRadius}px</b></span><div class="cms-reward-radius-control"><button type="button" data-radius-square>PROSTE ROGI</button><input type="range" name="radius" min="0" max="30" step="1" value="${initialRadius}"></div><small class="cms-field-help"><strong>0 px</strong> = sama grafika ma proste rogi. Tło pola ikony nadal pozostaje zaokrąglone. To ustawienie dotyczy tylko tej nagrody.</small></label>
            </div>
          </section>
          <aside class="cms-reward-live-preview">
            <div class="cms-reward-live-head"><div><small>PODGLĄD NA ŻYWO</small><strong>KAFEL NAGRODY</strong></div><span>Dokładny układ widoczny dla widza.</span></div>
            <article class="reward-card cms-reward-preview-card-real">
              <div class="reward-card-top">
                <div class="reward-graphic ${esc(graphicClass)} cms-reward-live-graphic" data-reward-live-graphic>
                  <span data-reward-live-default>${esc(defaultIcon)}</span>
                  <img class="reward-custom-image" data-reward-live-img alt="${esc(current.alt||item.label||'Grafika nagrody')}" hidden>
                </div>
                <span class="reward-cost">${esc(item.cost||'')}</span>
              </div>
              <h3>${esc(item.label)}</h3>
              <p>${esc(description||'Podgląd opisu nagrody.')}</p>
            </article>
            <div class="cms-reward-live-meta"><span>50%</span><strong data-reward-live-scale>${initialScale}%</strong><span>200%</span></div>
          </aside>
        </div>
        <div class="cms-form-actions"><button type="button" data-back>← WRÓĆ</button><button type="button" data-default ${Object.prototype.hasOwnProperty.call(rewardOverrides,id)?'':'disabled'}>↶ IKONA DOMYŚLNA</button><button class="cms-primary" type="submit">ZAPISZ GRAFIKĘ</button></div>
      </form>`);
      const form=$('#cms-reward-image-form',modal);
      bindImageFileFields(form,[imageField]);
      const imageWrap=form.querySelector('[data-cms-image-field="image"]');
      const sourceImg=imageWrap?.querySelector('[data-image-preview] img');
      const liveImg=form.querySelector('[data-reward-live-img]');
      const liveDefault=form.querySelector('[data-reward-live-default]');
      const liveGraphic=form.querySelector('[data-reward-live-graphic]');
      const scaleValue=form.querySelector('[data-reward-scale-value]');
      const liveScale=form.querySelector('[data-reward-live-scale]');
      const radiusValue=form.querySelector('[data-reward-radius-value]');
      const originFor=pos=>pos==='top'?'center top':pos==='bottom'?'center bottom':pos==='left'?'left center':pos==='right'?'right center':'center center';
      const updatePreview=()=>{
        const fit=String(form.elements.fit?.value||'cover');
        const pos=String(form.elements.position?.value||'center');
        const scale=Math.max(50,Math.min(200,Number(form.elements.scale?.value||100)));
        const radius=Math.max(0,Math.min(30,Number(form.elements.radius?.value??18)));
        const src=String(sourceImg?.src||sourceImg?.getAttribute('src')||'').trim();
        if(scaleValue) scaleValue.textContent=`${scale}%`;
        if(liveScale) liveScale.textContent=`${scale}%`;
        if(radiusValue) radiusValue.textContent=`${radius}px`;
        if(liveImg){
          if(src){
            if(liveImg.src!==src) liveImg.src=src;
            liveImg.hidden=false;
            if(liveDefault) liveDefault.hidden=true;
            if(liveGraphic) liveGraphic.classList.add('has-custom-reward-image');
          }else{
            liveImg.removeAttribute('src');
            liveImg.hidden=true;
            if(liveDefault) liveDefault.hidden=false;
            if(liveGraphic) liveGraphic.classList.remove('has-custom-reward-image');
          }
          liveImg.alt=String(form.elements.alt?.value||item.label||'Grafika nagrody');
        }
        if(liveGraphic){
          liveGraphic.style.setProperty('--reward-image-fit',fit);
          liveGraphic.style.setProperty('--reward-image-position',pos);
          liveGraphic.style.setProperty('--reward-image-scale',String(scale/100));
          liveGraphic.style.setProperty('--reward-image-origin',originFor(pos));
          liveGraphic.style.setProperty('--reward-image-radius',`${radius}px`);
        }
      };
      const schedulePreview=()=>requestAnimationFrame(()=>requestAnimationFrame(updatePreview));
      form.elements.fit?.addEventListener('change',updatePreview);
      form.elements.position?.addEventListener('change',updatePreview);
      form.elements.alt?.addEventListener('input',updatePreview);
      form.elements.scale?.addEventListener('input',updatePreview);
      form.elements.radius?.addEventListener('input',updatePreview);
      imageWrap?.querySelector('[data-image-file]')?.addEventListener('change',schedulePreview);
      imageWrap?.querySelector('[data-image-remove]')?.addEventListener('click',schedulePreview);
      imageWrap?.querySelector('[data-image-pick]')?.addEventListener('click',schedulePreview);
      form.querySelector('[data-scale-minus]')?.addEventListener('click',()=>{const el=form.elements.scale;if(!el)return;el.value=String(Math.max(50,Number(el.value||100)-5));updatePreview();});
      form.querySelector('[data-scale-plus]')?.addEventListener('click',()=>{const el=form.elements.scale;if(!el)return;el.value=String(Math.min(200,Number(el.value||100)+5));updatePreview();});
      form.querySelector('[data-radius-square]')?.addEventListener('click',()=>{const el=form.elements.radius;if(!el)return;el.value='0';updatePreview();});
      if(sourceImg){
        sourceImg.addEventListener('load',updatePreview);
        sourceImg.addEventListener('error',()=>{
          if(liveImg){liveImg.hidden=true;liveImg.removeAttribute('src');}
          if(liveDefault) liveDefault.hidden=false;
        });
      }
      updatePreview();
      $('[data-back]',form)?.addEventListener('click',draw);
      $('[data-default]',form)?.addEventListener('click',async()=>{
        if(!Object.prototype.hasOwnProperty.call(rewardOverrides,id)) return;
        if(!confirm('Przywrócić domyślną ikonę tej nagrody?')) return;
        delete rewardOverrides[id];
        await saveOverrideMap(rewardKey,rewardOverrides,'Przywrócono domyślną ikonę nagrody.');
      });
      form.addEventListener('submit',async e=>{
        e.preventDefault();
        const submit=$('button[type="submit"]',form);
        if(submit){submit.disabled=true;submit.textContent='WYSYŁANIE…';}
        try{
          let url=String(form.elements.image?.value||'').trim();
          const file=imageWrap?.querySelector('[data-image-file]')?.files?.[0];
          if(file) url=await uploadCmsImage(file,item.label||id,'rewards');
          if(!url){
            if(Object.prototype.hasOwnProperty.call(rewardOverrides,id)){
              delete rewardOverrides[id];
              await saveOverrideMap(rewardKey,rewardOverrides,'Przywrócono domyślną ikonę nagrody.');
              return;
            }
            throw new Error('Wybierz grafikę z dysku.');
          }
          rewardOverrides[id]=window.MattCMS?.normalizeRewardGraphicItem?.({
            url,
            alt:String(form.elements.alt?.value||item.label||'Grafika nagrody').trim(),
            fit:String(form.elements.fit?.value||'cover'),
            position:String(form.elements.position?.value||'center'),
            scale:Number(form.elements.scale?.value||100),
            radius:Number(form.elements.radius?.value??18)
          }) || {url,alt:String(form.elements.alt?.value||''),fit:String(form.elements.fit?.value||'cover'),position:String(form.elements.position?.value||'center'),scale:Number(form.elements.scale?.value||100),radius:Number(form.elements.radius?.value??18)};
          await saveOverrideMap(rewardKey,rewardOverrides,'Grafika nagrody została zapisana.');
        }catch(error){
          notify(error.message,'error');
          if(submit){submit.disabled=false;submit.textContent='ZAPISZ GRAFIKĘ';}
        }
      });
    };

    const editImage = id => {
      const item=currentImages().find(x=>x.id===id);
      if(!item) return draw();
      const current=overrides[id]||{url:item.src,alt:item.alt};
      const fields=[{name:'image',label:'Grafika',type:'image-file'},{name:'alt',label:'Opis grafiki (ALT)',help:'Krótki opis obrazu dla dostępności i wyszukiwarek.'}];
      openModal('ZMIEŃ GRAFIKĘ',`<form id="cms-page-image-form" class="cms-form">${fieldHtml(fields[0],current.url||item.src)}${fieldHtml(fields[1],current.alt??item.alt)}<div class="cms-form-actions"><button type="button" data-back>← WRÓĆ</button><button type="button" data-base>↶ Z GITHUBA</button><button class="cms-primary" type="submit">ZAPISZ</button></div></form>`);
      const form=$('#cms-page-image-form',modal);bindImageFileFields(form,fields);$('[data-back]',form)?.addEventListener('click',draw);$('[data-base]',form)?.addEventListener('click',async()=>{delete overrides[id];await saveOverrideMap(key,overrides,'Grafika została przywrócona z GitHuba.');});
      form.addEventListener('submit',async e=>{e.preventDefault();const submit=$('button[type="submit"]',form);if(submit){submit.disabled=true;submit.textContent='WYSYŁANIE…';}try{let url=String(form.elements.image?.value||current.url||item.src);const file=form.querySelector('[data-cms-image-field="image"] [data-image-file]')?.files?.[0];if(file)url=await uploadCmsImage(file,item.label||id,`pages/${route}`);const alt=String(form.elements.alt?.value||'').trim();const baseUrl=item.baseSrc;const baseAlt=item.baseAlt||'';if(url===baseUrl&&alt===baseAlt)delete overrides[id];else overrides[id]={url,alt};await saveOverrideMap(key,overrides,'Grafika została zapisana.');}catch(error){notify(error.message,'error');if(submit){submit.disabled=false;submit.textContent='ZAPISZ';}}});
    };

    const editDecor = id => {
      const item=currentDecorItems().find(x=>x.id===id);
      if(!item) return draw();
      const sourceEl=(window.MattCMS?.pageDecorGraphicElements?.()||[]).find(el=>el.dataset?.cmsDecorId===id)||null;
      const current=window.MattCMS?.normalizeDecorGraphicItem?.(decorOverrides[id]||{}, item.defaultMode) || decorOverrides[id] || { url:'', alt:'', mode:item.defaultMode||'theme', offsetX:0, offsetY:0, scale:100, stretchX:100, stretchY:100, rotation:0, opacity:item.defaultMode==='normal'?32:18 };
      const fields=[
        {name:'image',label:'Grafika dekoracyjna',type:'image-file'},
        {name:'alt',label:'Opis grafiki (ALT)',help:'Opcjonalny opis — jeśli grafika ma być czysto dekoracyjna, możesz zostawić puste.'},
        {name:'mode',label:'Tryb kolorów',type:'select',options:[{value:'theme',label:'DOSTOSUJ KOLOR DO STRONY (czerwony)'},{value:'normal',label:'NORMALNE KOLORY'}],help:'Tryb czerwony automatycznie dopasowuje obraz do stylistyki strony.'},
        {name:'offsetX',label:'Przesunięcie poziome X (px)',type:'number',help:'Możesz wpisać również wartość poza zakresem suwaka.'},
        {name:'offsetY',label:'Przesunięcie pionowe Y (px)',type:'number',help:'Możesz wpisać również wartość poza zakresem suwaka.'},
        {name:'scale',label:'Zoom / przybliżenie (%)',type:'number',help:'Poniżej 100% oddala grafikę, powyżej 100% ją przybliża.'},
        {name:'stretchX',label:'Rozciągnięcie poziome X (%)',type:'number',help:'100% = naturalne proporcje. Większa wartość rozciąga grafikę na boki.'},
        {name:'stretchY',label:'Rozciągnięcie pionowe Y (%)',type:'number',help:'100% = naturalne proporcje. Większa wartość rozciąga grafikę w górę i w dół.'},
        {name:'rotation',label:'Obrót (stopnie)',type:'number',help:'Pole liczbowe pozwala wpisać dowolny kąt, np. -725°, 45° albo 1080°.'},
        {name:'opacity',label:'Widoczność (%)',type:'number',help:'Im niższa wartość, tym subtelniej grafika będzie widoczna pod treścią.'}
      ];
      const slider = (name,label,min,max,step,value,suffix='') => `<label class="cms-decor-slider"><span>${label}<b data-live-value="${name}">${esc(value)}${suffix}</b></span><input type="range" data-live-slider="${name}" min="${min}" max="${max}" step="${step}" value="${esc(value)}"></label>`;
      const previewInfo=sourceEl
        ? 'Wygląd podglądu został pobrany bezpośrednio z kafelka na aktualnej stronie.'
        : 'Nie udało się odnaleźć kafelka w aktualnym widoku — używany jest podgląd awaryjny.';
      const livePreview = `<section class="cms-decor-live-editor">
        <div class="cms-decor-live-head"><div><small>PODGLĄD NA ŻYWO · 1:1</small><strong>${esc(item.label||id)}</strong></div><span>${esc(previewInfo)} Zmiany nie są zapisywane, dopóki nie klikniesz ZAPISZ.</span></div>
        <div class="cms-decor-live-stage${sourceEl?.matches?.('.command')?' cms-decor-live-stage-command':''}" data-decor-live-stage>
          <div class="cms-decor-live-source-host" data-decor-source-host></div>
          <div class="cms-decor-live-fallback" data-decor-live-fallback data-cms-decor-id="preview-fallback" ${sourceEl?'hidden':''}>
            <div class="cms-decor-live-fake-copy"><strong>${esc(item.label||'KAFELEK')}</strong><span>Podgląd położenia grafiki</span></div>
          </div>
        </div>
        <div class="cms-decor-live-sliders">
          ${slider('offsetX','POZYCJA X',-500,500,1,Number(current.offsetX||0),' px')}
          ${slider('offsetY','POZYCJA Y',-500,500,1,Number(current.offsetY||0),' px')}
          ${slider('rotation','OBRÓT',-360,360,1,Number(current.rotation||0),'°')}
          ${slider('scale','ZOOM / PRZYBLIŻENIE',10,400,1,Number(current.scale||100),'%')}
          ${slider('stretchX','ROZCIĄGNIĘCIE X',20,400,1,Number(current.stretchX||100),'%')}
          ${slider('stretchY','ROZCIĄGNIĘCIE Y',20,400,1,Number(current.stretchY||100),'%')}
          ${slider('opacity','WIDOCZNOŚĆ',1,100,1,Number(current.opacity||18),'%')}
        </div>
        <div class="cms-decor-live-quick">
          <button type="button" data-live-zoom="-10">− ODDAL 10%</button>
          <button type="button" data-live-zoom="10">+ PRZYBLIŻ 10%</button>
          <button type="button" data-live-reset-shape>↶ PROPORCJE 100%</button>
        </div>
      </section>`;
      openModal('GRAFIKA KAFELKA / DYMKA',`<form id="cms-page-decor-form" class="cms-form"><div class="cms-form-context">Edytujesz: <strong>${esc(item.label||id)}</strong></div>${livePreview}${fields.map(f=>fieldHtml(f,f.name==='image'?(current.url||''):current[f.name])).join('')}<div class="cms-form-actions"><button type="button" data-back>← WRÓĆ</button><button type="button" data-remove ${Object.prototype.hasOwnProperty.call(decorOverrides,id)?'':'disabled'}>USUŃ GRAFIKĘ</button><button class="cms-primary" type="submit">ZAPISZ</button></div></form>`);
      const form=$('#cms-page-decor-form',modal);
      bindImageFileFields(form,fields);

      const liveStage=$('[data-decor-live-stage]',form);
      const sourceHost=$('[data-decor-source-host]',form);
      const fallbackRoot=$('[data-decor-live-fallback]',form);
      let liveRoot=null;
      let liveImg=null;

      const sanitizePreviewClone=(source,clone)=>{
        const sourceRect=source.getBoundingClientRect();
        const sourceStyle=getComputedStyle(source);
        clone.classList.add('cms-decor-preview-source');
        clone.classList.remove('cms-has-decor-graphic','cms-layout-editable','cms-layout-selected','cms-layout-free-drag','cms-layout-applied','cms-layout-sized');
        clone.querySelectorAll('.cms-decor-graphic').forEach(node=>node.remove());
        clone.querySelectorAll('script').forEach(node=>node.remove());
        clone.querySelectorAll('iframe,video,audio').forEach(media=>{
          const box=document.createElement('div');
          box.className='cms-decor-preview-media-placeholder';
          const r=media.getBoundingClientRect();
          box.style.width=`${Math.max(80,Math.round(r.width||260))}px`;
          box.style.height=`${Math.max(54,Math.round(r.height||140))}px`;
          if(media.tagName==='VIDEO'&&media.getAttribute('poster')) box.style.backgroundImage=`url("${String(media.getAttribute('poster')).replace(/"/g,'\\"')}")`;
          media.replaceWith(box);
        });
        [clone,...clone.querySelectorAll('*')].forEach(node=>{
          if(!(node instanceof Element)) return;
          [...node.attributes].forEach(attr=>{ if(/^on/i.test(attr.name)) node.removeAttribute(attr.name); });
          node.removeAttribute('id');
          node.removeAttribute('contenteditable');
          node.removeAttribute('draggable');
          if(node.matches('input,select,textarea')) node.removeAttribute('name');
          if(node.matches('button')) node.setAttribute('type','button');
          if(node.matches('a')) { node.removeAttribute('href'); node.removeAttribute('target'); }
        });
        clone.setAttribute('aria-hidden','true');
        clone.setAttribute('inert','');
        clone.style.setProperty('width',`${Math.max(220,Math.round(sourceRect.width||420))}px`);
        clone.style.setProperty('max-width','100%');
        clone.style.setProperty('box-sizing','border-box');
        clone.style.setProperty('margin','0');
        clone.style.setProperty('translate','0 0');
        clone.style.removeProperty('order');
        // Kopiujemy najważniejsze cechy powierzchni źródłowego kafelka. Dzięki temu
        // również elementy zależne od kontekstu rodzica wyglądają jak na stronie.
        ['background','background-color','background-image','border','border-radius','box-shadow','color','font-family','font-size','font-weight','line-height','padding','min-height'].forEach(prop=>{
          const value=sourceStyle.getPropertyValue(prop);
          if(value) clone.style.setProperty(prop,value);
        });
        return clone;
      };

      if(sourceEl&&sourceHost){
        const cloneEl=sanitizePreviewClone(sourceEl,sourceEl.cloneNode(true));
        sourceHost.appendChild(cloneEl);
        liveRoot=cloneEl;
      } else {
        liveRoot=fallbackRoot;
        if(fallbackRoot) fallbackRoot.hidden=false;
      }

      if(liveRoot){
        liveImg=document.createElement('img');
        liveImg.className='cms-decor-graphic';
        liveImg.alt='';
        liveImg.setAttribute('aria-hidden','true');
        if(current.url) liveImg.src=current.url;
        liveRoot.appendChild(liveImg);
      }

      const valueFor=name=>Number(form.elements[name]?.value || ((name==='scale'||name==='stretchX'||name==='stretchY')?100:name==='opacity'?18:0));
      const updateLive=()=>{
        if(!liveRoot||!liveImg||!liveStage) return;
        const mode=String(form.elements.mode?.value||item.defaultMode||'theme');
        const x=valueFor('offsetX'), y=valueFor('offsetY'), rot=valueFor('rotation'), scale=valueFor('scale'), stretchX=valueFor('stretchX'), stretchY=valueFor('stretchY'), opacity=valueFor('opacity');
        liveImg.classList.toggle('cms-decor-mode-theme',mode!=='normal');
        liveImg.classList.toggle('cms-decor-mode-normal',mode==='normal');
        liveRoot.style.setProperty('--cms-decor-offset-x',`${x}px`);
        liveRoot.style.setProperty('--cms-decor-offset-y',`${y}px`);
        liveRoot.style.setProperty('--cms-decor-rotation',`${rot}deg`);
        liveRoot.style.setProperty('--cms-decor-scale',`${Math.max(.05,scale/100)}`);
        liveRoot.style.setProperty('--cms-decor-stretch-x',`${Math.max(.1,stretchX/100)}`);
        liveRoot.style.setProperty('--cms-decor-stretch-y',`${Math.max(.1,stretchY/100)}`);
        liveRoot.style.setProperty('--cms-decor-opacity',`${Math.max(.01,Math.min(1,opacity/100))}`);
        liveRoot.classList.toggle('cms-has-decor-graphic',Boolean(liveImg.getAttribute('src')));
        ['offsetX','offsetY','rotation','scale','stretchX','stretchY','opacity'].forEach(name=>{
          const out=form.querySelector(`[data-live-value="${name}"]`);
          if(out){const suffix=name==='rotation'?'°':(['scale','stretchX','stretchY','opacity'].includes(name)?'%':' px');out.textContent=`${valueFor(name)}${suffix}`;}
          const range=form.querySelector(`[data-live-slider="${name}"]`);
          if(range){const n=valueFor(name), min=Number(range.min), max=Number(range.max);range.value=String(Math.max(min,Math.min(max,n)));}
        });
      };
      $$('[data-live-slider]',form).forEach(range=>range.addEventListener('input',()=>{
        const name=range.dataset.liveSlider;
        if(form.elements[name]) form.elements[name].value=range.value;
        updateLive();
      }));
      ['offsetX','offsetY','rotation','scale','stretchX','stretchY','opacity'].forEach(name=>form.elements[name]?.addEventListener('input',updateLive));
      $$('[data-live-zoom]',form).forEach(btn=>btn.addEventListener('click',()=>{
        const input=form.elements.scale;
        if(!input) return;
        const next=Math.max(5,Math.min(800,Number(input.value||100)+Number(btn.dataset.liveZoom||0)));
        input.value=String(next);
        updateLive();
      }));
      $('[data-live-reset-shape]',form)?.addEventListener('click',()=>{
        if(form.elements.scale) form.elements.scale.value='100';
        if(form.elements.stretchX) form.elements.stretchX.value='100';
        if(form.elements.stretchY) form.elements.stretchY.value='100';
        updateLive();
      });
      form.elements.mode?.addEventListener('change',updateLive);
      const fileInput=form.querySelector('[data-cms-image-field="image"] [data-image-file]');
      fileInput?.addEventListener('change',()=>setTimeout(()=>{
        const previewSrc=form.querySelector('[data-cms-image-field="image"] [data-image-preview] img')?.src || '';
        if(liveImg&&previewSrc) liveImg.src=previewSrc;
        updateLive();
      },0));
      form.querySelector('[data-cms-image-field="image"] [data-image-remove]')?.addEventListener('click',()=>{
        if(liveImg) liveImg.removeAttribute('src');
        updateLive();
      });
      updateLive();

      $('[data-back]',form)?.addEventListener('click',draw);
      $('[data-remove]',form)?.addEventListener('click',async()=>{
        if(!Object.prototype.hasOwnProperty.call(decorOverrides,id)) return;
        if(!confirm('Usunąć własną grafikę dekoracyjną dla tego kafelka?')) return;
        delete decorOverrides[id];
        await saveOverrideMap(decorKey,decorOverrides,'Grafika dekoracyjna została usunięta.');
      });
      form.addEventListener('submit',async e=>{
        e.preventDefault();
        const submit=$('button[type="submit"]',form);
        if(submit){submit.disabled=true;submit.textContent='WYSYŁANIE…';}
        try {
          let url=String(form.elements.image?.value||current.url||'').trim();
          const file=form.querySelector('[data-cms-image-field="image"] [data-image-file]')?.files?.[0];
          if(file) url=await uploadCmsImage(file,item.label||id,`decor/${route}`);
          if(!url) throw new Error('Wybierz grafikę z dysku albo pozostaw wcześniej zapisaną.');
          const normalized=window.MattCMS?.normalizeDecorGraphicItem?.({
            url,
            alt:String(form.elements.alt?.value||'').trim(),
            mode:String(form.elements.mode?.value||item.defaultMode||'theme').trim(),
            offsetX:form.elements.offsetX?.value,
            offsetY:form.elements.offsetY?.value,
            scale:form.elements.scale?.value,
            stretchX:form.elements.stretchX?.value,
            stretchY:form.elements.stretchY?.value,
            rotation:form.elements.rotation?.value,
            opacity:form.elements.opacity?.value
          }, item.defaultMode) || { url };
          decorOverrides[id]=normalized;
          await saveOverrideMap(decorKey,decorOverrides,'Grafika dekoracyjna została zapisana.');
        } catch(error){
          notify(error.message,'error');
          if(submit){submit.disabled=false;submit.textContent='ZAPISZ';}
        }
      });
    };

    const editBanner = () => {
      const current=clone(window.MattCMS?.get(bannerKey,null)||{url:'',alt:'Grafika podstrony',fit:'cover'});
      const fields=[{name:'image',label:'Grafika nagłówkowa',type:'image-file'},{name:'alt',label:'Opis grafiki (ALT)'},{name:'fit',label:'Dopasowanie',type:'select',options:[{value:'cover',label:'Wypełnij szerokość (cover)'},{value:'contain',label:'Pokaż całą grafikę (contain)'}]}];
      openModal('GRAFIKA NAGŁÓWKOWA PODSTRONY',`<form id="cms-page-banner-form" class="cms-form">${fields.map(f=>fieldHtml(f,f.name==='image'?current.url:current[f.name])).join('')}<div class="cms-form-actions"><button type="button" data-back>← WRÓĆ</button><button class="cms-primary" type="submit">ZAPISZ</button></div></form>`);
      const form=$('#cms-page-banner-form',modal);bindImageFileFields(form,fields);
      const updateBannerPreview=()=>{const img=form.querySelector('[data-cms-image-field="image"] [data-image-preview] img');if(img)img.style.objectFit=String(form.elements.fit?.value||'cover');};
      form.elements.fit?.addEventListener('change',updateBannerPreview);form.querySelector('[data-cms-image-field="image"] [data-image-file]')?.addEventListener('change',()=>setTimeout(updateBannerPreview,0));updateBannerPreview();
      $('[data-back]',form)?.addEventListener('click',draw);form.addEventListener('submit',async e=>{e.preventDefault();const submit=$('button[type="submit"]',form);if(submit){submit.disabled=true;submit.textContent='WYSYŁANIE…';}try{let url=String(form.elements.image?.value||current.url||'');const file=form.querySelector('[data-cms-image-field="image"] [data-image-file]')?.files?.[0];if(file)url=await uploadCmsImage(file,`naglowek-${route}`,`pages/${route}`);if(!url)throw new Error('Wybierz grafikę z dysku.');await window.MattCMS.save(bannerKey,{url,alt:String(form.elements.alt?.value||'Grafika podstrony').trim(),fit:String(form.elements.fit?.value||'cover'),
            position:String(form.elements.position?.value||'center'),
            scale:Number(form.elements.scale?.value||100)});notify('Grafika nagłówkowa została zapisana.');await rerender();}catch(error){notify(error.message,'error');if(submit){submit.disabled=false;submit.textContent='ZAPISZ';}}});
    };

    draw();
  }


  function eventAdminPad(value) { return String(value).padStart(2, '0'); }

  function eventAdminSplitDateTime(value) {
    if (!value) return { date:'', time:'' };
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return { date:'', time:'' };
    return {
      date:`${d.getFullYear()}-${eventAdminPad(d.getMonth()+1)}-${eventAdminPad(d.getDate())}`,
      time:`${eventAdminPad(d.getHours())}:${eventAdminPad(d.getMinutes())}`
    };
  }

  function eventAdminCombineDateTime(date, time) {
    const d = String(date || '').trim();
    if (!d) return null;
    const t = String(time || '00:00').trim() || '00:00';
    return `${d}T${t}:00`;
  }

  function eventAdminFormatDate(value) {
    if (!value) return 'Brak daty';
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return 'Brak daty';
    try { return new Intl.DateTimeFormat('pl-PL',{day:'numeric',month:'long',year:'numeric'}).format(d); }
    catch (_) { return String(value); }
  }

  function eventAdminFormatTime(value) {
    if (!value) return '--:--';
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return '--:--';
    try { return new Intl.DateTimeFormat('pl-PL',{hour:'2-digit',minute:'2-digit',hour12:false}).format(d); }
    catch (_) { return '--:--'; }
  }

  const EVENT_ONGOING_DB_END = '9999-12-31T23:59:59.000Z';

  function eventAdminIsDbOngoingValue(value) {
    return String(value || '').startsWith('9999-12-31');
  }

  function eventAdminIsEnded(value) {
    if (!value || eventAdminIsDbOngoingValue(value)) return false;
    const d = new Date(value);
    return !Number.isNaN(d.getTime()) && d.getTime() <= Date.now();
  }

  function eventAdminIsOngoing(value, explicitOngoing=false) {
    return explicitOngoing === true || !value || eventAdminIsDbOngoingValue(value);
  }

  function eventAdminEndHtml(value) {
    if (eventAdminIsOngoing(value)) return '<span class="event-ongoing-value"><b>∞</b> W TRAKCIE</span>';
    return `${eventAdminFormatDate(value)}<div class="event-time"><span>🕒</span> ${eventAdminFormatTime(value)}</div>`;
  }

  async function eventAdminBackup(label) {
    if (!window.MattCMS?.createBackup) throw new Error('Moduł backupu nie jest dostępny.');
    return window.MattCMS.createBackup(label);
  }

  async function uploadEventImage(file, title, slot='event') {
    validateCmsImage(file);
    if (!window.firebaseClient) throw new Error('Brak połączenia z Firebase.');
    const safeTitle = slugify(title || 'event').slice(0,48) || 'event';
    const path = `${slot}-${safeTitle}-${cmsCompactStamp()}.${cmsImageExtension(file)}`;
    const { error } = await window.firebaseClient.storage.from('events').upload(path, file, {
      cacheControl:'3600', upsert:false, contentType:file.type || undefined
    });
    if (error) throw new Error(`Nie udało się wysłać grafiki eventu: ${error.message}`);
    return window.firebaseClient.storage.from('events').getPublicUrl(path).data.publicUrl;
  }

  async function fetchEventRows() {
    const { data, error } = await window.firebaseClient.from('events').select('*').order('start_date',{ascending:false});
    if (error) throw new Error(error.message);
    let workflow = {};
    try {
      workflow = await window.MattCMS?.refreshKey?.('event_workflow') || window.MattCMS?.get?.('event_workflow', {}) || {};
    } catch (_) {
      workflow = window.MattCMS?.get?.('event_workflow', {}) || {};
    }
    return (Array.isArray(data) ? data : []).map(row => {
      const meta = workflow?.[String(row?.id)] || {};
      const ongoing = meta.ongoing === true || eventAdminIsDbOngoingValue(row?.end_date);
      return {
        ...row,
        ongoing,
        _db_end_date: row?.end_date || null,
        image_fit: meta.imageFit || row?.image_fit || 'contain',
        main_image_url: (row?.main_image_url && row.main_image_url !== row.image_url ? row.main_image_url : (String(row?.id) === 'f4cc906c-3555-44a5-a856-815d40cbb301' && row?.media_revision !== 2 ? 'assets/pictures/events/event-1795507106780-6c77ca2d-a53f-4bf0-80d5-c09662437efb.png' : (row?.image_mode === 'shared' ? row.image_url : meta.mainImageUrl || row?.main_image_url || row?.image_url || ''))),
        main_image_fit: meta.mainImageFit || row?.main_image_fit || 'contain'
      };
    });
  }

  function eventAdminRowToView(row) {
    return {
      id: row?.id || 'podglad-eventu',
      title: row?.title || 'NOWY EVENT',
      date: row?.start_date || null,
      endDate: eventAdminIsOngoing(row?.end_date, row?.ongoing) ? null : (row?.end_date || null),
      image: row?.image_url || '',
      imageFit: row?.image_fit || 'contain',
      mainImage: row?.main_image_url || row?.image_url || '',
      mainImageFit: row?.main_image_fit || 'contain',
      excerpt: String(row?.description || '').length > 150 ? String(row.description).slice(0,150) + '...' : String(row?.description || ''),
      content: String(row?.description || ''),
      publishDate: row?.publish_date || null
    };
  }

  function eventAdminPreviewCard(row) {
    const view = eventAdminRowToView(row);
    if (typeof window.eventCard === 'function') return window.eventCard(view);
    const ongoing = eventAdminIsOngoing(row?.end_date, row?.ongoing);
    const ended = !ongoing && eventAdminIsEnded(row?.end_date);
    const badge = ended ? '<div class="event-ended-badge">ZAKOŃCZONY</div>' : (ongoing ? '<div class="event-ongoing-badge">∞ W TRAKCIE</div>' : '');
    return `<article class="event-card${ended?' event-ended':''}">
      <div class="event-cover event-cover-image${ended?' event-cover-ended':''}${ongoing?' event-cover-ongoing':''}">${view.image?`<img src="${window.MattCMS.escape(view.image)}" style="object-fit:${window.MattCMS.escape(view.imageFit)}" alt="">`:''}${badge}</div>
      <div class="event-body"><div class="event-date">${eventAdminFormatDate(view.date)}</div><h2>${window.MattCMS.escape(view.title)}</h2><p>${window.MattCMS.escape(view.excerpt)}</p><div class="event-actions"><span class="event-read">CZYTAJ CAŁOŚĆ →</span></div></div>
    </article>`;
  }

  function eventAdminPreviewDetail(row) {
    const v = eventAdminRowToView(row);
    return `<article class="page-panel event-detail-modern cms-event-detail-preview">
      <div class="event-publish-top"><span>OPUBLIKOWANO</span>${eventAdminFormatDate(v.publishDate)}<div class="event-time"><span>🕒</span> ${eventAdminFormatTime(v.publishDate)}</div></div>
      <div class="event-title-admin-row"><h1>${window.MattCMS.escape(v.title)}</h1></div>
      ${v.mainImage?`<div class="event-detail-image"><img src="${window.MattCMS.escape(v.mainImage)}" style="object-fit:${window.MattCMS.escape(v.mainImageFit)};object-position:center" alt=""></div>`:''}
      <div class="event-dates-box"><div><small>ROZPOCZĘCIE</small><strong>${eventAdminFormatDate(v.date)}<div class="event-time"><span>🕒</span> ${eventAdminFormatTime(v.date)}</div></strong></div><div class="${eventAdminIsOngoing(v.endDate)?'event-date-ongoing':''}"><small>ZAKOŃCZENIE</small><strong>${eventAdminEndHtml(v.endDate)}</strong></div></div>
      <div class="event-detail-description article-text">${window.MattCMS.escape(v.content || '').replace(/\n/g,'<br><br>')}</div>
    </article>`;
  }

  function openEventsManager(initialEvent = undefined) {
    if (!isAdmin() || !any(
      'events.create','events.edit','events.delete','events.publish','events.duplicate',
      'events.notes.manage','events.history.view','events.history.restore','events.bulk.manage',
      'events.autoarchive.manage','events.schedule.manage','events.images.manage'
    )) return;
    const esc = window.MattCMS.escape;
    let rows = [];

    const draw = async () => {
      openModal('EVENTY', '<div class="cms-empty">Ładowanie eventów…</div>');
      try { rows = await fetchEventRows(); }
      catch (error) { openModal('EVENTY', `<div class="cms-empty">Nie udało się pobrać eventów.<br><br><strong>${esc(error.message)}</strong></div>`); return; }

      openModal('EVENTY', `
        <div class="cms-manager-actions">
          <div class="cms-manager-action-group">${has('events.create')?'<button class="cms-primary" type="button" data-event-add>+ DODAJ EVENT</button>':''}</div>
          <p>Eventy nadal wyglądają na stronie dokładnie tak jak wcześniej. Tutaj tylko przeniesiono ich dodawanie, edycję i usuwanie do wspólnego panelu administratora.</p>
        </div>
        <div class="cms-manager-list cms-events-manager-list">${rows.length ? rows.map((row,index)=>{
          const ongoing=eventAdminIsOngoing(row.end_date,row.ongoing);
          const ended=!ongoing && eventAdminIsEnded(row.end_date);
          return `<article class="cms-manager-item cms-event-manager-item">
            <div class="cms-event-manager-summary">${row.image_url?`<img src="${esc(row.image_url)}" alt="">`:'<span class="cms-event-no-image">EVENT</span>'}<div><small>${String(index+1).padStart(2,'0')} / ${ended?'ZAKOŃCZONY':ongoing?'∞ W TRAKCIE':'AKTYWNY'}</small><strong>${esc(row.title||'Bez nazwy')}</strong><span>${esc(eventAdminFormatDate(row.start_date))}${row.publish_date?` • publikacja ${esc(eventAdminFormatDate(row.publish_date))}`:''}</span></div></div>
            <div>${has('events.edit')?`<button type="button" data-event-edit="${esc(row.id)}">EDYTUJ</button>`:''}<button type="button" data-event-view="${esc(row.id)}">PODGLĄD</button>${has('events.delete')?`<button class="danger" type="button" data-event-delete="${esc(row.id)}">USUŃ</button>`:''}</div>
          </article>`;
        }).join('') : '<div class="cms-empty">Nie ma jeszcze żadnych eventów w Firebase.</div>'}</div>
      `);
      const body=$('#cms-modal-body',modal);
      $('[data-event-add]',body)?.addEventListener('click',()=>openEventForm(null));
      $$('[data-event-edit]',body).forEach(btn=>btn.addEventListener('click',()=>openEventForm(rows.find(row=>String(row.id)===String(btn.dataset.eventEdit))||null)));
      $$('[data-event-view]',body).forEach(btn=>btn.addEventListener('click',()=>openEventReadPreview(rows.find(row=>String(row.id)===String(btn.dataset.eventView))||null)));
      if (initialEvent !== undefined) {
        const requested = initialEvent; initialEvent = undefined;
        if (requested === 'new') { if(has('events.create')) openEventForm(null); }
        else { const found=rows.find(row=>String(row.id)===String(requested)); if(found && has('events.edit')) openEventForm(found); }
        return;
      }
      $$('[data-event-delete]',body).forEach(btn=>btn.addEventListener('click',async()=>{
        const row=rows.find(item=>String(item.id)===String(btn.dataset.eventDelete));
        if(!row || !has('events.delete')) return;
        if(!confirm(`Usunąć event „${row.title||'Bez nazwy'}”? Przed usunięciem zostanie utworzony automatyczny backup.`)) return;
        btn.disabled=true;
        try {
          if(!window.MattSuite?.trashEvent)throw new Error('Moduł kosza jest niedostępny. Odśwież stronę.');
          await window.MattSuite.trashEvent(row);
          notify('Event został przeniesiony do kosza.');
          if(currentRoute()===`events/${row.id}`){ window.MattRoute.hash='#/events'; return; }
          if(typeof window.render==='function') await window.render();
          await draw(); refreshToolbar();
        } catch(error){ notify(`Nie udało się usunąć eventu: ${error.message}`,'error'); btn.disabled=false; }
      }));
    };

    const openEventReadPreview = row => {
      if(!row) return draw();
      openModal('PODGLĄD EVENTU', `<div class="cms-manager-actions"><button type="button" data-back>← WRÓĆ DO EVENTÓW</button><p>Podgląd używa tych samych klas i układu co właściwa strona eventu.</p></div><div class="cms-event-preview-tabs"><button class="active" type="button" data-event-static-mode="card">KARTA NA LIŚCIE</button><button type="button" data-event-static-mode="detail">STRONA EVENTU</button></div><div class="cms-event-static-preview" data-event-static-preview>${eventAdminPreviewCard(row)}</div>`);
      const body=$('#cms-modal-body',modal); $('[data-back]',body)?.addEventListener('click',draw);
      $$('[data-event-static-mode]',body).forEach(btn=>btn.addEventListener('click',()=>{
        $$('[data-event-static-mode]',body).forEach(x=>x.classList.toggle('active',x===btn));
        const preview=$('[data-event-static-preview]',body); if(preview) preview.innerHTML=btn.dataset.eventStaticMode==='detail'?eventAdminPreviewDetail(row):eventAdminPreviewCard(row);
      }));
    };

    const openEventForm = row => {
      const editing=Boolean(row?.id);
      if(editing && !has('events.edit')) return draw();
      if(!editing && !has('events.create')) return draw();
      const canSchedule = !editing || has('events.schedule.manage');
      const canImages = !editing || has('events.images.manage');
      const now=new Date();
      const today=`${now.getFullYear()}-${eventAdminPad(now.getMonth()+1)}-${eventAdminPad(now.getDate())}`;
      const nowTime=`${eventAdminPad(now.getHours())}:${eventAdminPad(now.getMinutes())}`;
      const start=eventAdminSplitDateTime(row?.start_date);
      const rowIsOngoing=eventAdminIsOngoing(row?.end_date,row?.ongoing);
      const end=eventAdminSplitDateTime(rowIsOngoing ? null : row?.end_date);
      const publish=eventAdminSplitDateTime(row?.publish_date);
      const hasSeparateMainImage=Boolean(
        row?.main_image_url && String(row.main_image_url)!==String(row?.image_url||'')
      );
      const current={
        title:row?.title||'', description:row?.description||'',
        startDate:start.date, startTime:start.time||'00:00', endDate:end.date, endTime:end.time||'00:00',
        publishDate:publish.date||today, publishTime:publish.time||nowTime,
        image:row?.image_url||'', imageFit:row?.image_fit||'contain',
        mainImage:row?.main_image_url||row?.image_url||'',
        mainImageFit:row?.main_image_fit||'contain',
        imageMode:hasSeparateMainImage?'separate':'shared',
        ongoing:rowIsOngoing, endedNow:false
      };
      const imageField={name:'image',label:'Grafika na liście eventów',type:'image-file'};
      const mainImageField={name:'mainImage',label:'Grafika główna na stronie eventu (opcjonalnie)',type:'image-file'};
      openModal(editing?'EDYTUJ EVENT':'DODAJ EVENT', `<form id="cms-event-form" class="cms-event-form">
        <div class="cms-event-editor-layout">
          <main class="cms-event-form-pane">
            <section class="cms-event-editor-section">
              <header class="cms-event-section-head"><div><small>01 / PODSTAWOWE</small><strong>NAZWA EVENTU</strong></div><span>To jest główny tytuł widoczny na liście i na stronie wydarzenia.</span></header>
              <div class="cms-event-section-body">${fieldHtml({name:'title',label:'Nazwa wydarzenia',required:true},current.title)}</div>
            </section>

            <section class="cms-event-editor-section">
              <header class="cms-event-section-head"><div><small>02 / TERMINY</small><strong>DATY I GODZINY</strong></div><span>${canSchedule?'Ustaw rozpoczęcie, zakończenie i moment publikacji wpisu.':'<b class="cms-permission-readonly">TYLKO PODGLĄD — brak uprawnienia do terminów/statusu</b>'}</span></header>
              <div class="cms-event-status-options">
                <div class="cms-event-ongoing-row">${fieldHtml({name:'ongoing',label:'∞ EVENT TRWA',type:'checkbox'},current.ongoing)}<p>Bez daty zakończenia.</p></div>
                <div class="cms-event-ended-row">${fieldHtml({name:'endedNow',label:'ZAKOŃCZ EVENT TERAZ',type:'checkbox'},false)}<p>Ustawi bieżący moment.</p></div>
              </div>
              <div class="cms-event-date-cards">
                <div class="cms-event-date-card cms-event-date-card--start"><b>ROZPOCZĘCIE</b><div class="cms-event-date-field-stack">${fieldHtml({name:'startDate',label:'Data',type:'date',required:true},current.startDate)}${fieldHtml({name:'startTime',label:'Godzina',type:'time'},current.startTime)}</div></div>
                <div class="cms-event-date-card cms-event-date-card--end" data-event-end-card><b>ZAKOŃCZENIE</b><div class="cms-event-end-ongoing-label" data-event-end-ongoing hidden><span class="cms-event-ongoing-symbol">∞</span><span><strong>EVENT W TRAKCIE</strong><small>Bez określonej daty zakończenia</small></span></div><div class="cms-event-date-field-stack" data-event-end-fields>${fieldHtml({name:'endDate',label:'Data',type:'date'},current.endDate)}${fieldHtml({name:'endTime',label:'Godzina',type:'time'},current.endTime)}</div></div>
                <div class="cms-event-date-card cms-event-date-card--publish"><b>PUBLIKACJA</b><div class="cms-event-publish-fields">${fieldHtml({name:'publishDate',label:'Data',type:'date'},current.publishDate)}${fieldHtml({name:'publishTime',label:'Godzina',type:'time'},current.publishTime)}</div></div>
              </div>
            </section>

            <section class="cms-event-editor-section">
              <header class="cms-event-section-head"><div><small>03 / GRAFIKI</small><strong>OBRAZY EVENTU</strong></div><span>${canImages?'Wybierz jedną grafikę dla obu widoków albo dwie osobne grafiki.':'<b class="cms-permission-readonly">TYLKO PODGLĄD — brak uprawnienia do grafik eventu</b>'}</span></header>
              <div class="cms-event-image-mode">
                <label class="cms-event-image-mode-option">
                  <input type="radio" name="imageMode" value="shared" ${current.imageMode==='shared'?'checked':''}>
                  <span><strong>JEDNA GRAFIKA</strong><small>Ten sam plik na karcie listy i na stronie eventu.</small></span>
                </label>
                <label class="cms-event-image-mode-option">
                  <input type="radio" name="imageMode" value="separate" ${current.imageMode==='separate'?'checked':''}>
                  <span><strong>DWIE RÓŻNE GRAFIKI</strong><small>Osobna miniatura listy i osobna grafika strony eventu.</small></span>
                </label>
              </div>
              <div class="cms-event-media-grid">
                <div class="cms-event-media-card" data-event-list-image-card>
                  <div class="cms-event-media-title">
                    <strong data-event-image-title-shared>GRAFIKA WSPÓLNA</strong>
                    <strong data-event-image-title-separate hidden>GRAFIKA NA LIŚCIE</strong>
                    <span data-event-image-copy-shared>Jedno zdjęcie zostanie użyte w obu podglądach.</span>
                    <span data-event-image-copy-separate hidden>Miniatura widoczna w spisie eventów.</span>
                  </div>
                  ${fieldHtml(imageField,current.image)}
                  ${fieldHtml({name:'imageFit',label:'Dopasowanie na liście',type:'select',options:[{value:'contain',label:'Dopasuj całość (contain)'},{value:'cover',label:'Przytnij do ramki (cover)'},{value:'fill',label:'Rozciągnij (fill)'},{value:'scale-down',label:'Zmniejsz bez powiększania'}]},current.imageFit)}
                  <div data-event-shared-main-fit>${fieldHtml({name:'sharedMainImageFit',label:'Dopasowanie na stronie eventu',type:'select',options:[{value:'contain',label:'Dopasuj całość (contain)'},{value:'cover',label:'Przytnij do ramki (cover)'},{value:'fill',label:'Rozciągnij (fill)'},{value:'scale-down',label:'Zmniejsz bez powiększania'}]},current.mainImageFit)}</div>
                </div>
                <div class="cms-event-media-card" data-event-main-image-card>
                  <div class="cms-event-media-title"><strong>GRAFIKA NA STRONIE EVENTU</strong><span>Drugi, niezależny plik wyświetlany po wejściu w event.</span></div>
                  ${fieldHtml(mainImageField,current.mainImage)}
                  ${fieldHtml({name:'mainImageFit',label:'Dopasowanie na stronie eventu',type:'select',options:[{value:'contain',label:'Dopasuj całość (contain)'},{value:'cover',label:'Przytnij do ramki (cover)'},{value:'fill',label:'Rozciągnij (fill)'},{value:'scale-down',label:'Zmniejsz bez powiększania'}]},current.mainImageFit)}
                </div>
              </div>
            </section>

            <section class="cms-event-editor-section">
              <header class="cms-event-section-head"><div><small>04 / TREŚĆ</small><strong>OPIS WYDARZENIA</strong></div><span>Pełna treść wpisu. Ten tekst jest również skracany do zajawki na liście eventów.</span></header>
              <div class="cms-event-section-body">${fieldHtml({name:'description',label:'Opis wydarzenia',type:'textarea',required:true},current.description)}</div>
            </section>
          </main>

          <aside class="cms-event-live-panel">
            <div class="cms-event-live-head"><div><small>PODGLĄD NA ŻYWO</small><strong>TAK EVENT BĘDZIE WYGLĄDAŁ</strong></div><span>Podgląd aktualizuje się automatycznie i nie zapisuje zmian.</span></div>
            <div class="cms-event-preview-tabs"><button class="active" type="button" data-event-preview-mode="card">KARTA NA LIŚCIE</button><button type="button" data-event-preview-mode="detail">STRONA EVENTU</button></div>
            <div class="cms-event-live-preview" data-event-live-preview></div>
          </aside>
        </div>
        <div class="cms-form-actions cms-event-form-actions"><button type="button" data-back>← WRÓĆ</button><div class="cms-event-form-actions-right">${editing&&has('events.delete')?'<button class="danger" type="button" data-delete-current>USUŃ EVENT</button>':''}<button class="cms-primary" type="submit">${editing?'ZAPISZ ZMIANY':'DODAJ EVENT'}</button></div></div>
      </form>`);
      $('.cms-modal',modal)?.classList.add('cms-modal-event');
      const form=$('#cms-event-form',modal); bindImageFileFields(form,[imageField,mainImageField]);
      // Native date inputs may allow years with more than four digits in some browsers.
      // Enforce the range on edit and again before persisting an event.
      const eventDateNames=['startDate','endDate','publishDate'];
      const eventDateValid = value => {
        if(!value) return true;
        const match=/^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
        if(!match) return false;
        const year=Number(match[1]), month=Number(match[2]), day=Number(match[3]);
        if(year<1 || month<1 || month>12 || day<1) return false;
        const test=new Date(0);test.setFullYear(year,month-1,day);
        return test.getFullYear()===year && test.getMonth()===month-1 && test.getDate()===day;
      };
      const validateEventDates = (showMessage=false) => {
        let firstInvalid=null;
        for(const name of eventDateNames){
          const input=form.elements[name];
          if(!input || input.disabled) continue;
          // Clear previous custom error before checking native validity.
          input.setCustomValidity('');
          const invalid=input.validity.badInput || !eventDateValid(input.value) || (input.value && !input.validity.valid);
          input.setCustomValidity(invalid?'Wpisz poprawną datę z czterocyfrowym rokiem (0001–9999).':'');
          if(invalid && !firstInvalid) firstInvalid=input;
        }
        if(firstInvalid && showMessage) firstInvalid.reportValidity();
        return !firstInvalid;
      };
      eventDateNames.forEach(name=>{
        const input=form.elements[name];if(!input)return;
        input.addEventListener('input',()=>validateEventDates(false));
        input.addEventListener('change',()=>validateEventDates(true));
      });

      if (!canImages) {
        form.querySelectorAll('.cms-event-image-mode input, .cms-event-media-grid input, .cms-event-media-grid select, .cms-event-media-grid button').forEach(control => { control.disabled = true; });
        form.querySelectorAll('.cms-event-media-card').forEach(card => card.classList.add('cms-permission-locked'));
      }
      if (!canSchedule) {
        ['ongoing','endedNow','startDate','startTime','endDate','endTime','publishDate','publishTime'].forEach(name => {
          if (form.elements[name]) form.elements[name].disabled = true;
        });
        form.querySelectorAll('.cms-event-status-options,.cms-event-date-cards').forEach(card => card.classList.add('cms-permission-locked'));
      }
      let previewMode='card';
      const imageFromField = name => {
        const wrap=form.querySelector(`[data-cms-image-field="${name}"]`); if(!wrap) return '';
        const file=wrap.querySelector('[data-image-file]')?.files?.[0];
        if(file) return wrap.querySelector('[data-image-preview] img')?.src || '';
        return wrap.querySelector('[data-image-current]')?.value || '';
      };
      const currentPreviewRow=()=>{
        const image=imageFromField('image');
        const sharedImages=String(form.elements.imageMode?.value||'shared')==='shared';
        const main=sharedImages ? image : imageFromField('mainImage');
        const mainFit=sharedImages ? String(form.elements.sharedMainImageFit?.value||form.elements.imageFit?.value||'contain') : String(form.elements.mainImageFit?.value||'contain');
        let endDate=form.elements.ongoing?.checked ? null : eventAdminCombineDateTime(form.elements.endDate?.value,form.elements.endTime?.value);
        if(form.elements.endedNow?.checked) endDate=new Date().toISOString();
        return {
          id:row?.id||'podglad-eventu', title:String(form.elements.title?.value||'NOWY EVENT'), description:String(form.elements.description?.value||''),
          start_date:eventAdminCombineDateTime(form.elements.startDate?.value,form.elements.startTime?.value), end_date:endDate,
          publish_date:eventAdminCombineDateTime(form.elements.publishDate?.value,form.elements.publishTime?.value),
          image_url:image, image_fit:String(form.elements.imageFit?.value||'contain'), main_image_url:main, main_image_fit:mainFit
        };
      };
      const syncEventStatusFields=()=>{
        const ongoing=Boolean(form.elements.ongoing?.checked);
        const endedNow=Boolean(form.elements.endedNow?.checked);
        if(canSchedule && ongoing && endedNow) form.elements.endedNow.checked=false;
        if(form.elements.ongoing) form.elements.ongoing.disabled=!canSchedule || Boolean(form.elements.endedNow?.checked);
        const fields=$('[data-event-end-fields]',form);
        const label=$('[data-event-end-ongoing]',form);
        if(fields) fields.hidden=ongoing;
        if(label) label.hidden=!ongoing;
        if(form.elements.endDate) form.elements.endDate.disabled=!canSchedule || ongoing;
        if(form.elements.endTime) form.elements.endTime.disabled=!canSchedule || ongoing;
        ['endedNow','startDate','startTime','publishDate','publishTime'].forEach(name=>{if(form.elements[name]) form.elements[name].disabled=!canSchedule;});
      };
      const syncEventImageMode=()=>{
        const shared=String(form.elements.imageMode?.value||'shared')==='shared';
        $$('[name="imageMode"]',form).forEach(input=>{input.disabled=!canImages;});
        const mediaGrid=$('.cms-event-media-grid',form);
        const mainCard=$('[data-event-main-image-card]',form);
        const sharedFit=$('[data-event-shared-main-fit]',form);
        const sharedTitle=$('[data-event-image-title-shared]',form);
        const separateTitle=$('[data-event-image-title-separate]',form);
        const sharedCopy=$('[data-event-image-copy-shared]',form);
        const separateCopy=$('[data-event-image-copy-separate]',form);
        if(mediaGrid) mediaGrid.classList.toggle('is-shared',shared);
        if(mainCard) mainCard.hidden=shared;
        if(sharedFit) sharedFit.hidden=!shared;
        if(sharedTitle) sharedTitle.hidden=!shared;
        if(separateTitle) separateTitle.hidden=shared;
        if(sharedCopy) sharedCopy.hidden=!shared;
        if(separateCopy) separateCopy.hidden=shared;
        $$('[name="imageMode"]',form).forEach(input=>input.closest('.cms-event-image-mode-option')?.classList.toggle('is-active',input.checked));
      };
      const renderPreview=()=>{syncEventStatusFields();syncEventImageMode();const target=$('[data-event-live-preview]',form);if(!target)return;const previewRow=currentPreviewRow();target.innerHTML=previewMode==='detail'?eventAdminPreviewDetail(previewRow):eventAdminPreviewCard(previewRow);};
      form.addEventListener('input',renderPreview); form.addEventListener('change',()=>requestAnimationFrame(renderPreview));
      $$('[data-event-preview-mode]',form).forEach(btn=>btn.addEventListener('click',()=>{previewMode=btn.dataset.eventPreviewMode==='detail'?'detail':'card';$$('[data-event-preview-mode]',form).forEach(x=>x.classList.toggle('active',x===btn));renderPreview();}));
      $('[data-back]',form)?.addEventListener('click',async()=>{
        if(row?.id && window.MattSuite?.releaseEditLock) await window.MattSuite.releaseEditLock(`event:${row.id}`);
        draw();
      });
      $('[data-delete-current]',form)?.addEventListener('click',async()=>{
        if(!row?.id || !has('events.delete')) return;
        if(!confirm(`Usunąć event „${row.title||'Bez nazwy'}”?`)) return;
        try{if(!window.MattSuite?.trashEvent)throw new Error('Moduł kosza jest niedostępny. Odśwież stronę.');await window.MattSuite.trashEvent(row);notify('Event przeniesiony do kosza.');if(currentRoute()===`events/${row.id}`){window.MattRoute.hash='#/events';return;}if(typeof window.render==='function')await window.render();await draw();refreshToolbar();}catch(error){notify(error.message,'error');}
      });
      form.addEventListener('submit',async e=>{
        e.preventDefault(); const submit=$('button[type="submit"]',form); if(submit){submit.disabled=true;submit.textContent='ZAPISYWANIE…';}
        try{
          const title=String(form.elements.title?.value||'').trim(); const description=String(form.elements.description?.value||'').trim();
          if(!title) throw new Error('Podaj nazwę eventu.'); if(!form.elements.startDate?.value) throw new Error('Podaj datę rozpoczęcia eventu.');
          if(!validateEventDates(true)) throw new Error('Popraw datę eventu: rok musi mieć dokładnie 4 cyfry (0001–9999).');
          const sharedImages=canImages ? String(form.elements.imageMode?.value||'shared')==='shared' : current.imageMode==='shared';
          let image=canImages ? imageFromField('image') : current.image;
          let mainImage=canImages ? (sharedImages ? '' : imageFromField('mainImage')) : current.mainImage;
          const imageFile=canImages ? form.querySelector('[data-cms-image-field="image"] [data-image-file]')?.files?.[0] : null;
          const mainImageFile=canImages && !sharedImages ? form.querySelector('[data-cms-image-field="mainImage"] [data-image-file]')?.files?.[0] : null;
          // Upload through authenticated Worker; GitHub token never reaches the browser.
          if (imageFile) {
            const uploaded=await window.firebaseClient.uploadEventToGitHub(imageFile);
            if(uploaded.error)throw new Error(uploaded.error.message);
            image=uploaded.data.url;
          }
          if (mainImageFile) {
            const uploaded=await window.firebaseClient.uploadEventToGitHub(mainImageFile);
            if(uploaded.error)throw new Error(uploaded.error.message);
            mainImage=uploaded.data.url;
          }
          if(sharedImages) mainImage=image;
          // Grafika jest opcjonalna, także w trybie dwóch obrazów.
          if(!sharedImages && !mainImage) mainImage=image || '';
          const ongoingRequested = canSchedule
            ? Boolean(form.elements.ongoing?.checked)
            : eventAdminIsOngoing(row?._db_end_date ?? row?.end_date, row?.ongoing);
          let endDate = canSchedule
            ? (ongoingRequested ? EVENT_ONGOING_DB_END : eventAdminCombineDateTime(form.elements.endDate?.value,form.elements.endTime?.value))
            : (row?._db_end_date ?? row?.end_date ?? EVENT_ONGOING_DB_END);
          if(canSchedule && form.elements.endedNow?.checked) endDate=new Date().toISOString();
          if(canSchedule && !form.elements.ongoing?.checked && !form.elements.endedNow?.checked && !form.elements.endDate?.value) throw new Error('Podaj datę zakończenia albo zaznacz „∞ Event trwa”.');
          const mainImageFit=canImages ? (sharedImages ? String(form.elements.sharedMainImageFit?.value||form.elements.imageFit?.value||'contain') : String(form.elements.mainImageFit?.value||'contain')) : current.mainImageFit;
          const mediaState={
            image_fit:canImages?String(form.elements.imageFit?.value||'contain'):current.imageFit,
            main_image_url:mainImage||image||null,
            main_image_fit:mainImageFit,
            image_mode:sharedImages?'shared':'separate',
            ongoing: ongoingRequested && !Boolean(form.elements.endedNow?.checked)
          };
          // Dodatkowe ustawienia grafik są trzymane w event_workflow (cms_data),
          // a nie w tabeli events. Dzięki temu działa to także z bazą bez kolumn
          // main_image_url / main_image_fit / image_fit.
          const payload={
            title,description,
            start_date:canSchedule?eventAdminCombineDateTime(form.elements.startDate?.value,form.elements.startTime?.value):(row?.start_date||null),
            end_date:endDate,
            publish_date:canSchedule?eventAdminCombineDateTime(form.elements.publishDate?.value,form.elements.publishTime?.value):(row?.publish_date||null),
            image_url:image||null,
            main_image_url:mediaState.main_image_url,
            main_image_fit:mediaState.main_image_fit,
            image_fit:mediaState.image_fit,
            image_mode:mediaState.image_mode,
            media_revision:2
          };
          await eventAdminBackup(`${editing?'AUTO: przed edycją':'AUTO: przed dodaniem'} eventu — ${title}`);
          const query=editing
            ? window.firebaseClient.from('events').update(payload).eq('id',row.id).select().single()
            : window.firebaseClient.from('events').insert(payload).select().single();
          const {data:savedRow,error}=await query; if(error) throw error;
          if (window.MattSuite?.saveEventWorkflowFromForm) {
            try {
              await window.MattSuite.saveEventWorkflowFromForm(
                form,
                { ...(savedRow || {}), ...(row || {}), ...payload, ...mediaState, id:savedRow?.id || row?.id },
                editing,
                row || null
              );
            } catch (workflowError) {
              if (!editing && savedRow?.id) {
                try { await window.firebaseClient.from('events').delete().eq('id', savedRow.id); } catch (_) {}
              }
              throw workflowError;
            }
          }
          window.MattSuite?.clearFormAutosave?.(form);
          if (savedRow?.id && window.MattSuite?.releaseEditLock) await window.MattSuite.releaseEditLock(`event:${savedRow.id}`);
          notify(editing?'Event został zapisany.':'Event został dodany.'); try { if(window.mattRefreshEventRows) await window.mattRefreshEventRows(); } catch(refreshError) { console.warn('Odświeżanie eventów:',refreshError); } await rerender(draw);
        }catch(error){notify(`Nie udało się zapisać eventu: ${error.message}`,'error');if(submit){submit.disabled=false;submit.textContent=editing?'ZAPISZ ZMIANY':'DODAJ EVENT';}}
      });
      renderPreview();
    };

    draw();
  }

  async function openBackupsManager(inlineHost = null) {
    const inline = inlineHost instanceof HTMLElement;
    const present = (title, html) => { if (inline) { if (inlineHost.isConnected) inlineHost.innerHTML = html; } else openModal(title, html); };
    const backupBody = () => inline ? inlineHost : $('#cms-modal-body', modal);
    if (!any('backups.view','github.restore')) return;
    const canViewBackups = has('backups.view');
    let activeType = 'automatic';

    const renderBackupItem = (b) => {
      const esc = window.MattCMS.escape;
      const creator = b.created_by_username || b.created_by || 'administrator';
      const typeLabel = b.backup_type === 'manual' ? 'RĘCZNY' : 'AUTO';
      return `<article class="cms-manager-item cms-backup-item" data-backup-id="${Number(b.id)}">
        <div>
          <small>#${Number(b.id)} · ${typeLabel}</small>
          <div>
            <strong>${esc(b.label || 'Backup')}</strong>
            <span>${esc(formatBackupDate(b.created_at))} · utworzył: ${esc(creator)}</span>
          </div>
        </div>
        <div>
          <button type="button" data-download-backup="${Number(b.id)}">POBIERZ JSON</button>
          ${has('backups.restore') ? `<button type="button" data-restore-backup="${Number(b.id)}">PRZYWRÓĆ</button>` : ''}
          ${(b.backup_type === 'manual' ? has('backups.delete.manual') : has('backups.delete.automatic')) ? `<button class="danger" type="button" data-delete-backup="${Number(b.id)}">USUŃ</button>` : ''}
        </div>
      </article>`;
    };

    const draw = async () => {
      if (!canViewBackups) {
        present('BACKUPY I PRZYWRACANIE', `
          <div class="cms-backup-github-only">
            ${has('github.restore') ? `<button class="cms-github-quick" type="button" data-github-restore-page title="Przywróć bieżącą podstronę do wersji z repozytorium">↶ PRZYWRÓĆ Z GITHUBA</button>` : ''}
          </div>
          <div class="cms-backup-note"><strong>WERSJA Z GITHUBA:</strong> przywraca bazową treść bieżącej podstrony z plików znajdujących się w repozytorium. Przed przywróceniem aktualny stan zostanie zabezpieczony przez system backupów.</div>
        `);
        const body = backupBody();
        $('[data-github-restore-page]', body)?.addEventListener('click', () => resetCmsKey(`page:${currentRoute()}`, 'teksty na tej podstronie'));
        return;
      }
      present('BACKUPY I PRZYWRACANIE', `<div class="cms-backup-loading">Ładowanie kopii bezpieczeństwa…</div>`);
      try {
        const backups = await window.MattCMS.listBackups();
        const automatic = backups.filter(b => b.backup_type !== 'manual');
        const manual = backups.filter(b => b.backup_type === 'manual');
        const current = activeType === 'manual' ? manual : automatic;

        present('BACKUPY I PRZYWRACANIE', `
          <div class="cms-backup-topbar">
            <div class="cms-backup-tabs" role="tablist" aria-label="Rodzaj zapisów">
              <button type="button" class="${activeType === 'automatic' ? 'active' : ''}" data-backup-tab="automatic">Automatyczne zapisy <span>${automatic.length}</span></button>
              <button type="button" class="${activeType === 'manual' ? 'active' : ''}" data-backup-tab="manual">Ręczne zapisy <span>${manual.length}</span></button>
            </div>
            ${has('github.restore') ? `<button class="cms-github-quick" type="button" data-github-restore-page title="Przywróć bieżącą podstronę do wersji z repozytorium">↶ Z GITHUBA</button>` : ''}
          </div>

          ${activeType === 'automatic' ? `
            <div class="cms-backup-note"><strong>AUTOMATYCZNE ZAPISY:</strong> powstają przed zmianami CMS, eventów i przywracaniem danych. Przechowywanych jest maksymalnie <strong>10</strong> najnowszych. Starsze są automatycznie usuwane. Każdy zapis możesz także usunąć ręcznie.</div>
          ` : `
            <div class="cms-manager-actions cms-backup-actions">
              <div class="cms-manager-action-group">
                ${has('backups.manual.create')?'<button class="cms-primary" type="button" data-create-backup>+ UTWÓRZ RĘCZNY ZAPIS</button>':''}
                ${has('backups.import')?'<button type="button" data-import-backup>↑ WCZYTAJ PLIK JSON</button>':''}
                <input type="file" data-backup-file accept="application/json,.json" hidden>
              </div>
              <p>Ręczne zapisy nie są objęte limitem 10 kopii i nie są usuwane automatycznie. Widać przy nich autora oraz datę utworzenia.</p>
            </div>
            <div class="cms-backup-note"><strong>RĘCZNE ZAPISY:</strong> zostają do czasu, aż uprawniony administrator usunie je z listy.</div>
          `}

          <div class="cms-manager-list">${current.length ? current.map(renderBackupItem).join('') : `<div class="cms-empty">${activeType === 'manual' ? 'Brak ręcznych zapisów.' : 'Brak automatycznych zapisów.'}</div>`}</div>
        `);

        const body = backupBody();
        $$('[data-backup-tab]', body).forEach(btn => btn.addEventListener('click', async () => {
          activeType = ['automatic','manual'].includes(btn.dataset.backupTab) ? btn.dataset.backupTab : 'automatic';
          await draw();
        }));

        $('[data-github-restore-page]', body)?.addEventListener('click', () => resetCmsKey(`page:${currentRoute()}`, 'teksty na tej podstronie'));

        const fileInput = $('[data-backup-file]', body);
        $('[data-create-backup]', body)?.addEventListener('click', async () => {
          const label = prompt('Nazwa ręcznego zapisu:', `Ręczny zapis — ${new Date().toLocaleString('pl-PL')}`);
          if (label === null) return;
          try {
            await window.MattCMS.createManualBackup(label || 'Ręczny zapis');
            notify('Ręczny zapis został utworzony.');
            await draw();
          } catch (e) { notify(e.message, 'error'); }
        });

        $('[data-import-backup]', body)?.addEventListener('click', () => fileInput?.click());
        fileInput?.addEventListener('change', async () => {
          const file = fileInput.files?.[0];
          if (!file) return;
          try {
            const parsed = JSON.parse(await file.text());
            const snapshot = parsed?.snapshot && parsed.snapshot.cms_data ? parsed.snapshot : parsed;
            if (!snapshot || !Array.isArray(snapshot.cms_data) || !Array.isArray(snapshot.events)) throw new Error('Ten plik nie ma prawidłowego formatu backupu Matt\'s World.');
            if (!confirm(`Przywrócić dane z pliku „${file.name}”? Przed przywróceniem powstanie automatyczny zapis bieżącego stanu.`)) return;
            await window.MattCMS.restoreSnapshot(snapshot, `plik ${file.name}`);
            notify('Backup z pliku został przywrócony.');
            setTimeout(() => location.reload(), 500);
          } catch (e) { notify(`Nie udało się wczytać pliku: ${e.message}`, 'error'); }
          finally { fileInput.value = ''; }
        });

        $$('[data-download-backup]', body).forEach(btn => btn.addEventListener('click', async () => {
          try {
            const backup = await window.MattCMS.getBackup(Number(btn.dataset.downloadBackup));
            const payload = { ...backup.snapshot, backup_id: backup.id, label: backup.label, backup_type: backup.backup_type, created_by: backup.created_by, created_by_username: backup.created_by_username, exported_at: new Date().toISOString() };
            const safeLabel = String(backup.label || 'backup').replace(/[^a-z0-9_-]+/gi, '-').replace(/^-+|-+$/g, '').slice(0,50) || 'backup';
            downloadJson(`matts-world-backup-${backup.id}-${safeLabel}.json`, payload);
          } catch (e) { notify(`Nie udało się pobrać backupu: ${e.message}`, 'error'); }
        }));

        $$('[data-restore-backup]', body).forEach(btn => btn.addEventListener('click', async () => {
          const id = Number(btn.dataset.restoreBackup);
          const selected = backups.find(x => Number(x.id) === id);
          if (!confirm(`Przywrócić zapis #${id} „${selected?.label || ''}”? Bieżący stan zostanie automatycznie zabezpieczony przed przywróceniem.`)) return;
          try { await window.MattCMS.restoreBackup(id); notify('Zapis został przywrócony.'); setTimeout(() => location.reload(), 500); }
          catch (e) { notify(`Nie udało się przywrócić: ${e.message}`, 'error'); }
        }));

        $$('[data-delete-backup]', body).forEach(btn => btn.addEventListener('click', async () => {
          const id = Number(btn.dataset.deleteBackup);
          const selected = backups.find(x => Number(x.id) === id);
          if (!confirm(`Usunąć ${selected?.backup_type === 'manual' ? 'ręczny' : 'automatyczny'} zapis #${id} „${selected?.label || ''}”? Tej operacji nie da się cofnąć.`)) return;
          try { await window.MattCMS.deleteBackup(id); notify('Zapis został usunięty.'); await draw(); }
          catch (e) { notify(`Nie udało się usunąć: ${e.message}`, 'error'); }
        }));
      } catch (error) {
        present('BACKUPY I PRZYWRACANIE', `<div class="cms-empty">Nie udało się odczytać backupów.<br><br><strong>${window.MattCMS.escape(error.message)}</strong><br><br>Sprawdź, czy backend Firebase ma aktywne funkcje i tabele odpowiedzialne za backupy.</div>`);
      }
    };

    await draw();
  }

  // MATT STUDIO 5.1: expose the existing, permission-checked visual layout designer.
  // Keep one layout engine and one Firebase storage format (page_layout:*).
  window.MattStudioLayout = Object.freeze({
    open: () => {
      if (!has('page.layout.manage')) { alert('Brak uprawnienia: page.layout.manage'); return false; }
      if (layoutEditing) return true;
      startLayoutDesigner();
      return layoutEditing;
    }
  });

  window.MattAdminTools = Object.assign(window.MattAdminTools || {}, { mountBackups: host => openBackupsManager(host), openEvents: (id) => openEventsManager(id), openDownloads: () => openDownloadsManager() });

  window.addEventListener('matt-auth-change', () => { if (!has('page.text.edit') && inlineEditing) cancelInlineEdit(); refreshToolbar(); });
  window.addEventListener('matt-route-change', () => { if (inlineEditing) finishInlineEdit(); setTimeout(refreshToolbar, 0); });
  document.addEventListener('DOMContentLoaded', () => setTimeout(refreshToolbar, 0));
  setTimeout(refreshToolbar, 600);
  window.addEventListener('resize', () => { if (toolbar) applyToolbarPosition(); });

})();
