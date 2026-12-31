// Extra menu rows for the website: bring data in, take it out
window.timelineSave = async ({ filename, data }) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data])); a.download = filename; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); return { status: 'saved' }; };
window.timelineMenu = ({ about, warn, rows, load }) => {
  const COLS = /^(projects|tasks|people|projects\/[^/]+\/blocks)\/[^/]+$/;
  const box = document.createElement('div'); box.className = 'own';
  box.innerHTML = '<button type="button" id="in">Өгөгдөл оруулах</button><button type="button" id="out">Өгөгдөл татах</button><p id="ownsay" role="status"></p>';
  box.onclick = e => e.stopPropagation(); // the menu closes on any click that reaches the page
  document.querySelector('#menu nav').append(box);
  const css = document.createElement('style');
  css.textContent = '.own{margin-top:4px;padding-top:4px;border-top:1px solid var(--line)}.own button{display:flex;align-items:center;width:100%;min-height:44px;padding:0 12px;border:0;border-radius:5px;background:none;color:inherit;font:inherit;font-size:15px;text-align:left;cursor:pointer}.own button[hidden]{display:none}.own button:hover{background:var(--tint)}.own p{margin:0;padding:4px 12px 8px;font-size:13px;line-height:1.4;color:var(--soft);overflow-wrap:anywhere}.own p.bad{color:var(--redtext)}';
  document.head.append(css);
  const line = box.querySelector('#ownsay'), note = (t, bad) => { line.textContent = t; line.className = bad ? 'bad' : ''; }, input = box.querySelector('#in');
  note(about);
  let next = null;
  input.onclick = async () => {
    if (next) {
      const r = next; next = null; input.disabled = true; note('Оруулж байна…');
      try { await load(r); note('Өгөгдлийг орууллаа.'); } catch (e) { note(e?.code === 'quota_exceeded' ? 'Сан дүүрсэн байна.' : 'Орууллаагүй. Дахин оролдоно уу.', 1); }
      input.disabled = false; input.textContent = 'Өгөгдөл оруулах'; return;
    }
    const f = document.createElement('input'); f.type = 'file'; f.accept = '.json'; f.onchange = async () => {
      try {
        const x = JSON.parse(await f.files[0].text()), r = x?.rows;
        if (x?.app !== 'timeline' || !r || typeof r !== 'object' || !Object.keys(r).length || !Object.entries(r).every(([k, v]) => COLS.test(k) && v && typeof v === 'object' && !Array.isArray(v))) throw 0;
        next = r; input.textContent = 'Тийм, оруулах'; note(warn);
      } catch { note('Энэ файл тохирохгүй байна.', 1); }
    }; f.click();
  };
  // Attached files are not part of the copy
  box.querySelector('#out').onclick = async () => {
    try { const r = await rows(), d = new Date(); await window.timelineSave({ filename: `timeline-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.json`, data: JSON.stringify({ app: 'timeline', rows: r }) }); note('Татлаа. Хавсаргасан файлууд ороогүй.'); }
    catch { note('Татагдсангүй. Дахин оролдоно уу.', 1); }
  };
  return { box, input };
};
