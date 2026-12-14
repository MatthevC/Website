/* MATT clean URLs — legacy route adapter */
(() => {
  const marker = '__matt_route';
  const routeParams = ['jump', 'channel'];
  function read() {
    const u = new URL(location.href);
    if (u.hash.startsWith('#/')) return u.hash;
    const q = new URLSearchParams();
    for (const k of routeParams) if (u.searchParams.has(k)) q.set(k,u.searchParams.get(k));
    return '#' + (u.pathname === '/index.html' ? '/' : u.pathname.replace(/\/+$/, '') || '/') + (q.size ? '?' + q : '') + u.hash;
  }
  function target(value, preserveOuter=false) {
    const raw = String(value || '#/').replace(/^#/, '');
    if (!raw.startsWith('/') || raw.startsWith('//')) return null;
    const u = new URL(raw, location.origin);
    if (u.origin !== location.origin) return null;
    if (preserveOuter) for (const [k,v] of new URL(location.href).searchParams) if (k !== marker && !routeParams.includes(k) && !u.searchParams.has(k)) u.searchParams.append(k,v);
    if (new URL(location.href).searchParams.get('mattMobilePreview') === '1') u.searchParams.set('mattMobilePreview','1');
    return u.pathname + u.search + u.hash;
  }
  const initial = new URL(location.href);
  const restored = initial.searchParams.get(marker);
  if (restored && restored.startsWith('/') && !restored.startsWith('//')) {
    const dest = target(restored); if(dest) history.replaceState(history.state,'',dest);
  } else if (initial.hash.startsWith('#/')) {
    const dest = target(initial.hash,true); if(dest) history.replaceState(history.state,'',dest);
  }
  let last = read();
  function notify() { const next = read(); if(next === last) return; last = next; window.dispatchEvent(new Event('matt-route-change')); }
  window.MattRoute = {
    get hash() { return read(); },
    set hash(value) { const dest = target(value); if(dest && dest !== location.pathname + location.search + location.hash) { history.pushState(null,'',dest); notify(); } },
    url(value) { return target(value) || '/'; }
  };
  window.addEventListener('popstate', notify);
  window.addEventListener('hashchange', () => {
    if(location.hash.startsWith('#/')) { const dest = target(location.hash); if(dest) history.replaceState(history.state,'',dest); }
    notify();
  });
  window.addEventListener('click', e => {
    if(e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest?.('a[href]'); if(!a || a.hasAttribute('download') || (a.target && a.target !== '_self')) return;
    const href = a.getAttribute('href');
    if(href.startsWith('#/')) { e.preventDefault(); window.MattRoute.hash = href; }
    else if(href.startsWith('#') && href.length > 1) { const el = document.getElementById(href.slice(1)); if(el) { e.preventDefault(); el.scrollIntoView(); } }
  });
})();
