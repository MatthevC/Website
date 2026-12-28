(() => {
  const cache = new Map();
  // Cache only in this page's memory; no privileged data is written to browser storage.
  const fetchedAt = new Map(), pendingReads = new Map(), retries = new Map(), revisions = new Map();
  const PUBLIC_TTL_MS = 3 * 60 * 1000, STAFF_TTL_MS = 60 * 1000;
  let cacheEpoch = 0;
  function invalidateKey(key) {
    revisions.set(key, (revisions.get(key) || 0) + 1);
    fetchedAt.delete(key); pendingReads.delete(key); retries.delete(key); deniedUntil.delete(key);
  }
  function clearCmsCache() {
    cacheEpoch++;
    cache.clear(); fetchedAt.clear(); pendingReads.clear(); retries.clear(); revisions.clear(); deniedUntil.clear();
  }
  function markFetched(key) {
    fetchedAt.set(key, Date.now());
    retries.delete(key);
  }
  function markAbsent(key) { cache.delete(key); markFetched(key); }
  // Keep old published VIP overrides in sync with the requested wording.
  const VIP_TEXT_OLD = 'Jesteś aktywnym subkrybentem lub inaczej finansujesz kanał.';
  const VIP_TEXT_NEW = 'Jesteś aktywnym subskrybentem lub wspierasz nas w inny sposób, przekazując Bitsy, donate’y lub boostując nasz serwer Discord.';
  function cacheData(key,data) {
    if (/^page:(viewer\/vip|vip(?:\/how-to|\/benefits)?)$/.test(key) && data && typeof data === 'object' && !Array.isArray(data)) {
      data = Object.fromEntries(Object.entries(data).map(([id,value]) => [id, typeof value === 'string' ? value.replaceAll(VIP_TEXT_OLD,VIP_TEXT_NEW) : value]));
    }
    cache.set(key,data); markFetched(key);
    return data;
  }
  let loadError = null;
  const deniedUntil = new Map();
  const isDenied = error => /missing or insufficient permissions|permission-denied/i.test(String(error?.message || error || ''));
  const warnOnce = (key, error) => {
    if (isDenied(error)) {
      if (deniedUntil.get(key) > Date.now()) return;
      deniedUntil.set(key, Date.now() + 120000);
      console.info('[MATT CMS] Brak dostępu do klucza:', key, '(kolejne próby czasowo wstrzymane)');
    } else console.warn('[MATT CMS] Błąd odczytu:', key, error?.message || error);
  };

  const managedSelectors = [
    '.recommended-grid', '.recommended-toc', '.moderator-grid', '.moderator-benefits-grid',
    '#commands-results', '.discord-channel-section', '.discord-channels-tags', '#discord-custom-bubbles', '#discord-preview',
    '#contact-topic', '.event-card', '.event-detail-modern', '#home-events',
    '.collection-toolbar', '.collection-pagination', '.rules-card-grid', '.rules-memory-tags'
  ];

  const escapeHtml = (value = '') => String(value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#039;');

  function sanitizeHtml(html = '') {
    const tpl = document.createElement('template');
    tpl.innerHTML = String(html);
    tpl.content.querySelectorAll('script,style,iframe,object,embed,form,input,button,textarea,select').forEach(el => el.remove());
    tpl.content.querySelectorAll('*').forEach(el => {
      [...el.attributes].forEach(attr => {
        const name = attr.name.toLowerCase();
        const value = String(attr.value || '').trim().toLowerCase();
        if (name.startsWith('on') || name === 'style' || name === 'srcdoc' || (['href','src'].includes(name) && value.startsWith('javascript:'))) {
          el.removeAttribute(attr.name);
        }
      });
    });
    return tpl.innerHTML;
  }

  // Automatic startup does not list the entire CMS collection, even for admins.
  const PUBLIC_CMS_KEYS = ['navigation','site_links','home_hero_image','commands','contact_topics','discord_channels','discord_join_preview','discord_join_bubbles','downloads_config','streamers','moderators','moderator_benefits','page_layout','page_layout:__global','reward_graphics','site_maintenance'];
  const CORE_CMS_KEYS = ['navigation','site_links','page_layout','page_layout:__global','site_maintenance'];
  const canLoadWorkflow = () => window.currentUserRole === 'admin' ||
    (window.currentUserRole === 'moderator' && (window.mattHasPermission?.('events.edit') || window.mattHasPermission?.('events.publish')));
  function routeGlobalKeys(route) {
    const keys = [...CORE_CMS_KEYS];
    if (route === 'home') keys.push('home_hero_image');
    if (route === 'commands' || route.endsWith('/commands')) keys.push('commands');
    if (route === 'viewer/downloads' || route === 'downloads') keys.push('downloads_config');
    if (route === 'viewer/rewards') keys.push('reward_graphics');
    if (route === 'recommended' || route === 'streamers') keys.push('streamers');
    if (route === 'moderator/team' || route === 'moderator/rules') keys.push('moderators');
    if (route === 'moderator/benefits' || route === 'moderator/how-to') keys.push('moderator_benefits');
    if (route === 'discord/channels') keys.push('discord_channels');
    if (route === 'discord/join') keys.push('discord_join_preview','discord_join_bubbles');
    if (route === 'contact') keys.push('contact_topics');
    if (canLoadWorkflow() && (route === 'home' || route === 'events' || route.startsWith('events/'))) keys.push('event_workflow');
    return keys;
  }
  function visibleKeys() {
    const role = window.currentUserRole || 'guest';
    return role === 'admin' || role === 'moderator'
      ? [...PUBLIC_CMS_KEYS, ...(canLoadWorkflow() ? ['event_workflow'] : [])]
      : CORE_CMS_KEYS;
  }
  async function loadVisibleKeys(force = false) {
    await Promise.all(visibleKeys().map(key => force ? refreshKey(key) : loadCachedKey(key)));
  }
  async function loadAll() {
    try { await loadVisibleKeys(); }
    catch(error) { loadError=error; warnOnce('cms_data:initial',error); }
  }

  const ready = loadAll();
  let activeScope = 'guest', accessLoad = null;
  // Permission changes and session switches invalidate all cached data and in-flight reads.
  // Repeated auth events for the same access state do not reload the collection.
  window.addEventListener('matt-auth-change', event => {
    const role = event?.detail?.role || 'guest';
    const scope = role === 'guest' ? 'guest' : JSON.stringify([
      role, window.currentUserProfile?.auth_user_id || window.currentUserProfile?.id || '',
      !!event?.detail?.preview, [...(event?.detail?.permissions || [])].sort()
    ]);
    if (scope === activeScope) return;
    activeScope = scope;
    clearCmsCache();
    const epoch = cacheEpoch;
    // The app also re-renders on auth change; matching requests share the same promise.
    const task = loadVisibleKeys();
    accessLoad = task;
    task.then(async () => {
      if (accessLoad === task) accessLoad = null;
      if (epoch !== cacheEpoch) return;
      const route = routeKey(String(window.MattRoute?.hash || '').split('?')[0]);
      await loadRoute(route);
      if (epoch === cacheEpoch && route === routeKey(String(window.MattRoute?.hash || '').split('?')[0])) window.MattCMS?.applyRoute?.(route);
    }).catch(error => { if (accessLoad === task) accessLoad = null; warnOnce('cms_data:auth',error); });
  });

  function get(key, fallback = null) {
    return cache.has(key) ? cache.get(key) : fallback;
  }

  async function refreshKey(key) {
    if ((deniedUntil.get(key) || 0) > Date.now()) return get(key, null);
    if (pendingReads.has(key)) return pendingReads.get(key);
    const epoch = cacheEpoch, revision = revisions.get(key) || 0;
    const valid = () => cacheEpoch === epoch && (revisions.get(key) || 0) === revision;
    const task = (async () => {
      try {
        const { data, error } = await firebaseClient.from('cms_data').select('key,data').eq('key', key).maybeSingle();
        if (!valid()) return null;
        if (error) throw error;
        deniedUntil.delete(key);
        if (data) return cacheData(key,data.data);
        markAbsent(key);
        return null;
      } catch (error) {
        if (!valid()) return null;
        const failures = (retries.get(key)?.failures || 0) + 1;
        retries.set(key, {failures, after: Date.now() + Math.min(600000, 30000 * 2 ** Math.min(failures - 1, 5))});
        warnOnce(key, error);
        return get(key, null);
      }
    })();
    pendingReads.set(key,task);
    try { return await task; }
    finally { if (pendingReads.get(key) === task) pendingReads.delete(key); }
  }

  function loadCachedKey(key) {
    if (pendingReads.has(key)) return pendingReads.get(key);
    const staff = ['admin','moderator'].includes(window.currentUserRole);
    const ttl = staff || key === 'site_maintenance' ? STAFF_TTL_MS : PUBLIC_TTL_MS;
    if ((fetchedAt.has(key) && Date.now() - fetchedAt.get(key) < ttl) || (retries.get(key)?.after || 0) > Date.now()) {
      return Promise.resolve(get(key,null));
    }
    return refreshKey(key);
  }

  async function loadRoute(path) {
    if (accessLoad) await accessLoad;
    const route = routeKey(String(path || '').split('?')[0]);
    const prefixes = ['page','page_images','page_callouts','page_custom_callouts','page_decor_graphics','page_banner','page_layout','studio_blocks','studio_hidden_tiles'];
    if (route.startsWith('rules/')) prefixes.push('rules');
    if (route === 'viewer/rewards') prefixes.push('reward_graphics');
    if (window.mattHasPermission?.('page.text.edit')) prefixes.push('studio45_history');
    const keys = [...new Set([...routeGlobalKeys(route), ...prefixes.map(prefix => prefix + ':' + route)])];
    // Missing documents are cached too. Visiting a recently viewed page costs no repeat requests.
    await Promise.all(keys.map(loadCachedKey));
  }

  async function refreshAll() {
    try {
      await loadVisibleKeys(true);
      return true;
    } catch(error) {
      warnOnce('cms_data:refresh',error);
      return false;
    }
  }

  function isPublicStructuredItem(item) {
    if (!item || typeof item !== 'object') return true;
    const visibility = String(item._visibility || 'public').toLowerCase();
    if (visibility === 'draft' || visibility === 'hidden') return false;
    if (visibility === 'scheduled') {
      const when = new Date(item._publishAt || 0).getTime();
      return Number.isFinite(when) && when > 0 && when <= Date.now();
    }
    return true;
  }

  function requireLoggedIn() {
    if (!window.currentUserRole || window.currentUserRole === 'guest') throw new Error('Musisz być zalogowany.');
  }

  function requirePermission(permission) {
    requireLoggedIn();
    if (permission && !window.mattHasPermission?.(permission)) throw new Error('Brak wymaganego uprawnienia.');
  }

  async function createBackup(label = 'Backup automatyczny', options = {}) {
    requireLoggedIn();
    const type = options?.type === 'manual' ? 'manual' : 'automatic';
    const { data, error } = await firebaseClient.rpc('matt_create_backup_v2', { p_label: label, p_type: type });
    if (error) {
      const raw = String(error.message || 'Nieznany błąd');
      if (raw.includes('matt_create_backup_v2') || raw.includes('schema cache') || error.code === 'PGRST202') {
        throw new Error('Worker nie udostępnia jeszcze tworzenia backupów. Wgraj aktualny cloudflare-worker.js.');
      }
      throw new Error(`Nie udało się utworzyć backupu: ${raw}`);
    }
    return data;
  }

  async function createManualBackup(label = 'Backup ręczny') {
    return createBackup(label, { type: 'manual' });
  }

  // Firestore may reorder map keys during serialization. Compare values, not JSON key order.
  function canonical(value) {
    if (Array.isArray(value)) return value.map(canonical);
    if (value && typeof value === 'object') {
      return Object.fromEntries(Object.keys(value).sort().map(k => [k, canonical(value[k])]));
    }
    return value;
  }

  async function save(key, data, options = {}) {
    requireLoggedIn();
    const epoch = cacheEpoch;
    // Firebase: legacy Supabase backup RPC is not available.
    // Do not block an authorized CMS write on an unrelated legacy backup operation.
    // Firestore security rules must enforce write access independently of this UI check.
    const { error } = await firebaseClient.rpc('matt_cms_save', { p_key: key, p_data: data });
    if (error) throw error;
    // Verify persisted data instead of reporting success based only on a write acknowledgement.
    const {data:stored,error:readError}=await firebaseClient.readCmsFromServer(key);
    if(readError || !stored || JSON.stringify(canonical(stored.data))!==JSON.stringify(canonical(data))) throw new Error('Zapis nie został potwierdzony przez ponowny odczyt Firestore. '+(readError?.message||''));
    if (epoch === cacheEpoch) { invalidateKey(key); cacheData(key, stored.data); }
    return data;
  }

  async function remove(key, options = {}) {
    requireLoggedIn();
    const epoch = cacheEpoch;
    // Legacy backup RPC is unavailable on Firebase; deletion still requires Firestore authorization.
    const { error } = await firebaseClient.rpc('matt_cms_remove', { p_key: key });
    if (error) throw error;
    if (epoch === cacheEpoch) { invalidateKey(key); markAbsent(key); }
  }

  async function listBackups(type = null) {
    requirePermission('backups.view');
    const {data,error}=await firebaseClient.cmsBackupRequest('matt_list_backups',{});
    if(error)throw error;
    return (data||[]).filter(row=>!type||row.backup_type===type).slice(0,200);
  }

  async function getBackup(id) {
    requirePermission('backups.view');
    const {data,error}=await firebaseClient.cmsBackupRequest('matt_get_backup',{id});
    if(error)throw error;
    return data;
  }

  async function deleteBackup(id) {
    requireLoggedIn();
    const { data, error } = await firebaseClient.rpc('matt_delete_backup', { p_backup_id: Number(id) });
    if (error) throw error;
    return data;
  }

  async function restoreBackup(id) {
    requirePermission('backups.restore');
    const { data, error } = await firebaseClient.rpc('matt_restore_backup', { p_backup_id: Number(id) });
    if (error) throw error;
    return data;
  }

  async function restoreSnapshot(snapshot, label = 'Przywrócenie z pliku') {
    requirePermission('backups.import');
    const { data, error } = await firebaseClient.rpc('matt_restore_snapshot', { p_snapshot: snapshot, p_label: label });
    if (error) throw error;
    return data;
  }

  function routeKey(path) {
    return String(path || 'home').replace(/^#\/?/, '').replace(/^\/+|\/+$/g, '') || 'home';
  }

  function safeHref(value = '#') {
    const href = String(value || '#').trim();
    if (!href) return '#';
    if (/^(https?:\/\/|mailto:|#|\/(?!\/))/i.test(href)) return href;
    return '#';
  }

  function ruleIdPart(value = '') {
    return String(value || 'zasada').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'zasada';
  }

  function extractNavigationFromDom() {
    const nav = document.getElementById('main-nav');
    if (!nav) return [];
    return [...nav.children].map(node => {
      if (node.matches('a')) {
        return { label: node.textContent.trim(), href: node.getAttribute('href') || '#', children: [] };
      }
      if (node.classList?.contains('nav-dropdown')) {
        const button = node.querySelector(':scope > button');
        const children = [...node.querySelectorAll(':scope > .dropdown-menu > a')].map(a => ({
          label: a.textContent.trim(),
          href: a.getAttribute('href') || '#'
        }));
        return { label: button?.childNodes?.[0]?.textContent?.trim() || button?.textContent?.replace('⌄','').trim() || 'KATEGORIA', href: '', children };
      }
      return null;
    }).filter(Boolean);
  }

  function withViewerLobbyNavigation(items) {
    if (!Array.isArray(items)) return items;
    return items.map(item => {
      const children = Array.isArray(item?.children) ? item.children : [];
      if (!children.some(child => child?.href === '#/viewer/vip') && String(item?.label || '').trim().toUpperCase() !== 'DLA WIDZA') return item;
      if (children.some(child => child?.href === '#/viewer/lobby')) return item;
      return {...item, children: [{label:'JAK DOŁĄCZYĆ DO LOBBY?', href:'#/viewer/lobby'}, ...children]};
    });
  }
  // Współprace to stała podstrona. Starszy zapis nawigacji z Firestore
  // nie może usunąć nowej kategorii; zachowujemy pozostałe wpisy i podmenu.
  function withPartnersNavigation(items) {
    if (!Array.isArray(items)) return items;
    const route = href => String(href || '').trim().replace(/^#/, '').replace(/\/+$/, '');
    const next = items.filter(item => route(item?.href) !== '/partners').map(item => {
      if (!Array.isArray(item?.children) || !item.children.some(child => route(child?.href) === '/partners')) return item;
      return {...item, children:item.children.filter(child => route(child?.href) !== '/partners')};
    });
    const recommended = next.findIndex(item => route(item?.href) === '/recommended');
    const contact = next.findIndex(item => route(item?.href) === '/contact');
    const position = recommended >= 0 ? recommended + 1 : contact >= 0 ? contact : next.length;
    next.splice(position, 0, {label:'WSPÓŁPRACE', href:'#/partners', children:[]});
    return next;
  }
  function renderNavigation(items) {
    items = withPartnersNavigation(withViewerLobbyNavigation(items));
    const nav = document.getElementById('main-nav');
    if (!nav || !Array.isArray(items)) return;
    const mobileHeading = nav.querySelector(':scope > .matt-mobile-heading');
    nav.innerHTML = items.map(item => {
      const label = escapeHtml(item?.label || 'KATEGORIA');
      const children = Array.isArray(item?.children) ? item.children : [];
      if (children.length) {
        return `<div class="nav-dropdown">
          <button type="button">${label} <span>⌄</span></button>
          <div class="dropdown-menu">${children.map(child => `<a href="${escapeHtml(safeHref(child?.href || '#'))}">${escapeHtml(child?.label || 'PODKATEGORIA')}</a>`).join('')}</div>
        </div>`;
      }
      return `<a href="${escapeHtml(safeHref(item?.href || '#'))}">${label}</a>`;
    }).join('');
    if (mobileHeading) nav.prepend(mobileHeading);
  }

  function renderHeroImage(data) {
    const img = document.querySelector('.hero-main.hero-main-image > img');
    if (!img) return;
    const fallback = new URL('assets/pictures/home/matts-world-hero.png', document.baseURI).href;
    const restore = () => {
      img.onerror = null;
      if (img.src !== fallback) img.src = fallback;
    };
    img.onerror = restore;
    if (!data || typeof data !== 'object') return;
    if (typeof data.alt === 'string' && data.alt.trim()) img.alt = data.alt.trim();
    const url = typeof data.url === 'string' ? data.url.trim() : '';
    if (!url) return;
    // Legacy root-relative links point outside a GitHub Pages project repository.
    let target;
    try {
      if (/^\/(?!\/)/.test(url) && !url.startsWith(new URL('.', document.baseURI).pathname)) {
        target = new URL(url.replace(/^\/+/, ''), document.baseURI).href;
      } else {
        target = new URL(url, document.baseURI).href;
      }
      if (!['https:', 'http:', 'data:', 'blob:'].includes(new URL(target).protocol)) return;
    } catch (_) { return; }
    if (img.src !== target) img.src = target;
    if (img.complete && img.naturalWidth === 0) restore();
  }


  const pageImageExclusions = [
    '.event-card', '.event-detail-modern', '#home-events', '.recommended-grid', '.moderator-grid',
    '#discord-preview', '.discord-channel-section', '.user-area', '.site-footer', '.cms-page-banner', '.hero-main.hero-main-image'
  ];

  function pageImageExcluded(img) {
    return pageImageExclusions.some(selector => img.closest(selector));
  }

  function pageImageElements(root = document.getElementById('app')) {
    if (!root) return [];
    const seen = new Map();
    return [...root.querySelectorAll('img')].filter(img => {
      if (pageImageExcluded(img)) return false;
      const src = String(img.getAttribute('src') || '').trim();
      if (!src || src.startsWith('data:')) return false;
      return true;
    }).map((img, index) => {
      if (!img.dataset.cmsImageId) {
        const raw = String(img.getAttribute('src') || `grafika-${index+1}`).split('?')[0].split('/').pop() || `grafika-${index+1}`;
        const base = ruleIdPart(raw.replace(/\.[^.]+$/, '')) || `grafika-${index+1}`;
        const count = (seen.get(base) || 0) + 1;
        seen.set(base, count);
        img.dataset.cmsImageId = count > 1 ? `${base}-${count}` : base;
      }
      if (typeof img.__mattCmsBaseSrc !== 'string') img.__mattCmsBaseSrc = img.getAttribute('src') || '';
      if (typeof img.__mattCmsBaseAlt !== 'string') img.__mattCmsBaseAlt = img.getAttribute('alt') || '';
      return img;
    });
  }

  function pageImageInfo(path) {
    return pageImageElements().map((img, index) => ({
      id: img.dataset.cmsImageId || `grafika-${index+1}`,
      src: img.getAttribute('src') || '',
      alt: img.getAttribute('alt') || '',
      baseSrc: img.__mattCmsBaseSrc || img.getAttribute('src') || '',
      baseAlt: img.__mattCmsBaseAlt || img.getAttribute('alt') || '',
      label: img.getAttribute('alt') || (img.__mattCmsBaseSrc || img.getAttribute('src') || '').split('/').pop() || `Grafika ${index+1}`,
      route: routeKey(path)
    }));
  }

  function applyPageImages(path) {
    const data = get(`page_images:${routeKey(path)}`, {}) || {};
    pageImageElements().forEach(img => {
      const item = data[img.dataset.cmsImageId];
      if (!item || typeof item !== 'object') return;
      if (item.url) img.src = String(item.url);
      if (typeof item.alt === 'string') img.alt = item.alt;
      const preview = img.closest('[data-image-preview]');
      if (preview && item.url) {
        preview.dataset.imagePreview = String(item.url);
        if (typeof item.alt === 'string') preview.dataset.imageAlt = item.alt;
      }
    });
  }
  function rewardGraphicElements(root = document.getElementById('app')) {
    if (!root) return [];
    const seen = new Map();
    return [...root.querySelectorAll('.reward-card[data-reward-card]')].map((card, index) => {
      const graphic = card.querySelector('.reward-graphic');
      if (!graphic) return null;
      const label = String(card.querySelector('h3')?.textContent || `Nagroda ${index+1}`).replace(/\s+/g, ' ').trim();
      let id = String(card.dataset.rewardGraphicId || graphic.dataset.rewardGraphicId || '').trim();
      if (!id) {
        const base = ruleIdPart(label) || `nagroda-${index+1}`;
        const count = (seen.get(base) || 0) + 1;
        seen.set(base, count);
        id = count > 1 ? `${base}-${count}` : base;
      }
      card.dataset.rewardGraphicId = id;
      graphic.dataset.rewardGraphicId = id;
      if (typeof graphic.__mattCmsRewardBaseHtml !== 'string') graphic.__mattCmsRewardBaseHtml = graphic.innerHTML;
      if (typeof graphic.__mattCmsRewardBaseText !== 'string') graphic.__mattCmsRewardBaseText = String(graphic.textContent || '').trim();
      return { card, graphic, id, label };
    }).filter(Boolean);
  }

  function rewardGraphicInfo(path) {
    if (routeKey(path) !== 'viewer/rewards') return [];
    return rewardGraphicElements().map((item, index) => ({
      id: item.id,
      label: item.label || `Nagroda ${index+1}`,
      cost: String(item.card.querySelector('.reward-cost')?.textContent || '').replace(/\s+/g, ' ').trim(),
      description: String(item.card.querySelector('p')?.textContent || '').replace(/\s+/g, ' ').trim(),
      baseText: item.graphic.__mattCmsRewardBaseText || String(item.graphic.textContent || '').trim(),
      graphicClass: [...item.graphic.classList].filter(cls => cls !== 'reward-graphic' && cls !== 'has-custom-reward-image').join(' '),
      route: 'viewer/rewards'
    }));
  }

  function normalizeRewardGraphicItem(item = {}) {
    const rawFit = String(item.fit || 'cover').toLowerCase();
    const fit = ['cover','contain','fill'].includes(rawFit) ? rawFit : 'cover';
    const rawPosition = String(item.position || 'center').toLowerCase();
    const position = ['center','top','bottom','left','right'].includes(rawPosition) ? rawPosition : 'center';
    const parsedScale = Number(item.scale);
    const scale = Number.isFinite(parsedScale) ? Math.max(50, Math.min(200, parsedScale)) : 100;
    const parsedRadius = Number(item.radius);
    const radius = Number.isFinite(parsedRadius) ? Math.max(0, Math.min(30, parsedRadius)) : 18;
    return {
      url: String(item.url || '').trim(),
      alt: String(item.alt || '').trim(),
      fit,
      position,
      scale,
      radius
    };
  }

  function applyRewardGraphics(path) {
    if (routeKey(path) !== 'viewer/rewards') return;
    const data = get('reward_graphics:viewer/rewards', {}) || {};
    rewardGraphicElements().forEach(({ graphic, id, label }) => {
      graphic.innerHTML = graphic.__mattCmsRewardBaseHtml || graphic.innerHTML;
      graphic.classList.remove('has-custom-reward-image');
      graphic.style.removeProperty('--reward-image-fit');
      graphic.style.removeProperty('--reward-image-position');
      graphic.style.removeProperty('--reward-image-scale');
      graphic.style.removeProperty('--reward-image-origin');
      graphic.style.removeProperty('--reward-image-radius');
      const item = normalizeRewardGraphicItem(data[id] || {});
      if (!item.url) return;
      const img = document.createElement('img');
      img.className = 'reward-custom-image';
      img.src = item.url;
      img.alt = item.alt || label || 'Grafika nagrody';
      img.loading = 'lazy';
      img.decoding = 'async';
      graphic.innerHTML = '';
      graphic.style.setProperty('--reward-image-fit', item.fit);
      graphic.style.setProperty('--reward-image-position', item.position);
      graphic.style.setProperty('--reward-image-scale', String(item.scale / 100));
      graphic.style.setProperty('--reward-image-origin', item.position === 'top' ? 'center top' : item.position === 'bottom' ? 'center bottom' : item.position === 'left' ? 'left center' : item.position === 'right' ? 'right center' : 'center center');
      graphic.style.setProperty('--reward-image-radius', `${item.radius}px`);
      graphic.appendChild(img);
      graphic.classList.add('has-custom-reward-image');
    });
  }

  function pageDecorGraphicElements(root = document.getElementById('app')) {
    if (!root) return [];

    const explicit = [...root.querySelectorAll('[data-cms-decor-id]')];
    const auto = [...root.querySelectorAll('[class]')].filter(el => {
      if (el.hasAttribute('data-cms-decor-id')) return false;
      if (el.closest('.cms-page-custom-callouts')) return false;
      if (el.matches('input,textarea,select,button,img,svg,nav,header,footer')) return false;

      const tokens = [...el.classList].map(v => String(v).toLowerCase());
      if (!tokens.length) return false;

      // Kafelki/boxy treści. Pomijamy ich wewnętrzne części typu icon/body/top/grid.
      const internal = tokens.some(v => /(?:^|-)(?:grid|body|top|icon|label|number|actions|copy|meta|badge|heading|title|row|list)(?:$|-)/.test(v));
      const card = tokens.some(v => /(?:^|-)card(?:$|-)/.test(v)) && !internal;
      const semantic = tokens.some(v => /(?:^|-)(?:callout|notice|summary|benefit|crate-item|pick-order-item)(?:$|-)/.test(v));
      const safeBox = tokens.some(v => /(?:^|-)(?:join-box|note-box|summary-box)(?:$|-)/.test(v));
      const discordBubble = tokens.includes('discord-configure-section');

      if (!(card || semantic || safeBox || discordBubble)) return false;

      // Elementy techniczne paneli/formularzy nie są kafelkami strony.
      if (tokens.some(v => /^(?:cms|admin|account|profile|login|first-login|edit-|file-|collection-|filter-|search-)/.test(v))) return false;
      return true;
    });

    const elements = [...new Set([...explicit, ...auto])];
    const seen = new Map();

    return elements.map((el, index) => {
      let id = String(el.dataset.cmsDecorId || '').trim();
      const tokens = [...el.classList];
      const classBase = tokens.find(v => /(?:card|callout|notice|summary|benefit|crate-item|pick-order-item|join-box|note-box)/i.test(v)) || 'kafelek';
      const stable = String(
        el.id ||
        el.dataset.eventId ||
        el.dataset.streamerLogin ||
        el.dataset.id ||
        el.dataset.command ||
        el.dataset.title ||
        el.dataset.target ||
        ''
      ).trim();
      const heading = String(el.querySelector('h1,h2,h3,h4,strong,code')?.textContent || '').replace(/\s+/g,' ').trim();
      const rawLabel = String(el.dataset.cmsDecorLabel || heading || el.textContent || `Kafelek ${index+1}`).replace(/\s+/g,' ').trim();

      if (!id) {
        const base = ruleIdPart(stable || `${classBase}-${rawLabel.slice(0,80)}`) || `kafelek-${index+1}`;
        const count = (seen.get(base) || 0) + 1;
        seen.set(base, count);
        id = count > 1 ? `${base}-${count}` : base;
        el.dataset.cmsDecorId = id;
      }
      if (!el.dataset.cmsDecorLabel) el.dataset.cmsDecorLabel = rawLabel.slice(0,120) || `Kafelek ${index+1}`;
      if (typeof el.__mattCmsDecorLabel !== 'string') el.__mattCmsDecorLabel = el.dataset.cmsDecorLabel;
      if (typeof el.__mattCmsDecorDefaultMode !== 'string') {
        el.__mattCmsDecorDefaultMode = String(el.dataset.cmsDecorDefaultMode || 'theme');
      }
      return el;
    });
  }

  function pageDecorGraphicInfo(path) {
    return pageDecorGraphicElements().map((el, index) => ({
      id: el.dataset.cmsDecorId || `dekor-${index+1}`,
      label: el.dataset.cmsDecorLabel || el.__mattCmsDecorLabel || `Kafelek ${index+1}`,
      route: routeKey(path),
      defaultMode: el.dataset.cmsDecorDefaultMode || el.__mattCmsDecorDefaultMode || 'theme'
    }));
  }

  function normalizeDecorGraphicItem(item = {}, fallbackMode = 'theme') {
    const mode = String(item.mode || fallbackMode || 'theme').toLowerCase() === 'normal' ? 'normal' : 'theme';
    const num = (value, fallback, min, max) => {
      const n = Number(value);
      if (!Number.isFinite(n)) return fallback;
      return Math.max(min, Math.min(max, n));
    };
    return {
      url: String(item.url || '').trim(),
      alt: String(item.alt || '').trim(),
      mode,
      offsetX: num(item.offsetX, 0, -1500, 1500),
      offsetY: num(item.offsetY, 0, -1500, 1500),
      scale: num(item.scale, 100, 5, 800),
      stretchX: num(item.stretchX, 100, 10, 600),
      stretchY: num(item.stretchY, 100, 10, 600),
      rotation: num(item.rotation, 0, -3600, 3600),
      opacity: num(item.opacity, mode === 'normal' ? 32 : 18, 1, 100)
    };
  }

  function applyPageDecorGraphics(path) {
    const route = routeKey(path);
    const data = get(`page_decor_graphics:${route}`, {}) || {};
    pageDecorGraphicElements().forEach(el => {
      el.querySelectorAll(':scope > .cms-decor-graphic').forEach(node => node.remove());
      el.classList.remove('cms-has-decor-graphic');
      el.style.removeProperty('--cms-decor-offset-x');
      el.style.removeProperty('--cms-decor-offset-y');
      el.style.removeProperty('--cms-decor-rotation');
      el.style.removeProperty('--cms-decor-scale');
      el.style.removeProperty('--cms-decor-stretch-x');
      el.style.removeProperty('--cms-decor-stretch-y');
      el.style.removeProperty('--cms-decor-opacity');
      const fallbackMode = el.dataset.cmsDecorDefaultMode || 'theme';
      const item = normalizeDecorGraphicItem(data[el.dataset.cmsDecorId] || {}, fallbackMode);
      if (!item.url) return;
      const img = document.createElement('img');
      img.className = `cms-decor-graphic cms-decor-mode-${item.mode}`;
      img.src = item.url;
      img.alt = item.alt || '';
      img.loading = 'lazy';
      if (!item.alt) img.setAttribute('aria-hidden', 'true');
      el.style.setProperty('--cms-decor-offset-x', `${item.offsetX}px`);
      el.style.setProperty('--cms-decor-offset-y', `${item.offsetY}px`);
      el.style.setProperty('--cms-decor-rotation', `${item.rotation}deg`);
      el.style.setProperty('--cms-decor-scale', `${item.scale / 100}`);
      el.style.setProperty('--cms-decor-stretch-x', `${item.stretchX / 100}`);
      el.style.setProperty('--cms-decor-stretch-y', `${item.stretchY / 100}`);
      el.style.setProperty('--cms-decor-opacity', `${item.opacity / 100}`);
      el.appendChild(img);
      el.classList.add('cms-has-decor-graphic');
    });
  }


  // Elementy, które w panelu administratora traktujemy jako KOMUNIKATY.
  // Oprócz małych notice/callout obejmujemy również większe bloki typu hero,
  // jeżeli pełnią rolę komunikatu / wprowadzenia do konkretnej podstrony.
  const redCalloutSelector = [
    '.notice',
    '.emotes7tv-intro-copy',
    '.emotes7tv-final-note',
    '.dixper-clean-callout',
    '.dixper-intro:not(.emotes7tv-intro)',
    '.bingo-intro',
    '.vip-card-warning',
    '.vip-note',
    '.bingo-demo-note',
    '.bingo-image-note',
    '.contact-note',
    '.pick-order-intro',
    '.recommended-note-box',
    '.reward-note',
    '.rewards-side-note',
    '.discord-showcase-note',
    '.discord-configure-section',
    '.discord-join-hero',
    '.discord-channels-hero',
    '.rules-hero',
    '.vip-hero',
    '.moderator-team-hero',
    '.moderator-benefits-hero',
    '.recommended-hero',
    '.downloads-hero',
    '.rewards-hero',
    '.rules-summary-box',
    '.event-rules-summary',
    '.downloads-summary',
    '.bingo-prize-summary',
    '.collection-summary'
  ].join(',');

  function redCalloutElements(root = document.getElementById('app')) {
    if (!root) return [];
    const counts = new Map();
    return [...root.querySelectorAll(redCalloutSelector)].map((el, index) => {
      if (!el.dataset.cmsCalloutId) {
        const preferred = String(el.id || '').trim();
        const classBase = [...el.classList].find(c => /notice|warning|intro|note|callout|hero|summary/i.test(c)) || `komunikat-${index+1}`;
        const base = ruleIdPart(preferred || classBase) || `komunikat-${index+1}`;
        const count = (counts.get(base) || 0) + 1;
        counts.set(base, count);
        el.dataset.cmsCalloutId = count > 1 ? `${base}-${count}` : base;
      }
      if (typeof el.__mattCmsBaseCalloutHtml !== 'string') el.__mattCmsBaseCalloutHtml = el.innerHTML;
      return el;
    });
  }

  function calloutInfo(path) {
    return redCalloutElements().map((el, index) => ({
      id: el.dataset.cmsCalloutId || `komunikat-${index+1}`,
      html: el.innerHTML,
      baseHtml: el.__mattCmsBaseCalloutHtml || el.innerHTML,
      text: (el.textContent || '').replace(/\s+/g, ' ').trim(),
      route: routeKey(path)
    }));
  }

  function applyPageCallouts(path) {
    const data = get(`page_callouts:${routeKey(path)}`, {}) || {};
    redCalloutElements().forEach(el => {
      const value = data[el.dataset.cmsCalloutId];
      // Starsze wersje CMS zapisywały sam string HTML. Zachowujemy pełną zgodność.
      if (typeof value === 'string') {
        el.hidden = false;
        el.innerHTML = sanitizeHtml(value);
        return;
      }
      if (value && typeof value === 'object') {
        el.hidden = value.hidden === true;
        if (typeof value.html === 'string') el.innerHTML = sanitizeHtml(value.html);
        return;
      }
      el.hidden = false;
    });
  }

  function normalizeHexColor(value, fallback) {
    const raw = String(value || '').trim();
    return /^#[0-9a-f]{6}$/i.test(raw) ? raw : fallback;
  }

  function normalizeCustomPageCallout(item = {}, index = 0) {
    const styles = new Set(['red','discord','dark','green','blue','orange','custom']);
    const style = styles.has(String(item.style || '').toLowerCase()) ? String(item.style).toLowerCase() : 'red';
    return {
      id: String(item.id || `komunikat-${Date.now()}-${index}`).replace(/[^a-zA-Z0-9_-]/g, '-') || `komunikat-${index+1}`,
      style,
      accentColor: normalizeHexColor(item.accentColor, '#ef2b2d'),
      backgroundColor: normalizeHexColor(item.backgroundColor, '#241315'),
      textColor: normalizeHexColor(item.textColor, '#c9cbd1'),
      icon: String(item.icon || 'i').slice(0, 12),
      kicker: String(item.kicker || '').trim(),
      title: String(item.title || 'NOWY KOMUNIKAT').trim(),
      text: String(item.text || '').trim(),
      buttonLabel: String(item.buttonLabel || '').trim(),
      buttonUrl: safeHref(item.buttonUrl || '')
    };
  }

  function customPageCallouts(path) {
    const items = get(`page_custom_callouts:${routeKey(path)}`, []);
    return Array.isArray(items) ? items.map(normalizeCustomPageCallout) : [];
  }

  function renderCustomPageCallouts(path, sourceItems = null) {
    document.querySelectorAll('.cms-page-custom-callouts').forEach(el => el.remove());
    const route = routeKey(path);
    const items = Array.isArray(sourceItems) ? sourceItems.map(normalizeCustomPageCallout) : customPageCallouts(route);
    if (!items.length) return;

    const root = document.getElementById('app');
    if (!root) return;
    const panel = root.querySelector('.page-panel, .error-panel') || root.querySelector('.content-wrap') || root.firstElementChild || root;
    if (!panel) return;

    const wrap = document.createElement('section');
    wrap.className = 'cms-page-custom-callouts';
    wrap.dataset.cmsCustomCallouts = route;
    wrap.innerHTML = items.map((item, index) => {
      const text = escapeHtml(item.text).replace(/\n/g, '<br>');
      const button = item.buttonLabel ? `<a class="cms-page-callout-button" href="${escapeHtml(item.buttonUrl || '#')}">${escapeHtml(item.buttonLabel)}</a>` : '';
      const customStyle = item.style === 'custom'
        ? ` style="--bubble-accent:${escapeHtml(item.accentColor)};--bubble-bg:${escapeHtml(item.backgroundColor)};--bubble-text:${escapeHtml(item.textColor)}"`
        : '';
      return `<article class="cms-page-callout cms-page-callout-${escapeHtml(item.style)}" data-cms-custom-callout-id="${escapeHtml(item.id)}"${customStyle}>
        <div class="cms-page-callout-icon" aria-hidden="true">${escapeHtml(item.icon || 'i')}</div>
        <div class="cms-page-callout-copy">
          ${item.kicker ? `<small>${escapeHtml(item.kicker)}</small>` : ''}
          <h2>${escapeHtml(item.title || 'DYMEK')}</h2>
          ${text ? `<p>${text}</p>` : ''}
          ${button}
        </div>
      </article>`;
    }).join('');

    // Własne dymki trafiają zawsze wysoko na podstronie, ale pod dodatkową grafiką nagłówkową.
    const banner = panel.querySelector(':scope > .cms-page-banner');
    const back = panel.querySelector(':scope > .back-link');
    if (banner) banner.insertAdjacentElement('afterend', wrap);
    else if (back) back.insertAdjacentElement('afterend', wrap);
    else panel.insertBefore(wrap, panel.firstChild);
  }

  function applyCustomPageCallouts(path) {
    renderCustomPageCallouts(path, customPageCallouts(path));
  }

  function renderPageBanner(path, data) {
    document.querySelectorAll('.cms-page-banner').forEach(el => el.remove());
    if (!data || !data.url || routeKey(path) === 'home') return;
    const root = document.getElementById('app');
    if (!root) return;
    const wrap = root.querySelector('.content-wrap') || root.firstElementChild || root;
    const panel = wrap.querySelector('.page-panel') || wrap;
    const anchor = panel.querySelector('.back-link');
    const banner = document.createElement('section');
    banner.className = `cms-page-banner cms-page-banner-${String(data.fit || 'cover').replace(/[^a-z]/gi,'')}`;
    banner.innerHTML = `<img src="${escapeHtml(String(data.url))}" alt="${escapeHtml(String(data.alt || 'Grafika podstrony'))}" loading="lazy">`;
    if (anchor?.nextSibling) anchor.parentNode.insertBefore(banner, anchor.nextSibling);
    else if (anchor) anchor.parentNode.appendChild(banner);
    else panel.insertBefore(banner, panel.firstChild);
  }

  function applyPageBanner(path) {
    const p = routeKey(path);
    if (p === 'home') return;
    renderPageBanner(p, get(`page_banner:${p}`, null));
  }

  function renderRules(items, path) {
    const grid = document.querySelector('.rules-card-grid');
    if (!grid || !Array.isArray(items)) return;
    const route = routeKey(path);
    const usedIds = new Set();

    const normalized = items.map((item, index) => {
      let id = String(item?.id || '').trim();
      if (!id || usedIds.has(id)) id = `${ruleIdPart(route)}-${ruleIdPart(item?.label || item?.title || `zasada-${index+1}`)}`;
      let unique = id, suffix = 2;
      while (usedIds.has(unique)) unique = `${id}-${suffix++}`;
      usedIds.add(unique);
      return { ...item, id: unique };
    });

    grid.innerHTML = normalized.map((item, index) => {
      const number = String(index + 1).padStart(2, '0');
      const description = sanitizeHtml(item?.descriptionHtml ?? escapeHtml(item?.description || ''));
      const extra = sanitizeHtml(item?.extraHtml || '');
      const wide = item?.wide ? ' event-rule-card-wide' : '';
      return `<section class="rule-card${wide}" id="${escapeHtml(item.id)}">
        <div class="rule-card-top"><div class="rule-card-number">${number}</div><div class="rule-card-icon" aria-hidden="true">${escapeHtml(item?.icon || '📌')}</div></div>
        <div class="rule-card-label">${escapeHtml(item?.label || `ZASADA ${number}`)}</div>
        <h2>${escapeHtml(item?.title || 'Nowa zasada')}</h2>
        <p>${description}</p>${extra}
      </section>`;
    }).join('');

    const tags = document.querySelector('.rules-memory-tags');
    if (tags) {
      tags.innerHTML = normalized.map(item => `<span class="rule-scroll-link" data-target="${escapeHtml(item.id)}">${escapeHtml(item?.label || item?.title || 'ZASADA')}</span>`).join('');
    }
  }

  function applyGlobal() {
    const navigation = get('navigation', null);
    if (navigation) renderNavigation(navigation);
  }

  function isManaged(el) {
    return managedSelectors.some(selector => el.closest(selector));
  }

  function editableElements(root = document.getElementById('app')) {
    if (!root) return [];
    const selectors = 'h1,h2,h3,h4,p,li,label > span,.rules-hero-badge,.moderator-kicker,.moderator-section-label,.discord-channels-kicker,.discord-join-kicker,.recommended-hero-badge,.side-card-kicker,.num,.event-date,.contact-note';
    return [...root.querySelectorAll(selectors)].filter(el => {
      if (isManaged(el)) return false;
      if (el.closest('nav,.user-area,.site-footer')) return false;
      if (el.children.length && [...el.children].some(child => ['INPUT','TEXTAREA','SELECT','BUTTON'].includes(child.tagName))) return false;
      return true;
    });
  }

  function decorateEditable(path) {
    const items = editableElements();
    items.forEach((el, index) => {
      el.dataset.cmsTextId = `t${String(index + 1).padStart(4, '0')}`;
      el.dataset.cmsRoute = routeKey(path);
      // Zachowujemy treść pochodzącą z plików GitHuba jako warstwę bazową.
      if (typeof el.__mattCmsBaseHtml !== 'string') el.__mattCmsBaseHtml = el.innerHTML;
    });
    return items;
  }

  function baseHtml(el) {
    return typeof el?.__mattCmsBaseHtml === 'string' ? el.__mattCmsBaseHtml : (el?.innerHTML || '');
  }

  function applyTextOverrides(path) {
    const key = `page:${routeKey(path)}`;
    const overrides = get(key, {}) || {};
    decorateEditable(path).forEach(el => {
      const value = overrides[el.dataset.cmsTextId];
      if (typeof value === 'string') el.innerHTML = sanitizeHtml(value);
    });
  }

  // Studio 3.6: reversible removal of original page tiles, persisted in Firebase.
  // IDs are assigned before hiding, so their mapping remains stable on each route render.
  function applyHiddenTiles(path) {
    const key = `studio_hidden_tiles:${routeKey(path)}`;
    const saved = get(key, []);
    const hidden = new Set(Array.isArray(saved) ? saved.filter(v => typeof v === 'string') : []);
    const els = decorateEditable(path);
    const selector = 'article,.info-card,.vip-card,.benefit-card,.content-card,.feature-card,.rule-card,.glass-card,.card,.callout,.alert,.section-card';
    for (const el of els) {
      const card = el.closest(selector) || el;
      // Hide a card when its first editable text element is marked as hidden.
      const first = card.querySelector('[data-cms-text-id]') || el;
      if (first !== el) continue;
      const managed = hidden.has(el.dataset.cmsTextId);
      if (managed) { card.style.setProperty('display', 'none'); card.dataset.mattStudioHidden = '1'; }
      else if (card.dataset.mattStudioHidden === '1') { card.style.removeProperty('display'); delete card.dataset.mattStudioHidden; }
    }
  }

  function parseTwitchUrl(value) {
    const raw = String(value || '').trim();
    if (!raw) return null;
    try {
      const normalized = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw.replace(/^\/+/, '')}`;
      return new URL(normalized);
    } catch (_) {
      return null;
    }
  }

  function twitchLoginFromUrl(value) {
    const url = parseTwitchUrl(value);
    if (!url) return '';
    const host = url.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');
    if (host !== 'twitch.tv') return '';
    const parts = url.pathname.split('/').filter(Boolean);
    if (!parts.length) return '';
    let login = '';
    try { login = decodeURIComponent(parts[0]).replace(/^@/, '').trim(); } catch (_) { login = parts[0].trim(); }
    const reserved = new Set(['directory','downloads','jobs','p','settings','subscriptions','videos','clip','clips','inventory','wallet','search']);
    if (!login || reserved.has(login.toLowerCase()) || !/^[a-z0-9_]{1,25}$/i.test(login)) return '';
    return login.toLowerCase();
  }

  function normalizeTwitchLogin(value = '') {
    const raw = String(value || '').trim();
    if (!raw) return '';
    const fromUrl = twitchLoginFromUrl(raw);
    if (fromUrl) return fromUrl;
    const login = raw.replace(/^@/, '').trim().toLowerCase();
    const reserved = new Set(['directory','downloads','jobs','p','settings','subscriptions','videos','clip','clips','inventory','wallet','search']);
    if (!login || reserved.has(login) || !/^[a-z0-9_]{1,25}$/.test(login)) return '';
    return login;
  }

  function twitchClipSlugFromUrl(value) {
    const url = parseTwitchUrl(value);
    if (!url) return '';
    const host = url.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');
    const queryClip = String(url.searchParams.get('clip') || '').trim();
    if (queryClip && (host === 'clips.twitch.tv' || host === 'twitch.tv')) return queryClip;

    const parts = url.pathname.split('/').filter(Boolean);
    if (host === 'clips.twitch.tv') {
      if (!parts.length) return '';
      if (parts[0].toLowerCase() === 'embed') return queryClip;
      try { return decodeURIComponent(parts[0]).trim(); } catch (_) { return parts[0].trim(); }
    }
    if (host === 'twitch.tv') {
      const clipIndex = parts.findIndex(part => part.toLowerCase() === 'clip');
      if (clipIndex >= 0 && parts[clipIndex + 1]) {
        try { return decodeURIComponent(parts[clipIndex + 1]).trim(); } catch (_) { return parts[clipIndex + 1].trim(); }
      }
    }
    return '';
  }

  function normalizeStreamer(item = {}) {
    const streamer = { ...item };
    if (!streamer.channelUrl && streamer.login) streamer.channelUrl = `https://www.twitch.tv/${streamer.login}`;
    streamer.login = twitchLoginFromUrl(streamer.channelUrl) || String(streamer.login || '').trim().toLowerCase();
    if (!streamer.clipUrl && streamer.clipSlug) streamer.clipUrl = `https://clips.twitch.tv/${streamer.clipSlug}`;
    streamer.clipSlug = twitchClipSlugFromUrl(streamer.clipUrl) || String(streamer.clipSlug || '').trim();
    return streamer;
  }

  function gameBoxArt(name) {
    const map = {
      'Dead by Daylight': 'https://static-cdn.jtvnw.net/ttv-boxart/Dead%20by%20Daylight-144x192.jpg',
      'Euro Truck Simulator 2': 'https://static-cdn.jtvnw.net/ttv-boxart/Euro%20Truck%20Simulator%202-144x192.jpg',
      'League of Legends': 'https://static-cdn.jtvnw.net/ttv-boxart/League%20of%20Legends-144x192.jpg',
      'Fortnite': 'https://static-cdn.jtvnw.net/ttv-boxart/Fortnite-144x192.jpg',
      'Teamfight Tactics': 'https://static-cdn.jtvnw.net/ttv-boxart/Teamfight%20Tactics-144x192.jpg',
      'VALORANT': 'https://static-cdn.jtvnw.net/ttv-boxart/VALORANT-144x192.jpg',
      'Counter-Strike 2': 'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/730/library_600x900_2x.jpg',
      'R.E.P.O.': 'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/3241660/library_600x900_2x.jpg',
      'Among Us': 'https://static-cdn.jtvnw.net/ttv-boxart/Among%20Us-144x192.jpg',
      'Mortal Kombat X': 'https://static-cdn.jtvnw.net/ttv-boxart/Mortal%20Kombat%20X-144x192.jpg',
      'Mortal Kombat 11': 'https://static-cdn.jtvnw.net/ttv-boxart/Mortal%20Kombat%2011-144x192.jpg',
      'Demonologist': 'https://static-cdn.jtvnw.net/ttv-boxart/Demonologist-144x192.jpg'
    };
    return map[name] || `https://static-cdn.jtvnw.net/ttv-boxart/${encodeURIComponent(name)}-144x192.jpg`;
  }

  function renderStreamers(items) {
    const grid = document.querySelector('.recommended-grid');
    const toc = document.querySelector('.recommended-toc');
    if (!grid || !toc || !Array.isArray(items)) return;
    const clipParent = location.hostname || 'matthevc.github.io';
    const canPreviewHidden = window.currentUserRole === 'admin' || window.mattHasPermission?.('streamers.preview.nonpublic') === true;
    const streamers = items.filter(item => canPreviewHidden || isPublicStructuredItem(item)).map(normalizeStreamer);
    grid.innerHTML = streamers.map((s, index) => `
      <article class="recommended-card" id="streamer-${escapeHtml(s.login)}" data-recommended-section data-streamer-login="${escapeHtml(s.login)}" data-streamer-name="${escapeHtml(s.displayName || s.login)}">
        <div class="recommended-head">
          <a class="recommended-avatar-link" href="${escapeHtml(s.channelUrl || '#')}" target="_blank" rel="noopener" aria-label="Otwórz kanał Twitch ${escapeHtml(s.displayName || s.login)}">
            <span class="recommended-avatar-wrap"><img class="recommended-avatar" data-streamer-avatar src="https://unavatar.io/twitch/${encodeURIComponent(s.login || '')}" alt="Avatar ${escapeHtml(s.displayName || s.login)}" loading="lazy" decoding="async"></span>
            <span class="recommended-avatar-hover">TWITCH ↗</span>
          </a>
          <div class="recommended-meta"><span class="recommended-index">${String(index + 1).padStart(2,'0')} / POLECANY TWÓRCA</span><h2 data-streamer-name-target>${escapeHtml(s.displayName || s.login)}</h2><p>${escapeHtml(s.tagline || '')}</p></div>
          <div class="recommended-actions"><a class="recommended-action primary" href="${escapeHtml(s.channelUrl || '#')}" target="_blank" rel="noopener">TWITCH ↗</a><a class="recommended-action" href="${escapeHtml(s.clipUrl || '#')}" target="_blank" rel="noopener">OTWÓRZ KLIP ↗</a></div>
        </div>
        <div class="recommended-body">
          <div class="recommended-clip-frame"><iframe data-twitch-clip-src="https://clips.twitch.tv/embed?clip=${encodeURIComponent(s.clipSlug || '')}&parent=${encodeURIComponent(clipParent)}&autoplay=false" title="Polecany klip Twitch — ${escapeHtml(s.displayName || s.login)}" loading="lazy" allowfullscreen></iframe></div>
          <div class="recommended-side"><div class="recommended-note-box"><h3>NAJCZĘŚCIEJ OGRYWANE</h3><div class="recommended-games">${(s.games || []).map(game => `<span class="recommended-game-chip"><img src="${escapeHtml(gameBoxArt(game))}" alt="${escapeHtml(game)}" loading="lazy" decoding="async" fetchpriority="low" referrerpolicy="no-referrer"><strong>${escapeHtml(game)}</strong></span>`).join('')}</div></div></div>
        </div>
      </article>`).join('');
    const title = toc.querySelector('.recommended-toc-title')?.outerHTML || '<div class="recommended-toc-title">TWÓRCY</div>';
    toc.innerHTML = `${title}<div class="recommended-toc-track" aria-hidden="true"><span data-recommended-progress></span></div>${streamers.map((s,index)=>`<button type="button" class="recommended-toc-link${index===0?' active':''}" data-recommended-target="streamer-${escapeHtml(s.login)}"><span>${String(index+1).padStart(2,'0')}</span><strong>${escapeHtml(s.displayName || s.login)}</strong></button>`).join('')}`;
  }

  function renderModerators(items) {
    const grid = document.querySelector('.moderator-grid');
    if (!grid || !Array.isArray(items)) return;
    grid.innerHTML = items.map((m,index)=>`
      <article class="moderator-card" data-cms-moderator="${index}">
        <div class="moderator-photo-wrap"><img class="moderator-photo" src="${escapeHtml(m.image || '')}" alt="Portret moderatora ${escapeHtml(m.name || '')}" loading="lazy"><div class="moderator-photo-index">${String(index+1).padStart(2,'0')}</div></div>
        <div class="moderator-card-body"><div class="moderator-name-row"><h2>${escapeHtml(m.name || '')}</h2><span class="moderator-role">${escapeHtml(m.role || '')}</span></div><p>${escapeHtml(m.description || '')}</p><div class="moderator-links"><a class="moderator-social moderator-twitch" href="${escapeHtml(m.twitch || '#')}" target="_blank" rel="noopener"><span>TWITCH</span><strong>${escapeHtml(m.name || '')}</strong><b>↗</b></a><div class="moderator-social moderator-discord"><span>DISCORD</span><strong>${escapeHtml(m.discord || '')}</strong></div></div></div>
      </article>`).join('');
  }

  function renderBenefits(items) {
    const grid = document.querySelector('.moderator-benefits-grid');
    if (!grid || !Array.isArray(items)) return;
    grid.innerHTML = items.map((b,index)=>`<article class="moderator-benefit-card" data-cms-benefit="${index}"><span class="moderator-benefit-number">${String(index+1).padStart(2,'0')}</span><div><h3>${escapeHtml(b.title || '')}</h3><p>${escapeHtml(b.description || '')}</p></div></article>`).join('');
  }

  function renderDiscordChannels(categories) {
    const page = document.querySelector('.discord-channels-page');
    const panel = document.querySelector('.discord-channels-panel');
    const tags = document.querySelector('.discord-channels-tags');
    if (!page || !panel || !Array.isArray(categories)) return;
    panel.querySelectorAll('.discord-channel-section').forEach(el => el.remove());
    if (tags) tags.innerHTML = categories.map(c => `<span class="rule-scroll-link discord-channel-jump" data-target="discord-cms-${escapeHtml(c.id)}">${escapeHtml(c.icon || '📁')} ${escapeHtml(c.title || '')}</span>`).join('');
    panel.insertAdjacentHTML('beforeend', categories.map((c,index)=>`
      <section class="discord-channel-section" id="discord-cms-${escapeHtml(c.id)}" data-cms-discord-category="${index}">
        <div class="discord-section-heading"><div><span class="discord-section-number">${String(index+1).padStart(2,'0')}</span><h2>${escapeHtml(c.title || '')}</h2></div><p>${escapeHtml(c.description || '')}</p></div>
        <div class="discord-channel-list">${(c.channels || []).map((ch,chIndex)=>`<article class="discord-channel-row${ch.featured?' featured':''}" data-cms-channel="${chIndex}"><div class="discord-channel-name"><span class="discord-channel-symbol">${escapeHtml(ch.icon || '#')}</span><strong>${escapeHtml(ch.name || '')}</strong></div><p>${escapeHtml(ch.description || '')}</p></article>`).join('')}</div>
      </section>`).join(''));
  }

  function renderContactTopics(topics) {
    const select = document.getElementById('contact-topic');
    if (!select || !Array.isArray(topics)) return;
    select.innerHTML = '<option value="" selected disabled>Wybierz temat</option>' + topics.map(topic => `<option>${escapeHtml(topic)}</option>`).join('');
  }


  function discordCalloutStyle(value) {
    const allowed = new Set(['red','discord','dark','green','custom']);
    const style = String(value || 'red').toLowerCase();
    return allowed.has(style) ? style : 'red';
  }

  function renderDiscordJoinBubbles(items) {
    const wrap = document.getElementById('discord-custom-bubbles');
    if (!wrap || !Array.isArray(items)) return;
    wrap.innerHTML = items.map((item,index) => {
      const style = discordCalloutStyle(item.style);
      const rawUrl = String(item.buttonUrl || '').trim();
      const useDiscord = !rawUrl || rawUrl === 'discord' || rawUrl === 'discordUrl';
      const href = useDiscord ? '#' : safeHref(rawUrl);
      const button = String(item.buttonText || '').trim();
      const customStyle = style === 'custom'
        ? ` style="--discord-callout-accent:${escapeHtml(normalizeHexColor(item.accentColor,'#ef2b2d'))};--discord-callout-bg:${escapeHtml(normalizeHexColor(item.backgroundColor,'#241315'))};--discord-callout-text:${escapeHtml(normalizeHexColor(item.textColor,'#c9cbd1'))}"`
        : '';
      return `<section class="discord-configure-section discord-callout-${style}" data-discord-callout data-cms-callout="${index}"${customStyle}>
        <div class="discord-configure-icon" aria-hidden="true">${escapeHtml(item.icon || '⚙')}</div>
        <div class="discord-configure-copy">
          <span>${escapeHtml(item.kicker || '')}</span>
          <h2>${escapeHtml(item.title || '')}${item.highlight ? ` <strong>${escapeHtml(item.highlight)}</strong>` : ''}</h2>
          <p>${escapeHtml(item.description || '')}</p>
          ${item.emphasis ? `<p class="discord-configure-highlight">${escapeHtml(item.emphasis)}</p>` : ''}
        </div>
        ${button ? `<a class="discord-configure-button" href="${escapeHtml(href)}" ${useDiscord?'data-site-link="discordUrl"':''} target="_blank" rel="noopener">${escapeHtml(button)} →</a>` : ''}
      </section>`;
    }).join('');
  }

  function roleClass(kind = '') {
    const v = String(kind || '').toLowerCase();
    if (v === 'streamer') return 'role-streamer';
    if (v === 'moderator' || v === 'mod') return 'role-mod';
    if (v === 'vip') return 'role-vip';
    return '';
  }

  function avatarClass(kind = '') {
    const v = String(kind || '').toLowerCase();
    if (v === 'vip') return 'vip avatar-purple';
    if (v === 'moderator' || v === 'mod') return 'avatar-red';
    if (v === 'streamer') return 'avatar-gold';
    return 'avatar-gray';
  }

  function normalizeDiscordMember(member = {}) {
    const m = { ...(member || {}) };
    const twitchLogin = normalizeTwitchLogin(m.twitchLogin || m.twitchNick || m.twitch || '');
    if (twitchLogin) {
      m.twitchLogin = twitchLogin;
      m.twitch = `https://www.twitch.tv/${twitchLogin}`;
      // Używamy wyłącznie avatara zapisanego przez panel administratora.
      // Nie tworzymy już automatycznie URL unavatar.io, bo jego awaria dawała
      // uszkodzony obraz mimo poprawnego nicku Twitch. Bez zapisanego avatara
      // renderer pokaże bezpieczny fallback (literę / kolor roli).
      const savedImage = String(m.image || '').trim();
      m.image = /^https:\/\/unavatar\.io\/twitch\//i.test(savedImage) ? '' : savedImage;
    } else {
      m.twitchLogin = '';
      m.twitch = '';
    }
    return m;
  }

  function renderDiscordMember(member = {}, gi = 0, mi = 0) {
    const m = normalizeDiscordMember(member);
    const twitch = String(m.twitch || '').trim();
    const twitchLogin = String(m.twitchLogin || '').trim();
    const attrs = `class="discord-member${twitch ? ' discord-member-link' : ''}" data-cms-preview-member="${gi}:${mi}"${twitchLogin ? ` data-twitch-login="${escapeHtml(twitchLogin)}"` : ''}`;
    const open = twitch
      ? `<a ${attrs} href="${escapeHtml(safeHref(twitch))}" target="_blank" rel="noopener noreferrer" aria-label="Otwórz kanał Twitch ${escapeHtml(twitchLogin || m.name || '')} w nowej karcie">`
      : `<div ${attrs}>`;
    const close = twitch ? '</a>' : '</div>';
    const avatar = m.image
      ? `<img class="member-avatar member-photo" src="${escapeHtml(m.image)}" alt="${escapeHtml(m.name||'')}" loading="lazy">`
      : `<span class="member-avatar ${avatarClass(m.kind)}">${escapeHtml(m.initial || String(m.name||'?').charAt(0).toUpperCase())}</span>`;
    const twitchUi = twitch ? `<span class="discord-member-twitch-mark" aria-hidden="true">↗</span><span class="discord-member-twitch-tooltip" role="tooltip"><b>TWITCH</b><span>twitch.tv/${escapeHtml(twitchLogin)}</span><small>Otwórz w nowej karcie ↗</small></span>` : '';
    return `${open}${avatar}<div class="discord-member-copy"><strong class="${roleClass(m.kind)}">${escapeHtml(m.name || '')}</strong><small>${escapeHtml(m.status || '')}</small></div>${twitchUi}${close}`;
  }

  function renderDiscordJoinPreview(data) {
    const section = document.getElementById('discord-preview');
    if (!section || !data || typeof data !== 'object') return;
    const categories = Array.isArray(data.categories) ? data.categories : [];
    const messages = Array.isArray(data.messages) ? data.messages : [];
    const memberGroups = Array.isArray(data.memberGroups) ? data.memberGroups : [];
    const activeChannel = String(data.activeChannel || 'live-alert');
    const composerText = String(data.composerText || `Napisz na # ${activeChannel}`);
    const boostLabel = String(data.boostLabel || 'cel dot. wzmocnienia');
    const boostValue = String(data.boostValue || '2/3');

    section.innerHTML = `
      <div class="discord-section-title">
        <div><span>${escapeHtml(data.kicker || '03 / PODGLĄD SERWERA')}</span><h2>${escapeHtml(data.title || "TAK WYGLĄDA MATT'S WORLD")}</h2></div>
        <p>${escapeHtml(data.description || '')}</p>
      </div>
      <div class="discord-showcase-wrap">
        <div class="discord-showcase-note">
          <span>${escapeHtml(data.noteBadge || "PODGLĄD MATT'S WORLD")}</span>
          <strong>${escapeHtml(data.noteTitle || '')}</strong>
          <p>${escapeHtml(data.noteText || '')}</p>
        </div>
        <div class="discord-app-preview discord-app-preview-expanded" aria-label="Przykładowy podgląd serwera MATT'S WORLD">
          <aside class="discord-app-rail" aria-label="Przykładowe ikony serwerów">
            <div class="discord-app-home discord-rail-icon discord-rail-home" aria-label="Discord"><svg class="discord-rail-discord-logo" viewBox="0 0 24 24" aria-hidden="true"><path d="M19.54 4.44A16.2 16.2 0 0 0 15.6 3.2l-.48.98a14.8 14.8 0 0 0-6.24 0L8.4 3.2a16.2 16.2 0 0 0-3.94 1.24C2.2 7.72 1.5 11.1 1.84 14.42a15.7 15.7 0 0 0 4.8 2.44l1.17-1.6c-.63-.23-1.22-.5-1.77-.82l.43-.34c3.5 1.64 7.48 1.64 10.98 0l.43.34c-.55.32-1.14.59-1.77.82l1.17 1.6a15.7 15.7 0 0 0 4.8-2.44c.4-3.84-.65-7.19-2.54-9.98ZM8.6 13.6c-1.02 0-1.85-.94-1.85-2.1s.82-2.1 1.85-2.1 1.87.94 1.85 2.1c0 1.16-.82 2.1-1.85 2.1Zm6.8 0c-1.02 0-1.85-.94-1.85-2.1s.82-2.1 1.85-2.1 1.87.94 1.85 2.1c0 1.16-.82 2.1-1.85 2.1Z"/></svg></div>
            <div class="discord-app-server discord-rail-icon discord-current-server" data-discord-rail-server-icon><img src="assets/pictures/logo/matthevc-monkey.png" alt="MATT'S WORLD"></div>
            <div class="discord-rail-icon rail-orange">🔥</div><div class="discord-rail-icon rail-red">🎮</div><div class="discord-rail-icon rail-blue">⚡</div><div class="discord-rail-icon rail-purple">💀</div><div class="discord-rail-icon rail-green">🧪</div><div class="discord-rail-icon rail-pink">✨</div><div class="discord-rail-icon rail-gold">🏆</div>
          </aside>
          <aside class="discord-app-channels">
            <div class="discord-app-server-title"><strong data-discord-widget-name>MATT'S WORLD</strong><span>⌄</span></div>
            <div class="discord-app-boost">✦ <span>${escapeHtml(boostLabel)}</span><b>${escapeHtml(boostValue)}</b></div>
            ${categories.map((cat,ci)=>`<div class="discord-app-channel-section" data-cms-preview-category="${ci}">
              <div class="discord-app-category">${escapeHtml(cat.title || 'KATEGORIA')} <b>＋</b></div>
              ${(cat.channels || []).map(ch=>{
                const name=String(ch.name || 'kanał');
                const active=Boolean(ch.active) || name.toLowerCase()===activeChannel.toLowerCase();
                const href=safeHref(ch.href || '#/discord/channels');
                return `<a class="discord-app-channel${active?' active live':''}${ch.vip?' vip':''}" href="${escapeHtml(href)}"><span>${escapeHtml(ch.icon || '＃')}</span> ${escapeHtml(name)}</a>`;
              }).join('')}
            </div>`).join('')}
          </aside>
          <main class="discord-app-chat discord-live-chat">
            <header class="discord-app-chat-head"><div><span class="channel-live-dot">●</span><strong>${escapeHtml(activeChannel)}</strong></div><div class="discord-app-chat-icons" aria-hidden="true">⌕　⚑　♟　☻</div></header>
            <div class="discord-app-messages discord-alert-feed">
              ${messages.map((m,i)=>`${m.date?`<div class="discord-app-date">${escapeHtml(m.date)}</div>`:''}<article class="discord-message discord-alert-message" data-cms-preview-message="${i}">
                <div class="discord-avatar avatar-alert">${escapeHtml(m.avatar || String(m.author || 'M').charAt(0).toUpperCase())}</div>
                <div><div class="discord-message-meta"><strong>${escapeHtml(m.author || 'Użytkownik')}</strong><span>${escapeHtml(m.time || '')}</span></div>
                <p>${escapeHtml(m.text || '')}</p>
                ${m.embedTitle || m.embedLinkText || m.embedDescription ? `<div class="discord-live-embed"><div class="discord-live-embed-accent"></div><div class="discord-live-embed-copy"><strong>${escapeHtml(m.embedTitle || '')}</strong><a href="#" data-site-link="twitchUrl" target="_blank" rel="noopener">${escapeHtml(m.embedLinkText || '')}</a><span>${escapeHtml(m.embedDescription || '')}</span>${m.viewers?`<small>${escapeHtml(m.viewers)}</small>`:''}</div><img src="${escapeHtml(m.thumbnail || 'assets/pictures/logo/matthevc-monkey.png')}" alt="Podgląd"><div class="discord-live-preview-box">▶</div></div>`:''}
                </div></article>`).join('')}
            </div>
            <div class="discord-app-composer">＋ <span>${escapeHtml(composerText)}</span><b>🎁　😊　＋</b></div>
          </main>
          <aside class="discord-app-members discord-members-expanded">
            <div class="discord-members-search">Aktywność — <span data-discord-online-count>—</span> ◉</div>
            ${memberGroups.map((group,gi)=>`<div data-cms-preview-member-group="${gi}"><div class="discord-member-group">${escapeHtml(group.title || 'UŻYTKOWNICY')} — ${(group.members||[]).length}</div>${(group.members||[]).map((m,mi)=>renderDiscordMember(m,gi,mi)).join('')}</div>`).join('')}
          </aside>
        </div>
      </div>`;
  }

  function applyStructured(path) {
    const p = routeKey(path);
    if (p === 'home') {
      const data = get('home_hero_image'); if (data) renderHeroImage(data);
    }
    if (p.startsWith('rules/') && p !== 'rules/game-picks') {
      const data = get(`rules:${p}`); if (data) renderRules(data, p);
    }
    if (p === 'recommended') {
      const data = get('streamers'); if (data) renderStreamers(data);
    }
    if (['moderator/team','moderator/rules'].includes(p)) {
      const data = get('moderators'); if (data) renderModerators(data);
    }
    if (['moderator/benefits','moderator/how-to'].includes(p)) {
      const data = get('moderator_benefits'); if (data) renderBenefits(data);
    }
    if (p === 'discord/channels') {
      const data = get('discord_channels'); if (data) renderDiscordChannels(data);
    }
    if (p === 'discord/join') {
      const bubbles = get('discord_join_bubbles'); if (bubbles) renderDiscordJoinBubbles(bubbles);
      const preview = get('discord_join_preview'); if (preview) renderDiscordJoinPreview(preview);
    }
    if (p === 'contact') {
      const data = get('contact_topics'); if (data) renderContactTopics(data);
    }
  }

  function layoutSlug(value) {
    return String(value || '')
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 70) || 'element';
  }

  function layoutElementLabel(el) {
    if (!el) return 'Element';
    if (el.id === 'header-twitch-link') return 'Przycisk TWITCH.TV';
    if (el.matches?.('.brand-logo,.brand-logo-wrap')) return 'Logo w nagłówku';
    if (el.matches?.('.brand,.brand-text')) return 'Marka / nazwa MatthevC';
    if (el.matches?.('.main-nav')) return 'Główne menu';
    if (el.matches?.('.site-header')) return 'Nagłówek strony';
    if (el.matches?.('.site-footer')) return 'Stopka strony';
    if (el.matches?.('img')) {
      const alt = String(el.getAttribute('alt') || '').trim();
      return alt ? `Grafika: ${alt}` : 'Grafika';
    }
    const heading = el.matches('h1,h2,h3,h4,strong') ? el : el.querySelector?.('h1,h2,h3,h4,.reward-card-title,.rule-card-label,strong');
    const aria = el.getAttribute?.('aria-label') || el.getAttribute?.('title') || '';
    const text = String(heading?.textContent || aria || el.textContent || '').replace(/\s+/g, ' ').trim();
    if (text) return text.slice(0, 90);
    const cls = String(el.className || '').split(/\s+/).filter(Boolean)[0] || el.tagName.toLowerCase();
    return cls.replace(/[-_]+/g, ' ').replace(/\b\w/g, m => m.toUpperCase());
  }

  function layoutElementZone(el) {
    if (!el) return 'page';
    return el.closest?.('.site-header,.site-footer') ? 'global' : 'page';
  }

  function layoutSemanticClass(el) {
    const tokens = String(el?.className || '').split(/\s+/).filter(Boolean);
    return tokens.find(token => /(?:card|callout|notice|bubble|tile|hero|feature|button|btn|heading|title|nav|menu|logo|brand|banner|sidebar|toc|grid|section|wrap|panel|box|actions|image|photo)/i.test(token))
      || tokens[0] || el?.tagName?.toLowerCase() || 'element';
  }

  function layoutDomPath(el, zoneRoot) {
    const parts = [];
    let node = el;
    while (node && node !== zoneRoot && node instanceof HTMLElement && parts.length < 7) {
      if (node.id) { parts.unshift(`#${layoutSlug(node.id)}`); break; }
      const tag = node.tagName.toLowerCase();
      const stableClasses = String(node.className || '').split(/\s+/)
        .filter(Boolean)
        .filter(c => !/^cms-|^active$|^selected$|^show$|^hidden$/i.test(c))
        .slice(0, 2)
        .map(layoutSlug);
      const sameTag = node.parentElement ? [...node.parentElement.children].filter(s => s.tagName === node.tagName) : [];
      const nth = sameTag.length > 1 ? `-${Math.max(1, sameTag.indexOf(node) + 1)}` : '';
      parts.unshift(`${tag}${stableClasses.length ? '-' + stableClasses.join('-') : ''}${nth}`);
      node = node.parentElement;
    }
    return parts.join('__') || layoutSlug(layoutElementLabel(el));
  }

  function isLayoutCandidate(el) {
    if (!el || !(el instanceof HTMLElement)) return false;
    // Boczne nawigacje muszą być niezależne od transformacji edytora UKŁAD.
    // Ich pozycją zarządza osobny mechanizm sticky/fixed w app.js.
    if (el.matches?.('.dixper-toc,.bingo-toc,.site-page-toc,.recommended-toc,.emotes7tv-toc,.matt-sidebar-sticky-slot')) return false;
    if (el.closest('#cms-admin-toolbar,.cms-modal-backdrop,#cms-layout-designer,.login-overlay,.profile-modal,.account-management-modal,.user-menu')) return false;
    if (!el.closest('#app,.site-header,.site-footer')) return false;
    if (el.matches('script,style,link,meta,br,hr,input,textarea,select,option')) return false;
    const style = getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity || 1) === 0) return false;
    const rect = el.getBoundingClientRect();
    if (rect.width < 18 || rect.height < 10) return false;

    // Najważniejsze elementy strony: nagłówek, logo, menu, grafiki, teksty,
    // przyciski, sekcje, boksy i praktycznie każdy wizualny kontener z klasą/id.
    if (el.matches('.site-header,.site-footer,.brand,.brand-logo-wrap,.brand-logo,.brand-text,.main-nav,.main-nav > a,.main-nav > .nav-dropdown,.main-nav > .nav-dropdown > button,#header-twitch-link,.user-area,.footer-inner,.footer-brand,.footer-links,.footer-links > a')) return true;
    if (el.matches('section,article,aside,figure,img,h1,h2,h3,h4,p,a,button,nav')) return true;
    if (el.matches('span,strong,small,em,b,i,svg')) {
      const text = String(el.textContent || '').replace(/\s+/g, ' ').trim();
      const childEls = el.children?.length || 0;
      if (text || childEls === 0 || el.matches('svg')) return true;
    }
    if (el.hasAttribute('data-cms-callout-id') || el.hasAttribute('data-custom-callout-id')) return true;

    const tokens = String(el.className || '').split(/\s+/).filter(Boolean);
    if (!tokens.length && !el.id) {
      // Pozwalamy także na proste kontenery-liście bez klas, jeśli są wizualnie niezależne.
      if (el.matches('div') && el.children.length <= 1 && String(el.textContent || '').trim()) return true;
      return false;
    }
    const semantic = tokens.some(token => /(?:hero|card|callout|notice|bubble|tile|feature|info|intro|download|cta|heading|title|section|grid|wrap|content|sidebar|toc|banner|panel|box|actions|row|columns?|image|photo|reward|discord|moderator|recommended|event|rules|quick|home)/i.test(token));
    if (semantic) return true;

    // Pozostałe classed DIV/SPAN-y tylko wtedy, gdy mają wyraźny własny wygląd.
    if (el.matches('div,span')) {
      const bg = style.backgroundColor;
      const border = parseFloat(style.borderTopWidth || '0') + parseFloat(style.borderRightWidth || '0') + parseFloat(style.borderBottomWidth || '0') + parseFloat(style.borderLeftWidth || '0');
      const display = style.display;
      if (border > 0 || (bg && bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent') || /(grid|flex)/.test(display)) return true;
    }
    return false;
  }

  function layoutParentKey(parent, path = 'home') {
    if (!parent) return 'root';
    const zone = layoutElementZone(parent);
    const root = zone === 'global' ? (parent.closest('.site-header,.site-footer') || document.body) : document.getElementById('app');
    if (parent.id) return `${zone}:id:${parent.id}`;
    return `${zone}:${zone === 'global' ? 'site' : routeKey(path)}:${layoutDomPath(parent, root)}`;
  }

  function layoutElements(path = 'home') {
    const raw = [];
    const header = document.querySelector('.site-header');
    const root = document.getElementById('app');
    const footer = document.querySelector('.site-footer');
    const universalSelector = 'section,article,aside,figure,img,h1,h2,h3,h4,p,a,button,nav,span,strong,small,em,b,i,svg,[class],[id]';
    if (header) raw.push(header, ...header.querySelectorAll(universalSelector));
    if (root) raw.push(...root.querySelectorAll(universalSelector));
    if (footer) raw.push(footer, ...footer.querySelectorAll(universalSelector));

    const seen = new Set();
    const candidates = raw.filter(el => {
      if (seen.has(el)) return false;
      seen.add(el);
      return isLayoutCandidate(el);
    });

    const counts = new Map();
    candidates.forEach((el) => {
      const zone = layoutElementZone(el);
      const zoneRoot = zone === 'global' ? (el.closest('.site-header,.site-footer') || document.body) : root;
      const explicit = el.id ? `id-${layoutSlug(el.id)}` : '';
      const dataKey = el.dataset.streamerLogin || el.dataset.rewardFamily || el.dataset.cmsCalloutId || el.dataset.customCalloutId || el.dataset.recommendedTarget || '';
      const pathKey = layoutDomPath(el, zoneRoot);
      const semantic = layoutSlug(layoutSemanticClass(el));
      const base = `${zone}-${explicit || `${semantic}-${dataKey ? layoutSlug(dataKey) : pathKey}`}`;
      const n = (counts.get(base) || 0) + 1;
      counts.set(base, n);
      const key = `${base}${n > 1 ? `-${n}` : ''}`;
      el.dataset.cmsLayoutId = key;
      el.dataset.cmsLayoutLabel = layoutElementLabel(el);
      el.dataset.cmsLayoutParent = layoutParentKey(el.parentElement, path);
      el.dataset.cmsLayoutZone = zone;
    });
    return candidates;
  }

  function applyOneLayoutData(data, elements) {
    const byId = new Map(elements.map(el => [el.dataset.cmsLayoutId, el]));
    Object.entries(data.offsets || {}).forEach(([id, pos]) => {
      const el = byId.get(id); if (!el) return;
      const x = Math.max(-1200, Math.min(1200, Number(pos?.x || 0)));
      const y = Math.max(-1200, Math.min(1200, Number(pos?.y || 0)));
      if (x || y) { el.style.translate = `${x}px ${y}px`; el.classList.add('cms-layout-applied'); }
    });
    Object.entries(data.sizes || {}).forEach(([id, size]) => {
      const el = byId.get(id); if (!el) return;
      const w = Number(size?.width || 0), h = Number(size?.height || 0);
      if (w > 0) el.style.width = `${Math.max(24, Math.min(1800, w))}px`;
      if (h > 0) el.style.height = `${Math.max(16, Math.min(1200, h))}px`;
      if (w > 0 || h > 0) el.classList.add('cms-layout-sized');
    });

    const groups = new Map();
    elements.forEach(el => {
      const key = el.dataset.cmsLayoutParent;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(el);
    });
    Object.entries(data.orders || {}).forEach(([parentKey, ids]) => {
      const group = groups.get(parentKey) || [];
      if (group.length < 2 || !Array.isArray(ids)) return;
      const parent = group[0]?.parentElement;
      const display = parent ? getComputedStyle(parent).display : '';
      if (!/(grid|flex)/.test(display)) return;
      const rank = new Map(ids.map((id, i) => [id, i]));
      group.forEach((el, index) => el.style.order = String(rank.has(el.dataset.cmsLayoutId) ? rank.get(el.dataset.cmsLayoutId) : ids.length + index));
    });
  }

  function applyPageLayout(path = 'home') {
    const p = routeKey(path);
    const pageData = get(`page_layout:${p}`, {}) || {};
    const globalData = get('page_layout:__global', {}) || {};
    const elements = layoutElements(p);

    elements.forEach(el => {
      el.style.removeProperty('order');
      el.style.removeProperty('translate');
      el.style.removeProperty('width');
      el.style.removeProperty('height');
      el.classList.remove('cms-layout-applied','cms-layout-sized');
    });

    applyOneLayoutData(globalData, elements.filter(el => el.dataset.cmsLayoutZone === 'global'));
    applyOneLayoutData(pageData, elements.filter(el => el.dataset.cmsLayoutZone !== 'global'));
  }

  function applyRoute(path) {
    applyGlobal();
    applyStructured(path);
    applyTextOverrides(path);
    applyHiddenTiles(path);
    applyPageCallouts(path);
    applyPageImages(path);
    applyRewardGraphics(path);
    applyPageDecorGraphics(path);
    applyPageBanner(path);
    applyCustomPageCallouts(path);
    applyPageLayout(path);
    window.MattStudioBlocks?.render(path);
  }

  window.MattCMS = {
    ready, get, refreshKey, loadCachedKey, refreshAll, loadRoute, save, remove, createBackup, createManualBackup, listBackups, getBackup, deleteBackup, restoreBackup, restoreSnapshot,
    routeKey, escape: escapeHtml, sanitizeHtml, baseHtml,
    applyRoute, applyGlobal, applyStructured, applyTextOverrides, applyHiddenTiles, decorateEditable, editableElements,
    layoutElements, layoutParentKey, layoutElementLabel, layoutElementZone, applyPageLayout,
    pageImageElements, pageImageInfo, applyPageImages, rewardGraphicElements, rewardGraphicInfo, normalizeRewardGraphicItem, applyRewardGraphics, pageDecorGraphicElements, pageDecorGraphicInfo, normalizeDecorGraphicItem, applyPageDecorGraphics, redCalloutElements, calloutInfo, applyPageCallouts,
    customPageCallouts, renderCustomPageCallouts, applyCustomPageCallouts, normalizeCustomPageCallout, renderPageBanner, applyPageBanner,
    extractNavigationFromDom, renderNavigation, renderHeroImage, renderRules,
    renderStreamers, renderModerators, renderBenefits, renderDiscordChannels, renderContactTopics, renderDiscordJoinBubbles, renderDiscordJoinPreview, renderDiscordMember,
    twitchLoginFromUrl, normalizeTwitchLogin, twitchClipSlugFromUrl, normalizeStreamer, normalizeDiscordMember,
    get loadError() { return loadError; }
  };
})();

