/* ==========================================================
   table.js — render tabel WBS di panel kiri
   Edit inline: nama, tanggal mulai, durasi, progress, PJ.
   Event delegation supaya tetap hidup setelah re-render.
   ========================================================== */
const Table = (() => {
  let rowsEl = null;
  let handlers = {}; // { openDeps(id), confirmDelete(id) }

  const esc = s => String(s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  function init(container, h) {
    rowsEl = container;
    handlers = h || {};
    attachEvents();
  }

  function attachEvents() {
    /* ---- perubahan nilai (change = blur / enter) ---- */
    rowsEl.addEventListener('change', e => {
      const row = e.target.closest('.row');
      if (!row) return;
      const id = row.dataset.id;
      const t = Store.getTask(id);
      if (!t) return;
      const el = e.target;

      if (el.classList.contains('tname')) {
        Store.updateTask(id, { name: el.value.trim() || 'Tugas tanpa nama' });
      } else if (el.dataset.field === 'start') {
        Store.updateTask(id, { manualStart: el.value || null });
      } else if (el.dataset.field === 'duration') {
        const v = Math.max(0, parseInt(el.value, 10) || 0);
        Store.updateTask(id, { duration: v });
      } else if (el.dataset.field === 'progress') {
        const v = Math.min(100, Math.max(0, parseInt(el.value, 10) || 0));
        Store.updateTask(id, { progress: v });
      } else if (el.dataset.field === 'assignee') {
        Store.updateTask(id, { assignee: el.value.trim() });
      }
    });

    /* ---- klik tombol ---- */
    rowsEl.addEventListener('click', e => {
      const row = e.target.closest('.row');
      if (!row) return;
      const id = row.dataset.id;

      if (e.target.classList.contains('caret')) {
        const t = Store.getTask(id);
        if (t) Store.updateTask(id, { collapsed: !t.collapsed });
      } else if (e.target.classList.contains('add-sub')) {
        Store.addSubtask(id);
      } else if (e.target.classList.contains('del')) {
        if (handlers.confirmDelete) handlers.confirmDelete(id);
      } else if (e.target.classList.contains('dep-btn')) {
        if (handlers.openDeps) handlers.openDeps(id);
      }
    });
  }

  /* ---------- flatten pohon tugas (preorder, hormati collapsed) ---------- */
  function flatten(state) {
    const out = [];
    const walk = (parentId, prefix) => {
      const kids = state.tasks.filter(t => t.parentId === parentId);
      kids.forEach((t, i) => {
        const wbs = prefix ? `${prefix}.${i + 1}` : String(i + 1);
        out.push({ task: t, wbs });
        if (!t.collapsed) walk(t.id, wbs);
      });
    };
    walk(null, '');
    return out;
  }

  /* ---------- render ---------- */
  function render(rows, res) {
    // hapus baris lama; elemen penanda (svg/today/empty) tetap dipertahankan
    rowsEl.querySelectorAll('.row').forEach(n => n.remove());

    const frag = document.createDocumentFragment();

    for (const { task: t, wbs } of rows) {
      const i = res.info.get(t.id);
      const hasKids = res.isParent(t.id);
      const isMile = i.isMilestone;

      const row = document.createElement('div');
      row.className = 'row' + (hasKids ? ' group' : '');
      row.dataset.id = t.id;

      const depCount = t.deps.length;
      const startCell = hasKids
        ? `<span class="val-plain muted" title="Dihitung dari sub-tugas">${i.start}</span>`
        : `<input type="date" class="inp" data-field="start" value="${i.start}" title="Tanggal mulai (bisa digeser manual; ketergantungan tetap diprioritaskan)">`;

      const durCell = hasKids
        ? `<span class="val-plain muted">${i.duration} h</span>`
        : `<input type="number" class="inp num" data-field="duration" min="0" step="1" value="${t.duration}" title="Durasi hari (0 = milestone)">`;

      const progCell = hasKids
        ? `<span class="val-plain muted">${i.progress}%</span>`
        : `<input type="number" class="inp num" data-field="progress" min="0" max="100" step="5" value="${t.progress}" title="Progress 0-100">`;

      row.innerHTML = `
        <div class="row-left">
          <div class="cell cell-wbs" title="Work Breakdown Structure">${wbs}</div>
          <div class="cell cell-name">
            <button class="caret${hasKids ? '' : ' hidden'}" title="Buka/tutup">${t.collapsed ? '&#9654;' : '&#9660;'}</button>
            <input class="tname" value="${esc(t.name)}" title="${esc(t.name)}">
          </div>
          <div class="cell cell-start">${startCell}</div>
          <div class="cell cell-finish"><span class="val-plain">${i.finish}</span></div>
          <div class="cell cell-dur">${durCell}</div>
          <div class="cell cell-prog">${progCell}</div>
          <div class="cell cell-owner">
            <input class="inp" data-field="assignee" value="${esc(t.assignee)}" placeholder="—" title="Penanggung jawab">
          </div>
          <div class="cell cell-dep">
            <button class="dep-btn${depCount ? ' has' : ''}" title="Dependensi (tugas yang harus selesai lebih dulu)">${depCount || '–'}</button>
          </div>
          <div class="cell cell-act">
            <button class="mini add-sub" title="Tambah sub-tugas">+</button>
            <button class="mini del" title="Hapus tugas">&times;</button>
          </div>
        </div>
        <div class="row-right"></div>`;

      frag.appendChild(row);
    }

    rowsEl.appendChild(frag);
  }

  return { init, render, flatten };
})();
