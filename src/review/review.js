// The review screen: one card per key entry, three verdicts, an optional note.
// Decisions are kept in this browser and, when the page is hosted with a
// database, saved there too. "Copy my review" exports everything as JSON for
// tools/apply-review.mjs.
(() => {
  const DATA = window.REVIEW_DATA; // { puzzles: { id: keyFile }, names: { en: 'English', ... } }
  const root = document.getElementById('rv');
  const LS = 'roots-review:v1:';
  const h = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const langName = (l) => DATA.names[l] ?? l;
  const ids = Object.keys(DATA.puzzles);
  const state = { puzzle: ids[0], show: 'todo', lang: 'all', decisions: {}, db: null, saved: 'On this device' };

  const keyOf = (kind, x) => `${kind}|${x.lang}|${x.word}`;
  function items(id) {
    const p = DATA.puzzles[id];
    return [
      ...p.entries.map((e) => ({ kind: 'e', key: keyOf('e', e), ...e })),
      ...(p.notRelated ?? []).map((n) => ({ kind: 'n', key: keyOf('n', n), ...n })),
    ];
  }
  function loadLocal(id) {
    try { return JSON.parse(localStorage.getItem(LS + id)) ?? {}; } catch { return {}; }
  }
  function saveLocal() {
    try { localStorage.setItem(LS + state.puzzle, JSON.stringify(state.decisions)); } catch { /* private window */ }
  }
  // An entry already marked reviewed in the key counts as checked.
  const verdict = (it) => state.decisions[it.key]?.v ?? (it.reviewed ? 'ok' : null);
  const counts = (id, dec) => {
    const all = items(id);
    return { total: all.length, done: all.filter((it) => (dec[it.key]?.v ?? (it.reviewed ? 'ok' : null))).length };
  };

  // ----- database (hosted page only) -----
  let writing = Promise.resolve();
  let timer = null;
  function saveRemote() {
    if (!state.db) return;
    clearTimeout(timer);
    const id = state.puzzle;
    const list = Object.entries(state.decisions).map(([k, d]) => ({ k, v: d.v, note: d.note ?? '' }));
    state.saved = 'Saving…'; drawStatus();
    timer = setTimeout(() => {
      writing = writing.then(() => state.db.doc(`reviews/${id}`).set({ decisions: list, updated: new Date().toISOString() }))
        .then(() => { state.saved = 'Saved'; }, () => { state.saved = 'Could not save online; kept on this device'; })
        .then(drawStatus);
    }, 700);
  }
  async function loadRemote(id) {
    if (!state.db) return;
    try {
      const snap = await state.db.doc(`reviews/${id}`).get();
      if (id !== state.puzzle || !snap.exists || snap.metadata?.fromCache) return;
      const remote = Object.fromEntries((snap.data().decisions ?? []).map((d) => [d.k, { v: d.v, note: d.note }]));
      state.decisions = { ...remote, ...Object.fromEntries(Object.entries(state.decisions).filter(([k]) => !(k in remote))) };
      saveLocal();
      state.saved = 'Saved';
      draw();
    } catch { /* stay on the local copy */ }
  }

  function setVerdict(key, v) {
    const cur = state.decisions[key];
    if (cur?.v === v) delete state.decisions[key]; else state.decisions[key] = { v, note: cur?.note ?? '' };
    saveLocal(); saveRemote();
  }

  function toast(msg) {
    document.getElementById('toast')?.remove();
    const t = document.createElement('div');
    t.id = 'toast'; t.setAttribute('role', 'status'); t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 2200);
  }

  function exportAll() {
    const out = {};
    for (const id of ids) {
      const d = id === state.puzzle ? state.decisions : loadLocal(id);
      if (Object.keys(d).length) out[id] = d;
    }
    return JSON.stringify(out, null, 1);
  }

  function cardHtml(it) {
    const v = verdict(it);
    const d = state.decisions[it.key];
    const body = it.kind === 'n'
      ? `<p class="def">${it.sense ? `(${h(it.sense)}) ` : ''}Looks related but is not: ${h(it.why)}.</p>`
      : `<p class="def">${it.definition ? h(it.definition) : '<span class="missing">No definition yet</span>'}</p>
         ${it.morphemes?.length ? `<ul class="parts" aria-label="Word parts">${it.morphemes.map((m) => `<li class="${m.root ? 'root' : ''}"><b>${h(m.part)}</b> ${h(m.meaning)}</li>`).join('')}</ul>` : ''}
         ${it.source ? `<p class="line"><b>Built from</b>${h(it.source)}</p>` : ''}
         <p class="line"><b>Path</b>${h(it.path)}</p>
         ${it.variants?.length ? `<p class="line"><b>Also accepted</b>${it.variants.map(h).join(', ')}</p>` : ''}`;
    return `
      <article class="entry" data-key="${h(it.key)}" data-v="${v ?? ''}">
        <div class="entry-head">
          <span class="word" lang="${h(it.lang)}">${h(it.word)}${it.gloss ? ` <span class="muted">(${h(it.gloss)})</span>` : ''}</span>
          <span class="tag">${h(langName(it.lang))}${it.kind === 'e' && it.tier !== 'core' ? ` · ${h(it.tier)}` : ''}</span>
        </div>
        ${body}
        <p class="line"><a class="link" target="_blank" rel="noopener" href="https://en.wiktionary.org/wiki/${encodeURIComponent(it.word)}#${encodeURIComponent(langName(it.lang))}">Look it up in Wiktionary</a></p>
        <div class="verdicts" role="group" aria-label="Your verdict on ${h(it.word)}">
          <button type="button" data-v="ok" aria-pressed="${v === 'ok'}">✓ Correct</button>
          <button type="button" data-v="fix" aria-pressed="${v === 'fix'}">✎ Fix it</button>
          <button type="button" data-v="remove" aria-pressed="${v === 'remove'}">✕ Remove</button>
        </div>
        ${v === 'fix' || v === 'remove' ? `<div class="note"><label for="n-${h(it.key)}">${v === 'fix' ? 'What should change?' : 'Why remove it? (optional)'}</label><textarea id="n-${h(it.key)}">${h(d?.note ?? '')}</textarea></div>` : ''}
      </article>`;
  }

  function drawStatus() {
    const el = root.querySelector('.status-saved');
    if (el) el.textContent = state.saved;
    const c = counts(state.puzzle, state.decisions);
    const bar = root.querySelector('.progress i');
    if (bar) bar.style.width = `${c.total ? (c.done / c.total) * 100 : 0}%`;
    const n = root.querySelector('.status-count');
    if (n) n.textContent = `${c.done} of ${c.total} checked`;
  }

  function draw() {
    const p = DATA.puzzles[state.puzzle];
    const all = items(state.puzzle);
    const langs = [...new Set(all.map((it) => it.lang))];
    const shown = all.filter((it) => (state.lang === 'all' || it.lang === state.lang)
      && (state.show === 'all' || (state.show === 'todo' ? !verdict(it) : verdict(it) === state.show)));
    const words = shown.filter((it) => it.kind === 'e');
    const lookalikes = shown.filter((it) => it.kind === 'n');
    root.innerHTML = `
      <h1>Review the word lists</h1>
      <p class="muted">Check each word against a source you trust. A puzzle can go public once every word in it is marked correct.</p>
      <div class="bar">
        <select id="f-puzzle" class="wide" aria-label="Puzzle">${ids.map((id) => {
          const c = counts(id, id === state.puzzle ? state.decisions : loadLocal(id));
          const r = DATA.puzzles[id].root ?? {};
          return `<option value="${h(id)}" ${id === state.puzzle ? 'selected' : ''}>${h(r.transliteration ?? id)} “${h(r.meaning ?? '')}” · ${c.done} of ${c.total}</option>`;
        }).join('')}</select>
        <select id="f-show" aria-label="Show">
          <option value="todo" ${state.show === 'todo' ? 'selected' : ''}>Still to check</option>
          <option value="all" ${state.show === 'all' ? 'selected' : ''}>Everything</option>
          <option value="fix" ${state.show === 'fix' ? 'selected' : ''}>Needs a fix</option>
          <option value="remove" ${state.show === 'remove' ? 'selected' : ''}>To remove</option>
          <option value="ok" ${state.show === 'ok' ? 'selected' : ''}>Correct</option>
        </select>
        <select id="f-lang" aria-label="Language">
          <option value="all">All languages</option>
          ${langs.map((l) => `<option value="${h(l)}" ${l === state.lang ? 'selected' : ''}>${h(langName(l))}</option>`).join('')}
        </select>
      </div>
      <div class="progress"><i></i></div>
      <div class="status"><span class="status-count"></span><span class="status-saved"></span><button type="button" class="link" id="copy">Copy my review</button></div>
      ${p.notes ? `<p class="line"><b>Notes</b>${h(Array.isArray(p.notes) ? p.notes.join(' ') : p.notes)}</p>` : ''}
      ${words.map(cardHtml).join('')}
      ${lookalikes.length ? `<h2 class="group">Lookalikes that are not related</h2>${lookalikes.map(cardHtml).join('')}` : ''}
      ${shown.length ? '' : `<p class="empty">${state.show === 'todo' ? 'Nothing left to check here.' : 'Nothing to show.'}</p>`}`;
    drawStatus();
  }

  root.addEventListener('change', (e) => {
    if (e.target.id === 'f-puzzle') {
      state.puzzle = e.target.value; state.lang = 'all'; state.decisions = loadLocal(state.puzzle);
      draw(); loadRemote(state.puzzle);
    } else if (e.target.id === 'f-show') { state.show = e.target.value; draw(); }
    else if (e.target.id === 'f-lang') { state.lang = e.target.value; draw(); }
  });
  root.addEventListener('input', (e) => {
    const card = e.target.closest('.entry');
    if (e.target.tagName !== 'TEXTAREA' || !card) return;
    const d = state.decisions[card.dataset.key];
    if (d) { d.note = e.target.value; saveLocal(); saveRemote(); }
  });
  root.addEventListener('click', async (e) => {
    if (e.target.id === 'copy') {
      const text = exportAll();
      try { await navigator.clipboard.writeText(text); toast('Review copied'); } catch { toast('Could not copy'); }
      return;
    }
    const btn = e.target.closest('.verdicts button');
    if (!btn) return;
    const card = btn.closest('.entry');
    const key = card.dataset.key;
    setVerdict(key, btn.dataset.v);
    // Redraw just this card, so the list does not jump while reviewing.
    const it = items(state.puzzle).find((x) => x.key === key);
    const tmp = document.createElement('div');
    tmp.innerHTML = cardHtml(it);
    card.replaceWith(tmp.firstElementChild);
    drawStatus();
    root.querySelector(`.entry[data-key="${CSS.escape(key)}"] textarea`)?.focus();
  });

  state.decisions = loadLocal(state.puzzle);
  draw();
  window.claude?.use?.('db').then((db) => {
    if (!db) return;
    state.db = db;
    loadRemote(state.puzzle);
  }, () => {});
})();
