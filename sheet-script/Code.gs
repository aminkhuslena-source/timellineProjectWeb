// Sends the task Sheet to the project site every 5 minutes. Reads and writes only the Sheet below.
// No password or secret is kept here: Google confirms who runs it, and the database checks that.
const SHEET = 'SHEET_ID_HERE';
const API = 'https://dcxunztgjzzzeydgxzdc.supabase.co';
const KEY = 'sb_publishable_vCY4WvX8hVTTfGfPVjKOkw_zJi9rPWK';

// Run once: starts the automatic update
function setup() {
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
  sync();
  ScriptApp.newTrigger('sync').timeBased().everyMinutes(5).create();
}
// Run by hand when many tasks were removed on purpose
function allowManyRemovals() { sync({ big: true }); }
// Checks everything and changes nothing on the site
function dryRun() { console.log(JSON.stringify(send(read(SpreadsheetApp.openById(SHEET)), { dry: true }))); }
// The number that Supabase must know before it accepts this script. It is not a secret
function clientId() { console.log(JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(ScriptApp.getIdentityToken().split('.')[1])).getDataAsString()).aud); }

const STEPS = {
  us: ['Талбайн судалгаа', 'ТЭЗҮ', 'Эскиз зураг', 'Зураг ба 3D загвар', '2D/3D тулгалт', 'Эцсийн багц'],
  co: ['Гэрээ байгуулах', 'Шаардлага тохирох', 'Баримт бичиг авах', 'Зураг төсөл батлуулах', 'Төлбөр тооцоо', 'Ажил хүлээлцэх'],
  gov: ['Газрын зөвшөөрөл', 'Архитектур төлөвлөлтийн даалгавар', 'Дулаан, ус, цахилгааны техникийн нөхцөл', 'Зургийн магадлал', 'Барилгын ажлын зөвшөөрөл', 'Ашиглалтад оруулах комисс'],
  con: ['Суурь буулгах, ухмал, бэхэлгээ', 'Суурь, B2, B1 цутгах', 'Өвлийн зогсолт, лифт ба фасад захиалах', 'Урьдчилсан борлуулалт', 'Каркас', 'Фасад, инженерийн шугам', 'Дулаан холбох', 'Лифт угсрах', 'Дотор ажил, тохижилт']
};
const STATES = { 'Эхлээгүй': 'todo', 'Явагдаж': 'doing', 'Дууссан': 'done' };
const TABS = {
  projects: { name: 'Төсөл', cols: ['name', 'company', 'start', 'due', 'finished', 'err', 'id'] },
  steps: { name: 'Алхам', cols: ['p', 's', 'state', 'due', 'who', 'next', 'block', 'err'] },
  tasks: { name: 'Ажил', cols: ['p', 's', 't', 'who', 'due', 'done', 'block', 'link', 'err', 'id'] },
  people: { name: 'Хүн', cols: ['name', 'title', 'manager', 'err', 'id'] }
};
const low = s => s.toLowerCase();

// Rows of text and true/false in, database rows and mistakes out. Uses nothing from Google, so it can be tested alone
function convert(tabs, names, newId) {
  const rows = {}, keep = [], used = {}, step = {};
  for (const k in STEPS) STEPS[k].forEach((n, i) => { step[low(n)] = k + i; });
  const key = o => Object.keys(o).filter(k => !['err', 'id', 'row'].includes(k)).some(k => o[k] !== '' && o[k] !== false);
  for (const t in tabs) for (const o of tabs[t]) {
    o.now = ''; o.blank = !key(o) || (t === 'steps' && !o.p && !o.s);
    if (t === 'steps') continue;
    // A new row, or a copied one, gets its own number
    const had = /^[A-Za-z0-9_-]{1,64}$/.test(o.id) && !used[t + o.id];
    o.newId = o.blank ? '' : had ? o.id : newId();
    if (o.newId) used[t + o.newId] = 1;
  }
  const day = (v, must) => {
    if (!v) return must ? 'Огноо оруулна уу' : '';
    const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(v), d = m && new Date(Date.UTC(+m[1], m[2] - 1, +m[3]));
    return !m || d.toISOString().slice(0, 10) !== v ? 'Огноо буруу байна' : +m[1] < 2000 || +m[1] > 2060 ? 'Оноо шалгана уу' : '';
  };
  const flag = (v, n) => typeof v === 'boolean' || v === '' ? '' : n + ': сонгох нүдийг ашиглана уу';
  const long = (v, n, max) => v.length > max ? `${n}: ${max} тэмдэгтээс урт байна` : '';
  const seen = (o, set, k, n) => { if (set[k]) return n + ' давхардсан байна'; set[k] = 1; return ''; };
  // Names lead to numbers. An earlier name still works after a rename
  const index = t => { const m = {}; for (const n in names[t] || {}) if (tabs[t].some(o => o.newId === names[t][n])) m[n] = names[t][n]; for (const o of tabs[t]) if (!o.blank && o.name) m[low(o.name)] = o.newId; return m; };
  const P = index('projects'), H = index('people'), sp = {}, sh = {}, ss = {}, steps = {};

  for (const o of tabs.people) if (!o.blank) {
    o.now = !o.name ? 'Нэр оруулна уу' : !o.title ? 'Албан тушаал оруулна уу' : long(o.name, 'Нэр', 60) || long(o.title, 'Албан тушаал', 60) || flag(o.manager, 'Менежер') || seen(o, sh, low(o.name), 'Нэр');
    o.now ? keep.push('people/' + o.newId) : rows['people/' + o.newId] = { name: o.name, title: o.title, manager: o.manager === true };
  }
  for (const o of tabs.steps) if (!o.blank) {
    const p = P[low(o.p)], s = step[low(o.s)];
    o.now = !p ? 'Төсөл олдсонгүй' : !s ? 'Алхам олдсонгүй' : seen(o, ss, p + '/' + s, 'Алхам') || (o.state && !STATES[o.state] ? 'Төлөв буруу байна' : '') || day(o.due) || long(o.who, 'Хариуцагч', 60) || long(o.next, 'Дараа хийх', 120) || long(o.block, 'Шалтгаан', 160);
    if (!p || !s) continue;
    const l = steps[p] = steps[p] || {};
    if (o.now) { if (!(s in l)) l[s] = null; continue; }
    const v = { state: STATES[o.state] || 'todo' };
    for (const k of ['due', 'who', 'next', 'block']) if (o[k]) v[k] = o[k];
    if (v.state !== 'todo' || Object.keys(v).length > 1) l[s] = v;
  }
  for (const o of tabs.projects) if (!o.blank) {
    o.now = !o.name ? 'Нэр оруулна уу' : long(o.name, 'Нэр', 80) || long(o.company, 'Компани', 80) || day(o.start, 1) || day(o.due, 1) || (o.due <= o.start ? 'Дуусах хугацаа эхэлсэн өдрөөс хойш байна' : '') || flag(o.finished, 'Дууссан') || seen(o, sp, low(o.name), 'Нэр');
    o.now ? keep.push('projects/' + o.newId) : rows['projects/' + o.newId] = { name: o.name, company: o.company, start: o.start, due: o.due, finished: o.finished === true, steps: steps[o.newId] || {} };
  }
  for (const o of tabs.tasks) if (!o.blank) {
    const p = P[low(o.p)], s = step[low(o.s)], w = o.who ? H[low(o.who)] : '';
    o.now = !p ? 'Төсөл олдсонгүй' : !s ? 'Алхам олдсонгүй' : !o.t ? 'Ажлын нэр оруулна уу' : w === undefined ? 'Хариуцагч олдсонгүй' : long(o.t, 'Ажил', 140) || day(o.due) || flag(o.done, 'Дууссан') || long(o.block, 'Шалтгаан', 160)
      || (o.link && !/^https:\/\/(docs|drive)\.google\.com\/\S+$/.test(o.link) ? 'Баримт: Drive холбоосыг бүтнээр нь буулгана уу' : '');
    if (o.now) { keep.push('tasks/' + o.newId); continue; }
    const v = { p, s, t: o.t, who: w, due: o.due, done: o.done === true };
    if (o.block) v.block = o.block;
    if (o.link) v.link = o.link;
    rows['tasks/' + o.newId] = v;
  }
  const known = {}; for (const t of ['projects', 'people']) known[t] = index(t);
  let wrong = 0; for (const t in tabs) wrong += tabs[t].filter(o => o.now).length;
  return { rows, keep, known, wrong, tabs };
}

function read(ss) {
  const zone = ss.getSpreadsheetTimeZone(), tabs = {};
  for (const t in TABS) {
    const { name, cols } = TABS[t], sh = ss.getSheetByName(name);
    if (!sh) throw Error(`"${name}" хуудас алга`);
    const n = sh.getLastRow() - 1, r = n > 0 ? sh.getRange(2, 1, n, cols.length) : null, links = r && t === 'tasks' ? sh.getRange(2, cols.indexOf('link') + 1, n, 1).getRichTextValues() : null;
    tabs[t] = (r ? r.getValues() : []).map((v, i) => {
      const o = { row: i + 2 };
      cols.forEach((c, k) => { const x = v[k]; o[c] = x instanceof Date ? Utilities.formatDate(x, zone, 'yyyy-MM-dd') : typeof x === 'boolean' ? x : String(x).replace(/\s+/g, ' ').trim(); });
      if (links && o.link && !/^https:/.test(o.link)) { const l = links[i][0], u = l && (l.getLinkUrl() || l.getRuns().map(q => q.getLinkUrl()).find(Boolean)); if (u) o.link = u; }
      return o;
    });
  }
  const names = JSON.parse(PropertiesService.getScriptProperties().getProperty('names') || '{}');
  return convert(tabs, names, () => Utilities.getUuid().replace(/-/g, '').slice(0, 16));
}

// Writes new numbers and mistakes back. A row that moved meanwhile is left for the next run
function mark(ss, r) {
  for (const t in TABS) {
    const { name, cols } = TABS[t], sh = ss.getSheetByName(name), e = cols.indexOf('err') + 1, d = cols.indexOf('id') + 1, main = cols.indexOf(t === 'tasks' ? 't' : t === 'steps' ? 's' : 'name') + 1;
    for (const o of r.tabs[t]) {
      const id = d && o.newId !== o.id, err = o.now !== o.err;
      if (!id && !err) continue;
      const same = String(sh.getRange(o.row, main).getValue()).replace(/\s+/g, ' ').trim() === String(o[cols[main - 1]]);
      if (!same) { if (id && o.newId) moved = true; continue; }
      if (id) sh.getRange(o.row, d).setValue(o.newId);
      if (err) sh.getRange(o.row, e).setValue(o.now);
    }
  }
}
let moved = false;

function send(r, opt) {
  const call = (path, body, token) => {
    const a = UrlFetchApp.fetch(API + path, { method: 'post', contentType: 'application/json', headers: { apikey: KEY, Authorization: 'Bearer ' + (token || KEY) }, payload: JSON.stringify(body), muteHttpExceptions: true });
    const code = a.getResponseCode(), text = a.getContentText();
    if (code >= 300) throw Error(/too_many_removed/.test(text) ? 'MANY ' + text.match(/too_many_removed (\d+)/)[1] : `${code} ${text.slice(0, 200)}`);
    return text ? JSON.parse(text) : null;
  };
  const token = call('/auth/v1/token?grant_type=id_token', { provider: 'google', id_token: ScriptApp.getIdentityToken() }).access_token;
  try { return call('/rest/v1/rpc/sync_sheet', { rows: r.rows, keep: r.keep, url: `https://docs.google.com/spreadsheets/d/${SHEET}/edit`, big: !!(opt && opt.big), dry: !!(opt && opt.dry) }, token); }
  finally { try { call('/auth/v1/logout?scope=local', {}, token); } catch (e) { } }
}

function sync(opt) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  try {
    const ss = SpreadsheetApp.openById(SHEET), props = PropertiesService.getScriptProperties(), guide = ss.getSheetByName('Заавар');
    const say = (t, time) => { if (guide) { if (String(guide.getRange('B4').getValue()) !== t) guide.getRange('B4').setValue(t); if (time) guide.getRange('B3').setValue(Utilities.formatDate(new Date(), 'Asia/Ulaanbaatar', 'yyyy-MM-dd HH:mm')); } };
    const big = !!(opt && opt.big === true);
    try {
      moved = false;
      const r = read(ss); mark(ss, r);
      if (moved) return; // someone sorted the rows just now
      const sum = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, JSON.stringify([r.rows, r.keep]), Utilities.Charset.UTF_8));
      const note = r.wrong ? `${r.wrong} мөр алдаатай. "Алдаа" баганыг харна уу.` : 'Хэвийн';
      if (!big && sum === props.getProperty('sum') && Date.now() - props.getProperty('at') < 36e5) return say(note);
      const a = send(r, { big });
      props.setProperties({ sum, at: String(Date.now()), names: JSON.stringify(r.known) });
      say(note + (a.missing.length ? ` Мөр нь алга болсон төсөл сайтад хэвээр байна: ${a.missing.join(', ')}.` : ''), true);
    } catch (e) {
      const n = /^MANY (\d+)/.exec(e.message);
      say(n ? `Зогссон: ${n[1]} мөр устсан байна. Санамсаргүй бол File > Version history-оос сэргээнэ үү.` : 'Сайт руу илгээж чадсангүй. Дараагийн удаа дахин оролдоно.');
      throw e;
    }
  } finally { lock.releaseLock(); }
}
