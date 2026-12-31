// Shared storage: Supabase, with Google sign-in. Runs only when config.js is filled in.
// supabase.sql decides which accounts may read and write.
if (!window.claude && window.TIMELINE_CLOUD) {
  const LIB = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.121.0/dist/umd/supabase.js', SRI = 'sha384-8iyj9fdzaHyaEbnrpV+/XO7DfQDpyCLUCXjvf8ZUSCdo2V6Tl2aFEkgp+PKsaN+p';
  const gate = document.createElement('div'); gate.id = 'gate'; gate.setAttribute('role', 'dialog'); gate.setAttribute('aria-label', 'Нэвтрэх');
  gate.innerHTML = '<div><h2>Төслийн явц</h2><p id="gsay" role="status">Ачаалж байна…</p><button type="button" class="btn main" id="gin" hidden>Google-ээр нэвтрэх</button></div>';
  const css = document.createElement('style');
  css.textContent = '#gate{position:fixed;inset:0;z-index:99;display:grid;place-items:center;padding:24px;background:var(--bg);color:var(--ink);text-align:center}#gate h2{margin:0 0 8px;font-size:24px;font-weight:600}#gate p{margin:0 0 20px;color:var(--soft);max-width:36ch;overflow-wrap:anywhere}#gate>div{display:grid;justify-items:center}#gin{min-height:44px}#gate[hidden],#gate [hidden]{display:none}';
  document.head.append(css); document.body.append(gate);
  // Nothing behind the sign-in screen can be reached until it is gone
  const behind = document.querySelector('.body'); behind.inert = true;
  const g = s => gate.querySelector(s), tell = (t, ask) => { g('#gsay').textContent = t; g('#gin').hidden = !ask; };
  const slowNet = 'Холбогдсонгүй. Интернэтээ шалгаад хуудсыг дахин ачаална уу.';
  const script = (src, integrity) => new Promise((yes, no) => { const s = document.createElement('script'); s.src = src; s.integrity = integrity; s.crossOrigin = 'anonymous'; s.onload = yes; s.onerror = no; document.head.append(s); });
  // Coming back from Google: take its answer out of the address at once
  const back = /^#.*\b(id_token|error)=/.test(location.hash) ? new URLSearchParams(location.hash.slice(1)) : null;
  if (back) history.replaceState(null, '', location.pathname);

  const start = (async () => {
    await script(LIB, SRI);
    const sb = window.supabase.createClient(window.TIMELINE_CLOUD.url, window.TIMELINE_CLOUD.key, { auth: { detectSessionInUrl: false } });

    // Failures come back as { error }; the page needs a thrown code, and an answer even when offline
    const codeOf = e => { const c = String(e?.code || ''), s = +(e?.status || e?.statusCode) || 0; return c === '42501' || s === 403 || s === 401 || c === 'PGRST301' ? 'invalid_argument' : c === '53100' || s === 507 ? 'quota_exceeded' : c === '25006' ? 'quota_exceeded' : s === 413 ? 'too_large' : s === 404 ? 'not_found' : 'unavailable'; };
    const ask = async (q, ms = 15000) => {
      let t; const r = await Promise.race([q, new Promise(ok => t = setTimeout(() => ok({ error: {} }), ms))]).catch(error => ({ error })); clearTimeout(t);
      if (r.error) throw { code: codeOf({ ...r.error, code: r.error.code, status: r.error.status || r.error.statusCode || r.status }) };
      return r.data;
    };

    // Goes to Google and back in the same window. Google returns a signed note of who the person is, and Supabase checks it. No secret is involved.
    const signIn = text => {
      tell(text, true);
      g('#gin').onclick = async () => {
        g('#gin').disabled = true;
        const nonce = crypto.randomUUID() + crypto.randomUUID(), state = crypto.randomUUID(), hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(nonce)))].map(x => x.toString(16).padStart(2, '0')).join('');
        sessionStorage.setItem('timeline-signin', JSON.stringify({ nonce, state }));
        location.href = 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({ client_id: window.TIMELINE_CLOUD.google, redirect_uri: location.origin + location.pathname.replace(/index\.html$/, ''), response_type: 'id_token', scope: 'openid email profile', nonce: hash, state, prompt: 'select_account' });
      };
      addEventListener('pageshow', () => { g('#gin').disabled = false; });
      return new Promise(() => { }); // the page loads again after signing in
    };
    let failed = false;
    if (back) {
      const sent = JSON.parse(sessionStorage.getItem('timeline-signin') || 'null'); sessionStorage.removeItem('timeline-signin');
      failed = true;
      // The answer counts only if this window asked for it
      if (back.get('id_token') && sent && back.get('state') === sent.state) {
        tell('Нэвтэрч байна…');
        const { error } = await sb.auth.signInWithIdToken({ provider: 'google', token: back.get('id_token'), nonce: sent.nonce }).catch(error => ({ error }));
        failed = !!error; if (error) console.warn('Sign-in:', error.message);
      } else console.warn('Sign-in:', back.get('error') || 'unexpected answer');
    }
    const { data: { session } } = await sb.auth.getSession();
    if (!session) await signIn(failed ? 'Нэвтэрч чадсангүй. Дахин оролдоно уу.' : 'Ажлын Google хаягаараа нэвтэрнэ үү.');
    const email = session.user.email;

    // Everything is held here and kept current by live updates
    let D = new Map(), waiting = null; const subs = new Set();
    const tellPage = () => subs.forEach(f => setTimeout(f));
    const put = r => { const o = D.get(r.path); if (!o || r.v >= o.v) D.set(r.path, r); };
    const apply = c => { if (waiting) return waiting.push(c); c.gone ? D.delete(c.gone) : put(c); tellPage(); };
    let loading = null;
    const load = () => loading ||= (async () => {
      waiting = [];
      try {
        const next = new Map(); let after = '';
        for (; ;) {
          const rows = await ask(sb.from('docs').select('path,data,v').gt('path', after).order('path').limit(1000)); rows.forEach(r => next.set(r.path, r));
          if (rows.length < 1000) break; after = rows.at(-1).path;
        }
        D = next;
      } finally { const w = waiting; waiting = null; loading = null; w.forEach(apply); }
      tellPage();
    })();

    // A refused account sees no rows and no error, so ask with a write-free check of the same rule
    tell('Ачаалж байна…');
    const staff = await ask(sb.rpc('may_use'));
    if (!staff) { await sb.auth.signOut({ scope: 'local' }).catch(() => { }); await signIn(`${email} хаягт эрх алга. Ажлын хаягаараа нэвтэрнэ үү.`); }
    sb.auth.onAuthStateChange(e => { if (e === 'SIGNED_OUT') location.reload(); });
    await load();
    // Joining again after a lost connection means changes may have been missed
    let joined = false, seen = Date.now();
    sb.channel('docs').on('postgres_changes', { event: '*', schema: 'public', table: 'docs' }, c => apply(c.eventType === 'DELETE' ? { gone: c.old.path } : c.new))
      .subscribe(s => { joined = s === 'SUBSCRIBED'; if (joined) load().catch(() => { }); });
    document.addEventListener('visibilitychange', () => { if (document.hidden) seen = Date.now(); else if (!joined || Date.now() - seen > 60000) load().catch(() => { }); });
    setInterval(() => { if (!joined && !document.hidden) load().catch(() => { }); }, 30000);

    const clone = x => JSON.parse(JSON.stringify(x));
    const doc = path => ({
      set: async b => { apply((await ask(sb.from('docs').upsert({ path, data: clone(b) }).select('path,data,v')))[0]); },
      update: async b => { const r = await ask(window.timelineSheet && /^projects\/[^/]+$/.test(path) ? sb.rpc('add_log', { p: path, entry: clone(b.log || {}) }) : sb.rpc('merge_doc', { p: path, patch: clone(b) })); if (!r.length) throw { code: 'not_found' }; apply(r[0]); },
      delete: async () => { await ask(sb.from('docs').delete().eq('path', path)); apply({ gone: path }); }
    });
    // Set by the database once a Google Sheet is connected
    Object.defineProperty(window, 'timelineSheet', { configurable: true, get: () => { const u = D.get('settings/sheet')?.data.url || ''; return /^https:\/\/docs\.google\.com\/spreadsheets\//.test(u) ? u : ''; } });
    const snap = c => { const docs = [...D.keys()].filter(k => k.startsWith(c + '/') && !k.slice(c.length + 1).includes('/')).sort().map(k => ({ id: k.slice(c.length + 1), data: () => clone(D.get(k).data) })); return { docs, empty: !docs.length, metadata: { fromCache: false } }; };
    const db = {
      doc,
      collection: c => ({
        doc: id => doc(c + '/' + id),
        add: async b => { const id = crypto.randomUUID().replaceAll('-', ''); await doc(c + '/' + id).set(b); return { id }; },
        get: async () => snap(c),
        onSnapshot: f => { const h = () => subs.has(h) && f(snap(c)); subs.add(h); setTimeout(h); return () => subs.delete(h); }
      })
    };

    // Attached files
    const store = sb.storage.from('files'), urls = new Map(), coming = new Map(), tried = new Set(), blank = 'data:image/gif;base64,R0lGODlhAQABAAAAACwAAAAAAQABAAA=';
    const fetchFile = id => {
      if (urls.has(id)) return Promise.resolve(urls.get(id));
      if (!coming.has(id)) coming.set(id, ask(store.download(id), 120000).then(b => { urls.set(id, URL.createObjectURL(b)); return urls.get(id); }).finally(() => coming.delete(id)));
      return coming.get(id);
    };
    window.localFile = id => { if (!urls.has(id) && !tried.has(id)) { tried.add(id); fetchFile(id).then(tellPage, () => { }); } return urls.get(id) || blank; };
    window.localFileReady = fetchFile;
    const upCode = e => { throw { code: { invalid_argument: 'not_granted', quota_exceeded: 'quota_or_state', too_large: 'too_large' }[e?.code] || 'upstream_error' }; };
    const assets = {
      upload: async (f, o) => {
        const id = crypto.randomUUID().replaceAll('-', ''), type = o?.type || f.type;
        await ask(store.upload(id, f, { contentType: type }), 180000).catch(upCode);
        urls.set(id, URL.createObjectURL(new Blob([f], { type }))); return { id, url: urls.get(id), sizeBytes: f.size, contentType: type };
      },
      delete: async id => { await ask(store.remove([id])).catch(upCode); if (urls.has(id)) URL.revokeObjectURL(urls.get(id)); urls.delete(id); return { deleted: true }; }
    };

    const menu = window.timelineMenu({
      about: email, warn: 'Нэвтэрсэн бүх хүнд харагдана.',
      rows: async () => { await load(); return Object.fromEntries([...D].filter(([k]) => !/^(files|settings)\//.test(k)).map(([k, r]) => [k, r.data])); },
      // Only into an empty list, so nobody's work is overwritten
      load: async rows => { await load(); if (snap('projects').docs.length) throw {}; await ask(sb.from('docs').upsert(Object.entries(rows).map(([path, data]) => ({ path, data }))), 60000); await load(); }
    });
    const showIn = () => { menu.input.hidden = snap('projects').docs.length > 0; }; subs.add(showIn); showIn();
    const out = document.createElement('button'); out.type = 'button'; out.id = 'bye'; out.textContent = 'Гарах'; out.onclick = () => sb.auth.signOut({ scope: 'local' }).then(() => location.reload()); menu.box.insertBefore(out, menu.box.querySelector('#ownsay'));
    gate.hidden = true; behind.inert = false;
    return { db, assets, downloads: { save: window.timelineSave } };
  })();
  start.catch(() => tell(slowNet));
  window.claude = { use: async n => (await start)[n] || null };
}
