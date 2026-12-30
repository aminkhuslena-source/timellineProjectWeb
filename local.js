// Storage for the page when it runs outside claude.ai: everything stays in this browser.
// Rows live in localStorage, uploaded files in IndexedDB. Same calls as claude.ai's db, assets and downloads.
if (!window.claude) {
  const KEY = 'timeline-data', clone = x => JSON.parse(JSON.stringify(x));
  const COLS = /^(projects|tasks|people|files|projects\/[^/]+\/blocks)\/[^/]+$/;
  const iso = n => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

  // A made-up project, so the first visit has something to look at
  function sample() {
    const asof = iso(0), done = (due) => ({ state: 'done', due: iso(due) }), doing = (due, since, x) => ({ state: 'doing', due: iso(due), since: iso(since), ...x }), todo = due => ({ state: 'todo', due: iso(due) });
    const D = {
      'people/a': { name: 'Төслийн менежер', title: 'Менежер', manager: true, sample: true },
      'people/b': { name: 'Архитектор', title: 'Зураг төсөл', manager: false, sample: true },
      'people/c': { name: 'Зөвшөөрлийн мэргэжилтэн', title: 'Зөвшөөрөл', manager: false, sample: true },
      'people/d': { name: 'Барилгын инженер', title: 'Барилга', manager: false, sample: true },
      'people/e': { name: 'Нягтлан', title: 'Санхүү', manager: false, sample: true },
      'projects/sample': {
        name: 'Жишээ төсөл', company: 'Жишээ компани', start: iso(-120), due: iso(640), asof, sample: true, finished: false,
        steps: { us0: done(-90), us1: done(-60), co0: done(-50), co1: doing(12, -2), us2: doing(20, -3), us3: todo(45), gov0: doing(-4, -10, { block: 'Хурлын шийдвэр хүлээж байна' }), gov1: doing(18, -1), gov2: todo(60), gov3: todo(110), gov4: todo(140), us5: todo(100), con0: todo(200), con1: todo(270), con4: todo(420), con5: todo(520), con8: todo(610), gov5: todo(640) },
        log: { s0: { d: iso(-120), t: 'Төсөл нэмсэн' }, s1: { d: iso(-50), t: 'Гэрээ байгуулах: дууссан' } }
      }
    };
    [['gov0', 'c', -9, 'Газрын хүсэлтийн хариу авах', 'Хурлын шийдвэр хүлээж байна'], ['gov0', 'c', -4, 'Кадастрын зураг шинэчлэх', ''], ['us2', 'b', -2, 'Эскизийн 2 хувилбар бэлтгэх', 'Талбайн хэмжилт дутуу'], ['co1', 'a', 0, 'Шаардлагын жагсаалт батлах', ''], ['us2', 'b', 3, 'Фасадны материал санал болгох', ''], ['co1', 'a', 5, 'Долоо хоногийн уулзалт хийх', ''], ['gov1', 'c', 9, 'Архитектурын даалгавар авах', ''], ['us2', 'b', 14, 'Эскизийг хэлэлцэх', ''], ['gov1', 'c', 18, 'Байршлын зураг хүргүүлэх', ''], ['co4', 'e', 24, 'Зургийн урьдчилгаа шилжүүлэх', ''], ['us3', 'b', 32, '3D загвар эхлүүлэх', ''], ['us3', 'b', 45, 'Давхрын зураг гаргах', ''], ['gov2', 'c', 52, 'Дулааны техникийн нөхцөл авах', ''], ['gov2', 'c', 58, 'Цахилгааны техникийн нөхцөл авах', ''], ['us5', 'b', 95, 'Зургийн багц нэгтгэх', ''], ['gov3', 'c', 108, 'Магадлалд хүргүүлэх', ''], ['con0', 'd', 170, 'Талбайг хашаажуулах', ''], ['con0', 'd', 198, 'Суурийн ухмал хийх', ''], ['con1', 'd', 265, 'Суурь цутгах', ''], ['con4', 'd', 410, 'Каркас угсрах', ''], ['con5', 'd', 515, 'Фасад угсрах', ''], ['con8', 'd', 600, 'Дотор засал хийх', '']]
      .forEach(([s, who, n, t, block], i) => D['tasks/s' + String(i).padStart(2, '0')] = { p: 'sample', s, t, who, due: iso(n), done: false, asof, sample: true, ...(block ? { block } : {}) });
    D['tasks/s90'] = { p: 'sample', s: 'us0', t: 'Талбайг хэмжих', who: 'd', due: iso(-92), done: true, asof, sample: true };
    return D;
  }

  let D = null, keep = true;
  const read = () => { try { const x = JSON.parse(localStorage.getItem(KEY)); return x && typeof x === 'object' && !Array.isArray(x) ? x : null; } catch { return null; } };
  D = read() || sample();
  const store = next => {
    try { localStorage.setItem(KEY, JSON.stringify(next)); }
    catch (e) { if (e?.name === 'QuotaExceededError') throw { code: 'quota_exceeded' }; if (keep) { keep = false; console.warn('This browser does not keep data for this site.'); } }
    D = next; tell();
  };
  const subs = new Set(), tell = () => subs.forEach(f => setTimeout(f));
  const under = col => Object.keys(D).filter(k => k.startsWith(col + '/') && !k.slice(col.length + 1).includes('/'));
  const snap = col => { const docs = under(col).map(k => ({ id: k.slice(col.length + 1), data: () => clone(D[k]) })); return { docs, empty: !docs.length, metadata: { fromCache: false } }; };
  const mix = (a, b) => { const o = { ...a }; for (const k in b) o[k] = b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) ? mix(o[k] && typeof o[k] === 'object' ? o[k] : {}, b[k]) : b[k]; return o; };
  const doc = path => ({
    set: async b => store({ ...fresh(), [path]: clone(b) }),
    update: async b => { const n = fresh(); if (!n[path]) throw { code: 'not_found' }; store({ ...n, [path]: mix(n[path], clone(b)) }); },
    delete: async () => { const n = { ...fresh() }; delete n[path]; store(n); }
  });
  // Another tab may have saved since: start each write from what is stored
  const fresh = () => keep && read() || D;
  const db = {
    doc,
    collection: col => ({
      doc: id => doc(col + '/' + id),
      add: async b => { const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8); await doc(col + '/' + id).set(b); return { id }; },
      get: async () => snap(col),
      onSnapshot: f => { const g = () => subs.has(g) && f(snap(col)); subs.add(g); setTimeout(g); return () => subs.delete(g); }
    })
  };
  addEventListener('storage', e => { if (e.key === KEY) { D = read() || sample(); tell(); } });

  // Uploaded files
  const urls = new Map();
  window.localFile = id => urls.get(id) || '';
  const open = new Promise((yes, no) => { const r = indexedDB.open('timeline-files', 1); r.onupgradeneeded = () => r.result.createObjectStore('f'); r.onsuccess = () => yes(r.result); r.onerror = () => no(r.error); });
  const files = (mode, fn) => open.then(d => new Promise((yes, no) => { const t = d.transaction('f', mode), r = fn(t.objectStore('f')); t.oncomplete = () => yes(r.result); t.onerror = t.onabort = () => no({ code: t.error?.name === 'QuotaExceededError' ? 'quota_or_state' : 'upstream_error' }); }));
  const ready = Promise.all([files('readonly', s => s.getAllKeys()), files('readonly', s => s.getAll())]).then(([k, v]) => { k.forEach((id, i) => urls.set(id, URL.createObjectURL(v[i]))); return true; }, () => false);
  const assets = {
    upload: async (f, o) => { const id = [...crypto.getRandomValues(new Uint8Array(16))].map(x => x.toString(16).padStart(2, '0')).join(''), b = new Blob([f], { type: o?.type || f.type }); await files('readwrite', s => s.put(b, id)); urls.set(id, URL.createObjectURL(b)); return { id, url: urls.get(id), sizeBytes: b.size, contentType: b.type }; },
    delete: async id => { await files('readwrite', s => s.delete(id)); if (urls.has(id)) URL.revokeObjectURL(urls.get(id)); urls.delete(id); return { deleted: true }; }
  };
  const save = async ({ filename, data }) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data])); a.download = filename; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); return { status: 'saved' }; };

  window.claude = { use: async n => n === 'db' ? (await ready, db) : n === 'assets' ? (await ready ? assets : null) : n === 'downloads' ? { save } : null };

  // Menu: take the data out, or bring a file in
  const nav = document.querySelector('#menu nav'), box = document.createElement('div');
  box.className = 'own';
  box.innerHTML = '<button type="button" id="in">Өгөгдөл оруулах</button><button type="button" id="out">Өгөгдөл татах</button><p id="ownsay" role="status">Өгөгдөл зөвхөн энэ браузерт хадгалагдана.</p>';
  box.onclick = e => e.stopPropagation(); // the menu closes on any click that reaches the page
  nav.append(box);
  const css = document.createElement('style');
  css.textContent = '.own{margin-top:4px;padding-top:4px;border-top:1px solid var(--line)}.own button{display:flex;align-items:center;width:100%;min-height:44px;padding:0 12px;border:0;border-radius:5px;background:none;color:inherit;font:inherit;font-size:15px;text-align:left;cursor:pointer}.own button:hover{background:var(--tint)}.own p{margin:0;padding:4px 12px 8px;font-size:13px;line-height:1.4;color:var(--soft)}.own p.bad{color:var(--redtext)}';
  document.head.append(css);
  const note = (t, bad) => { const o = box.querySelector('#ownsay'); o.textContent = t; o.className = bad ? 'bad' : ''; };
  const input = box.querySelector('#in'), idle = 'Өгөгдөл оруулах';
  let next = null;
  input.onclick = () => {
    if (next) { try { store(next); note('Өгөгдлийг орууллаа.'); } catch { note('Браузерын сан дүүрсэн байна.', 1); } next = null; input.textContent = idle; return; }
    const f = document.createElement('input'); f.type = 'file'; f.accept = '.json'; f.onchange = async () => {
      try {
        const x = JSON.parse(await f.files[0].text()), rows = x?.rows;
        if (x?.app !== 'timeline' || !rows || typeof rows !== 'object' || !Object.entries(rows).every(([k, v]) => COLS.test(k) && v && typeof v === 'object' && !Array.isArray(v))) throw 0;
        next = rows; input.textContent = 'Тийм, солих'; note('Энэ браузер дахь одоогийн өгөгдөл бүгд солигдоно.');
      } catch { note('Энэ файл тохирохгүй байна.', 1); }
    }; f.click();
  };
  // Files stay in the browser, so their rows are left out of the copy
  box.querySelector('#out').onclick = () => { save({ filename: `timeline-${iso(0)}.json`, data: JSON.stringify({ app: 'timeline', rows: Object.fromEntries(Object.entries(D).filter(([k]) => !k.startsWith('files/'))) }) }); note('Татлаа. Хавсаргасан файлууд ороогүй.'); };
}
