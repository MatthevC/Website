(() => {
  'use strict';

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const clone = value => JSON.parse(JSON.stringify(value ?? null));
  const esc = value => window.MattCMS?.escape ? window.MattCMS.escape(value) : String(value ?? '')
    .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#039;');
  const uid = () => (crypto?.randomUUID?.() || `matt-${Date.now()}-${Math.random().toString(36).slice(2)}`);
  const has = permission => window.mattHasPermission?.(permission) === true;
  const any = (...permissions) => permissions.some(has);
  const isStaff = () => window.currentUserRole === 'admin' || window.currentUserRole === 'moderator';
  const userName = () => window.currentUserProfile?.username || window.currentUserProfile?.email || 'Użytkownik';
  const userId = async () => (await window.firebaseClient?.auth?.getSession?.())?.data?.session?.user?.id || '';
  const fmt = value => {
    try { return new Intl.DateTimeFormat('pl-PL',{dateStyle:'medium',timeStyle:'short'}).format(new Date(value)); }
    catch (_) { return String(value || '—'); }
  };
  const localDateTime = value => {
    if (!value) return '';
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return String(value).slice(0,16);
    const pad = n => String(n).padStart(2,'0');
    return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };

  const KEYS = {
    trash: 'cms_trash',
    locks: 'cms_edit_locks',
    workflow: 'event_workflow',
    security: 'account_security',
    maintenance: 'site_maintenance'
  };

  // Dane techniczne kont nie powinny pojawiać się w ogólnej wyszukiwarce ani
  // w przywracaniu pojedynczych sekcji. Zarządza się nimi wyłącznie z panelu kont.
  const TOOL_HIDDEN_KEYS = new Set(['account_extra_permissions', KEYS.security, KEYS.locks]);
  const viewerIsAdmin = () => window.currentUserRole === 'admin' || window.currentUserIsAdmin === true;

  function canInspectCmsKey(key) {
    if (TOOL_HIDDEN_KEYS.has(String(key || ''))) return false;
    if (String(key) === KEYS.trash && !has('cms.trash.view')) return false;
    return true;
  }

  function sanitizeCmsToolValue(key, value) {
    const data = clone(value);
    if (viewerIsAdmin()) return data;
    if (key === KEYS.workflow && data && typeof data === 'object' && !Array.isArray(data) && !has('events.notes.manage')) {
      Object.values(data).forEach(meta => { if (meta && typeof meta === 'object') delete meta.moderatorNote; });
    }
    if (key === 'downloads_config' && data && typeof data === 'object' && !has('downloads.notes.manage')) {
      delete data.notes;
    }
    if (key === 'streamers' && Array.isArray(data) && !has('streamers.notes.manage')) {
      data.forEach(item => { if (item && typeof item === 'object') delete item._moderatorNote; });
    }
    return data;
  }

  function canShowHistoryKey(key) {
    key = String(key || '');
    if (!canInspectCmsKey(key)) return false;
    if (viewerIsAdmin()) return true;
    if (key === KEYS.workflow) return any('events.edit','events.publish','events.history.view','events.notes.manage','events.autoarchive.manage');
    if (key === 'downloads_config') return any('downloads.create','downloads.edit','downloads.delete','downloads.reorder','downloads.publish','downloads.notes.manage','downloads.bulk.manage');
    if (key === 'streamers') return any('streamers.manage','streamers.publish','streamers.notes.manage','streamers.bulk.manage','streamers.delete');
    if (key === KEYS.maintenance) return has('site.maintenance.manage');
    if (key === 'discord_channels') return any('discord.channels.manage','discord.channels.delete');
    if (key === 'discord_join_preview' || key === 'discord_join_bubbles') return any('discord.join.manage','discord.join.messages.manage','discord.join.members.manage');
    return true;
  }

  function canRestoreCmsKey(key) {
    if (!has('cms.history.restore') || !canShowHistoryKey(key)) return false;
    if (viewerIsAdmin()) return true;
    key = String(key || '');
    if (key === KEYS.workflow) return any('events.edit','events.publish','events.history.restore');
    if (key === 'downloads_config') return any('downloads.edit','downloads.publish','downloads.reorder','downloads.create','downloads.delete');
    if (key === 'streamers') return any('streamers.manage','streamers.publish','streamers.delete');
    if (key === KEYS.maintenance) return has('site.maintenance.manage');
    if (key === 'discord_channels') return has('discord.channels.manage');
    if (key === 'discord_join_preview' || key === 'discord_join_bubbles') return any('discord.join.manage','discord.join.messages.manage','discord.join.members.manage');
    return true;
  }

  let centerModal = null;
  let centerTab = 'inbox';
  let centerTrashAdmin = false;
  let trashCategory = 'all';
  let lastEventEditId = null;
  let linkResults = [];
  let alertCache = [];
  const ALERT_POLL_MS = 5 * 60 * 1000;
  let alertsBuiltAt = 0, alertsRetryAfter = 0, alertsFailures = 0, alertsTask = null;
  let alertReadIds = new Set(), alertOwner = '', alertReadVersion = 0, alertScopeVersion = 0;
  let alertReadReady = false, alertReadPending = null;
  let alertFilter = 'unread';
  const unreadAlerts = () => alertCache.filter(a=>!alertReadIds.has(a.id));
  const alertKey = async key => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(key))))).map(b=>b.toString(16).padStart(2,'0')).join('');

  function resetAlertOwner(owner) {
    if (owner === alertOwner) return;
    alertOwner=owner; alertReadIds=new Set(); alertCache=[]; alertReadReady=false; alertReadVersion++; alertReadPending=null;
    alertsBuiltAt=0; alertsRetryAfter=0; alertsFailures=0; alertsTask=null; alertScopeVersion++;
  }

  async function loadAlertReads() {
    const {f,db,auth}=await window.mattBonusDB();
    const owner=auth.currentUser?.uid || '';
    resetAlertOwner(owner);
    if(!owner || !isStaff() || !has('cms.notifications.view')) return false;
    if(alertReadPending) return alertReadPending;
    const version=alertReadVersion;
    const task=(async()=>{
      try {
        const snap=await f.getDocFromServer(f.doc(db,'matt_alert_reads',owner));
        if(alertOwner!==owner || auth.currentUser?.uid!==owner || alertReadVersion!==version) return alertReadReady;
        const ids=snap.data()?.readIds;
        alertReadIds=new Set(Array.isArray(ids)?ids:[]);
        alertReadReady=true;
      } catch(error) {
        console.warn('Nie udało się odczytać statusów alertów:',error.message);
      }
      return alertOwner===owner && alertReadReady;
    })();
    alertReadPending=task;
    try{return await task;}finally{if(alertReadPending===task)alertReadPending=null;}
  }

  async function setAlertReads(ids, read) {
    if(!isStaff() || !has('cms.notifications.view')) throw new Error('Brak dostępu do alertów.');
    const {f,db,auth}=await window.mattBonusDB();
    const owner=auth.currentUser?.uid;
    if(!owner || owner!==alertOwner || !alertReadReady) throw new Error('Nie udało się odczytać statusów alertów. Odśwież zakładkę.');
    if(!ids.length)return;
    ++alertReadVersion;
    await f.setDoc(f.doc(db,'matt_alert_reads',owner),{readIds:read?f.arrayUnion(...ids):f.arrayRemove(...ids)},{merge:true});
    if(alertOwner!==owner || auth.currentUser?.uid!==owner)return;
    ++alertReadVersion;
    ids.forEach(id=>read?alertReadIds.add(id):alertReadIds.delete(id));
    paintToolbarNotificationCount();
  }
  let observerQueued = false;
  let integrityResults = [];
  let trashPurgePromise = null;

  function toast(message, type='ok') {
    let el = document.getElementById('matt-suite-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'matt-suite-toast';
      document.body.appendChild(el);
    }
    el.className = `matt-suite-toast ${type}`;
    el.textContent = message;
    requestAnimationFrame(() => el.classList.add('show'));
    clearTimeout(el._timer);
    el._timer = setTimeout(() => el.classList.remove('show'), 3200);
  }

  async function freshKey(key, fallback) {
    if (window.MattCMS?.refreshKey) {
      const value = await window.MattCMS.refreshKey(key);
      return value == null ? clone(fallback) : clone(value);
    }
    try {
      const { data, error } = await window.firebaseClient.from('cms_data').select('data').eq('key',key).maybeSingle();
      if (error) throw error;
      return data?.data == null ? clone(fallback) : clone(data.data);
    } catch (_) {
      return clone(window.MattCMS?.get(key, fallback) ?? fallback);
    }
  }

  async function saveKey(key, value, options={}) {
    return window.MattCMS.save(key, value, { backup: options.backup === true, backupLabel: options.backupLabel });
  }

  async function mutateCmsTrash(mutate){
    const {f,db}=await window.mattBonusDB();
    const ref=f.doc(db,'cms_data',KEYS.trash);
    await f.runTransaction(db,async tx=>{
      const snap=await tx.get(ref);
      const old=snap.data()?.data;
      const list=Array.isArray(old)?old:[];
      tx.set(ref,{key:KEYS.trash,data:mutate(list),updated_at:new Date().toISOString()});
    });
  }
  async function addTrash(record) {
    const actor = await userId();
    const now = new Date();
    const expires = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
    const entry={
      id: uid(),deletedAt: now.toISOString(),expiresAt: expires.toISOString(),
      deletedBy: { userId: actor, username: userName() },...clone(record)
    };
    await mutateCmsTrash(list=>[entry,...list]);
    return entry;
  }

  async function purgeExpiredTrash() {
    if (!isStaff() || !has('cms.trash.view')) return [];
    if (trashPurgePromise) return trashPurgePromise;
    trashPurgePromise = (async()=>{
      const trash = await freshKey(KEYS.trash, []);
      const list = Array.isArray(trash) ? trash : [];
      return list;
    })().finally(()=>{trashPurgePromise=null;});
    return trashPurgePromise;
  }

  async function trashCmsArrayItem(key, item, index, label='Element') {
    return addTrash({ kind:'cms-array', sourceKey:key, label:String(label || 'Element'), payload:clone(item), meta:{ index:Number(index) } });
  }

  async function trashNestedCmsArrayItem(key, parentIndex, childKey, item, index, label='Element') {
    return addTrash({ kind:'cms-nested-array', sourceKey:key, label:String(label || 'Element'), payload:clone(item), meta:{ parentIndex:Number(parentIndex), childKey:String(childKey || 'children'), index:Number(index) } });
  }

  async function trashDownloadItem(item, context={}) {
    return addTrash({
      kind:'download', sourceKey:'downloads_config', label:String(item?.title || 'Plik'), payload:clone(item),
      meta:{ base:Boolean(context.base), id:String(item?.id || ''), visibility: clone(context.config?.visibility?.[String(item?.id)] || {}), note: String(context.config?.notes?.[String(item?.id)] || '') }
    });
  }

  const EVENT_ONGOING_DB_END = '9999-12-31T23:59:59.000Z';

  function isDbOngoingEnd(value) {
    return String(value || '').startsWith('9999-12-31');
  }

  function eventEndForDb(value, ongoing=false) {
    return ongoing || !value ? EVENT_ONGOING_DB_END : value;
  }

  async function getEventWorkflow(refresh=false) {
    const data = refresh ? await freshKey(KEYS.workflow,{}) : clone(window.MattCMS?.get(KEYS.workflow,{}) || {});
    return data && typeof data === 'object' && !Array.isArray(data) ? data : {};
  }

  async function setEventWorkflow(id, meta, options={}) {
    const map = await getEventWorkflow(true);
    map[String(id)] = { ...(map[String(id)] || {}), ...clone(meta), updatedAt:new Date().toISOString(), updatedBy:userName() };
    await saveKey(KEYS.workflow, map, { backup:options.backup === true });
    return map[String(id)];
  }

  async function removeEventWorkflow(id) {
    const map = await getEventWorkflow(true);
    delete map[String(id)];
    await saveKey(KEYS.workflow, map, { backup:false });
  }

  async function fetchEvents() {
    const { data, error } = await window.firebaseClient.from('events').select('*').order('start_date',{ascending:false});
    if (error) throw error;
    return data || [];
  }

  async function trashEvent(row) {
    if (!row?.id) return;
    const workflow = await getEventWorkflow(true);
    await window.MattCMS.createBackup(`AUTO: przed przeniesieniem eventu do kosza — ${row.title || 'event'}`);
    await addTrash({ kind:'event', sourceKey:'events', label:String(row.title || 'Event'), payload:clone(row), meta:{ workflow:clone(workflow[String(row.id)] || {}) } });
    const { error } = await window.firebaseClient.from('events').delete().eq('id',row.id);
    if (error) throw error;
    await removeEventWorkflow(row.id);
    toast('Event został przeniesiony do kosza.');
    if (typeof window.render === 'function') await window.render();
  }

  function workflowLabel(meta={}, row=null) {
    const vis = String(meta.visibility || 'public').toLowerCase();
    if (vis === 'draft') return ['SZKIC','draft'];
    if (vis === 'hidden') return ['UKRYTY','hidden'];
    if (vis === 'scheduled') {
      const when = new Date(meta.publishAt || row?.publish_date || 0).getTime();
      if (when > Date.now()) return ['ZAPLANOWANY','scheduled'];
      return ['OPUBLIKOWANY','public'];
    }
    if (vis === 'archived') return ['ARCHIWUM','archived'];
    if (meta.autoArchive && meta.ongoing !== true && !isDbOngoingEnd(row?.end_date) && row?.end_date && new Date(row.end_date).getTime() <= Date.now()) return ['ARCHIWUM','archived'];
    return ['PUBLICZNY','public'];
  }

  async function duplicateEvent(id) {
    if (!has('events.duplicate')) return;
    const { data:row, error } = await window.firebaseClient.from('events').select('*').eq('id',id).single();
    if (error) throw error;
    await window.MattCMS.createBackup(`AUTO: przed duplikowaniem eventu — ${row.title || 'event'}`);
    const workflow = await getEventWorkflow(true);
    const sourceMeta = workflow[String(id)] || {};
    const payload = {
      title: `${row.title || 'Event'} — KOPIA`,
      description:row.description,
      start_date:row.start_date,
      end_date:eventEndForDb(row.end_date, sourceMeta.ongoing === true || isDbOngoingEnd(row.end_date)),
      publish_date:new Date().toISOString(),
      image_url:row.image_url,
      main_image_url:row.main_image_url || sourceMeta.mainImageUrl || row.image_url || null,
      main_image_fit:row.main_image_fit || sourceMeta.mainImageFit || "contain",
      image_fit:row.image_fit || sourceMeta.imageFit || "contain",
      image_mode:row.image_mode || sourceMeta.imageMode || ((row.main_image_url || sourceMeta.mainImageUrl) && (row.main_image_url || sourceMeta.mainImageUrl)!==row.image_url ? "separate" : "shared")
    };
    const { data:newRow, error:insertError } = await window.firebaseClient.from('events').insert(payload).select().single();
    if (insertError) throw insertError;
    await setEventWorkflow(newRow.id,{
      ...sourceMeta,
      visibility:'draft',
      publishAt:null,
      moderatorNote:String(sourceMeta.moderatorNote || ''),
      imageFit:sourceMeta.imageFit || row.image_fit || 'contain',
      mainImageUrl:sourceMeta.mainImageUrl || row.main_image_url || row.image_url || '',
      mainImageFit:sourceMeta.mainImageFit || row.main_image_fit || 'contain',
      imageMode:sourceMeta.imageMode || ((sourceMeta.mainImageUrl || row.main_image_url) && String(sourceMeta.mainImageUrl || row.main_image_url)!==String(row.image_url||'') ? 'separate' : 'shared')
    }, {backup:false});
    toast('Utworzono kopię eventu jako szkic.');
    return newRow;
  }

  async function saveEventWorkflowFromForm(form, savedRow, editing, oldRow) {
    if (!savedRow?.id || !form) return;
    const existing = (await getEventWorkflow(true))[String(savedRow.id)] || {};
    const canPublish = has('events.publish');
    const canNotes = has('events.notes.manage');
    const canAuto = has('events.autoarchive.manage');
    const isNew = !editing;
    const canSchedule = isNew || has('events.schedule.manage');
    let visibility = canPublish ? String(form.elements.workflowVisibility?.value || 'public') : (isNew ? 'draft' : String(existing.visibility || 'public'));
    if (!['public','draft','hidden','scheduled'].includes(visibility)) visibility = 'public';
    const publishAt = visibility === 'scheduled' ? (savedRow.publish_date || null) : null;
    if (visibility === 'scheduled' && !publishAt) throw new Error('Dla zaplanowanego eventu ustaw datę publikacji.');
    const meta = {
      visibility,
      publishAt,
      autoArchive: canAuto ? Boolean(form.elements.workflowAutoArchive?.checked) : Boolean(existing.autoArchive),
      moderatorNote: canNotes ? String(form.elements.workflowNote?.value || '').trim() : String(existing.moderatorNote || ''),
      imageFit: String(savedRow.image_fit || existing.imageFit || 'contain'),
      mainImageUrl: String(savedRow.main_image_url || existing.mainImageUrl || savedRow.image_url || ''),
      mainImageFit: String(savedRow.main_image_fit || existing.mainImageFit || 'contain'),
      imageMode: String(savedRow.image_mode || existing.imageMode || ((savedRow.main_image_url && String(savedRow.main_image_url)!==String(savedRow.image_url||'')) ? 'separate' : 'shared')),
      ongoing: canSchedule
        ? Boolean(savedRow.ongoing === true || form.elements.ongoing?.checked) && !Boolean(form.elements.endedNow?.checked)
        : Boolean(existing.ongoing)
    };
    await setEventWorkflow(savedRow.id, meta, {backup:false});
  }

  function eventWorkflowSection(meta={}, isNew=false) {
    const canPublish = has('events.publish');
    const canNotes = has('events.notes.manage');
    const canAuto = has('events.autoarchive.manage');
    const visibility = isNew && !canPublish ? 'draft' : String(meta.visibility || 'public');
    return `<section class="cms-event-editor-section matt-workflow-section" data-suite-event-workflow>
      <header class="cms-event-section-head"><div><small>05 / PUBLIKACJA</small><strong>STATUS I PRACA MODERATORÓW</strong></div><span>Szkice, zaplanowana publikacja, archiwum i notatki wewnętrzne.</span></header>
      <div class="cms-event-section-body">
        <div class="cms-form-grid two">
          <label class="cms-field"><span>Widoczność eventu</span><select name="workflowVisibility" ${canPublish?'':'disabled'}>
            ${[['public','Publiczny'],['draft','Szkic'],['hidden','Ukryty'],['scheduled','Zaplanowana publikacja']].map(([v,l])=>`<option value="${v}" ${visibility===v?'selected':''}>${l}</option>`).join('')}
          </select><small class="cms-field-help">Przy „Zaplanowana publikacja” używana jest data z pola PUBLIKACJA powyżej.</small></label>
          <label class="cms-field cms-check matt-autoarchive"><input type="checkbox" name="workflowAutoArchive" ${meta.autoArchive?'checked':''} ${canAuto?'':'disabled'}><span>Automatycznie przenieś do archiwum po zakończeniu</span></label>
        </div>
        <label class="cms-field"><span>Notatka wewnętrzna</span><textarea name="workflowNote" rows="4" ${canNotes?'':'disabled'} placeholder="Np. grafika do podmiany, czekamy na potwierdzenie…">${esc(meta.moderatorNote || '')}</textarea><small class="cms-field-help">Ta notatka nigdy nie jest wyświetlana publicznie.</small></label>
        ${!canPublish?'<div class="matt-workflow-lock">Nie masz uprawnienia do publikowania. Nowy event zostanie zapisany jako <strong>SZKIC</strong>.</div>':''}
      </div>
    </section>`;
  }

  function openPreviewOverlay(html, title='PODGLĄD PRZED ZAPISEM') {
    let overlay = document.getElementById('matt-suite-preview-overlay');
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = 'matt-suite-preview-overlay';
      overlay.className = 'matt-suite-preview-overlay';
      overlay.innerHTML = `<div class="matt-suite-preview-box"><header><div><small>PODGLĄD</small><strong data-preview-title></strong></div><button type="button" data-preview-close>×</button></header><div data-preview-content></div></div>`;
      document.body.appendChild(overlay);
      $('[data-preview-close]',overlay).onclick = () => overlay.classList.remove('active');
      overlay.addEventListener('click',e=>{if(e.target===overlay)overlay.classList.remove('active');});
    }
    $('[data-preview-title]',overlay).textContent = title;
    $('[data-preview-content]',overlay).innerHTML = html;
    overlay.classList.add('active');
  }

  async function acquireEditLock(resource, label='Element') {
    if (!isStaff()) return true;
    const locks = await freshKey(KEYS.locks,{});
    const now = Date.now();
    Object.keys(locks).forEach(key => { if (new Date(locks[key]?.expiresAt || 0).getTime() < now) delete locks[key]; });
    const actor = await userId();
    const existing = locks[resource];
    if (existing && existing.userId !== actor && new Date(existing.expiresAt || 0).getTime() > now) {
      if (has('cms.editlocks.view')) {
        const ok = confirm(`UWAGA: „${label}” jest obecnie edytowany przez ${existing.username || 'inną osobę'}.\n\nBlokada wygasa: ${fmt(existing.expiresAt)}.\n\nCzy mimo to otworzyć edycję?`);
        if (!ok) return false;
      }
    }
    locks[resource] = { userId:actor, username:userName(), label, openedAt:new Date().toISOString(), expiresAt:new Date(now + 5*60*1000).toISOString() };
    await saveKey(KEYS.locks,locks,{backup:false});
    return true;
  }

  async function releaseEditLock(resource) {
    if (!resource) return;
    const locks = await freshKey(KEYS.locks,{});
    const actor = await userId();
    if (locks[resource]?.userId === actor) {
      delete locks[resource];
      await saveKey(KEYS.locks,locks,{backup:false});
    }
  }

  function formDraftStorageKey(key) {
    return `matt_cms_form_draft:${"/"}:${String(key || 'form')}`;
  }

  function serializeFormDraft(form) {
    const data = {};
    [...form.elements].forEach(el => {
      if (!el?.name || el.type === 'file' || el.type === 'submit' || el.type === 'button') return;
      if (el.type === 'radio') { if (el.checked) data[el.name] = el.value; return; }
      if (el.type === 'checkbox') { data[el.name] = Boolean(el.checked); return; }
      if (el.tagName === 'SELECT' && el.multiple) { data[el.name] = [...el.selectedOptions].map(o=>o.value); return; }
      data[el.name] = el.value;
    });
    return data;
  }

  function applyFormDraft(form, values={}) {
    Object.entries(values || {}).forEach(([name,value]) => {
      const controls = form.querySelectorAll(`[name="${CSS.escape(name)}"]`);
      controls.forEach(el => {
        if (el.type === 'file') return;
        if (el.type === 'radio') el.checked = String(el.value) === String(value);
        else if (el.type === 'checkbox') el.checked = Boolean(value);
        else if (el.tagName === 'SELECT' && el.multiple && Array.isArray(value)) [...el.options].forEach(o=>o.selected=value.includes(o.value));
        else el.value = value ?? '';
        el.dispatchEvent(new Event('input',{bubbles:true}));
        el.dispatchEvent(new Event('change',{bubbles:true}));
      });
    });
  }

  function clearFormAutosave(formOrKey) {
    const rawKey = typeof formOrKey === 'string' ? formOrKey : formOrKey?.dataset?.mattDraftKey;
    if (!rawKey) return;
    try { localStorage.removeItem(formDraftStorageKey(rawKey)); } catch (_) {}
    const form = typeof formOrKey === 'string' ? null : formOrKey;
    form?.querySelector('[data-matt-autosave-banner]')?.remove();
  }

  function attachFormAutosave(form, key, options={}) {
    if (!form || !key || !has('cms.forms.autosave') || form.dataset.mattAutosaveBound === '1') return;
    form.dataset.mattAutosaveBound = '1';
    form.dataset.mattDraftKey = String(key);
    const storageKey = formDraftStorageKey(key);
    const maxAge = 30 * 24 * 60 * 60 * 1000;
    let existing = null;
    try { existing = JSON.parse(localStorage.getItem(storageKey) || 'null'); } catch (_) {}
    const isFresh = existing?.savedAt && Date.now() - new Date(existing.savedAt).getTime() < maxAge;
    const banner = document.createElement('div');
    banner.className = 'matt-autosave-banner';
    banner.dataset.mattAutosaveBanner = '1';
    banner.innerHTML = `<div><small>AUTOZAPIS LOKALNY</small><strong data-autosave-title>${isFresh?'Znaleziono niezapisany szkic':'Formularz jest zabezpieczony'}</strong><span data-autosave-state>${isFresh?`Szkic z ${esc(fmt(existing.savedAt))}. Pliki graficzne trzeba wybrać ponownie.`:'Zmiany tekstowe będą zapisywane w tej przeglądarce.'}</span></div><div>${isFresh?'<button type="button" data-autosave-restore>PRZYWRÓĆ</button><button type="button" data-autosave-discard>ODRZUĆ</button>':''}</div>`;
    const anchor = form.querySelector('.cms-event-form-actions,.cms-form-actions') || form.firstElementChild;
    anchor?.parentNode?.insertBefore(banner, anchor);
    banner.querySelector('[data-autosave-restore]')?.addEventListener('click',()=>{
      applyFormDraft(form, existing.values || {});
      banner.querySelector('[data-autosave-title]').textContent = 'Przywrócono niezapisany szkic';
      banner.querySelector('[data-autosave-state]').textContent = 'Sprawdź dane i zapisz formularz. Pliki graficzne nie są przechowywane w autozapisie.';
      banner.querySelector('[data-autosave-restore]')?.remove();
      banner.querySelector('[data-autosave-discard]')?.remove();
      toast('Przywrócono niezapisane zmiany.');
    });
    banner.querySelector('[data-autosave-discard]')?.addEventListener('click',()=>{
      try { localStorage.removeItem(storageKey); } catch (_) {}
      banner.querySelector('[data-autosave-title]').textContent = 'Stary szkic odrzucony';
      banner.querySelector('[data-autosave-state]').textContent = 'Nowe zmiany będą dalej automatycznie zabezpieczane.';
      banner.querySelector('[data-autosave-restore]')?.remove();
      banner.querySelector('[data-autosave-discard]')?.remove();
    });
    let timer = 0;
    const saveDraft = () => {
      clearTimeout(timer);
      timer = setTimeout(()=>{
        try {
          const payload = { key:String(key), label:String(options.label || form.id || 'Formularz'), savedAt:new Date().toISOString(), values:serializeFormDraft(form) };
          localStorage.setItem(storageKey, JSON.stringify(payload));
          const state = banner.querySelector('[data-autosave-state]');
          if (state) state.textContent = `Autozapis: ${new Intl.DateTimeFormat('pl-PL',{hour:'2-digit',minute:'2-digit',second:'2-digit'}).format(new Date())}.`;
        } catch (_) {}
      }, 650);
    };
    form.addEventListener('input',saveDraft);
    form.addEventListener('change',saveDraft);
  }

  function itemIdentity(item, index=0) {
    if (item == null || typeof item !== 'object') return `value:${String(item)}`;
    for (const key of ['id','uuid','login','channelUrl','href','url','name','title','label','command']) {
      if (item[key] != null && String(item[key]).trim()) return `${key}:${String(item[key]).trim().toLowerCase()}`;
    }
    return `index:${index}`;
  }

  async function showCmsArrayItemHistory(key, index, currentItem, label='Element') {
    if (!has('cms.history.view')) return;
    const identity = itemIdentity(currentItem,index);
    const backups=(await listBackupsRaw(35)).slice(0,35);
    const versions=[]; let lastJson='';
    for (const backupMeta of backups) {
      try {
        const backup=await getBackupRaw(backupMeta.id);
        const row=(backup.snapshot?.cms_data||[]).find(x=>String(x.key)===String(key));
        const arr=Array.isArray(row?.data)?row.data:[];
        let found=arr.find((x,i)=>itemIdentity(x,i)===identity);
        if(found===undefined && arr[index]!==undefined) found=arr[index];
        if(found===undefined) continue;
        const json=JSON.stringify(found); if(json===lastJson) continue; lastJson=json;
        versions.push({backup,item:clone(found)});
      } catch (_) {}
      if (versions.length>=12) break;
    }
    openPreviewOverlay(`<div class="matt-history-detail"><div class="matt-center-note"><strong>${esc(label)}</strong><p>Historia pojedynczego elementu z automatycznych i ręcznych backupów.</p></div><div class="matt-history-key-list">${versions.length?versions.map(v=>`<article><div><strong>${esc(label)}</strong><small>#${v.backup.id} · ${esc(fmt(v.backup.created_at))} · ${esc(v.backup.label||'')}</small></div>${canRestoreCmsKey(key)?`<button data-array-version="${v.backup.id}">PRZYWRÓĆ TĘ WERSJĘ</button>`:''}</article>`).join(''):'<div class="matt-center-empty">Brak wcześniejszych wersji tego elementu w zachowanych backupach.</div>'}</div></div>`,`HISTORIA — ${label}`);
    const overlay=document.getElementById('matt-suite-preview-overlay');
    $$('[data-array-version]',overlay).forEach(btn=>btn.onclick=async()=>{
      if(!canRestoreCmsKey(key)) return toast('Brak uprawnienia do przywracania tej sekcji.','error');
      const version=versions.find(v=>String(v.backup.id)===String(btn.dataset.arrayVersion)); if(!version)return;
      const arr=await freshKey(key,[]); const next=Array.isArray(arr)?arr:[];
      let target=next.findIndex((x,i)=>itemIdentity(x,i)===identity); if(target<0) target=Math.min(Math.max(0,index),next.length);
      if(target<next.length) next[target]=clone(version.item); else next.splice(target,0,clone(version.item));
      await window.MattCMS.save(key,next,{backup:true,backupLabel:`AUTO: przed przywróceniem elementu ${label}`});
      toast('Przywrócono poprzednią wersję elementu.'); overlay.classList.remove('active'); if(typeof window.render==='function')await window.render();
    });
  }

  const canRegister = () => isStaff() && (viewerIsAdmin() || any('moderation.register.view','moderation.register.manage'));
  const canTracker = () => isStaff() && (viewerIsAdmin() || any('tracker.activity.view','tracker.control.manage','tracker.alerts.manage','tracker.support.view'));
  function closeCenter() {
    window.MattTracker?.unmount();
    window.MattModerationRegister?.unmount();
    centerModal?.classList.remove('active');
  }

  function ensureCenter() {
    if (centerModal) return centerModal;
    centerModal = document.createElement('div');
    centerModal.className = 'matt-center-backdrop';
    centerModal.id = 'mattCenterModal';
    centerModal.innerHTML = `<div class="matt-center-box" role="dialog" aria-modal="true">
      <header class="matt-center-head"><div><small>CENTRUM MODERACJI</small><h2>ZARZĄDZANIE SPOŁECZNOŚCIĄ</h2><p>Zgłoszenia, boty, kopie zapasowe i narzędzia administracyjne w jednym miejscu.</p></div><button type="button" data-center-close>×</button></header>
      <nav class="matt-center-tabs" data-center-tabs></nav>
      <div class="matt-center-body" data-center-body></div>
    </div>`;
    document.body.appendChild(centerModal);
    $('[data-center-close]',centerModal).onclick = () => closeCenter();
    centerModal.addEventListener('click',e=>{if(e.target===centerModal)closeCenter();});
    return centerModal;
  }

  // Licznik aktywnych NOWYCH zgłoszeń (bez oznaczania ich jako przeczytane).
  let inboxNewCount = 0;
  let inboxCountReady = false;
  let inboxCheckPending = false;
  let inboxScopeVersion = 0;
  let inboxLastCheckAt = 0;
  const INBOX_POLL_MS = 5 * 60 * 1000;
  let trashLastCheckAt = 0;
  function purgeTrashOccasionally() {
    if (!isStaff() || !has('cms.trash.view')) return;
    if (Date.now() - trashLastCheckAt < 24 * 60 * 60 * 1000) return;
    trashLastCheckAt = Date.now();
    purgeExpiredTrash().catch(() => { trashLastCheckAt = 0; });
  }
  function paintInboxBadges() { paintToolbarNotificationCount(); }
  function paintToolbarNotificationCount() {
    const inbox = isStaff() && inboxCountReady && (viewerIsAdmin() || has('cms.inbox.view')) ? inboxNewCount : 0;
    const alerts = isStaff() && has('cms.notifications.view') ? unreadAlerts().length : 0;
    const tracker = canTracker() ? (window.MattTracker?.alertCount() || 0) : 0;
    const counts = {inbox, admin: alerts, security: alerts, alerts, bots:tracker, tracker};
    const paint = (btn, count) => {
      if (!btn) return;
      const badges = [...btn.querySelectorAll('.matt-suite-count, [data-matt-inbox-badge], .matt-task-count')];
      let badge = badges.shift();
      badges.forEach(el=>el.remove());
      if (!count) { if(badge) badge.remove(); return; }
      if (!badge) { badge=document.createElement('span'); btn.appendChild(badge); }
      badge.className='matt-task-count';
      badge.removeAttribute('data-matt-inbox-badge');
      badge.hidden=false;
      badge.style.display='inline-flex';
      const label=count>99?'99+':String(count);
      if(badge.textContent!==label) badge.textContent=label;
      badge.setAttribute('aria-label',`Do obsłużenia: ${count}`);
    };
    const btn=document.querySelector('[data-matt-suite-center]');
    paint(btn,inbox+alerts+tracker);
    if(btn) btn.title=`Centrum Moderacji: ${inbox} wniosków do obsłużenia, ${alerts} alertów administracyjnych, ${tracker} alertów TRACKER`;
    document.querySelectorAll('[data-center-tab], [data-center-section], [data-center-subtab]').forEach(btn=>paint(btn,counts[btn.dataset.centerTab || btn.dataset.centerSection || btn.dataset.centerSubtab]||0));
  }
  function installTaskBadgeStyle() {
    if(document.getElementById('matt-task-count-style'))return;
    const style=document.createElement('style');style.id='matt-task-count-style';
    style.textContent=`[data-matt-suite-center]{display:flex!important;align-items:center;gap:8px;text-align:left} .matt-task-count{display:inline-flex!important;align-items:center;justify-content:center;box-sizing:border-box;min-width:15px;height:15px;padding:0 3px;border-radius:999px;background:#ed2339;color:#fff;font:700 10px/1 system-ui,sans-serif;flex:none;vertical-align:middle;margin-left:5px;box-shadow:none} [data-matt-suite-center] .matt-task-count{margin-left:auto} .matt-task-count[hidden]{display:none!important}`;
    document.head.appendChild(style);
  }

  async function refreshInboxBadge(force = false) {
    if (!isStaff() || !window.firebaseClient || !(viewerIsAdmin() || has('cms.inbox.view'))) {
      inboxCountReady = false;
      inboxNewCount = 0;
      paintInboxBadges();
      return;
    }
    if (document.hidden || inboxCheckPending) return;
    if (!force && Date.now() - inboxLastCheckAt < INBOX_POLL_MS) return;
    inboxCheckPending = true;
    inboxLastCheckAt = Date.now(); // Also throttle failed automatic requests.
    const version=inboxScopeVersion;
    try {
      const {data} = await mattContactAdmin({action:'list'});
      if(version!==inboxScopeVersion || !isStaff() || !(viewerIsAdmin() || has('cms.inbox.view')))return;
      inboxNewCount = (data||[]).filter(x=>['new','progress'].includes(x.status)&&!x.deleted_at).length;
      inboxCountReady = true;
      inboxLastCheckAt = Date.now();
      paintInboxBadges();
    } catch (_) {
      // Przy chwilowym braku sieci zachowaj ostatni znany licznik.
    } finally { inboxCheckPending = false; }
  }

  // Dawne identyfikatory sekcji i narzędzi pozostają zgodne ze skrótami paska.
  const ADMIN_SECTIONS = new Set(['settings','trash','security','history']);
  const centerGroups = () => [
    ['inbox','WNIOSKI / KONTAKT',isStaff() && (viewerIsAdmin() || has('cms.inbox.view'))?[['inbox','Wnioski',null]]:[]],
    ['bots','BOTY', [...((viewerIsAdmin() || any('lobby.conflicts.view','lobby.config.view')) ? [['lobby','MATT LOBBY',null]] : []), ...(canTracker() ? [['tracker','MATT TRACKER',null]] : [])]],
    ['register','KARTOTEKI',canRegister()?[['register','Kartoteki',null]]:[]],
    ['settings','Ustawienia',[[ 'links','Test linków','cms.links.check'], ...(viewerIsAdmin() ? [['gmail','Gmail API',null]] : [])]],
    ['trash','Kosz',centerTrashAdmin?[['trash','Kosz centralny',null]]:[]],
    ['security','Bezpieczeństwo',[[ 'alerts','Alerty','cms.notifications.view'],['integrity','Integralność','cms.integrity.check'],['maintenance','Konserwacja','site.maintenance.manage']]],
    ['history','Historia',[[ 'history','Historia wersji','cms.history.view'],['search','Wyszukiwarka CMS','cms.search']]]
  ].map(([id,label,children])=>[id,label,children.filter(([, ,permission])=>permission === null || has(permission))]).filter(([, ,children])=>children.length);

  function resolveCenterTab(groups, requested) {
    const adminGroups=groups.filter(g=>ADMIN_SECTIONS.has(g[0]));
    const group=groups.find(g=>g[0]===requested || g[2].some(c=>c[0]===requested))
      || (requested==='admin' ? adminGroups[0] : null) || groups[0];
    if(!group)return null;
    const tab=group[2].some(c=>c[0]===requested)?requested:group[2][0][0];
    const mainGroups=groups.filter(g=>!ADMIN_SECTIONS.has(g[0])).map(([id,label])=>[id,label]);
    if(adminGroups.length)mainGroups.push(['admin','PANEL ADMINISTRACYJNY']);
    return {group,tab,adminGroups,mainGroups,mainId:ADMIN_SECTIONS.has(group[0])?'admin':group[0]};
  }

  async function openCenter(tab=centerTab) {
    if (!canRegister() && !canTracker() && !viewerIsAdmin() && !any('cms.center.access','cms.history.view','cms.search','cms.notifications.view','cms.integrity.check','cms.links.check','cms.inbox.view','cms.trash.view','backups.view','lobby.conflicts.view','lobby.config.view','statistics.view','site.maintenance.manage')) return;
    centerTrashAdmin = viewerIsAdmin();
    const selection=resolveCenterTab(centerGroups(),tab);
    if(!selection)return;
    const {group:currentGroup,adminGroups,mainGroups,mainId}=selection;
    tab=selection.tab;
    window.MattModerationRegister?.unmount();
    window.MattTracker?.unmount();
    centerTab=tab;
    const modal=ensureCenter();modal.classList.add('active');
    const nav=$('[data-center-tabs]',modal);
    nav.innerHTML=mainGroups.map(([id,label])=>`<button type="button" class="${mainId===id?'active':''}" aria-pressed="${mainId===id}" data-center-tab="${id}">${label}</button>`).join('');
    $$('[data-center-tab]',nav).forEach(btn=>btn.onclick=()=>openCenter(btn.dataset.centerTab));
    refreshInboxBadge();
    if(canTracker() && tab!=='tracker')window.MattTracker?.refreshBadge();
    const body=$('[data-center-body]',modal);
    body.innerHTML='';
    if(mainId==='admin'){
      const sections=document.createElement('nav');sections.className='matt-center-admin-sections';sections.setAttribute('aria-label','Sekcje panelu administracyjnego');
      const icons={settings:'⚙',trash:'♲',security:'◈',history:'◷'};
      sections.innerHTML=adminGroups.map(([id,label])=>`<button type="button" class="${id===currentGroup[0]?'active':''}" aria-pressed="${id===currentGroup[0]}" data-center-section="${id}"><span class="matt-admin-section-icon" aria-hidden="true">${icons[id]}</span><span>${label}</span></button>`).join('');
      $$('[data-center-section]',sections).forEach(btn=>btn.onclick=()=>openCenter(btn.dataset.centerSection));
      body.appendChild(sections);
    }
    if(mainId==='bots'){
      const botNav=document.createElement('nav');botNav.className='matt-bot-selector';botNav.setAttribute('aria-label','Boty społeczności');
      const meta={lobby:['☷','Kolejka, gry i konflikty'],tracker:['◉','Aktywność, widzowie i alerty']};
      botNav.innerHTML=currentGroup[2].map(([id,label])=>`<button type="button" class="${id===tab?'active':''}" aria-pressed="${id===tab}" data-center-subtab="${id}"><span class="matt-bot-icon">${meta[id]?.[0]||'◇'}</span><span><strong>${esc(label)}</strong><small>${esc(meta[id]?.[1]||'')}</small></span></button>`).join('');
      $$('[data-center-subtab]',botNav).forEach(btn=>btn.onclick=()=>openCenter(btn.dataset.centerSubtab));body.appendChild(botNav);
    } else if(currentGroup[2].length>1){
      const sub=document.createElement('nav');sub.className='matt-center-subtabs';sub.setAttribute('aria-label','Narzędzia sekcji');
      sub.innerHTML=currentGroup[2].map(([id,label])=>`<button type="button" class="${id===tab?'active':''}" aria-pressed="${id===tab}" data-center-subtab="${id}">${label}</button>`).join('');
      $$('[data-center-subtab]',sub).forEach(btn=>btn.onclick=()=>openCenter(btn.dataset.centerSubtab));
      body.appendChild(sub);
    }
    paintToolbarNotificationCount();
    const content=document.createElement('div');content.className='matt-center-content';content.innerHTML='<div class="matt-center-loading">Ładowanie…</div>';body.appendChild(content);
    try {
      if(tab==='register') {
        if(!window.MattModerationRegister) throw new Error('Moduł rejestru nie jest jeszcze dostępny. Odśwież stronę.');
        await window.MattModerationRegister.mount(content);
      }
      else if(tab==='tracker') {
        if(!window.MattTracker) throw new Error('Moduł MATT TRACKER nie jest dostępny.');
        await window.MattTracker.mount(content);
      }
      else if(tab==='inbox') await renderInbox(content);
      else if(tab==='search') await renderSearch(content);
      else if(tab==='history') await renderHistory(content);
      else if(tab==='trash') await renderTrash(content);
      else if(tab==='backups') {
        if(!window.MattAdminTools?.mountBackups) throw new Error('Moduł backupów nie jest jeszcze dostępny.');
        await window.MattAdminTools.mountBackups(content);
      }
      else if(tab==='lobby') {
        content.innerHTML='<div id="matt-lobby-panel">Sprawdzanie uprawnień…</div>';
        if(!window.MattLobbyPanel?.mount) throw new Error('Moduł MATT Lobby nie jest dostępny.');
        await window.MattLobbyPanel.mount();
      }
      else if(tab==='alerts') await renderAlerts(content);
      else if(tab==='links') await renderLinks(content);
      else if(tab==='gmail') await renderGmail(content);
      else if(tab==='integrity') await renderIntegrity(content);
      else if(tab==='stats') await renderStats(content);
      else if(tab==='maintenance') await renderMaintenance(content);
    } catch (error) {
      content.innerHTML=`<div class="matt-center-empty"><strong>Nie udało się wczytać narzędzia.</strong><p>${esc(error?.message || 'Nieznany błąd')}</p></div>`;
    }
  }

  async function mattContactAdmin(payload){
    const session=(await window.firebaseClient.auth.getSession())?.data?.session;
    if(!session?.access_token)throw new Error('Zaloguj się ponownie.');
    const response=await fetch('https://matt-world-auth.mateuszchrusciel95.workers.dev/contact/manage',{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+session.access_token},body:JSON.stringify(payload)});
    const result=await response.json();if(!response.ok||!result.ok)throw new Error(result.error||'Operacja nie powiodła się');return result;
  }
  async function renderInbox(body) {
    if(!isStaff()) {body.textContent='Brak dostępu.';return;}
    const {data}=await mattContactAdmin({action:'list'});
    const rows=data||[];
    inboxNewCount=rows.filter(x=>['new','progress'].includes(x.status)&&!x.deleted_at).length;inboxCountReady=true;paintInboxBadges();
    const statuses=[['all','Wszystkie'],['new','Nowe'],['progress','W trakcie'],['done','Ukończone'],['rejected','Odrzucone']];
    const labels=Object.fromEntries(statuses);
    const categoryOf=(topic)=>{
      const t=String(topic||'').toLocaleLowerCase('pl');
      if(/nie chc[eę] gra[cć]|konflikt|gracz.*gra/.test(t))return 'Konflikty';
      if(/unban|ban|odwołan/.test(t))return 'Odwołania';
      if(/skarg|zażalen|zgłoszen.*użytkownik/.test(t))return 'Skargi';
      if(/współprac|marketing|reklam|promocj|partner/.test(t))return 'Marketing';
      if(/moderat|kandydat|rekrutac/.test(t))return 'Rekrutacja';
      if(/zmian|usprawnien|propozycj|pomysł/.test(t))return 'Sugestie';
      return 'Pozostałe';
    };
    const categories=['Wszystkie',...Array.from(new Set(rows.map(x=>categoryOf(x.topic)))).sort((a,b)=>a.localeCompare(b,'pl'))];
    const option=(value,label)=>`<option value="${esc(value)}">${esc(label)}</option>`;
    body.innerHTML=`<section class="matt-inbox-compact">
      <header class="matt-inbox-compact-head"><div><small>CENTRUM ZGŁOSZEŃ</small><h3>Wnioski / Kontakt</h3></div><button type="button" data-inbox-refresh>↻ Odśwież</button></header>
      <div class="matt-inbox-compact-filters">
        <label><span>Temat</span><select data-inbox-category>${categories.map(c=>option(c,c)).join('')}</select></label>
        <label><span>Status</span><select data-inbox-filter>${statuses.map(([k,n])=>option(k,n)).join('')}</select></label>
        <label class="matt-inbox-compact-search"><span>Wyszukaj</span><input type="search" data-inbox-search placeholder="Nick, temat, numer, treść..."></label>
      </div>
      <div class="matt-inbox-compact-summary"><span data-inbox-count></span><span class="matt-inbox-compact-new">${rows.filter(x=>['new','progress'].includes(x.status)&&!x.deleted_at).length} do obsłużenia</span><span class="matt-inbox-compact-hint">Kliknij wiersz, aby wyświetlić szczegóły</span></div>
      <div class="matt-inbox-compact-list" data-inbox-list></div>
    </section>`;
    if(!document.getElementById('matt-inbox-mail-style')){
      const style=document.createElement('style');style.id='matt-inbox-mail-style';
      style.textContent=`
      .matt-inbox-mail-panel{background:linear-gradient(145deg,#17191e,#101115);border:1px solid #34353d;border-left:3px solid #d51d35;border-radius:12px;padding:18px;margin:12px 0 18px;color:#ececf1}
      .matt-inbox-mail-kicker{font-size:10px;letter-spacing:1.5px;color:#ef5466;font-weight:800;text-transform:uppercase;margin-bottom:10px}
      .matt-inbox-mail-subject{font-weight:750;font-size:15px;margin-bottom:14px}
      .matt-inbox-mail-content{white-space:pre-wrap;overflow-wrap:anywhere;font:14px/1.8 Arial,Helvetica,sans-serif;color:#e7e7eb}
      .matt-inbox-mail-meta{display:flex;flex-wrap:wrap;gap:7px 15px;color:#a8aab4;font-size:11px;margin-bottom:14px}
      .matt-inbox-compose{background:#111216;border:1px solid #36323b;border-radius:12px;padding:15px;margin:14px 0}
      .matt-inbox-compose textarea{box-sizing:border-box;width:100%;min-height:135px;background:#191a20;color:#f2f2f5;border:1px solid #48404b;border-radius:8px;padding:12px;font:13px/1.7 Arial,Helvetica,sans-serif;resize:vertical}
      .matt-inbox-compose textarea:focus{outline:1px solid #df3146;border-color:#df3146}
      .matt-inbox-mail-preview{background:#1c1d23;border:1px solid #333640;border-radius:9px;padding:15px;margin-top:12px;font:13px/1.75 Arial,Helvetica,sans-serif;color:#f0f0f2}
      .matt-inbox-mail-preview-body{white-space:pre-wrap;overflow-wrap:anywhere;min-height:36px}
      .matt-inbox-mail-signature{margin-top:18px;line-height:1.65}.matt-inbox-mail-signature strong{font-size:14px}
      .matt-inbox-send{display:inline-flex;align-items:center;justify-content:center;gap:9px;background:linear-gradient(135deg,#b71930,#801426)!important;color:#fff!important;border:1px solid #e34257!important;border-radius:9px!important;padding:11px 16px!important;font-weight:750!important;letter-spacing:.2px;cursor:pointer;transition:transform .15s,filter .15s,box-shadow .15s}
      .matt-inbox-send:hover{transform:translateY(-1px);filter:brightness(1.14);box-shadow:0 6px 18px #b7193033}.matt-inbox-send:disabled{opacity:.55;cursor:wait;transform:none}
      .matt-inbox-compact-actions{display:flex;align-items:center;flex-wrap:wrap;gap:12px}
      .matt-inbox-delete,.matt-inbox-permanent,.matt-inbox-restore{padding:10px 14px;border-radius:9px;font-weight:750;cursor:pointer;background:#22171c;color:#ff9aa8;border:1px solid #77313d}
      .matt-inbox-restore{background:#17241d;color:#b8f0c6;border-color:#355f45}.matt-inbox-permanent{background:#6b1020;color:#fff;border-color:#d93b52}
      .matt-inbox-delete:hover,.matt-inbox-permanent:hover,.matt-inbox-restore:hover{filter:brightness(1.2)}
      `;document.head.appendChild(style);
    }
    const list=$('[data-inbox-list]',body);
    let expandedId=null;
    const draw=()=>{
      const filter=$('[data-inbox-filter]',body).value;
      const category=$('[data-inbox-category]',body).value;
      const query=String($('[data-inbox-search]',body).value||'').toLocaleLowerCase('pl');
      const visible=rows.filter(x=>(!x.deleted_at&&(filter==='all'||x.status===filter))&&(category==='Wszystkie'||categoryOf(x.topic)===category)&&[x.id,x.twitch_nick,x.topic,x.message,x.reply_email,...Object.values(x.details||{})].join(' ').toLocaleLowerCase('pl').includes(query));
      $('[data-inbox-count]',body).textContent=`${visible.length} ${visible.length===1?'zgłoszenie':'zgłoszeń'}`;
      list.innerHTML=visible.length?visible.map(x=>{
        const expanded=expandedId===String(x.id);
        return `<article class="matt-inbox-compact-row ${expanded?'is-open':''}" data-inbox-id="${esc(x.id)}">
          <button type="button" class="matt-inbox-compact-trigger" data-inbox-toggle aria-expanded="${expanded}">
            <span class="matt-inbox-tag ${esc(x.status)}">${esc(labels[x.status]||x.status)}</span>
            <span class="matt-inbox-compact-main"><strong>${esc(x.topic)}</strong><small>@${esc(x.twitch_nick)} · ${esc(categoryOf(x.topic))}</small></span>
            <span class="matt-inbox-compact-date">${esc(fmt(x.created_at))}</span><span class="matt-inbox-compact-chevron">${expanded?'⌃':'⌄'}</span>
          </button>
          ${expanded?`<div class="matt-inbox-compact-detail">
            <div class="matt-inbox-compact-meta">Numer: ${esc(String(x.id).slice(0,8).toUpperCase())} · ${esc(x.reply_email)} · ${x.email_status==='sent'?'✉ E-mail wysłany':'✉ E-mail niewysłany'}</div>
            <div class="matt-inbox-mail-panel"><div class="matt-inbox-mail-kicker">Oryginalna wiadomość</div><div class="matt-inbox-mail-subject">${esc(x.topic)}</div><div class="matt-inbox-mail-meta"><span>Od: ${esc(x.twitch_nick)}</span><span>E-mail: ${esc(x.reply_email)}</span><span>${esc(fmt(x.created_at))}</span></div><div class="matt-inbox-mail-content">${esc(x.message)}</div></div>
            ${Object.keys(x.details||{}).length?`<div class="matt-inbox-details">${Object.entries(x.details).map(([k,v])=>`<div><strong>${esc(k.replaceAll('_',' '))}:</strong> ${esc(v)}</div>`).join('')}</div>`:''}
            ${x.resolved_at&&['done','rejected'].includes(x.status)?`<div class="matt-inbox-resolution"><strong>${x.status==='done'?'✓ Ukończone':'✕ Odrzucone'} przez: ${esc(x.resolved_by||'Nieustalony moderator')}</strong><small>${esc(fmt(x.resolved_at))} · przechowywanie zgodnie z polityką retencji</small></div>`:''}
            <div class="matt-inbox-compact-actions"><label>Status <select data-inbox-status>${statuses.filter(([k])=>k!=='all').map(([k,n])=>`<option value="${k}" ${x.status===k?'selected':''}>${esc(n)}</option>`).join('')}</select></label></div>
            <div class="matt-inbox-compose"><div class="matt-inbox-mail-kicker">Odpowiedź do zgłaszającego</div><label class="matt-inbox-note">Treść wiadomości<textarea rows="6" maxlength="5000" data-inbox-reply-text placeholder="Napisz odpowiedź…">${esc('Cześć '+String(x.twitch_nick||'')+',\n\n')}</textarea></label><div class="matt-inbox-mail-kicker" style="margin-top:14px">Podgląd całego e-maila</div><div class="matt-inbox-mail-preview"><div class="matt-inbox-mail-preview-body" data-inbox-preview-body></div><div class="matt-inbox-mail-signature"><em>Pozdrawiam i życzę miłego dnia,</em><div><strong>MatthevC</strong></div><div>🎮 Streamer Twitch | Content Creator</div><div><strong>MATT’S WORLD</strong></div></div></div><div style="margin-top:13px"><button type="button" class="matt-inbox-send" data-inbox-reply>➤ Wyślij odpowiedź przez Gmail</button></div><small style="display:block;margin-top:9px;color:#9b9da7">Podpis jest automatycznie dołączany przez Worker. Wysyłana jest treść wpisana powyżej.</small></div>
            ${Array.isArray(x.reply_history)&&x.reply_history.length?`<div class="matt-inbox-details"><strong>Historia odpowiedzi:</strong>${x.reply_history.map(r=>`<p>${esc(fmt(r.at))}: ${esc(r.message)}</p>`).join('')}</div>`:''}
            <label class="matt-inbox-note">Notatka wewnętrzna<textarea rows="2" maxlength="2000" data-inbox-note placeholder="Notatka administratora lub moderatora…">${esc(x.admin_note||'')}</textarea></label>
            <div class="matt-inbox-compact-actions"><button class="matt-inbox-compact-save" data-inbox-save>Zapisz status i notatkę</button><button type="button" class="matt-inbox-delete" data-inbox-delete>♲ Przenieś do kosza</button></div>
          </div>`:''}
        </article>`;
      }).join(''):'<div class="matt-center-empty">Brak zgłoszeń dla wybranych filtrów.</div>';
      $$('[data-inbox-toggle]',list).forEach(btn=>btn.onclick=()=>{
        const id=btn.closest('[data-inbox-id]').dataset.inboxId;
        expandedId=expandedId===id?null:id;draw();
      });
      $$('[data-inbox-reply-text]',list).forEach(field=>{
        const preview=$('[data-inbox-preview-body]',field.closest('[data-inbox-id]'));
        const update=()=>{preview.textContent=field.value.trim()||'Tutaj pojawi się treść odpowiedzi…';};
        field.addEventListener('input',update);update();
      });
      $$('[data-inbox-reply]',list).forEach(btn=>btn.onclick=async()=>{
        const card=btn.closest('[data-inbox-id]');const id=card.dataset.inboxId;
        const message=$('[data-inbox-reply-text]',card).value.trim();
        if(message.length<2){toast('Wpisz treść odpowiedzi.','error');return;}
        if(!confirm('Wysłać odpowiedź e-mail do zgłaszającego?'))return;
        btn.disabled=true;
        try{await mattContactAdmin({action:'reply',id,message});toast('Odpowiedź wysłana przez Gmail API.');openCenter('inbox');}
        catch(error){toast('Nie udało się wysłać: '+error.message,'error');btn.disabled=false;}
      });
      $$('[data-inbox-delete]',list).forEach(btn=>btn.onclick=async()=>{
        const id=btn.closest('[data-inbox-id]').dataset.inboxId;
        if(!confirm('Przenieść zgłoszenie wraz z historią odpowiedzi do kosza?'))return;
        btn.disabled=true;
        try{
          await centralTrashRequest({action:'move',kind:'contact',id});
          const index=rows.findIndex(x=>String(x.id)===id);
          if(index!==-1)rows.splice(index,1);
          expandedId=null;draw();
          inboxNewCount=rows.filter(x=>['new','progress'].includes(x.status)&&!x.deleted_at).length;paintInboxBadges();
          toast('Zgłoszenie przeniesiono do kosza.');
        }catch(error){toast('Nie udało się usunąć: '+error.message,'error');btn.disabled=false;}
      });
      $$('[data-inbox-save]',list).forEach(btn=>btn.onclick=async()=>{
        const card=btn.closest('[data-inbox-id]');const id=card.dataset.inboxId;
        const status=$('[data-inbox-status]',card).value;
        if(['done','rejected'].includes(status)&&!confirm(`Oznaczyć zgłoszenie jako ${labels[status]}? `))return;
        btn.disabled=true;
        try{await mattContactAdmin({action:'update',id,status,admin_note:$('[data-inbox-note]',card).value});}
        catch(error){toast('Nie zapisano: '+error.message,'error');btn.disabled=false;return;}
        toast('Zapisano zgłoszenie.');openCenter('inbox');
      });
    };
    ['data-inbox-filter','data-inbox-category'].forEach(attr=>$(`[${attr}]`,body).onchange=()=>{expandedId=null;draw();});
    $('[data-inbox-search]',body).oninput=()=>{expandedId=null;draw();};
    $('[data-inbox-refresh]',body).onclick=()=>openCenter('inbox');
    draw();
  }

  async function recentAudit(limit=30) {
    try {
      const {data,error}=await window.firebaseClient.from('matt_audit_logs').select('id,created_at,actor_user_id,actor_username,actor_email,action,entity_type,entity_id,summary,details').order('created_at',{ascending:false}).limit(limit);
      if(error) throw error;
      return data||[];
    } catch(_) { return []; }
  }

  async function listBackupsRaw(limit=80) {
    const {data,error}=await window.firebaseClient.from('cms_backups').select('id,label,created_at,created_by,created_by_username,created_by_user_id,backup_type').order('created_at',{ascending:false}).limit(limit);
    if(error) throw error;
    return data||[];
  }

  async function getBackupRaw(id) {
    const {data,error}=await window.firebaseClient.from('cms_backups').select('id,label,created_at,created_by,created_by_username,created_by_user_id,backup_type,snapshot').eq('id',Number(id)).single();
    if(error) throw error;
    return data;
  }

  async function buildAlerts(force=false) {
    if(!isStaff() || !has('cms.notifications.view')) return [];
    const owner=await userId();
    resetAlertOwner(owner);
    if(!owner)return [];
    if(alertsTask)return alertsTask;
    if(!force && (Date.now()<alertsRetryAfter || (alertsBuiltAt && Date.now()-alertsBuiltAt<ALERT_POLL_MS)))return alertCache;
    const version=alertScopeVersion;
    const task=(async()=>{
      try {
        const rows=await collectAlerts(owner,version);
        if(alertOwner===owner && version===alertScopeVersion){alertsBuiltAt=Date.now();alertsFailures=0;alertsRetryAfter=0;}
        return rows;
      } catch(error) {
        if(alertOwner===owner && version===alertScopeVersion){
          alertsFailures++;
          alertsRetryAfter=Date.now()+Math.min(15*60*1000, 60*1000*2**Math.min(alertsFailures-1,4));
        }
        throw error;
      }
    })();
    alertsTask=task;
    try{return await task;}finally{if(alertsTask===task)alertsTask=null;}
  }

  async function collectAlerts(owner,version) {
    const alerts=[];
    const readPromise=loadAlertReads().catch(()=>false);
    const cms=window.MattCMS;
    const [events,workflow,trash,locks]=await Promise.all([
      fetchEvents(),
      (viewerIsAdmin() || any('events.edit','events.publish')) ? getEventWorkflow(true) : {},
      (viewerIsAdmin() || has('cms.trash.view')) ? freshKey(KEYS.trash,[]) : [],
      (viewerIsAdmin() || has('cms.locks.manage')) ? freshKey(KEYS.locks,{}) : {},
      cms?.loadCachedKey?.('streamers'),
      cms?.loadCachedKey?.(KEYS.maintenance)
    ]);
    const now=Date.now();
    events.forEach(row=>{
      const meta=workflow[String(row.id)]||{};
      const vis=String(meta.visibility||'public');
      if(!row.image_url) alerts.push({key:['event',row.id,'image'],level:'high',kind:'EVENT',title:`${row.title||'Event'} nie ma grafiki`,detail:'Karta eventu może wyglądać niekompletnie.'});
      if(!row.start_date) alerts.push({key:['event',row.id,'date'],level:'high',kind:'EVENT',title:`${row.title||'Event'} nie ma daty rozpoczęcia`,detail:'Uzupełnij termin w edytorze.'});
      if(vis==='draft') alerts.push({key:['event',row.id,'draft',meta.updatedAt||''],level:'info',kind:'SZKIC',title:`Szkic: ${row.title||'Event'}`,detail:'Event nie jest widoczny publicznie.'});
      if(vis==='scheduled') {
        const t=new Date(meta.publishAt||row.publish_date||0).getTime();
        if(t>now) alerts.push({key:['event',row.id,'scheduled',t],level:'info',kind:'PUBLIKACJA',title:`Zaplanowano: ${row.title||'Event'}`,detail:`Publikacja ${fmt(t)}.`});
        else if(t && t<=now) alerts.push({key:['event',row.id,'overdue',t],level:'warn',kind:'PUBLIKACJA',title:`Termin publikacji minął: ${row.title||'Event'}`,detail:'Strona pokaże event publicznie, ale warto zmienić status na PUBLICZNY.'});
      }
    });
    const streamers=clone(window.MattCMS?.get('streamers',[])||[]);
    streamers.forEach(s=>{
      if(s?._visibility==='draft') alerts.push({key:['streamer',s.id||s.login||s.displayName,'draft'],level:'info',kind:'STREAMER',title:`Szkic streamera: ${s.displayName||s.login||'bez nazwy'}`,detail:'Wpis czeka na publikację.'});
      if(s?.channelUrl && !/^https:\/\/(?:www\.)?twitch\.tv\/[a-z0-9_]+/i.test(s.channelUrl)) alerts.push({key:['streamer',s.id||s.login||s.displayName,'link',s.channelUrl],level:'warn',kind:'TWITCH',title:`Sprawdź link Twitch: ${s.displayName||s.login||''}`,detail:s.channelUrl});
    });
    (trash||[]).forEach(item=>{
      const days=Math.ceil((new Date(item.expiresAt||0).getTime()-now)/(24*60*60*1000));
      if(days<=5) alerts.push({key:['trash',item.id,item.deletedAt||item.expiresAt],level:'warn',kind:'KOSZ',title:`${item.label||'Element'} — przegląd kosza`,detail:days<=0?'Element czeka na decyzję o przywróceniu lub trwałym usunięciu.':`Do przeglądu kosza pozostało około ${days} dni.`});
    });
    Object.entries(locks||{}).forEach(([lockKey,lock])=>{
      if(new Date(lock?.expiresAt||0).getTime()>now) alerts.push({key:['lock',lockKey,lock.username||'',lock.expiresAt],level:'info',kind:'EDYCJA',title:`Edytowane: ${lock.label||'element'}`,detail:`${lock.username||'Użytkownik'} · do ${fmt(lock.expiresAt)}`});
    });
    const maintenance=window.MattCMS?.get(KEYS.maintenance,null);
    if(maintenance?.enabled) alerts.unshift({level:'high',kind:'STRONA',title:'Tryb konserwacji całej strony jest WŁĄCZONY',detail:String(maintenance.message||'Publiczna strona jest wyłączona.')});
    else if(Array.isArray(maintenance?.sections) && maintenance.sections.length) alerts.unshift({level:'warn',kind:'STRONA',title:`Wyłączone sekcje: ${maintenance.sections.length}`,detail:`Dla odwiedzających niedostępne: ${maintenance.sections.join(', ')}.`});
    linkResults.filter(x=>x?.ok===false&&x.verified===true).forEach(x=>alerts.push({level:'warn',kind:'LINK',title:'Niedostępny link',detail:x.url}));
    integrityResults.filter(x=>x.level==='high'||x.level==='warn').slice(0,12).forEach(x=>alerts.push({level:x.level,kind:'INTEGRALNOŚĆ',title:x.title,detail:x.detail||x.area}));
    const keyed=await Promise.all(alerts.map(async a=>({...a,id:await alertKey(a.key||[a.kind,a.title,a.detail])})));
    await readPromise;
    if(alertOwner!==owner || version!==alertScopeVersion || await userId()!==owner || !isStaff() || !has('cms.notifications.view'))return [];
    alertCache=[...new Map(keyed.map(a=>[a.id,a])).values()];
    return alertCache;
  }

  function auditLabel(action='') {
    const map={
      'cms.created':'Dodano dane CMS','cms.updated':'Zmieniono dane CMS','cms.deleted':'Usunięto dane CMS','event.created':'Dodano event','event.updated':'Edytowano event','event.deleted':'Usunięto event',
      'account.created':'Utworzono konto','account.deleted':'Usunięto konto','access.changed':'Zmieniono uprawnienia','backup.automatic.created':'Automatyczny backup','backup.manual.created':'Ręczny backup'
    };
    return map[action]||String(action||'Zmiana');
  }

  async function renderSearch(body) {
    body.innerHTML=`<div class="matt-search-box"><input type="search" data-global-search placeholder="Wpisz np. Bingo, Discord, Twitch, regulamin…" autofocus><button type="button" data-global-search-btn>SZUKAJ</button></div><div class="matt-search-results" data-global-results><div class="matt-center-empty">Wpisz minimum 2 znaki.</div></div>`;
    const input=$('[data-global-search]',body), result=$('[data-global-results]',body);
    const doSearch=async()=>{
      const q=String(input.value||'').trim().toLowerCase(); if(q.length<2){result.innerHTML='<div class="matt-center-empty">Wpisz minimum 2 znaki.</div>';return;}
      result.innerHTML='<div class="matt-center-loading">Przeszukiwanie CMS…</div>';
      const [{data:cmsRows},events]=await Promise.all([
        window.firebaseClient.from('cms_data').select('key,data').then(r=>r.error?{data:[]} : r),
        fetchEvents().catch(()=>[])
      ]);
      const hits=[];
      (cmsRows||[]).filter(row=>canInspectCmsKey(row.key)).forEach(row=>{
        const safeData=sanitizeCmsToolValue(row.key,row.data);
        const flat=flattenSearch(safeData);
        const matches=flat.filter(x=>x.text.toLowerCase().includes(q)).slice(0,5);
        if(matches.length) hits.push({type:'CMS',title:row.key,detail:matches.map(x=>`${x.path}: ${x.text}`).join(' · ').slice(0,500),key:row.key});
      });
      events.filter(e=>[e.title,e.description,e.start_date,e.end_date].filter(Boolean).join(' ').toLowerCase().includes(q)).forEach(e=>hits.push({type:'EVENT',title:e.title,detail:String(e.description||'').slice(0,220),href:`#/events/${encodeURIComponent(e.id)}`}));
      result.innerHTML=hits.length?hits.slice(0,80).map((h,i)=>`<article class="matt-search-hit"><span>${esc(h.type)}</span><div><strong>${esc(h.title)}</strong><p>${esc(h.detail)}</p></div>${h.href?`<button data-search-go="${esc(h.href)}">OTWÓRZ</button>`:`<button data-search-key="${esc(h.key)}">SZCZEGÓŁY</button>`}</article>`).join(''):'<div class="matt-center-empty">Brak wyników.</div>';
      $$('[data-search-go]',result).forEach(btn=>btn.onclick=()=>{centerModal.classList.remove('active');window.MattRoute.hash=btn.dataset.searchGo;});
      $$('[data-search-key]',result).forEach(btn=>btn.onclick=()=>openKeyInspector(btn.dataset.searchKey));
    };
    $('[data-global-search-btn]',body).onclick=doSearch;
    input.addEventListener('keydown',e=>{if(e.key==='Enter')doSearch();});
  }

  async function openKeyInspector(key) {
    if(!canInspectCmsKey(key)) return toast('Ta sekcja techniczna nie jest dostępna w globalnej wyszukiwarce.','error');
    const value=sanitizeCmsToolValue(key,await freshKey(key,null));
    openPreviewOverlay(`<div class="matt-json-inspector"><small>KLUCZ CMS</small><h3>${esc(key)}</h3><pre>${esc(JSON.stringify(value,null,2))}</pre></div>`,`CMS — ${key}`);
  }

  let historySnapshot=null, historyRequest=null, historyGeneration=0;
  let historyAccessKey='';
  function historyPermissionsKey() {
    return JSON.stringify([window.currentUserRole,!!window.currentUserIsAdmin,!!window.currentUserIsOwner,
      window.currentUserProfile?.id||window.currentUserProfile?.uid||'',
      [...(window.currentUserPermissions||[])].sort(),has('cms.history.view')]);
  }
  function resetHistory() {
    historyGeneration++;historySnapshot=null;historyRequest=null;historyAccessKey='';
  }
  async function historyScope() {
    if(!isStaff()||!has('cms.history.view'))return '';
    const permissions=historyPermissionsKey();
    const owner=await userId();
    if(permissions!==historyPermissionsKey()||!owner||!has('cms.history.view'))return '';
    return JSON.stringify([owner,permissions]);
  }
  async function renderHistory(body) {
    if(!has('cms.history.view')) return;
    const scope=await historyScope();
    if(!body.isConnected||centerTab!=='history')return;
    if(!scope){body.innerHTML='<div class="matt-center-empty">Brak aktywnego dostępu do historii. Otwórz ponownie Centrum Moderacji.</div>';return;}
    if(historyAccessKey!==scope){resetHistory();historyAccessKey=scope;}
    const valid=()=>body.isConnected&&centerTab==='history'&&historyAccessKey===scope&&has('cms.history.view');
    body.innerHTML=`<section class="matt-manual-history"><header class="matt-history-toolbar"><div><h3>Historia wersji</h3><p>Otwórz kopię zapasową, aby przywrócić wybraną sekcję CMS.</p></div><div class="matt-history-actions"><span class="matt-history-last" data-history-last role="status" aria-live="polite"></span><button type="button" class="matt-history-refresh" data-history-refresh><span aria-hidden="true">↻</span> Odśwież</button></div></header><div class="matt-history-feedback" data-history-feedback role="status" aria-live="polite" hidden></div><div class="matt-history-list" data-history-rows></div></section>`;
    const list=$('[data-history-rows]',body), last=$('[data-history-last]',body), refresh=$('[data-history-refresh]',body), feedback=$('[data-history-feedback]',body);
    function draw() {
      if(!valid())return;
      const snapshot=historySnapshot;
      last.textContent=snapshot?`Ostatnie pobranie: ${fmt(snapshot.at)}`:'Tryb ręczny';
      list.innerHTML=!snapshot?'<div class="matt-center-empty">Kliknij „Odśwież”, aby pobrać ostatnie 30 wersji. Lista nie aktualizuje się automatycznie.</div>':
        snapshot.rows.length?snapshot.rows.map(b=>`<article><div><small>#${esc(b.id)} · ${b.backup_type==='manual'?'RĘCZNY':'AUTO'}</small><strong>${esc(b.label||'Backup')}</strong><span>${esc(fmt(b.created_at))} · ${esc(b.created_by_username||b.created_by||'system')}</span></div><button type="button" data-history-open="${esc(b.id)}">OTWÓRZ</button></article>`).join(''):
        '<div class="matt-center-empty">Nie znaleziono zapisanych wersji.</div>';
      $$('[data-history-open]',list).forEach(btn=>btn.onclick=async()=>{
        if(!valid()||btn.disabled)return;btn.disabled=true;
        try{await openBackupSections(Number(btn.dataset.historyOpen),scope);}
        catch(error){if(valid()){feedback.hidden=false;feedback.textContent='Nie udało się otworzyć wersji. Spróbuj ponownie.';}}
        finally{btn.disabled=false;}
      });
    }
    async function refreshHistory() {
      if(!valid()||refresh.disabled)return;
      refresh.disabled=true;
      feedback.hidden=false;feedback.textContent='Pobieranie historii…';
      const generation=historyGeneration;
      try{
        if(!historyRequest){
          const task=(async()=>{
            const rows=await listBackupsRaw(30);
            if(generation!==historyGeneration||await historyScope()!==scope||generation!==historyGeneration)return;
            historySnapshot={rows:rows.slice(0,30),at:Date.now()};
          })();
          historyRequest=task;
          task.finally(()=>{if(historyRequest===task)historyRequest=null;}).catch(()=>{});
        }
        await historyRequest;
        if(!valid())return;
        draw();feedback.hidden=true;
      }catch(error){
        if(valid()){feedback.textContent='Nie udało się odświeżyć historii. Zachowano poprzednią listę, jeśli była dostępna.';feedback.hidden=false;}
      }finally{if(valid())refresh.disabled=false;}
    }
    refresh.onclick=refreshHistory;
    draw();
  }

  async function openBackupSections(id,scope) {
    if(scope&&(historyAccessKey!==scope||await historyScope()!==scope))return;
    const generation=historyGeneration;
    const backup=await getBackupRaw(id);
    if(scope&&(generation!==historyGeneration||await historyScope()!==scope||generation!==historyGeneration))return;
    const snap=backup.snapshot||{};
    const cmsRows=(Array.isArray(snap.cms_data)?snap.cms_data:[]).filter(row=>canShowHistoryKey(row?.key));
    const eventCount=Array.isArray(snap.events)?snap.events.length:0;
    openPreviewOverlay(`<div class="matt-history-detail"><div class="matt-center-note"><strong>${esc(backup.label||`Backup #${id}`)}</strong><p>${esc(fmt(backup.created_at))} · ${cmsRows.length} sekcji CMS · ${eventCount} eventów.</p></div><div class="matt-history-key-list">${cmsRows.map(row=>`<article><div><strong>${esc(row.key)}</strong><small>${esc(summaryValue(row.data))}</small></div>${canRestoreCmsKey(row.key)?`<button data-restore-key="${esc(row.key)}">PRZYWRÓĆ TYLKO TĘ SEKCJĘ</button>`:''}</article>`).join('')}</div></div>`,`HISTORIA — BACKUP #${id}`);
    const overlay=document.getElementById('matt-suite-preview-overlay');
    $$('[data-restore-key]',overlay).forEach(btn=>btn.onclick=async()=>{
      const key=btn.dataset.restoreKey; const row=cmsRows.find(x=>x.key===key); if(!row||!canRestoreCmsKey(key))return;
      if(!confirm(`Przywrócić tylko sekcję „${key}” z backupu #${id}? Obecna wersja zostanie zabezpieczona backupem.`))return;
      await window.MattCMS.save(key,row.data,{backup:true,backupLabel:`AUTO: przed przywróceniem sekcji ${key} z backupu #${id}`});
      toast(`Przywrócono sekcję ${key}.`); overlay.classList.remove('active'); if(typeof window.render==='function')await window.render();
    });
  }

  function summaryValue(value) {
    if(Array.isArray(value))return `${value.length} elementów`;
    if(value&&typeof value==='object')return `${Object.keys(value).length} pól`;
    return String(value??'').slice(0,100);
  }

  async function showEventHistory(eventId,label='Event') {
    if(!has('events.history.view'))return;
    const backups=(await listBackupsRaw(20)).slice(0,20);
    const versions=[];
    for(const b of backups){
      try{
        const full=await getBackupRaw(b.id); const row=(full.snapshot?.events||[]).find(e=>String(e.id)===String(eventId));
        if(row)versions.push({backup:full,row});
      }catch(_){ }
      if(versions.length>=10)break;
    }
    openPreviewOverlay(`<div class="matt-history-detail"><div class="matt-center-note"><strong>${esc(label)}</strong><p>Znaleziono ${versions.length} poprzednich wersji w dostępnych backupach.</p></div><div class="matt-history-key-list">${versions.length?versions.map(v=>`<article><div><strong>${esc(v.row.title||label)}</strong><small>#${v.backup.id} · ${esc(fmt(v.backup.created_at))} · ${esc(v.backup.label||'')}</small></div>${has('events.history.restore')?`<button data-event-version="${v.backup.id}">PRZYWRÓĆ WERSJĘ</button>`:''}</article>`).join(''):'<div class="matt-center-empty">Brak wersji tego eventu w zachowanych backupach.</div>'}</div></div>`,`HISTORIA EVENTU`);
    const overlay=document.getElementById('matt-suite-preview-overlay');
    $$('[data-event-version]',overlay).forEach(btn=>btn.onclick=async()=>{
      const version=versions.find(v=>String(v.backup.id)===String(btn.dataset.eventVersion)); if(!version)return;
      if(!confirm(`Przywrócić event „${label}” z backupu #${version.backup.id}?`))return;
      await window.MattCMS.createBackup(`AUTO: przed przywróceniem eventu — ${label}`);
      const r=version.row;
      const payload={title:r.title,description:r.description,start_date:r.start_date,end_date:eventEndForDb(r.end_date),publish_date:r.publish_date,image_url:r.image_url};
      for(const k of ["main_image_url","main_image_fit","image_fit","image_mode","media_revision"]) if(r[k]!==undefined) payload[k]=r[k];
      const {error}=await window.firebaseClient.from('events').update(payload).eq('id',eventId); if(error)throw error;
      const wfRow=(version.backup.snapshot?.cms_data||[]).find(x=>x.key===KEYS.workflow);
      const backupMeta=wfRow?.data?.[String(eventId)] || {};
      await setEventWorkflow(eventId,{
        ...backupMeta,
        imageFit:backupMeta.imageFit || r.image_fit || 'contain',
        mainImageUrl:backupMeta.mainImageUrl || r.main_image_url || r.image_url || '',
        mainImageFit:backupMeta.mainImageFit || r.main_image_fit || 'contain',
        imageMode:backupMeta.imageMode || ((backupMeta.mainImageUrl || r.main_image_url) && String(backupMeta.mainImageUrl || r.main_image_url)!==String(r.image_url||'') ? 'separate' : 'shared')
      },{backup:false});
      toast('Przywrócono poprzednią wersję eventu.'); overlay.classList.remove('active'); if(typeof window.render==='function')await window.render();
    });
  }

  const TRASH_GROUPS = [
    ['account','Konta','👤'],['event','Eventy','📅'],['command','Komendy','⌨'],['reward','Nagrody','🎁'],
    ['download','Pliki do pobrania','📁'],['streamer','Polecani streamerzy','▶'],['moderation','Moderacja i korzyści','🛡'],
    ['discord','Discord','💬'],['contact','Wnioski i kontakt','✉'],['lobby','MATT LOBBY','🎮'],
    ['rules','Regulaminy','📋'],['website','Menu i treści strony','▤'],['other','Pozostałe','♲']
  ];
  const trashGroup = item => {
    const key=String(item.sourceKey||''), kind=String(item.kind||'');
    if(kind==='event'||key==='events')return 'event';
    if(kind==='download'||key==='downloads_config')return 'download';
    if(kind.startsWith('discord')||key.startsWith('discord'))return 'discord';
    if(key==='commands')return 'command';
    if(key==='rewards')return 'reward';
    if(key==='streamers')return 'streamer';
    if(key==='moderators'||key==='moderator_benefits')return 'moderation';
    if(key==='contact_topics')return 'contact';
    if(key.startsWith('rules:')||key==='rules')return 'rules';
    if(key==='navigation'||key.startsWith('page_')||key.startsWith('site_')||key.startsWith('home_'))return 'website';
    return 'other';
  };
  async function centralTrashRequest(payload){
    const session=(await window.firebaseClient.auth.getSession())?.data?.session;
    if(!session?.access_token)throw new Error('Zaloguj się ponownie.');
    const response=await fetch('https://matt-world-auth.mateuszchrusciel95.workers.dev/trash/manage',{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+session.access_token},body:JSON.stringify(payload)});
    const result=await response.json().catch(()=>({}));
    if(!response.ok||!result.ok){
      if(response.status===404 && (!result.error||/not found/i.test(result.error)))throw new Error('Worker nie obsługuje jeszcze centralnego kosza. Wdróż wersję central-trash-2 w Cloudflare.');
      throw new Error(result.error||'Nie udało się wykonać operacji kosza (HTTP '+response.status+').');
    }
    return result;
  }
  async function trashRecord(kind,id){return centralTrashRequest({action:'move',kind,id});}
  async function readCmsTrashStrict(){
    const {f,db}=await window.mattBonusDB();
    const snap=await f.getDocFromServer(f.doc(db,'cms_data',KEYS.trash));
    const data=snap.data()?.data;
    return Array.isArray(data)?data:[];
  }
  async function renderTrash(body, requestedCategory=trashCategory) {
    if(!viewerIsAdmin())throw new Error('Kosz jest dostępny wyłącznie dla administratorów.');
    trashCategory=requestedCategory||'all';
    body.innerHTML='<div class="matt-center-loading">Ładowanie centralnego kosza…</div>';
    const sources=await Promise.allSettled([
      readCmsTrashStrict(),centralTrashRequest({action:'list_accounts'}),centralTrashRequest({action:'list_contacts'}),centralTrashRequest({action:'list_records'})
    ]);
    if(!body.isConnected)return;
    const sourceLabels=['Treści strony','Konta','Wnioski i kontakt','Nagrody i MATT LOBBY'];
    const errors=sources.flatMap((r,i)=>r.status==='rejected'?[sourceLabels[i]+': '+(r.reason?.message||'Nie udało się pobrać danych')]:[]);
    const rows=[];
    const data=i=>sources[i].status==='fulfilled'?(i===0?sources[i].value:sources[i].value.data||[]):[];
    data(0).forEach(item=>rows.push({source:'cms',id:item.id,group:trashGroup(item),title:item.label||'Element',detail:({moderators:'Profil moderacji',moderator_benefits:'Korzyść moderacji',contact_topics:'Temat kontaktu',navigation:'Nawigacja'})[item.sourceKey]||'',deletedAt:item.deletedAt,deletedBy:item.deletedBy?.username,reviewAt:item.expiresAt}));
    data(1).forEach(a=>rows.push({source:'account',id:a.auth_user_id,group:'account',title:a.username||'Użytkownik',detail:({admin:'Administrator',moderator:'Moderator',user:'Użytkownik'})[a.role]||'Użytkownik',protected:a.role==='admin'&&!window.currentUserIsOwner,deletedAt:a.account_trashed_at,deletedBy:a.account_trashed_by,confirmation:a.username}));
    data(2).forEach(x=>rows.push({source:'contact',id:x.id,group:'contact',title:x.topic||'Zgłoszenie',detail:x.twitch_nick||'',deletedAt:x.deleted_at,deletedBy:x.deleted_by}));
    data(3).forEach(x=>rows.push({source:'record',id:x.id,group:x.kind==='reward'?'reward':x.kind==='lobby'?'lobby':'other',title:x.label||'Element',deletedAt:x.deletedAt,deletedBy:x.deletedBy}));
    rows.sort((a,b)=>String(b.deletedAt||'').localeCompare(String(a.deletedAt||'')));
    const now=Date.now(), reviewAt=x=>new Date(x.reviewAt||((new Date(x.deletedAt).getTime()||now)+30*86400000)).getTime();
    const toReview=rows.filter(x=>reviewAt(x)<=now).length;
    let query='';
    body.innerHTML=`<section class="matt-central-trash">
      <header class="matt-trash-overview"><div><h3>Centralny kosz</h3><p>Przywracaj usunięte elementy z różnych części strony w jednym miejscu. Po 30 dniach są oznaczane do przeglądu. Trwałe usunięcie wymaga potwierdzenia.</p></div><button type="button" class="matt-trash-refresh" data-trash-refresh>↻ Odśwież</button></header>
      <div class="matt-trash-stats"><div><small>W koszu</small><strong>${rows.length}</strong></div><div><small>Do przeglądu</small><strong>${toReview}</strong></div><div><small>Kategorie z danymi</small><strong>${new Set(rows.map(x=>x.group)).size}</strong></div></div>
      ${errors.length?`<div class="matt-trash-load-error" role="status"><strong>Nie wszystkie dane zostały pobrane.</strong>${errors.map(e=>`<p>${esc(e)}</p>`).join('')}</div>`:''}
      <label class="matt-trash-search">Szukaj w koszu<input type="search" data-trash-search placeholder="Nazwa, nick lub fragment treści…" autocomplete="off"></label>
      <nav class="matt-trash-categories" aria-label="Kategorie kosza">${[['all','Wszystko','♲'],...TRASH_GROUPS].map(([id,label,icon])=>`<button type="button" data-trash-filter="${id}" aria-pressed="${trashCategory===id}" class="${trashCategory===id?'active':''}"><span aria-hidden="true">${icon}</span><b>${esc(label)}</b><small>${id==='all'?rows.length:rows.filter(x=>x.group===id).length}</small></button>`).join('')}</nav>
      <div data-trash-list class="matt-trash-sections"></div>
    </section>`;
    const list=$('[data-trash-list]',body);
    const refresh=async()=>renderTrash(body,trashCategory);
    const draw=()=>{
      const visible=rows.filter(x=>(trashCategory==='all'||x.group===trashCategory)&&[x.title,x.detail,x.deletedBy].join(' ').toLocaleLowerCase('pl').includes(query.toLocaleLowerCase('pl')));
      const selectedGroups=TRASH_GROUPS.filter(([id])=>visible.some(x=>x.group===id));
      list.innerHTML=visible.length?selectedGroups.map(([id,label,icon])=>`<section class="matt-trash-section"><header><h4><span aria-hidden="true">${icon}</span> ${esc(label)}</h4><small>${visible.filter(x=>x.group===id).length}</small></header><div class="matt-trash-list">${visible.filter(x=>x.group===id).map(x=>{
        const i=rows.indexOf(x),due=reviewAt(x)<=now;
        return `<article><div><strong>${esc(x.title)}</strong>${x.detail?`<span>${esc(x.detail)}</span>`:''}<small>Usunięto: ${esc(x.deletedAt?fmt(x.deletedAt):'—')}${x.deletedBy?' · '+esc(x.deletedBy):''}</small><span class="matt-trash-date ${due?'due':''}">${due?'Do przeglądu':'Przegląd: '+esc(fmt(reviewAt(x)))}</span></div><div class="matt-trash-actions">${x.protected?'<small>Chronione konto – tylko właściciel</small>':`<button type="button" data-trash-action="restore" data-trash-index="${i}">↶ PRZYWRÓĆ</button><button type="button" class="danger" data-trash-action="purge" data-trash-index="${i}">USUŃ NA STAŁE</button>`}</div></article>`;
      }).join('')}</div></section>`).join(''):`<div class="matt-center-empty">${errors.length?'Brak elementów w pobranych danych dla wybranego filtra.':'Brak elementów w wybranej kategorii.'}</div>`;
      $$('[data-trash-action]',list).forEach(btn=>btn.onclick=async()=>{
        const x=rows[Number(btn.dataset.trashIndex)];if(!x||x.protected)return;
        const restore=btn.dataset.trashAction==='restore';
        let confirmation='';
        if(!restore&&x.source==='account'){
          confirmation=prompt(`Trwale usunąć konto „${x.title}”? Wpisz dokładnie jego nick:`);
          if(!confirmation||confirmation!==x.confirmation)return;
        }else if(x.source!=='cms'||!restore){
          if(!confirm(restore?`Przywrócić „${x.title}”?`:`Trwale usunąć „${x.title}”? Tej operacji nie można cofnąć.`))return;
        }
        $$('button',body).forEach(b=>b.disabled=true);
        try{
          if(x.source==='cms'){
            if(restore){if(!await restoreTrashItem(x.id))return;}
            else await mutateCmsTrash(active=>active.filter(a=>String(a.id)!==String(x.id)));
          }else{
            await centralTrashRequest({action:(restore?'restore_':'purge_')+x.source,id:x.id,confirmation});
            if(x.source==='contact')refreshInboxBadge(true);
          }
          if(!(restore&&x.source==='cms'))toast(restore?'Element został przywrócony.':'Element został usunięty z kosza.');
          updateToolbarAlertBadge(true);
          if(body.isConnected)await refresh();
        }catch(e){toast(e.message||'Operacja nie powiodła się.','error');}
        finally{$$('button',body).forEach(b=>b.disabled=false);}
      });
    };
    $$('[data-trash-filter]',body).forEach(btn=>btn.onclick=()=>{
      trashCategory=btn.dataset.trashFilter;
      $$('[data-trash-filter]',body).forEach(b=>{b.classList.toggle('active',b===btn);b.setAttribute('aria-pressed',String(b===btn));});
      draw();
    });
    $('[data-trash-search]',body).oninput=e=>{query=e.target.value;draw();};
    $('[data-trash-refresh]',body).onclick=refresh;
    draw();
  }

  async function restoreTrashItem(id) {
    if(!has('cms.trash.restore'))throw new Error('Brak uprawnienia do przywracania treści.');
    const trash=await readCmsTrashStrict(); const item=(trash||[]).find(x=>String(x.id)===String(id)); if(!item)return;
    if(!confirm(`Przywrócić „${item.label||'element'}”?`))return;
    if(item.kind==='event') {
      const r=item.payload||{}; const payload={};
      ['id','title','description','start_date','end_date','publish_date','image_url','main_image_url','main_image_fit','image_fit','image_mode','media_revision'].forEach(k=>{if(r[k]!==undefined)payload[k]=r[k];});
      payload.end_date = eventEndForDb(payload.end_date, item.meta?.workflow?.ongoing === true);
      if(payload.id){
        const existing=await window.firebaseClient.from('events').select('id').eq('id',String(payload.id)).maybeSingle();
        if(existing.error)throw new Error(existing.error.message||'Nie udało się sprawdzić istniejącego eventu.');
        if(existing.data)throw new Error('Event o tym identyfikatorze już istnieje. Nie nadpisano aktualnego eventu.');
      }
      let result=await window.firebaseClient.from('events').insert(payload).select().single();
      if(result.error)throw result.error;
      const restoredId=result.data?.id||r.id;
      if(restoredId){
        const wf=item.meta?.workflow || {};
        await setEventWorkflow(restoredId,{
          ...wf,
          imageFit:wf.imageFit || r.image_fit || 'contain',
          mainImageUrl:wf.mainImageUrl || r.main_image_url || r.image_url || '',
          mainImageFit:wf.mainImageFit || r.main_image_fit || 'contain',
          imageMode:wf.imageMode || ((wf.mainImageUrl || r.main_image_url) && String(wf.mainImageUrl || r.main_image_url)!==String(r.image_url||'') ? 'separate' : 'shared')
        },{backup:false});
      }
    } else if(item.kind==='cms-array') {
      const arr=await freshKey(item.sourceKey,[]); const next=Array.isArray(arr)?arr:[]; if(next.some(x=>JSON.stringify(x)===JSON.stringify(item.payload)))throw new Error('Identyczny element już znajduje się na stronie. Nie utworzono duplikatu.'); const index=Math.max(0,Math.min(next.length,Number(item.meta?.index??next.length))); next.splice(index,0,item.payload); await window.MattCMS.save(item.sourceKey,next);
    } else if(item.kind==='cms-nested-array') {
      const arr=await freshKey(item.sourceKey,[]); const next=Array.isArray(arr)?arr:[]; const parent=next[Number(item.meta?.parentIndex)]; if(!parent) throw new Error('Nie znaleziono elementu nadrzędnego do przywrócenia.'); const childKey=String(item.meta?.childKey||'children'); parent[childKey]=Array.isArray(parent[childKey])?parent[childKey]:[]; const index=Math.max(0,Math.min(parent[childKey].length,Number(item.meta?.index??parent[childKey].length))); parent[childKey].splice(index,0,item.payload); await window.MattCMS.save(item.sourceKey,next);
    } else if(item.kind==='download') {
      const config=clone(window.MattDownloads?.getConfig?.()||{order:[],overrides:{},hidden:[],custom:[],visibility:{},notes:{}}); config.visibility=config.visibility||{};config.notes=config.notes||{};config.hidden=(config.hidden||[]).filter(x=>String(x)!==String(item.meta?.id));
      const data=clone(item.payload||{}); const did=String(item.meta?.id||data.id||uid());
      if(item.meta?.base){ const copy={...data};delete copy.id;delete copy.source;config.overrides[did]=copy; }
      else { data.id=did; config.custom=(config.custom||[]).filter(x=>String(x.id)!==did); config.custom.push(data); }
      if(!(config.order||[]).includes(did))config.order=[...(config.order||[]),did]; if(item.meta?.visibility)config.visibility[did]=item.meta.visibility;if(item.meta?.note)config.notes[did]=item.meta.note; await window.MattCMS.save('downloads_config',config);
    } else if(item.kind==='discord-category') {
      const cats=await freshKey('discord_channels',[]); const idx=Math.max(0,Math.min(cats.length,Number(item.meta?.index??cats.length))); cats.splice(idx,0,item.payload); await window.MattCMS.save('discord_channels',cats);
    } else if(item.kind==='discord-channel') {
      const cats=await freshKey('discord_channels',[]); let parent=cats.find(c=>String(c.id||c.title)===String(item.meta?.parentId)); if(!parent)parent=cats[Number(item.meta?.parentIndex)]; if(!parent)throw new Error('Nie znaleziono kategorii docelowej.'); parent.channels=Array.isArray(parent.channels)?parent.channels:[]; parent.channels.splice(Math.max(0,Math.min(parent.channels.length,Number(item.meta?.index??parent.channels.length))),0,item.payload); await window.MattCMS.save('discord_channels',cats);
    } else if(item.kind?.startsWith('discord-preview-')) {
      const data=await freshKey('discord_join_preview',{}); restoreDiscordPreviewItem(data,item); await window.MattCMS.save('discord_join_preview',data);
    } else if(item.kind==='discord-bubble') {
      const arr=await freshKey('discord_join_bubbles',[]); arr.splice(Math.max(0,Math.min(arr.length,Number(item.meta?.index??arr.length))),0,item.payload); await window.MattCMS.save('discord_join_bubbles',arr);
    } else throw new Error('Ten typ elementu nie ma jeszcze procedury przywracania.');
    await mutateCmsTrash(active=>active.filter(x=>String(x.id)!==String(id))); toast('Element został przywrócony.'); if(typeof window.render==='function')await window.render(); updateToolbarAlertBadge(true); return true;
  }

  function restoreDiscordPreviewItem(data,item){
    data.categories=Array.isArray(data.categories)?data.categories:[];data.messages=Array.isArray(data.messages)?data.messages:[];data.memberGroups=Array.isArray(data.memberGroups)?data.memberGroups:[];
    const idx=Number(item.meta?.index??9999);
    if(item.kind==='discord-preview-category')data.categories.splice(Math.min(data.categories.length,idx),0,item.payload);
    if(item.kind==='discord-preview-message')data.messages.splice(Math.min(data.messages.length,idx),0,item.payload);
    if(item.kind==='discord-preview-group')data.memberGroups.splice(Math.min(data.memberGroups.length,idx),0,item.payload);
    if(item.kind==='discord-preview-channel'){const p=data.categories[Number(item.meta?.parentIndex)];if(!p)throw new Error('Brak kategorii docelowej.');p.channels=Array.isArray(p.channels)?p.channels:[];p.channels.splice(Math.min(p.channels.length,idx),0,item.payload);}
    if(item.kind==='discord-preview-member'){const p=data.memberGroups[Number(item.meta?.parentIndex)];if(!p)throw new Error('Brak grupy docelowej.');p.members=Array.isArray(p.members)?p.members:[];p.members.splice(Math.min(p.members.length,idx),0,item.payload);}
  }

  async function renderAlerts(body) {
    let refreshError='';
    try{await buildAlerts();}catch(e){refreshError='Nie udało się odświeżyć alertów. Pokazujemy ostatnie dostępne dane.';}
    const draw=()=>{
      if(!body.isConnected || centerTab!=='alerts')return;
      const unread=unreadAlerts();
      const items=alertCache.filter(a=>alertFilter==='all'||(alertFilter==='read')===alertReadIds.has(a.id));
      body.innerHTML=`<div class="matt-center-note"><strong>CENTRUM POWIADOMIEŃ</strong><p>Oznaczenie alertu jako przeczytany ukrywa jego licznik, ale nie usuwa ostrzeżenia ani danych. Automatyczna aktualizacja co 5 minut.</p><p role="status">${alertsBuiltAt?'Ostatnie odświeżenie: '+esc(fmt(alertsBuiltAt)):'Brak potwierdzonego odświeżenia.'}</p><button type="button" class="matt-alert-mark-all" data-alert-refresh>ODŚWIEŻ ALERTY</button>${refreshError?'<p class="matt-alert-error" role="status">'+esc(refreshError)+'</p>':''}</div>
        <div class="matt-alert-tools"><div class="matt-trash-filters" aria-label="Filtr alertów">${[['unread','Nieprzeczytane ('+unread.length+')'],['all','Wszystkie ('+alertCache.length+')'],['read','Przeczytane ('+(alertCache.length-unread.length)+')']].map(([id,label])=>`<button type="button" class="${alertFilter===id?'active':''}" data-alert-filter="${id}">${esc(label)}</button>`).join('')}</div>
        <button type="button" class="matt-alert-mark-all" data-alert-all ${!unread.length||!alertReadReady?'disabled':''}>✓ Oznacz wszystkie jako przeczytane</button></div>
        ${!alertReadReady?'<p class="matt-alert-error" role="status">Nie udało się pobrać statusów z Firebase. Odśwież zakładkę po sprawdzeniu połączenia i reguł.</p>':''}
        <div class="matt-alert-list">${items.length?items.map((a,i)=>{const read=alertReadIds.has(a.id);return `<article class="${esc(a.level)}${read?' matt-alert-read':''}"><span>${esc(a.kind)}</span><div><strong>${esc(a.title)}</strong><p>${esc(a.detail)}</p><small class="matt-alert-state">${read?'✓ Przeczytany':'● Nowy'}</small></div><button type="button" data-alert-toggle="${i}" ${!alertReadReady?'disabled':''}>${read?'Oznacz jako nieprzeczytany':'✓ Oznacz jako przeczytany'}</button></article>`;}).join(''):'<div class="matt-center-empty"><strong>'+(alertCache.length?(alertFilter==='read'?'Brak przeczytanych alertów.':'Wszystkie alerty zostały przeczytane.'):(alertsBuiltAt?'Brak aktywnych ostrzeżeń.':'Nie potwierdzono aktualnej listy alertów.'))+'</strong></div>'}</div>`;
      const change=async(ids,read)=>{
        body.querySelectorAll('button').forEach(b=>b.disabled=true);
        try{await setAlertReads(ids,read);draw();}
        catch(e){toast(e.message||'Nie udało się zapisać statusu alertu.','error');draw();}
      };
      $$('[data-alert-filter]',body).forEach(btn=>btn.onclick=()=>{alertFilter=btn.dataset.alertFilter;draw();});
      $('[data-alert-refresh]',body).onclick=async()=>{
        const btn=$('[data-alert-refresh]',body);btn.disabled=true;btn.textContent='ODŚWIEŻANIE…';
        try{await buildAlerts(true);refreshError='';}
        catch(e){refreshError='Nie udało się odświeżyć alertów. Pokazujemy ostatnie dostępne dane.';}
        draw();paintToolbarNotificationCount();
      };
      $('[data-alert-all]',body).onclick=()=>change(unread.map(a=>a.id),true);
      $$('[data-alert-toggle]',body).forEach(btn=>btn.onclick=()=>{const a=items[Number(btn.dataset.alertToggle)];if(a)change([a.id],!alertReadIds.has(a.id));});
    };
    draw();
    paintToolbarNotificationCount();
  }

  // The SPA uses <base href="/">. Relative URLs must be resolved just as the browser resolves them.
  function diagnosticUrl(value) {
    if(typeof value!=='string'||!value.trim()||value.trim().startsWith('#'))return '';
    try{
      const u=new URL(value.trim(),document.baseURI||location.origin+'/');
      return ['http:','https:'].includes(u.protocol)&&!u.username&&!u.password?u.href:'';
    }catch(_){return '';}
  }
  function isDiagnosticImage(url) {
    try{return /\.(?:png|jpe?g|webp|gif|svg|avif|ico|bmp|apng)$/i.test(new URL(url).pathname);}
    catch(_){return false;}
  }
  async function collectLinks() {
    const entries=new Map(),warnings=[];
    const add=(value,meta={})=>{
      const url=diagnosticUrl(value);if(!url)return;
      const prev=entries.get(url)||{};
      entries.set(url,{image:!!(prev.image||meta.image||isDiagnosticImage(url)),referrerPolicy:meta.referrerPolicy||prev.referrerPolicy||''});
    };
    $$('a[href],img[src]').forEach(el=>{
      // Never re-test links in the diagnostics panel, or the inactive legacy admin link.
      if(el.closest?.('#mattCenterModal'))return;
      if(el.id==='adminLink'&&(el.hidden||el.style?.display==='none'))return;
      const image=el.tagName==='IMG';
      add(el.getAttribute(image?'src':'href'),{image,referrerPolicy:image?el.referrerPolicy:''});
    });
    try{
      const {data,error}=await window.firebaseClient.from('cms_data').select('key,data');
      if(error)throw error;
      const walk=v=>{
        if(typeof v==='string'&&/^(?:https?:\/\/|\/?(?:assets|downloads)\/)/i.test(v.trim()))add(v);
        else if(Array.isArray(v))v.forEach(walk);
        else if(v&&typeof v==='object')Object.values(v).forEach(walk);
      };
      // Removed content and administrative metadata are not public links to diagnose.
      const excluded=new Set(['cms_trash','cms_edit_locks','account_security','account_extra_permissions','cms_alert_reads']);
      (data||[]).filter(row=>!excluded.has(String(row.key||''))).forEach(row=>walk(row.data));
    }catch(_){warnings.push('Nie udało się odczytać danych CMS. Test obejmuje pozostałe dostępne adresy.');}
    try{const events=await fetchEvents();events.forEach(e=>[e.image_url,e.main_image_url].filter(Boolean).forEach(url=>add(url,{image:true})));}
    catch(_){warnings.push('Nie udało się odczytać grafik eventów.');}
    // Check first-party links first so a large external image gallery cannot exhaust the limit.
    const all=[...entries.keys()].sort((a,b)=>{
      const priority=u=>new URL(u).origin===location.origin?0:entries.get(u).image?2:1;
      return priority(a)-priority(b);
    });
    return {urls:all.slice(0,120),found:all.length,warnings,entries};
  }
  function probeDiagnosticImage(url,meta,signal) {
    return new Promise(resolve=>{
      if(signal.aborted){resolve(false);return;}
      const image=new Image();
      if(meta.referrerPolicy)image.referrerPolicy=meta.referrerPolicy;
      // Do not set crossOrigin: an ordinary image can load without CORS headers.
      let settled=false;
      const finish=(ok,cancel=false)=>{
        if(settled)return;settled=true;
        image.onload=image.onerror=null;
        signal.removeEventListener('abort',abort);
        if(cancel)image.removeAttribute('src');
        resolve(ok);
      };
      const abort=()=>finish(false,true);
      signal.addEventListener('abort',abort,{once:true});
      image.onload=()=>finish(image.naturalWidth>0);
      image.onerror=()=>finish(false);
      image.src=url;
    });
  }
  async function testUrl(url,meta={}) {
    const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),7000);
    const started=performance.now();
    const local=new URL(url,document.baseURI||location.origin+'/').origin===location.origin;
    const image=meta.image||isDiagnosticImage(url);
    const result=(ok,status,verified,reason)=>({url,ok,status,verified,reason,local,ms:Math.round(performance.now()-started)});
    const uncertain=reason=>result(null,controller.signal.aborted?'TIMEOUT':'NIEWERYF.',false,controller.signal.aborted?'timeout':reason);
    try{
      // Remote images work in <img> even if a fetch request is blocked by CORS or ORB.
      if(!local&&image&&await probeDiagnosticImage(url,meta,controller.signal))return result(true,'IMG',true,'image');
      if(controller.signal.aborted)return uncertain('timeout');
      // A readable HTTP response provides actual status codes, including CORS-enabled external URLs.
      try{
        const response=await fetch(url,{method:'GET',mode:local?'same-origin':'cors',credentials:'same-origin',cache:'no-store',signal:controller.signal});
        if(response.type==='opaque'||response.status===0)return uncertain('opaque');
        if(!response.ok)return result(false,response.status,true,'http');
        if(image){
          if(local&&await probeDiagnosticImage(url,meta,controller.signal))return result(true,response.status,true,'http-image');
          return uncertain('image-failed');
        }
        return result(true,response.status,true,'http');
      }catch(_){
        if(controller.signal.aborted)return uncertain('timeout');
        if(local)return uncertain('local-network');
        if(image)return uncertain('image-failed');
        // A no-cors response never proves the HTTP status. It is not a failed link either.
        try{
          await fetch(url,{method:'GET',mode:'no-cors',credentials:'same-origin',cache:'no-store',signal:controller.signal});
          return uncertain('opaque');
        }catch(_){return uncertain('external-blocked');}
      }
    }catch(_){return uncertain(image?'image-failed':'external-blocked');}
    finally{clearTimeout(timer);}
  }

  async function renderGmail(body) {
    if (!viewerIsAdmin()) { body.textContent='Brak dostępu.'; return; }
    body.innerHTML=`<style>
      .matt-gmail-ui{color:#f4f4f5;font-size:15px;line-height:1.6;display:grid;gap:20px;max-width:1100px;margin:0 auto;padding:8px 0 24px}
      .matt-gmail-ui *{box-sizing:border-box}.matt-gmail-ui h2,.matt-gmail-ui h3,.matt-gmail-ui p{margin:0}.matt-gmail-ui h2{font-size:26px;line-height:1.2;color:#fff}.matt-gmail-ui h3{font-size:18px;color:#fff}.matt-gmail-ui p{color:#c4c6ce;font-size:15px;line-height:1.65}.matt-gmail-ui .mg-panel{border:1px solid #363840;background:#191a20;border-radius:14px;padding:24px;display:grid;gap:12px}.matt-gmail-ui .mg-hero{border-top:3px solid #ff303b;background:linear-gradient(125deg,#27191d,#191a20 65%)}.matt-gmail-ui .mg-kicker{color:#ff6269;font-size:12px;font-weight:800;letter-spacing:1.6px}.matt-gmail-ui .mg-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,290px),1fr));gap:16px}.matt-gmail-ui .mg-grid button{margin-top:auto;min-height:48px;width:100%;font-size:14px;font-weight:800;border-radius:9px;padding:12px;white-space:normal}.matt-gmail-ui .mg-secondary{background:#24252c;color:#fff;border:1px solid #555761;cursor:pointer}.matt-gmail-ui button:disabled{opacity:.55;cursor:wait}.matt-gmail-ui .mg-status{border-left:4px solid #9297a3;padding:14px 16px;background:#111217;border-radius:8px;font-size:15px;color:#e5e7eb;overflow-wrap:anywhere}.matt-gmail-ui .mg-status[data-state=success]{border-color:#39c983;color:#a6f4c9}.matt-gmail-ui .mg-status[data-state=error]{border-color:#ff525d;color:#ffb5ba}.matt-gmail-ui .mg-status[data-state=busy]{border-color:#f4bc55}.matt-gmail-ui code{color:#f4d18a;overflow-wrap:anywhere;font-size:13px}.matt-gmail-ui button:focus-visible{outline:2px solid white;outline-offset:3px}@media(max-width:600px){.matt-gmail-ui .mg-panel{padding:16px}.matt-gmail-ui h2{font-size:22px}}
    </style><section class="matt-gmail-ui"><header class="mg-panel mg-hero"><span class="mg-kicker">USTAWIENIA / POCZTA</span><h2>Integracja Gmail API</h2><p>Zarządzaj połączeniem skrzynki administratora i wysyłaniem wiadomości z MATT'S WORLD.</p></header><section class="mg-panel"><h3>Status połączenia</h3><div class="mg-status" data-gmail-status role="status" aria-live="polite">Nie sprawdzono w tej sesji.</div><p>Wyślij wiadomość testową, aby sprawdzić, czy Gmail API przyjmuje wiadomości do wysłania.</p></section><div class="mg-grid"><section class="mg-panel"><span class="mg-kicker">01 / DIAGNOSTYKA</span><h3>Sprawdź wysyłanie poczty</h3><p>Test wysyła wiadomość na skrzynkę administratora. Można go wykonać maksymalnie raz na 5 minut.</p><button type="button" class="matt-primary" data-gmail-test>WYŚLIJ WIADOMOŚĆ TESTOWĄ</button></section><section class="mg-panel"><span class="mg-kicker">02 / AUTORYZACJA</span><h3>Połącz konto Google</h3><p>Użyj tej opcji, gdy poczta przestanie działać lub konieczna będzie ponowna autoryzacja.</p><button type="button" class="mg-secondary" data-gmail-connect>POŁĄCZ GMAIL API</button></section></div><aside class="mg-panel"><h3>Ważne informacje</h3><p>Jeżeli poczta działa, nie musisz ponawiać autoryzacji. Ponowne połączenie wymaga zapisania nowego <code>GOOGLE_REFRESH_TOKEN</code> jako sekretu w Cloudflare.</p></aside></section>`;
    const connect=$('[data-gmail-connect]',body), test=$('[data-gmail-test]',body), status=$('[data-gmail-status]',body);
    const owner=window.currentUserIsOwner===true;
    if(!owner){connect.disabled=true;connect.textContent='Autoryzacja: tylko właściciel';}
    async function run(action) {
      if (!viewerIsAdmin()||(action==='connect'&&!owner)) {status.textContent='Brak dostępu.';return;}
      connect.disabled=test.disabled=true;
      status.dataset.state='busy';
      status.textContent=action==='connect'?'Rozpoczynanie autoryzacji…':'Wysyłanie wiadomości testowej…';
      try {
        const session=(await window.firebaseClient.auth.getSession())?.data?.session;
        if(!session?.access_token)throw new Error('Zaloguj się ponownie.');
        const response=await fetch('https://matt-world-auth.mateuszchrusciel95.workers.dev'+(action==='connect'?'/oauth/google/start':'/gmail/test'),{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+session.access_token},body:'{}'});
        const data=await response.json();
        if(!response.ok||!data.ok)throw new Error(data.error||'Operacja nie powiodła się.');
        if(action==='connect') {
          const url=new URL(data.authorizationUrl);
          if(url.protocol!=='https:'||url.hostname!=='accounts.google.com')throw new Error('Nieprawidłowy adres autoryzacji.');
          window.location.assign(url.href);
        } else {status.dataset.state='success';status.textContent='Test udany: Gmail API przyjął wiadomość do wysłania'+(data.to?' na '+data.to:'')+'.';}
      } catch(error) {status.dataset.state='error';status.textContent='Gmail API: '+(error.message||'Nieznany błąd');}
      finally {connect.disabled=!owner;test.disabled=false;}
    }
    connect.onclick=()=>run('connect'); test.onclick=()=>run('test');
  }

  const LINK_TEST_PAGE_SIZE=15;
  let linkTestState={phase:'idle',total:0,found:0,completedAt:null,warnings:[],error:''};
  let linkTestView={filter:'all',scope:'all',search:'',page:1};
  let refreshMountedLinkPanel=null;

  function linkResultKind(result) {
    return result.ok===false&&result.verified===true?'bad':result.ok===true&&result.verified===true?'good':'external';
  }
  function linkResultLabel(result) {
    const kind=linkResultKind(result);
    if(kind==='good')return {title:'Działa',detail:result.status==='IMG'?'Grafika wczytana':result.reason==='http-image'?'HTTP '+result.status+' · grafika wczytana':'HTTP '+result.status,icon:'✓'};
    if(kind==='external'){
      const reasons={timeout:'Limit 7 sekund · brak potwierdzenia','image-failed':'Grafiki nie udało się wczytać','external-blocked':'Sieć lub blokada przeglądarki','local-network':'Nie udało się połączyć z serwerem',opaque:'Kod HTTP niedostępny'};
      return {title:result.reason==='image-failed'?'Sprawdź grafikę':result.reason==='timeout'?'Przekroczony czas':'Niezweryfikowany',detail:reasons[result.reason]||'Brak potwierdzonego statusu HTTP',icon:'↗'};
    }
    if([404,410].includes(Number(result.status)))return {title:'Nie znaleziono',detail:'HTTP '+result.status,icon:'!'};
    if(Number(result.status)===403)return {title:'Brak dostępu',detail:'HTTP 403',icon:'!'};
    if(Number(result.status)>=500)return {title:'Błąd serwera',detail:'HTTP '+result.status,icon:'!'};
    return {title:'Problem',detail:'HTTP '+result.status,icon:'!'};
  }
  function linkIsLocal(r) {
    if(typeof r.local==='boolean')return r.local;
    try{return new URL(r.url,location.href).origin===location.origin;}catch(_){return false;}
  }
  function linkResultCounts(rows=linkResults.filter(Boolean)) {
    const counts={all:rows.length,good:0,external:0,bad:0};
    rows.forEach(r=>counts[linkResultKind(r)]++);
    return counts;
  }
  function linkFilteredRows() {
    const needle=linkTestView.search.trim().toLocaleLowerCase('pl');
    const order={bad:0,good:1,external:2};
    return linkResults.filter(Boolean).filter(r=>{
      const kind=linkResultKind(r),label=linkResultLabel(r);
      return (linkTestView.filter==='all'||linkTestView.filter===kind)&&
        (linkTestView.scope==='all'||(linkTestView.scope==='local')===linkIsLocal(r))&&
        (!needle||[r.url,r.status,label.title,label.detail,linkIsLocal(r)?'wewnętrzny':'zewnętrzny'].join(' ').toLocaleLowerCase('pl').includes(needle));
    }).sort((a,b)=>order[linkResultKind(a)]-order[linkResultKind(b)]);
  }
  function safeLinkHref(raw) {
    try{const u=new URL(raw,location.href);return ['http:','https:'].includes(u.protocol)&&!u.username&&!u.password?u.href:'';}catch(_){return '';}
  }

  function renderLinkResultsHtml(rows) {
    if(!rows.length)return '<div class="mlt-empty"><strong>'+(
      linkTestState.phase==='idle'?'Uruchom test, aby zobaczyć wyniki.':
      ['collecting','running'].includes(linkTestState.phase)?'Oczekiwanie na pasujące wyniki…':
      !linkResults.filter(Boolean).length?'Brak sprawdzonych adresów.':'Nie znaleziono adresów pasujących do filtrów.'
    )+'</strong></div>';
    return '<table class="mlt-table"><thead><tr><th scope="col">Wynik</th><th scope="col">Adres URL</th><th scope="col">Czas</th><th scope="col">Akcje</th></tr></thead><tbody>'+rows.map(r=>{
      const kind=linkResultKind(r),label=linkResultLabel(r),href=safeLinkHref(r.url);
      const idx=linkResults.indexOf(r);
      return `<tr class="mlt-row-${kind}"><td class="mlt-status-cell"><div class="mlt-result-badge ${kind}"><span aria-hidden="true">${label.icon}</span>${esc(label.title)}</div><small>${esc(label.detail)}</small></td>
        <td class="mlt-url-cell"><div class="mlt-url">${esc(r.url)}</div><span class="mlt-scope">${linkIsLocal(r)?'Wewnętrzny':'Zewnętrzny'}</span></td>
        <td class="mlt-time"><span>${Number.isFinite(r.ms)?Math.max(0,Math.round(r.ms))+' ms':'—'}</span></td>
        <td class="mlt-actions-cell"><button type="button" class="mlt-copy" data-link-copy="${idx}" aria-label="Kopiuj adres" title="Kopiuj adres">Kopiuj</button>
        ${href?`<a href="${esc(href)}" target="_blank" rel="noopener noreferrer" aria-label="Otwórz adres w nowej karcie" title="Otwórz adres w nowej karcie">↗</a>`:''}</td></tr>`;
    }).join('')+'</tbody></table>';
  }

  function notifyLinkPanel() { if(refreshMountedLinkPanel)refreshMountedLinkPanel(); }

  async function runLinkDiagnostics() {
    if(['collecting','running'].includes(linkTestState.phase))return;
    linkTestView={filter:'all',scope:'all',search:'',page:1};
    linkResults=[];
    linkTestState={phase:'collecting',total:0,found:0,completedAt:null,warnings:[],error:''};
    notifyLinkPanel();
    try{
      const {urls,found,warnings,entries}=await collectLinks();
      Object.assign(linkTestState,{phase:'running',total:urls.length,found,warnings});
      notifyLinkPanel();
      let index=0;
      const worker=async()=>{
        while(index<urls.length){
          const i=index++;
          linkResults[i]=await testUrl(urls[i],entries?.get(urls[i]));
          notifyLinkPanel();
        }
      };
      await Promise.all(Array.from({length:Math.min(6,urls.length||1)},worker));
      linkTestState.phase='done';
      linkTestState.completedAt=Date.now();
    }catch(error){
      linkTestState.phase='error';
      linkTestState.error=error?.message||'Nie udało się ukończyć testu.';
    }finally{
      notifyLinkPanel();
    }
    // A failed alert refresh must not leave the test disabled.
    try{await buildAlerts(true);updateToolbarAlertBadge();}catch(_){}
  }

  async function renderLinks(body) {
    body.innerHTML=`<style>
      .matt-link-diagnostics{box-sizing:border-box;display:grid;gap:14px;color:#f4f4f6;min-width:0;font:inherit}
      .matt-link-diagnostics *{box-sizing:border-box}
      .matt-link-diagnostics button,.matt-link-diagnostics select,.matt-link-diagnostics input{font-family:inherit}
      .matt-link-diagnostics h2,.matt-link-diagnostics p{margin:0}
      .matt-link-diagnostics .mlt-head{display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;padding:16px 18px;background:linear-gradient(115deg,#251b20,#191a1f 65%);border:1px solid #39333a;border-radius:12px}
      .matt-link-diagnostics .mlt-head h2{color:#f7f5f6;font-size:23px;line-height:1.2;font-weight:800;margin-bottom:5px}
      .matt-link-diagnostics .mlt-head p{color:#b0adb5;font-size:13px;line-height:1.55;max-width:760px}
      .matt-link-diagnostics .mlt-run{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:40px;padding:10px 15px;border-radius:8px;border:1px solid #ff525d;background:linear-gradient(135deg,#f1434d,#d82331);color:white;font-size:13px;font-weight:800;white-space:normal;cursor:pointer}
      .matt-link-diagnostics .mlt-run:disabled{opacity:.55;cursor:wait}
      .matt-link-diagnostics .mlt-progress{display:grid;gap:8px;padding:12px 15px;border:1px solid #34353d;background:#18191e;border-radius:10px}
      .matt-link-diagnostics .mlt-progress-label{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;color:#d9d9df;font-size:13px}
      .matt-link-diagnostics .mlt-progress-label strong{font-size:13px;color:#fff}
      .matt-link-diagnostics .mlt-track{height:6px;border-radius:8px;background:#32333a;overflow:hidden}
      .matt-link-diagnostics .mlt-bar{display:block;height:100%;width:0%;border-radius:8px;background:#fb4854;transition:width .18s ease}
      .matt-link-diagnostics .mlt-bar[data-complete=true]{background:#40c985}
      .matt-link-diagnostics .mlt-status-note{font-size:12px;color:#aeabb5;line-height:1.5}
      .matt-link-diagnostics .mlt-warning{font-size:12px;color:#ffd99a;padding:10px 13px;border:1px solid #65502f;border-radius:8px;background:#2c241b;overflow-wrap:anywhere}
      .matt-link-diagnostics .mlt-stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}
      .matt-link-diagnostics .mlt-stat{display:flex;align-items:center;gap:12px;min-width:0;text-align:left;padding:13px 15px;border:1px solid #363640;border-radius:11px;background:#191a20;cursor:pointer;color:#f3f4f6;transition:background .15s,border .15s}
      .matt-link-diagnostics .mlt-stat:hover{background:#24252c}
      .matt-link-diagnostics .mlt-stat[aria-pressed=true]{border-color:#e34d59;background:#2a1e24;box-shadow:inset 0 0 0 1px #e34d5933}
      .matt-link-diagnostics .mlt-stat-icon{display:grid;place-items:center;flex:0 0 35px;width:35px;height:35px;background:#30313a;border-radius:9px;color:#c5c6d0;font-size:19px;font-weight:700}
      .matt-link-diagnostics .mlt-stat[data-link-filter=good] .mlt-stat-icon{background:#18392c;color:#68e4a6}
      .matt-link-diagnostics .mlt-stat[data-link-filter=bad] .mlt-stat-icon{background:#47232b;color:#ff8b95}
      .matt-link-diagnostics .mlt-stat[data-link-filter=external] .mlt-stat-icon{background:#233441;color:#9acbff}
      .matt-link-diagnostics .mlt-stat-label{color:#c6c3cc;display:block;font-size:12px;line-height:1.35;overflow-wrap:anywhere}
      .matt-link-diagnostics .mlt-stat strong{font-size:27px;font-weight:800;color:#fff;line-height:1.05;display:block;margin:3px 0 0;font-variant-numeric:tabular-nums}
      .matt-link-diagnostics .mlt-result-panel{border:1px solid #34353d;border-radius:12px;background:#15161a;overflow:hidden;min-width:0}
      .matt-link-diagnostics .mlt-toolbar{display:flex;align-items:center;gap:9px;flex-wrap:wrap;padding:12px 14px;border-bottom:1px solid #34353d}
      .matt-link-diagnostics .mlt-toolbar label{font-size:12px;color:#c8c5ce}
      .matt-link-diagnostics .mlt-search{flex:1;min-width:min(100%,210px);display:flex;align-items:center;gap:8px}
      .matt-link-diagnostics .mlt-search input,.matt-link-diagnostics .mlt-toolbar select{border:1px solid #3c3d47;border-radius:7px;background:#1e1f25;color:#f3f4f6;padding:10px 11px;font-size:13px;min-height:38px;min-width:0;max-width:100%}
      .matt-link-diagnostics .mlt-search input{flex:1;width:100%}
      .matt-link-diagnostics .mlt-search input::placeholder{color:#aaa7b0}
      .matt-link-diagnostics .mlt-scope-filter{display:flex;gap:8px;align-items:center}
      .matt-link-diagnostics .mlt-table{width:100%;border-collapse:collapse;table-layout:fixed;margin:0;font-size:13px;color:#f4f4f6;background:transparent}
      .matt-link-diagnostics .mlt-table th{text-align:left;font-size:11px;letter-spacing:.5px;text-transform:uppercase;font-weight:700;color:#aba9b4;background:#202128;padding:10px 13px;border:0;border-bottom:1px solid #34353d}
      .matt-link-diagnostics .mlt-table th:first-child{width:190px}
      .matt-link-diagnostics .mlt-table th:nth-child(3){width:95px}
      .matt-link-diagnostics .mlt-table th:last-child{width:116px}
      .matt-link-diagnostics .mlt-table td{padding:10px 13px;border:0;border-bottom:1px solid #2e3037;text-align:left;vertical-align:middle;line-height:1.42;background:transparent;overflow-wrap:anywhere}
      .matt-link-diagnostics .mlt-table tr:last-child td{border-bottom:0}
      .matt-link-diagnostics .mlt-table tbody tr:hover{background:#22232a}
      .matt-link-diagnostics .mlt-table .mlt-row-bad{background:#291d23}
      .matt-link-diagnostics .mlt-table .mlt-row-bad td:first-child{box-shadow:inset 3px 0 #f35b66}
      .matt-link-diagnostics .mlt-table .mlt-row-bad:hover{background:#342127}
      .matt-link-diagnostics .mlt-result-badge{display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:700;padding:4px 7px;border-radius:6px;color:#a6e8c4;background:#203d30;max-width:100%;white-space:normal}
      .matt-link-diagnostics .mlt-result-badge.bad{color:#ffb1b8;background:#47262e}
      .matt-link-diagnostics .mlt-result-badge.external{color:#a7d0fb;background:#263a49}
      .matt-link-diagnostics .mlt-status-cell small{display:block;color:#a8a6b0;font-size:11px;line-height:1.35;margin-top:4px}
      .matt-link-diagnostics .mlt-url{font-size:13px;font-weight:600;line-height:1.45;color:#efeff2;overflow-wrap:anywhere;word-break:normal;text-align:left}
      .matt-link-diagnostics .mlt-scope{font-size:11px;color:#a8a6b0;display:block;margin-top:3px}
      .matt-link-diagnostics .mlt-time{font-variant-numeric:tabular-nums;color:#d4d2da;font-size:12px;white-space:nowrap}
      .matt-link-diagnostics .mlt-actions-cell{white-space:nowrap}
      .matt-link-diagnostics .mlt-actions-cell button,.matt-link-diagnostics .mlt-actions-cell a,.matt-link-diagnostics .mlt-pager button{display:inline-flex;align-items:center;justify-content:center;min-height:29px;padding:5px 8px;line-height:1.2;text-transform:none;font-weight:650;font-size:11px;border:1px solid #41424c;border-radius:6px;background:#22242b;color:#dfdfe5;text-decoration:none;cursor:pointer}
      .matt-link-diagnostics .mlt-actions-cell a{margin-left:4px;font-size:16px;min-width:28px}
      .matt-link-diagnostics .mlt-actions-cell button:hover,.matt-link-diagnostics .mlt-actions-cell a:hover,.matt-link-diagnostics .mlt-pager button:hover{border-color:#f15a65;color:white;background:#2c232a}
      .matt-link-diagnostics .mlt-pager{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;padding:11px 14px;gap:8px;border-top:1px solid #34353d;color:#bbb9c3;font-size:12px}
      .matt-link-diagnostics .mlt-pager .mlt-page-controls{display:flex;align-items:center;gap:8px}
      .matt-link-diagnostics .mlt-pager button:disabled{opacity:.35;cursor:default}
      .matt-link-diagnostics .mlt-empty{padding:36px 16px;text-align:center;color:#a7a5af;font-size:13px}
      .matt-link-diagnostics .mlt-about{font-size:12px;color:#a8a6b0;line-height:1.55}
      .matt-link-diagnostics [hidden]{display:none!important}
      .matt-link-diagnostics button:focus-visible,.matt-link-diagnostics input:focus-visible,.matt-link-diagnostics select:focus-visible,.matt-link-diagnostics a:focus-visible{outline:2px solid #f88188;outline-offset:2px}
      @media(max-width:850px){.matt-link-diagnostics .mlt-stat{padding:11px;gap:8px}.matt-link-diagnostics .mlt-stat-icon{width:30px;height:30px;flex-basis:30px;font-size:16px}.matt-link-diagnostics .mlt-stat strong{font-size:24px}.matt-link-diagnostics .mlt-table th:first-child{width:160px}.matt-link-diagnostics .mlt-table th:nth-child(3){width:75px}.matt-link-diagnostics .mlt-table th:last-child{width:100px}.matt-link-diagnostics .mlt-table td,.matt-link-diagnostics .mlt-table th{padding:9px}}
      @media(max-width:620px){.matt-link-diagnostics .mlt-stats{grid-template-columns:repeat(2,minmax(0,1fr))}.matt-link-diagnostics .mlt-head{padding:14px}.matt-link-diagnostics .mlt-run{width:100%}.matt-link-diagnostics .mlt-table,.matt-link-diagnostics .mlt-table tbody{display:block;width:100%}.matt-link-diagnostics .mlt-table thead{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}.matt-link-diagnostics .mlt-table tbody tr{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;padding:10px 12px;border-bottom:1px solid #30313a}.matt-link-diagnostics .mlt-table tbody tr:last-child{border-bottom:0}.matt-link-diagnostics .mlt-table td{display:block;padding:0;border:0}.matt-link-diagnostics .mlt-table .mlt-row-bad{box-shadow:inset 3px 0 #f35b66}.matt-link-diagnostics .mlt-table .mlt-row-bad td:first-child{box-shadow:none}.matt-link-diagnostics .mlt-url-cell{grid-column:1/-1;grid-row:2}.matt-link-diagnostics .mlt-time{grid-column:2;grid-row:1;align-self:start;padding:4px 0}.matt-link-diagnostics .mlt-actions-cell{grid-column:1/-1;grid-row:3}.matt-link-diagnostics .mlt-scope-filter{width:100%}.matt-link-diagnostics .mlt-scope-filter select{flex:1}.matt-link-diagnostics .mlt-pager{justify-content:center}.matt-link-diagnostics .mlt-about{font-size:11.5px}}
    </style>
    <section class="matt-link-diagnostics" aria-label="Test linków">
      <header class="mlt-head"><div><h2>TEST LINKÓW</h2><p>Sprawdź dostępność adresów i grafik wykrytych na aktualnej stronie, w CMS i eventach.</p></div><button type="button" class="mlt-run" data-run-link-test>⟳ URUCHOM TEST</button></header>
      <div class="mlt-progress">
        <div class="mlt-progress-label"><strong data-link-status role="status" aria-live="polite">Test nie był jeszcze uruchamiany.</strong><span data-link-total></span></div>
        <div class="mlt-track" role="progressbar" aria-label="Postęp testowania" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><span class="mlt-bar" data-link-progress></span></div>
        <div class="mlt-status-note" data-link-last>Wyniki są dostępne w tej sesji.</div>
      </div>
      <div class="mlt-warning" data-link-warning role="status" hidden></div>
      <div class="mlt-stats" aria-label="Filtr wyników testu">
        ${[
          ['all','≡','Sprawdzone'],
          ['bad','!','Problemy'],
          ['good','✓','Potwierdzone OK'],
          ['external','↗','Niezweryfikowane']
        ].map(([filter,icon,label])=>`<button type="button" class="mlt-stat" data-link-filter="${filter}" aria-pressed="${filter===linkTestView.filter}"><span class="mlt-stat-icon" aria-hidden="true">${icon}</span><span><span class="mlt-stat-label">${label}</span><strong data-link-count="${filter}">0</strong></span></button>`).join('')}
      </div>
      <div class="mlt-result-panel">
        <div class="mlt-toolbar"><label class="mlt-search"><span>⌕</span><input type="search" data-link-search placeholder="Szukaj adresu, domeny lub kodu HTTP…" aria-label="Szukaj wyników testu linków" value="${esc(linkTestView.search)}"></label><label class="mlt-scope-filter">Typ adresu <select data-link-scope aria-label="Typ adresu"><option value="all">Wszystkie</option><option value="local">Wewnętrzne</option><option value="external">Zewnętrzne</option></select></label></div>
        <div data-link-results></div>
        <div class="mlt-pager"><span data-link-range>0 wyników</span><div class="mlt-page-controls"><button type="button" data-link-prev>← Poprzednia</button><span data-link-page>1 / 1</span><button type="button" data-link-next>Następna →</button></div></div>
      </div>
      <p class="mlt-about">Potwierdzone błędy HTTP wyświetlamy na początku i tylko one trafiają do alertów. Grafika wczytana w przeglądarce jest wynikiem poprawnym również bez dostępu do kodu HTTP. Blokady, przekroczenia czasu i nieudane wczytanie bez kodu HTTP wymagają ręcznego sprawdzenia. Test obejmuje maksymalnie 120 adresów, najpierw wewnętrzne.</p>
    </section>`;
    const root=$('.matt-link-diagnostics',body);
    const search=$('[data-link-search]',root),scope=$('[data-link-scope]',root);
    const run=$('[data-run-link-test]',root),prev=$('[data-link-prev]',root),next=$('[data-link-next]',root);
    const draw=()=>{
      if(!root.isConnected)return;
      const counts=linkResultCounts();
      const busy=['collecting','running'].includes(linkTestState.phase);
      const {phase,total,found,completedAt,warnings,error}=linkTestState;
      run.disabled=busy;
      run.textContent=busy?'⟳ TESTOWANIE…':phase==='idle'?'⟳ URUCHOM TEST':'⟳ URUCHOM TEST PONOWNIE';
      $('[data-link-status]',root).textContent=phase==='collecting'?'Wyszukiwanie adresów…':phase==='running'?'Test w toku':phase==='done'?(counts.bad?'Test ukończony · wykryto problemy':'Test ukończony · brak wykrytych problemów'):phase==='error'?'Test przerwany':'Test nie był jeszcze uruchamiany.';
      $('[data-link-total]',root).textContent=phase==='idle'?'':counts.all+' / '+total+' sprawdzonych';
      const progress=phase==='done'?100:total?Math.round(counts.all/total*100):0;
      const bar=$('[data-link-progress]',root);bar.style.width=progress+'%';bar.dataset.complete=String(phase==='done'&&counts.bad===0);bar.parentElement.setAttribute('aria-valuenow',String(progress));
      $('[data-link-last]',root).textContent=completedAt?'Ostatni test: '+fmt(completedAt):busy?'Sprawdzanie adresów równolegle.':'Wyniki są dostępne w tej sesji.';
      const notes=[...warnings];
      if(found>total)notes.push('Wykryto '+found+' adresów. Ten test obejmuje pierwsze '+total+'.');
      if(error)notes.unshift(error);
      const warning=$('[data-link-warning]',root);warning.hidden=!notes.length;warning.textContent=notes.join(' ');
      $$('[data-link-count]',root).forEach(el=>el.textContent=String(counts[el.dataset.linkCount]));
      $$('[data-link-filter]',root).forEach(el=>el.setAttribute('aria-pressed',String(el.dataset.linkFilter===linkTestView.filter)));
      if(search.value!==linkTestView.search)search.value=linkTestView.search;
      scope.value=linkTestView.scope;
      const rows=linkFilteredRows(),pages=Math.max(1,Math.ceil(rows.length/LINK_TEST_PAGE_SIZE));
      linkTestView.page=Math.min(pages,Math.max(1,linkTestView.page));
      const start=(linkTestView.page-1)*LINK_TEST_PAGE_SIZE;
      $('[data-link-results]',root).innerHTML=renderLinkResultsHtml(rows.slice(start,start+LINK_TEST_PAGE_SIZE));
      $('[data-link-range]',root).textContent=rows.length?(start+1)+'–'+Math.min(start+LINK_TEST_PAGE_SIZE,rows.length)+' z '+rows.length+' wyników':'0 wyników';
      $('[data-link-page]',root).textContent=linkTestView.page+' / '+pages;
      prev.disabled=linkTestView.page<=1;next.disabled=linkTestView.page>=pages;
    };
    refreshMountedLinkPanel=draw;
    run.onclick=()=>runLinkDiagnostics();
    $$('[data-link-filter]',root).forEach(btn=>btn.onclick=()=>{linkTestView.filter=btn.dataset.linkFilter;linkTestView.page=1;draw();});
    search.oninput=()=>{linkTestView.search=search.value;linkTestView.page=1;draw();};
    scope.onchange=()=>{linkTestView.scope=scope.value;linkTestView.page=1;draw();};
    prev.onclick=()=>{if(linkTestView.page>1){linkTestView.page--;draw();}};
    next.onclick=()=>{linkTestView.page++;draw();};
    root.addEventListener('click',async event=>{
      const btn=event.target.closest('[data-link-copy]');if(!btn||!root.contains(btn))return;
      const result=linkResults[Number(btn.dataset.linkCopy)];if(!result)return;
      try{await navigator.clipboard.writeText(result.url);toast('Skopiowano adres linku.');}
      catch(_){toast('Nie udało się skopiować automatycznie. Możesz zaznaczyć adres w tabeli.','error');}
    });
    draw();
  }

  async function runIntegrityCheck() {
    const issues=[];
    const add=(level,area,title,detail='')=>issues.push({level,area,title,detail});
    const [events,workflow,discordPreview,discordChannels,streamers,navigation,downloadsConfig] = await Promise.all([
      fetchEvents().catch(()=>[]), getEventWorkflow(true), freshKey('discord_join_preview',{}), freshKey('discord_channels',[]), freshKey('streamers',[]), freshKey('navigation',[]), freshKey('downloads_config',{})
    ]);
    const seenTitles=new Map();
    events.forEach(row=>{
      const title=String(row.title||'').trim(); const meta=workflow[String(row.id)]||{};
      if(!title)add('high','EVENT','Event bez tytułu',`ID: ${row.id}`);
      if(!String(row.description||'').trim())add('warn','EVENT',`${title||'Event'} nie ma opisu`,`ID: ${row.id}`);
      if(!row.start_date)add('high','EVENT',`${title||'Event'} nie ma daty rozpoczęcia`,`ID: ${row.id}`);
      if(!row.image_url)add('high','EVENT',`${title||'Event'} nie ma grafiki`,`ID: ${row.id}`);
      if(meta.visibility==='scheduled'&&!meta.publishAt&&!row.publish_date)add('high','EVENT',`${title||'Event'} ma status zaplanowany bez daty publikacji`);
      if(meta.imageMode==='separate'&&!meta.mainImageUrl)add('warn','EVENT',`${title||'Event'} używa dwóch grafik, ale nie ma grafiki głównej`);
      const key=title.toLowerCase(); if(key){if(seenTitles.has(key))add('warn','EVENT',`Duplikat tytułu: ${title}`,`ID ${seenTitles.get(key)} i ${row.id}`);else seenTitles.set(key,row.id);}
    });
    const sarr=Array.isArray(streamers)?streamers:[];
    sarr.forEach((item,i)=>{const name=item?.displayName||item?.login||`Streamer ${i+1}`;if(!item?.channelUrl)add('high','STREAMER',`${name}: brak linku Twitch`);else if(!/^https:\/\/(?:www\.)?twitch\.tv\/[a-z0-9_]+/i.test(item.channelUrl))add('warn','STREAMER',`${name}: nietypowy link Twitch`,item.channelUrl);if(!item?.clipUrl)add('info','STREAMER',`${name}: brak klipu Twitch`);});
    const dc=Array.isArray(discordChannels)?discordChannels:[];
    dc.forEach((cat,ci)=>{if(!String(cat?.title||'').trim())add('warn','DISCORD',`Kategoria ${ci+1} nie ma nazwy`);(cat?.channels||[]).forEach((ch,hi)=>{if(!String(ch?.name||'').trim())add('high','DISCORD',`Kanał ${ci+1}.${hi+1} nie ma nazwy`);});});
    const dp=discordPreview&&typeof discordPreview==='object'?discordPreview:{};
    (dp.memberGroups||[]).forEach((group,gi)=>{(group.members||[]).forEach((m,mi)=>{if(!String(m?.name||'').trim())add('warn','DISCORD',`Osoba ${gi+1}.${mi+1} w podglądzie nie ma nicku`);const login=String(m?.twitchLogin||'').trim();if(login&&!/^[a-z0-9_]{1,25}$/i.test(login))add('warn','DISCORD',`${m?.name||'Osoba'}: niepoprawny nick Twitch`,login);});});
    const nav=Array.isArray(navigation)?navigation:[]; const hrefs=new Map();
    const inspectNav=(item,path)=>{const label=String(item?.label||'').trim();const href=String(item?.href||'').trim();if(!label)add('warn','NAWIGACJA',`${path}: brak etykiety`);if(!href&&!(item?.children||[]).length)add('warn','NAWIGACJA',`${label||path}: brak adresu`);if(href){if(hrefs.has(href))add('info','NAWIGACJA',`Powtarzający się adres ${href}`,`${hrefs.get(href)} i ${label||path}`);else hrefs.set(href,label||path);}(item?.children||[]).forEach((c,i)=>inspectNav(c,`${path}.${i+1}`));};
    nav.forEach((item,i)=>inspectNav(item,`Pozycja ${i+1}`));
    const cfg=downloadsConfig&&typeof downloadsConfig==='object'?downloadsConfig:{}; const custom=Array.isArray(cfg.custom)?cfg.custom:[]; const customIds=new Set();
    custom.forEach((item,i)=>{const id=String(item?.id||'');if(!String(item?.title||'').trim())add('warn','PLIKI',`Własny plik ${i+1} nie ma nazwy`);if(!String(item?.href||'').trim())add('high','PLIKI',`${item?.title||`Plik ${i+1}`}: brak adresu pliku`);if(id){if(customIds.has(id))add('high','PLIKI',`Duplikat ID pliku: ${id}`);customIds.add(id);}});
    (cfg.order||[]).forEach(id=>{if(!customIds.has(String(id)) && !(window.MattDownloads?.baseItems||[]).some(x=>String(x.id)===String(id)))add('info','PLIKI',`Kolejność zawiera nieistniejący identyfikator`,String(id));});
    integrityResults=issues; return issues;
  }

  function integrityHtml(){
    if(!integrityResults.length)return '<div class="matt-center-empty"><strong>Brak wykrytych problemów.</strong><p>Struktura danych wygląda spójnie.</p></div>';
    return `<div class="matt-integrity-list">${integrityResults.map(i=>`<article class="${esc(i.level)}"><span>${i.level==='high'?'!':i.level==='warn'?'△':'i'}</span><div><small>${esc(i.area)}</small><strong>${esc(i.title)}</strong>${i.detail?`<p>${esc(i.detail)}</p>`:''}</div></article>`).join('')}</div>`;
  }

  async function renderIntegrity(body) {
    if(!has('cms.integrity.check'))return;
    body.innerHTML=`<div class="matt-center-note"><strong>TEST INTEGRALNOŚCI STRONY</strong><p>Sprawdza spójność eventów, plików, streamerów, Discorda i nawigacji. Nie zmienia danych. Test linków sieciowych pozostaje w osobnej zakładce LINKI.</p></div><div class="matt-link-actions"><button class="matt-primary" data-run-integrity>URUCHOM TEST INTEGRALNOŚCI</button><span data-integrity-status>${integrityResults.length?`Ostatni wynik: ${integrityResults.length} uwag`:'Test nie był jeszcze uruchamiany.'}</span></div><div data-integrity-results>${integrityResults.length?integrityHtml():'<div class="matt-center-empty">Kliknij „Uruchom test integralności”.</div>'}</div>`;
    $('[data-run-integrity]',body).onclick=async e=>{const btn=e.currentTarget;const status=$('[data-integrity-status]',body);const out=$('[data-integrity-results]',body);btn.disabled=true;btn.textContent='SPRAWDZANIE…';try{const result=await runIntegrityCheck();status.textContent=result.length?`Wykryto ${result.length} uwag.`:'Nie wykryto problemów.';out.innerHTML=integrityHtml();toast(result.length?`Test zakończony: ${result.length} uwag.`:'Test integralności: wszystko wygląda dobrze.',result.some(x=>x.level==='high')?'error':'ok');}catch(error){status.textContent=`Błąd: ${error.message}`;}finally{btn.disabled=false;btn.textContent='URUCHOM PONOWNIE';}};
  }

  async function renderStats(body) {
    if(!has('statistics.view'))return;
    const [events,audit,backups,trash]=await Promise.all([fetchEvents().catch(()=>[]),recentAudit(100),listBackupsRaw(200).catch(()=>[]),freshKey(KEYS.trash,[])]);
    const workflow=await getEventWorkflow(false); const streamers=clone(window.MattCMS?.get('streamers',[])||[]); const config=clone(window.MattDownloads?.getConfig?.()||{}); const downloads=(window.MattDownloads?.baseItems?.length||0)+(config.custom?.length||0)-(config.hidden?.length||0);
    const changes7=audit.filter(x=>new Date(x.created_at).getTime()>Date.now()-7*86400000).length;
    const draftEvents=events.filter(e=>workflow[String(e.id)]?.visibility==='draft').length;
    body.innerHTML=`<div class="matt-center-note"><strong>STATYSTYKI CMS</strong><p>To statystyki administracyjne strony. Nie śledzą odwiedzających ani ich zachowania.</p></div><div class="matt-stats-grid">
      <article><small>EVENTY</small><strong>${events.length}</strong><span>${draftEvents} szkiców</span></article>
      <article><small>PLIKI</small><strong>${Math.max(0,downloads)}</strong><span>pozycje w sekcji pobierania</span></article>
      <article><small>STREAMERZY</small><strong>${streamers.length}</strong><span>polecani twórcy w CMS</span></article>
      <article><small>ZMIANY / 7 DNI</small><strong>${changes7}</strong><span>zdarzenia w logach</span></article>
      <article><small>BACKUPY</small><strong>${backups.length}</strong><span>automatyczne + ręczne</span></article>
      <article><small>KOSZ</small><strong>${(trash||[]).length}</strong><span>elementy możliwe do przywrócenia</span></article>
    </div>`;
  }

  async function renderMaintenance(body) {
    const data=await freshKey(KEYS.maintenance,{enabled:false,sections:[],message:'Trwają prace techniczne. Wróć za chwilę.'});
    const selected=new Set(Array.isArray(data.sections)?data.sections:[]);
    const sections=[
      ['home','Strona główna'],['events','Eventy'],['discord','Discord'],['downloads','Do pobrania'],
      ['recommended','Polecani streamerzy'],['viewer','Sekcje dla widza'],['vip','VIP'],['rules','Regulaminy'],
      ['moderator','Moderacja'],['contact','Kontakt']
    ];
    const currentMessage=String(data.message||'');
    body.innerHTML=`<div class="matt-maintenance-panel">
      <div class="matt-maintenance-hero">
        <div><span class="matt-maintenance-eyebrow">USTAWIENIA DOSTĘPNOŚCI</span><h3>Tryb konserwacji</h3><p>Wybierz, które części witryny mają być niedostępne dla odwiedzających. Zmiany zaczną obowiązywać po zapisaniu.</p></div>
        <span class="matt-maintenance-state" data-maintenance-state></span>
      </div>
      <form class="matt-maintenance-form" data-maintenance-form>
        <section class="matt-maintenance-card">
          <div class="matt-maintenance-card-head"><span class="matt-maintenance-step">01</span><div><h4>Dostęp do strony</h4><p>Cała witryna lub wybrane podstrony.</p></div></div>
          <label class="matt-maintenance-master"><span class="matt-maintenance-master-copy"><strong>Wyłącz całą stronę dla odwiedzających</strong><small>Ustawienie nadrzędne — ma pierwszeństwo przed wybranymi sekcjami.</small></span><input type="checkbox" name="enabled" ${data.enabled?'checked':''}><span class="matt-maintenance-toggle" aria-hidden="true"></span></label>
          <div class="matt-maintenance-sections">
            <div class="matt-maintenance-section-head"><strong>Wyłącz tylko wybrane sekcje</strong><small>Możesz zaznaczyć kilka pozycji.</small></div>
            <div class="matt-maintenance-section-grid">${sections.map(([value,label])=>`<label class="matt-maintenance-section-item"><input type="checkbox" name="sections" value="${value}" ${selected.has(value)?'checked':''}><span>${label}</span></label>`).join('')}</div>
          </div>
        </section>
        <section class="matt-maintenance-card">
          <div class="matt-maintenance-card-head"><span class="matt-maintenance-step">02</span><div><h4>Komunikat dla odwiedzających</h4><p>Ta wiadomość pojawi się na stronie niedostępnej podczas konserwacji.</p></div></div>
          <label class="matt-maintenance-editor-label" for="matt-maintenance-message">Treść komunikatu</label>
          <textarea id="matt-maintenance-message" name="message" rows="5" maxlength="2000" placeholder="Np. Trwają prace techniczne. Wróć za chwilę.">${esc(currentMessage)}</textarea>
          <div class="matt-maintenance-editor-meta"><span>Krótki i jasny komunikat ułatwi odwiedzającym powrót.</span><span data-maintenance-counter>0 / 2000</span></div>
          <div class="matt-maintenance-preview"><div class="matt-maintenance-preview-heading"><span class="matt-maintenance-preview-dot"></span><strong>Podgląd komunikatu</strong><small>Tak zobaczą go odwiedzający</small></div><div class="matt-maintenance-preview-content"><span>PRZERWA TECHNICZNA</span><p data-maintenance-preview-text></p></div></div>
        </section>
        <div class="matt-maintenance-actions"><span data-maintenance-save-note>Zmiany zostaną opublikowane po zapisaniu.</span><button class="matt-primary matt-maintenance-save" type="submit">ZAPISZ USTAWIENIA <span aria-hidden="true">→</span></button></div>
      </form>
    </div>`;
    const form=$('[data-maintenance-form]',body);
    const message=form.elements.message;
    const updatePreview=()=>{
      const value=String(message.value||'');
      $('[data-maintenance-counter]',body).textContent=`${value.length} / 2000`;
      $('[data-maintenance-preview-text]',body).textContent=value.trim()||'Tutaj pojawi się wpisany komunikat.';
    };
    const updateState=()=>{
      const enabled=form.elements.enabled.checked;
      const count=form.querySelectorAll('input[name="sections"]:checked').length;
      const state=$('[data-maintenance-state]',body);
      state.textContent=enabled?'● CAŁA STRONA WYŁĄCZONA':count?`● WYŁĄCZONE SEKCJE: ${count}`:'● STRONA AKTYWNA';
      state.classList.toggle('is-disabled',enabled||count>0);
      const grid=$('.matt-maintenance-sections',body);
      grid.classList.toggle('is-overridden',enabled);
      grid.setAttribute('aria-description',enabled?'Wyłączenie całej strony ma pierwszeństwo nad ustawieniami sekcji.':'');
    };
    message.addEventListener('input',updatePreview);
    form.addEventListener('change',updateState);
    updatePreview();updateState();
    form.onsubmit=async e=>{
      e.preventDefault();
      const f=e.currentTarget;
      const next={enabled:Boolean(f.elements.enabled.checked),sections:[...f.querySelectorAll('input[name="sections"]:checked')].map(x=>x.value),message:String(f.elements.message.value||'').trim()};
      const button=f.querySelector('button[type="submit"]');
      button.disabled=true;button.textContent='ZAPISYWANIE…';
      try{
        await window.MattCMS.save(KEYS.maintenance,next);
        toast(next.enabled?'Tryb konserwacji całej strony został włączony.':next.sections.length?`Wyłączono ${next.sections.length} sekcji dla odwiedzających.`:'Tryb konserwacji został wyłączony.');
        if(typeof window.render==='function')await window.render();
        openCenter('maintenance');
      }catch(error){
        console.error('Maintenance save error',error);
        toast('Nie udało się zapisać ustawień. Spróbuj ponownie.','error');
        button.disabled=false;button.innerHTML='ZAPISZ USTAWIENIA <span aria-hidden="true">→</span>';
      }
    };
  }

  function enableVisitorPreview() {
    if(!has('cms.preview.mode'))return;
    document.body.classList.add('matt-visitor-preview');
    let bar=document.getElementById('mattVisitorPreviewBar');
    if(!bar){bar=document.createElement('div');bar.id='mattVisitorPreviewBar';bar.className='matt-visitor-preview-bar';bar.innerHTML='<strong>TRYB PODGLĄDU</strong><span>Narzędzia moderatora są chwilowo ukryte.</span><button type="button">ZAKOŃCZ PODGLĄD</button>';document.body.appendChild(bar);bar.querySelector('button').onclick=()=>{document.body.classList.remove('matt-visitor-preview');bar.remove();};}
  }

  async function setAccountSecurity(mutator) {
    if(!window.currentUserIsOwner)throw new Error('Stary rejestr bezpieczeństwa może zmieniać tylko właściciel.');
    const state=await freshKey(KEYS.security,{blocks:{},revocations:{}});state.blocks=state.blocks||{};state.revocations=state.revocations||{};mutator(state);await saveKey(KEYS.security,state,{backup:false});return state;
  }

  async function accountActivityModal(targetId,targetName,isSelf) {
    const rows=await recentAudit(250);const activity=rows.filter(x=>String(x.actor_user_id||'')===String(targetId)).slice(0,25);const security=await freshKey(KEYS.security,{blocks:{},revocations:{}});
    let targetProfile=null;
    try{const response=await window.firebaseClient.from('profiles').select('*').eq('id',targetId).maybeSingle();targetProfile=response.data;}catch(_){}
    const lastRevoke=targetProfile?.account_auth_after?targetProfile.account_auth_after*1000:security.revocations?.[targetId];
    const isBlocked=Boolean(targetProfile?.account_admin_blocked_at||security.blocks?.[targetId]?.blocked);
    let sessionHtml='';
    if(isSelf){const {data:{session}}=await window.firebaseClient.auth.getSession();sessionHtml=session?`<div class="matt-session-current"><small>BIEŻĄCA SESJA</small><strong>Zalogowano: ${esc(fmt(session.user?.last_sign_in_at||session.created_at))}</strong><span>Wygasa: ${esc(fmt(session.expires_at?session.expires_at*1000:''))}</span><span>Przeglądarka: ${esc(navigator.userAgent)}</span></div>`:'';}
    openPreviewOverlay(`<div class="matt-account-activity"><div class="matt-center-note"><strong>${esc(targetName)}</strong><p>Firebase nie udostępnia z przeglądarki pełnej listy tokenów innych urządzeń. Panel pokazuje aktywność strony i pozwala wymusić ponowne logowanie.</p></div>${sessionHtml}<div class="matt-session-state"><span>Ostatnie wymuszenie logowania: <strong>${lastRevoke?esc(fmt(lastRevoke)):'brak'}</strong></span><span>Blokada: <strong>${isBlocked?'AKTYWNA':'brak'}</strong></span></div><div class="matt-activity-list">${activity.length?activity.map(row=>`<article><span>${esc((row.action||'LOG').slice(0,2).toUpperCase())}</span><div><strong>${esc(auditLabel(row.action))}</strong><p>${esc(row.summary||'')}</p></div><time>${esc(fmt(row.created_at))}</time></article>`).join(''):'<div class="matt-center-empty">Brak zapisanej aktywności tego konta.</div>'}</div></div>`,`SESJE I AKTYWNOŚĆ`);
  }

  function applyModeratorPreviewFromStorage() {
    try{
      const raw=sessionStorage.getItem('matt_preview_as_moderator');if(!raw)return false;const data=JSON.parse(raw);if(!data||!Array.isArray(data.permissions))return false;
      window.currentUserRole='moderator';window.currentUserIsAdmin=false;window.currentUserPermissions=data.permissions;
      let original=window.mattHasPermission;
      window.mattHasPermission=p=>data.permissions.includes(p);
      let bar=document.getElementById('mattPreviewAsBar');if(!bar){bar=document.createElement('div');bar.id='mattPreviewAsBar';bar.className='matt-preview-as-bar';bar.innerHTML=`<div class="matt-preview-content"><strong>PODGLĄD JAKO MODERATOR: ${esc(data.username||'Moderator')}</strong><span>To tylko podgląd interfejsu — nie przejmujesz konta użytkownika.</span></div><div class="matt-preview-actions"><button type="button" class="matt-preview-hide">UKRYJ</button><button type="button" class="matt-preview-back">WRÓĆ DO ADMINISTRATORA</button></div>`;document.body.appendChild(bar);bar.querySelector('.matt-preview-back').onclick=()=>{sessionStorage.removeItem('matt_preview_as_moderator');location.reload();};
      bar.querySelector('.matt-preview-hide').onclick=()=>{
        bar.classList.add('collapsed');
        sessionStorage.setItem('matt_preview_bar_hidden', '1');
      };
      let restore=document.createElement('button');
      restore.type='button';
      restore.className='matt-preview-restore';
      restore.textContent='PODGLĄD: '+(data.username||'Moderator');
      restore.onclick=()=>{
        bar.classList.remove('collapsed');
        sessionStorage.setItem('matt_preview_bar_hidden','0');
      };
      bar.appendChild(restore);
      if(sessionStorage.getItem('matt_preview_bar_hidden')==='1') bar.classList.add('collapsed');}
      window.dispatchEvent(new CustomEvent('matt-auth-change',{detail:{isAdmin:false,role:'moderator',permissions:data.permissions,preview:true}}));
      return true;
    }catch(_){return false;}
  }

  function enhanceAccountManager() {
    const modal=document.getElementById('accountManagerModal');if(!modal?.classList.contains('active'))return;
    const panel=$('.account-edit-panel',modal);if(!panel)return;
    const selected=$('.account-row.active',modal);if(!selected)return;
    const targetId=selected.dataset.accountId||'';const targetName=($('.ma-account-identity h3',panel)||$('.account-editor-head h3',panel))?.textContent?.trim()||'Użytkownik';const isSelf=selected.querySelector('em')?.textContent?.includes('TY')||Boolean($('.account-badge.self',panel));
    if(!viewerIsAdmin())return;
    const actions=$('.account-security-actions',panel);if(!actions||actions.dataset.suite==='1')return;actions.dataset.suite='1';
    if(has('accounts.sessions.view')){const b=document.createElement('button');b.type='button';b.textContent='◉ SESJE / AKTYWNOŚĆ';b.onclick=()=>accountActivityModal(targetId,targetName,isSelf);actions.prepend(b);}
    const role=panel.querySelector('select[name="account-role-choice"]')?.value||'';
  }

  let alertRefreshAt=0, alertRefreshPending=false;
  async function updateToolbarAlertBadge(force=false) {
    if (!document.querySelector('[data-matt-suite-center]')) return;
    paintToolbarNotificationCount();
    if (document.hidden || !isStaff() || !has('cms.notifications.view') || alertRefreshPending || (!force && Date.now()-alertRefreshAt<ALERT_POLL_MS)) return;
    alertRefreshPending=true;alertRefreshAt=Date.now();
    try { await buildAlerts(force); } catch (_) { } finally { alertRefreshPending=false; }
    paintToolbarNotificationCount();
  }

  function injectToolbar() {
    const toolbar=document.getElementById('cms-admin-toolbar');if(!toolbar)return;
    if(!toolbar.querySelector('[data-matt-suite-center]') && (canRegister() || canTracker() || viewerIsAdmin() || any('cms.center.access','cms.inbox.view','cms.search','cms.history.view','cms.notifications.view','cms.links.check','cms.integrity.check','cms.trash.view','backups.view','lobby.conflicts.view','lobby.config.view','statistics.view','site.maintenance.manage'))) {
      const btn=document.createElement('button');btn.type='button';btn.dataset.mattSuiteCenter='1';btn.innerHTML='◎ CENTRUM MODERACJI';btn.addEventListener('click',()=>openCenter());
      const backups=toolbar.querySelector('[data-cms-action="backups"]');toolbar.insertBefore(btn,backups||toolbar.querySelector('[data-cms-action="save"]'));
    }
    if(false && has('cms.trash.view') && !toolbar.querySelector('[data-matt-suite-trash]')) {
      const trash=document.createElement('button');trash.type='button';trash.dataset.mattSuiteTrash='1';trash.innerHTML='♲ KOSZ';trash.title='Centralny kosz — elementy są przechowywane przez 30 dni';trash.addEventListener('click',()=>openCenter('trash'));
      const backups=toolbar.querySelector('[data-cms-action="backups"]');toolbar.insertBefore(trash,backups||toolbar.querySelector('[data-cms-action="save"]'));
    }
    if(toolbar.querySelector('[data-matt-suite-center]')) {
      ['backups','lobby'].forEach(action=>{const btn=toolbar.querySelector(`[data-cms-action="${action}"]`);if(btn){btn.classList.add('matt-center-moved-tool');btn.setAttribute('aria-label',action==='backups'?'Backupy — w Centrum Moderacji':'MATT Lobby — w Centrum Moderacji');}});
    }
    updateToolbarAlertBadge();
  }

  async function enhanceEventManager() {
    const modal=document.querySelector('.cms-modal-backdrop.active');if(!modal)return;const title=$('#cms-modal-title',modal)?.textContent?.trim();if(title!=='EVENTY')return;const body=$('#cms-modal-body',modal);if(!body||body.dataset.suiteEvents==='1')return;body.dataset.suiteEvents='1';
    const workflow=await getEventWorkflow(true);const rows=await fetchEvents().catch(()=>[]);
    $$('.cms-event-manager-item',body).forEach(item=>{
      const edit=item.querySelector('[data-event-edit]');const view=item.querySelector('[data-event-view]');const id=edit?.dataset.eventEdit||view?.dataset.eventView;if(!id)return;const row=rows.find(r=>String(r.id)===String(id));const [label,cls]=workflowLabel(workflow[String(id)]||{},row);
      const summary=item.querySelector('.cms-event-manager-summary > div');if(summary&&!summary.querySelector('.matt-status-pill'))summary.insertAdjacentHTML('beforeend',`<em class="matt-status-pill ${cls}">${label}</em>`);
      const actions=item.lastElementChild;
      if(actions&&has('events.history.view')&&!actions.querySelector('[data-suite-event-history]')){const b=document.createElement('button');b.type='button';b.dataset.suiteEventHistory=id;b.textContent='HISTORIA';b.onclick=()=>showEventHistory(id,row?.title||'Event');actions.insertBefore(b,actions.firstChild);}
      if(actions&&has('events.duplicate')&&!actions.querySelector('[data-suite-event-duplicate]')){const b=document.createElement('button');b.type='button';b.dataset.suiteEventDuplicate=id;b.textContent='DUPLIKUJ';b.onclick=async()=>{b.disabled=true;try{await duplicateEvent(id);const close=modal.querySelector('.cms-modal-close');close?.click();setTimeout(()=>window.MattRoute.hash=window.MattRoute.hash,0);}catch(e){toast(e.message,'error');}finally{b.disabled=false;}};actions.insertBefore(b,actions.firstChild);}
      if(has('events.bulk.manage')&&!item.querySelector('[data-suite-event-select]')){const cb=document.createElement('input');cb.type='checkbox';cb.dataset.suiteEventSelect=id;cb.className='matt-bulk-check';item.prepend(cb);}
      const del=item.querySelector('[data-event-delete]');if(del)del.textContent='DO KOSZA';
    });
    if(has('events.bulk.manage'))injectEventBulkBar(body,rows);
  }

  function injectEventBulkBar(body,rows){if(body.querySelector('[data-suite-event-bulkbar]'))return;const bar=document.createElement('div');bar.className='matt-bulk-bar';bar.dataset.suiteEventBulkbar='1';bar.innerHTML='<strong>MASOWE OPERACJE</strong><button data-bulk-event="public">PUBLICZNE</button><button data-bulk-event="draft">SZKIC</button><button data-bulk-event="hidden">UKRYJ</button><button class="danger" data-bulk-event="trash">DO KOSZA</button>';body.querySelector('.cms-manager-actions')?.insertAdjacentElement('afterend',bar);$$('[data-bulk-event]',bar).forEach(btn=>btn.onclick=async()=>{const ids=$$('[data-suite-event-select]:checked',body).map(x=>x.dataset.suiteEventSelect);if(!ids.length)return toast('Zaznacz co najmniej jeden event.','error');const action=btn.dataset.bulkEvent;if(action==='trash'){if(!has('events.delete'))return toast('Brak uprawnienia do usuwania eventów.','error');if(!confirm(`Przenieść ${ids.length} eventów do kosza?`))return;for(const id of ids){const row=rows.find(r=>String(r.id)===String(id));if(row)await trashEvent(row);}document.querySelector('.cms-modal-close')?.click();return;}if(!has('events.publish'))return toast('Brak uprawnienia do publikowania eventów.','error');const map=await getEventWorkflow(true);ids.forEach(id=>{map[String(id)]={...(map[String(id)]||{}),visibility:action,publishAt:null,updatedAt:new Date().toISOString(),updatedBy:userName()};});await saveKey(KEYS.workflow,map,{backup:true});toast(`Zmieniono status ${ids.length} eventów.`);document.querySelector('.cms-modal-close')?.click();if(typeof window.render==='function')await window.render();});}

  async function enhanceEventForm() {
    const form=document.getElementById('cms-event-form');if(!form||form.dataset.suite==='1')return;form.dataset.suite='1';const id=lastEventEditId;const workflow=await getEventWorkflow(true);const meta=id?workflow[String(id)]||{}:{};const main=form.querySelector('.cms-event-form-pane');if(main)main.insertAdjacentHTML('beforeend',eventWorkflowSection(meta,!id));
    const actions=form.querySelector('.cms-event-form-actions-right');if(actions&&!actions.querySelector('[data-suite-preview-form]')){const b=document.createElement('button');b.type='button';b.dataset.suitePreviewForm='1';b.textContent='◉ PODGLĄD PRZED ZAPISEM';b.onclick=()=>{const preview=form.querySelector('[data-event-live-preview]')?.innerHTML||'';openPreviewOverlay(preview,'EVENT — PODGLĄD PRZED ZAPISEM');};actions.insertBefore(b,actions.firstChild);}
    if(has('events.preview.devices')) {
      const tabs=form.querySelector('.cms-event-preview-tabs');
      if(tabs&&!form.querySelector('[data-event-device-controls]')){const controls=document.createElement('div');controls.className='matt-event-device-controls';controls.dataset.eventDeviceControls='1';controls.innerHTML='<span>WIDOK:</span><button type="button" class="active" data-event-device="desktop">DESKTOP</button><button type="button" data-event-device="mobile">MOBILE</button>';tabs.insertAdjacentElement('afterend',controls);controls.querySelectorAll('[data-event-device]').forEach(btn=>btn.onclick=()=>{controls.querySelectorAll('button').forEach(x=>x.classList.toggle('active',x===btn));form.querySelector('.cms-event-live-panel')?.classList.toggle('matt-preview-mobile',btn.dataset.eventDevice==='mobile');});}
    }
    attachFormAutosave(form,`event:${id||'new'}`,{label:id?'Edycja eventu':'Nowy event'});
    const del=form.querySelector('[data-delete-current]');if(del)del.textContent='DO KOSZA';
    if(id)acquireEditLock(`event:${id}`,form.elements.title?.value||'Event').then(ok=>{if(!ok)document.querySelector('.cms-modal-close')?.click();});
  }

  async function enhanceDownloadsManager() {
    const modal=document.querySelector('.cms-modal-backdrop.active');if(!modal)return;const title=$('#cms-modal-title',modal)?.textContent?.trim();if(title!=='DO POBRANIA — PLIKI')return;const body=$('#cms-modal-body',modal);if(!body||body.dataset.suiteDownloads==='1')return;body.dataset.suiteDownloads='1';
    if(!has('downloads.bulk.manage'))return;const config=clone(window.MattDownloads?.getConfig?.()||{});
    $$('.cms-download-manager-item',body).forEach(item=>{const edit=item.querySelector('[data-edit-download]');const del=item.querySelector('[data-delete-download]');const id=edit?.dataset.editDownload||del?.dataset.deleteDownload;if(!id)return;const cb=document.createElement('input');cb.type='checkbox';cb.className='matt-bulk-check';cb.dataset.suiteDownloadSelect=id;item.prepend(cb);});
    const bar=document.createElement('div');bar.className='matt-bulk-bar';bar.innerHTML='<strong>MASOWE OPERACJE</strong><button data-bulk-download="public">PUBLICZNE</button><button data-bulk-download="draft">SZKIC</button><button data-bulk-download="hidden">UKRYJ</button><button class="danger" data-bulk-download="trash">DO KOSZA</button>';body.querySelector('.cms-manager-actions')?.insertAdjacentElement('afterend',bar);
    $$('[data-bulk-download]',bar).forEach(btn=>btn.onclick=async()=>{const ids=$$('[data-suite-download-select]:checked',body).map(x=>x.dataset.suiteDownloadSelect);if(!ids.length)return toast('Zaznacz pliki.','error');const action=btn.dataset.bulkDownload;if(action!=='trash'){if(!has('downloads.publish'))return toast('Brak uprawnienia do publikowania plików.','error');config.visibility=config.visibility||{};ids.forEach(id=>config.visibility[id]={...(config.visibility[id]||{}),visibility:action,publishAt:null});await window.MattCMS.save('downloads_config',config);toast('Zmieniono widoczność plików.');document.querySelector('.cms-modal-close')?.click();if(typeof window.render==='function')await window.render();return;}if(!has('downloads.delete'))return;for(const id of ids){const item=(window.MattDownloads?.resolvedItems?.()||[]).find(x=>String(x.id)===String(id));if(item)await trashDownloadItem(item,{base:item.source==='github',config});if((window.MattDownloads?.baseItems||[]).some(x=>String(x.id)===String(id))){config.hidden=config.hidden||[];if(!config.hidden.includes(id))config.hidden.push(id);}else config.custom=(config.custom||[]).filter(x=>String(x.id)!==String(id));config.order=(config.order||[]).filter(x=>String(x)!==String(id));}await window.MattCMS.save('downloads_config',config);toast('Pliki przeniesiono do kosza.');document.querySelector('.cms-modal-close')?.click();if(typeof window.render==='function')await window.render();});
  }

  async function enhanceStreamersManager() {
    const modal=document.querySelector('.cms-modal-backdrop.active');if(!modal)return;const title=$('#cms-modal-title',modal)?.textContent?.trim();if(title!=='POLECANI STREAMERZY')return;const body=$('#cms-modal-body',modal);if(!body||body.dataset.suiteStreamers==='1')return;body.dataset.suiteStreamers='1';const items=clone(window.MattCMS?.get('streamers',[])||[]);
    $$('.cms-manager-item',body).forEach((item,index)=>{const data=items[index];if(!data)return;const [label,cls]=[String(data._visibility||'public').toUpperCase(),String(data._visibility||'public')];item.querySelector('strong')?.insertAdjacentHTML('afterend',`<em class="matt-status-pill ${cls}">${esc(label)}</em>`);if(has('streamers.bulk.manage')){const cb=document.createElement('input');cb.type='checkbox';cb.className='matt-bulk-check';cb.dataset.suiteStreamerSelect=String(index);item.prepend(cb);}});
    if(has('streamers.bulk.manage')){const bar=document.createElement('div');bar.className='matt-bulk-bar';bar.innerHTML='<strong>MASOWE OPERACJE</strong><button data-bulk-streamer="public">PUBLICZNI</button><button data-bulk-streamer="draft">SZKIC</button><button data-bulk-streamer="hidden">UKRYJ</button><button class="danger" data-bulk-streamer="trash">DO KOSZA</button>';body.querySelector('.cms-manager-actions')?.insertAdjacentElement('afterend',bar);$$('[data-bulk-streamer]',bar).forEach(btn=>btn.onclick=async()=>{const indices=$$('[data-suite-streamer-select]:checked',body).map(x=>Number(x.dataset.suiteStreamerSelect)).sort((a,b)=>b-a);if(!indices.length)return toast('Zaznacz streamerów.','error');const action=btn.dataset.bulkStreamer;if(action==='trash'){if(!has('streamers.delete'))return;for(const i of indices){await trashCmsArrayItem('streamers',items[i],i,items[i]?.displayName||items[i]?.login);items.splice(i,1);}}else{if(!has('streamers.publish'))return toast('Brak uprawnienia do widoczności streamerów.','error');indices.forEach(i=>{if(items[i])items[i]._visibility=action;});}await window.MattCMS.save('streamers',items);toast('Zapisano masowe zmiany.');document.querySelector('.cms-modal-close')?.click();if(typeof window.render==='function')await window.render();});}
  }

  async function interceptDeletes(event) {
    const btn=event.target.closest('button');if(!btn||!isStaff())return;const modal=btn.closest('.cms-modal-backdrop.active');const title=modal?$('#cms-modal-title',modal)?.textContent?.trim():'';
    if(btn.matches('[data-event-delete]')){event.preventDefault();event.stopImmediatePropagation();const id=btn.dataset.eventDelete;const rows=await fetchEvents();const row=rows.find(x=>String(x.id)===String(id));if(!row)return;if(!confirm(`Przenieść event „${row.title||'Bez nazwy'}” do kosza na 30 dni?`))return;try{await trashEvent(row);if(modal.classList.contains('active'))window.MattAdminTools?.openEvents();}catch(e){toast(e.message,'error');}return;}
    if(btn.matches('[data-delete-current]')&&lastEventEditId){event.preventDefault();event.stopImmediatePropagation();const rows=await fetchEvents();const row=rows.find(x=>String(x.id)===String(lastEventEditId));if(!row)return;if(!confirm(`Przenieść event „${row.title||'Bez nazwy'}” do kosza na 30 dni?`))return;try{await trashEvent(row);if(modal.classList.contains('active'))window.MattAdminTools?.openEvents();}catch(e){toast(e.message,'error');}return;}
    if(title==='DISCORD — KANAŁY I KATEGORIE'&&(btn.matches('[data-delete-cat]')||btn.matches('[data-delete-channel]'))){event.preventDefault();event.stopImmediatePropagation();const cats=await freshKey('discord_channels',clone(window.MattCMS?.get('discord_channels',[])||[]));if(btn.matches('[data-delete-cat]')){const i=Number(btn.dataset.deleteCat),item=cats[i];if(!item||!confirm(`Przenieść kategorię „${item.title}” do kosza?`))return;await addTrash({kind:'discord-category',sourceKey:'discord_channels',label:item.title||'Kategoria Discord',payload:clone(item),meta:{index:i}});cats.splice(i,1);}else{const [ci,hi]=btn.dataset.deleteChannel.split(':').map(Number),item=cats[ci]?.channels?.[hi];if(!item||!confirm(`Przenieść kanał „${item.name}” do kosza?`))return;await addTrash({kind:'discord-channel',sourceKey:'discord_channels',label:item.name||'Kanał Discord',payload:clone(item),meta:{parentIndex:ci,parentId:String(cats[ci]?.id||cats[ci]?.title||ci),index:hi}});cats[ci].channels.splice(hi,1);}await window.MattCMS.save('discord_channels',cats);toast('Element Discorda przeniesiono do kosza.');modal.querySelector('.cms-modal-close')?.click();if(typeof window.render==='function')await window.render();return;}
    if(title==='DISCORD — KOMUNIKATY'&&btn.matches('[data-delete]')){event.preventDefault();event.stopImmediatePropagation();const arr=await freshKey('discord_join_bubbles',clone(window.MattCMS?.get('discord_join_bubbles',[])||[]));const i=Number(btn.dataset.delete),item=arr[i];if(!item||!confirm(`Przenieść komunikat „${item.title||'Komunikat'}” do kosza?`))return;await addTrash({kind:'discord-bubble',sourceKey:'discord_join_bubbles',label:item.title||'Komunikat Discord',payload:clone(item),meta:{index:i}});arr.splice(i,1);await window.MattCMS.save('discord_join_bubbles',arr);toast('Komunikat przeniesiono do kosza.');modal.querySelector('.cms-modal-close')?.click();if(typeof window.render==='function')await window.render();return;}
    if(title==='DISCORD — PODGLĄD SERWERA'&&(btn.matches('[data-del-cat],[data-del-ch],[data-del-msg],[data-del-group],[data-del-member]'))){event.preventDefault();event.stopImmediatePropagation();const data=await freshKey('discord_join_preview',clone(window.MattCMS?.get('discord_join_preview',{})||{}));data.categories=Array.isArray(data.categories)?data.categories:[];data.messages=Array.isArray(data.messages)?data.messages:[];data.memberGroups=Array.isArray(data.memberGroups)?data.memberGroups:[];let rec=null;
      if(btn.matches('[data-del-cat]')){const i=Number(btn.dataset.delCat),x=data.categories[i];if(x)rec={kind:'discord-preview-category',label:x.title||'Kategoria',payload:clone(x),meta:{index:i},remove:()=>data.categories.splice(i,1)};}
      if(btn.matches('[data-del-ch]')){const [ci,hi]=btn.dataset.delCh.split(':').map(Number),x=data.categories[ci]?.channels?.[hi];if(x)rec={kind:'discord-preview-channel',label:x.name||'Kanał',payload:clone(x),meta:{parentIndex:ci,index:hi},remove:()=>data.categories[ci].channels.splice(hi,1)};}
      if(btn.matches('[data-del-msg]')){const i=Number(btn.dataset.delMsg),x=data.messages[i];if(x)rec={kind:'discord-preview-message',label:`Wiadomość ${x.author||''}`,payload:clone(x),meta:{index:i},remove:()=>data.messages.splice(i,1)};}
      if(btn.matches('[data-del-group]')){const i=Number(btn.dataset.delGroup),x=data.memberGroups[i];if(x)rec={kind:'discord-preview-group',label:x.title||'Grupa',payload:clone(x),meta:{index:i},remove:()=>data.memberGroups.splice(i,1)};}
      if(btn.matches('[data-del-member]')){const [gi,mi]=btn.dataset.delMember.split(':').map(Number),x=data.memberGroups[gi]?.members?.[mi];if(x)rec={kind:'discord-preview-member',label:x.name||'Osoba',payload:clone(x),meta:{parentIndex:gi,index:mi},remove:()=>data.memberGroups[gi].members.splice(mi,1)};}
      if(!rec||!confirm(`Przenieść „${rec.label}” do kosza?`))return;await addTrash({kind:rec.kind,sourceKey:'discord_join_preview',label:rec.label,payload:rec.payload,meta:rec.meta});rec.remove();await window.MattCMS.save('discord_join_preview',data);toast('Element podglądu Discorda przeniesiono do kosza.');modal.querySelector('.cms-modal-close')?.click();if(typeof window.render==='function')await window.render();return;
    }
  }

  function trackEventOpenClicks(event){const edit=event.target.closest('[data-event-edit]');if(edit)lastEventEditId=edit.dataset.eventEdit;const add=event.target.closest('[data-event-add]');if(add)lastEventEditId=null;}

  function enhanceGenericAutosave() {
    if(!has('cms.forms.autosave')) return;
    document.querySelectorAll('.cms-modal-backdrop.active form.cms-form').forEach(form=>{
      if(form.dataset.mattSkipAutosave==='1') return;
      if(form.dataset.mattAutosaveBound==='1') return;
      const title=form.closest('.cms-modal-backdrop')?.querySelector('#cms-modal-title')?.textContent?.trim() || form.id || 'Formularz CMS';
      const key=`generic:${form.id||'form'}:${title}:${window.MattRoute.hash}`;
      attachFormAutosave(form,key,{label:title});
      form.addEventListener('submit',()=>setTimeout(()=>{if(!document.contains(form)||!form.closest('.cms-modal-backdrop')?.classList.contains('active'))clearFormAutosave(form);},1800),{once:false});
    });
  }

  function enhanceDom() {
    if(observerQueued)return;observerQueued=true;requestAnimationFrame(async()=>{observerQueued=false;injectToolbar();enhanceAccountManager();await enhanceEventManager();await enhanceEventForm();await enhanceDownloadsManager();await enhanceStreamersManager();enhanceGenericAutosave();});
  }

  function install() {
    installTaskBadgeStyle();
    const style=document.createElement('style');style.id='matt-admin-panel-style';
    style.textContent=`
      .matt-center-admin-sections{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,165px),1fr));gap:10px;margin-bottom:18px}
      .matt-center-admin-sections button{display:flex;align-items:center;gap:12px;text-align:left;background:#191a20;border:1px solid #34353d;color:#d9dce4;padding:13px 15px;border-radius:10px;font:inherit;font-weight:750;cursor:pointer;min-height:54px}
      .matt-center-admin-sections button:hover{border-color:#777984;color:#fff}
      .matt-center-admin-sections button.active{border-color:#ec4553;background:linear-gradient(110deg,#301c23,#1a1b21);box-shadow:inset 3px 0 #f14c59;color:#fff}
      .matt-admin-section-icon{width:29px;height:29px;display:grid;place-items:center;flex:none;border:1px solid #3c3e47;background:#242630;border-radius:8px;font-size:17px}
      .matt-center-admin-sections button.active .matt-admin-section-icon{color:#ff858e;border-color:#653640;background:#49252e}
      .matt-center-admin-sections button:focus-visible,.matt-history-refresh:focus-visible{outline:2px solid #fff;outline-offset:3px}
      .matt-history-toolbar{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:16px 18px;background:#191a20;border:1px solid #34353d;border-radius:12px;margin:0 0 15px}
      .matt-history-toolbar h3{margin:0 0 5px;color:#f5f5f7;font-size:21px}
      .matt-history-toolbar p{margin:0;color:#a8abb5;font-size:13px;line-height:1.55}
      .matt-history-actions{display:flex;gap:12px;align-items:center;flex-wrap:wrap}
      .matt-history-last{font-size:12px;color:#a8abb5}
      .matt-history-refresh{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:40px;padding:9px 16px;border:1px solid #f14c59;background:#d92436;border-radius:9px;color:#fff;font:inherit;font-weight:750;cursor:pointer}
      .matt-history-refresh:disabled{opacity:.55;cursor:wait}
      .matt-history-feedback{font-size:13px;color:#d4d7df;padding:0 0 12px}
      .matt-history-feedback[hidden]{display:none}
      @media(max-width:600px){.matt-center-admin-sections{grid-template-columns:repeat(2,minmax(0,1fr));gap:7px}.matt-center-admin-sections button{padding:10px 8px;gap:7px;font-size:12px}.matt-admin-section-icon{width:24px;height:24px;font-size:14px}.matt-history-toolbar{padding:13px}.matt-history-actions{width:100%;justify-content:space-between}}
    `;
    document.head.appendChild(style);
    let lastHistoryPermissionKey=historyPermissionsKey();
    window.addEventListener('matt-auth-change',()=>{
      if(centerTab==='register'||centerTab==='tracker'){closeCenter();const body=centerModal?.querySelector('[data-center-body]');if(body)body.innerHTML='';}
      window.MattTracker?.reset();
      setTimeout(()=>{if(canTracker())window.MattTracker?.refreshBadge();},1500);
      const key=historyPermissionsKey();
      if(key!==lastHistoryPermissionKey || !has('cms.history.view')){
        lastHistoryPermissionKey=key;resetHistory();
        if(centerTab==='history'){
          closeCenter();
          const body=centerModal?.querySelector('[data-center-body]');
          if(body)body.innerHTML='';
          document.getElementById('matt-suite-preview-overlay')?.classList.remove('active');
        }
      }
    });
    window.addEventListener('matt-tracker-alerts',paintToolbarNotificationCount);
    window.setTimeout(()=>{if(canTracker())window.MattTracker?.refreshBadge();},1500);
    window.setInterval(()=>{if(centerModal?.classList.contains('active') && canTracker() && !document.hidden && centerTab!=='tracker')window.MattTracker?.refreshBadge();},300000);
    // Cheap timer; actual Firestore reads are gated by ALERT_POLL_MS.
    window.setInterval(()=>{if(!document.hidden)updateToolbarAlertBadge();},60000);
    purgeTrashOccasionally();
    document.addEventListener('click',trackEventOpenClicks,true);
    document.addEventListener('click',interceptDeletes,true);
    new MutationObserver(enhanceDom).observe(document.body,{childList:true,subtree:true});
    window.addEventListener('matt-auth-change',(event)=>setTimeout(()=>{
      purgeTrashOccasionally();
      if(event?.detail?.preview===true){enhanceDom();return;}
      if(!applyModeratorPreviewFromStorage())enhanceDom();
    },50));
    window.addEventListener('matt-route-change',()=>setTimeout(enhanceDom,50));
    window.setInterval(refreshInboxBadge, INBOX_POLL_MS);
    document.addEventListener('visibilitychange',()=>{if(!document.hidden){refreshInboxBadge();updateToolbarAlertBadge();}});
    let lastAccessScope=null, accessSequence=0;
    window.addEventListener('matt-auth-change',async event=>{
      const sequence=++accessSequence;
      const owner=isStaff()?await userId().catch(()=>''):'';
      if(sequence!==accessSequence)return;
      const scope=JSON.stringify([owner, event?.detail?.role||'guest', !!event?.detail?.preview, [...(event?.detail?.permissions||[])].sort()]);
      if(scope===lastAccessScope)return;
      lastAccessScope=scope;
      // Revoke previous private alert cache also for a changed role or preview.
      resetAlertOwner(''); resetAlertOwner(owner);
      alertRefreshAt=0; inboxLastCheckAt=0; inboxCountReady=false; inboxNewCount=0; inboxScopeVersion++;
      paintToolbarNotificationCount(); updateToolbarAlertBadge(); setTimeout(()=>refreshInboxBadge(),500);
    });
    window.setTimeout(refreshInboxBadge,1500);
    document.addEventListener('DOMContentLoaded',()=>setTimeout(()=>{applyModeratorPreviewFromStorage();enhanceDom();},100));
    if(document.readyState!=='loading')setTimeout(()=>{applyModeratorPreviewFromStorage();enhanceDom();},100);
  }


  // Security helpers: central confirmation and human readable audit helpers
  async function confirmSecureDelete(label='Element', details='') {
    const msg = `⚠ POTWIERDZENIE USUNIĘCIA\n\nElement:\n${label}\n\n${details}\n\nElement zostanie przeniesiony do kosza.`;
    return window.confirm(msg);
  }

  async function secureTrashDelete({sourceKey, item, index=0, label='Element', details=''}) {
    const ok = await confirmSecureDelete(label, details);
    if(!ok) return { cancelled:true };
    const result = await trashCmsArrayItem(sourceKey, item, index, label);
    try {
      window.dispatchEvent(new CustomEvent('matt-audit-change', {
        detail:{ action:'trash', label:String(label), details:String(details || '') }
      }));
    } catch(e){}
    return { cancelled:false, result };
  }

  function describeAuditChange(section, action, before, after) {
    return {
      title: `${action || 'Zmiana'}: ${section || 'Element'}`,
      before: before ?? null,
      after: after ?? null,
      time: new Date().toISOString()
    };
  }

  window.MattSuite = {
    addTrash, purgeExpiredTrash, trashCmsArrayItem, confirmSecureDelete, secureTrashDelete, describeAuditChange, trashNestedCmsArrayItem, trashDownloadItem, trashEvent, restoreTrashItem,
    getEventWorkflow, setEventWorkflow, saveEventWorkflowFromForm, duplicateEvent, showEventHistory, showCmsArrayItemHistory,
    attachFormAutosave, clearFormAutosave, acquireEditLock, releaseEditLock, openCenter, openPreviewOverlay, enableVisitorPreview,
    buildAlerts, runIntegrityCheck, setAccountSecurity, renderTrash, trashRecord, openTrash:(category='all')=>{trashCategory=category;return openCenter('trash');}
  };

  install();
})();


