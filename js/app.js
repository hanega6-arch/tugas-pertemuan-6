/* ==========================================================
   app.js — controller: koordinasi Store, Scheduler, Table, Gantt
   ========================================================== */
(() => {
  const $ = id => document.getElementById(id);

  const refs = {
    workspace: $('workspace'),
    wsGrid: $('wsGrid'),
    monthRow: $('monthRow'),
    dayRow: $('dayRow'),
    rows: $('rows'),
    depLayer: $('depLayer'),
    todayLine: $('todayLine'),
    todayFlag: $('todayFlag')
  };

  let lastWarn = '';

  /* ================= TOAST ================= */
  function toast(msg, kind) {
    const el = document.createElement('div');
    el.className = 'toast' + (kind ? ' ' + kind : '');
    el.textContent = msg;
    $('toastWrap').appendChild(el);
    setTimeout(() => {
      el.style.transition = 'opacity .3s';
      el.style.opacity = '0';
      setTimeout(() => el.remove(), 320);
    }, 3200);
  }

  /* ================= KONFIRMASI ================= */
  let confirmResolve = null;
  function confirmDlg(title, text) {
    $('confirmTitle').textContent = title;
    $('confirmText').textContent = text;
    $('confirmModal').hidden = false;
    return new Promise(res => { confirmResolve = res; });
  }
  function closeConfirm(answer) {
    $('confirmModal').hidden = true;
    if (confirmResolve) { confirmResolve(answer); confirmResolve = null; }
  }

  /* ================= RENDER ================= */
  function render() {
    // rekam fokus saat ini agar edit inline tidak terputus saat re-render
    const ae = document.activeElement;
    let keep = null;
    if (ae && ae.closest && ae.closest('#rows')) {
      const r = ae.closest('.row');
      if (r) {
        keep = {
          id: r.dataset.id,
          field: (ae.dataset && ae.dataset.field) ? ae.dataset.field
            : (ae.classList && ae.classList.contains('tname') ? 'tname' : null)
        };
      }
    }

    const state = Store.getState();
    const res = Scheduler.compute(state);
    const rows = Table.flatten(state);

    Table.render(rows, res);
    Gantt.render(rows, res);

    $('emptyState').hidden = state.tasks.length > 0;

    // statistik
    $('stTasks').textContent = res.project.count;
    $('stProgress').textContent = res.project.progress + '%';
    $('stDuration').textContent = res.project.duration + ' hari';
    $('stRange').textContent = res.project.start
      ? `${res.project.start} → ${res.project.finish}` : '—';
    $('zoomLabel').textContent = Gantt.getZoomPx() + ' px/hari';

    // pulihkan fokus ke sel yang sama
    if (keep && keep.field) {
      const row = refs.rows.querySelector(`.row[data-id="${keep.id}"]`);
      const el = row && (keep.field === 'tname'
        ? row.querySelector('.tname')
        : row.querySelector(`[data-field="${keep.field}"]`));
      if (el && el.focus) {
        el.focus();
        if (el.select && (el.type === 'text' || el.type === 'number')) el.select();
      }
    }

    // peringatan scheduler (mis. dependency siklik)
    const w = res.warnings.join('|');
    if (w && w !== lastWarn) toast(res.warnings[0], 'error');
    lastWarn = w;
  }

  /* ================= MODAL DEPENDENSI ================= */
  let depTargetId = null;

  function openDeps(id) {
    const state = Store.getState();
    const target = Store.getTask(id);
    if (!target) return;
    depTargetId = id;

    const isSummary = x => state.tasks.some(c => c.parentId === x.id);
    const items = state.tasks.filter(x => x.id !== id);

    if (!items.length) {
      $('depList').innerHTML = '<p class="modal-empty">Belum ada tugas lain untuk dijadikan dependensi.</p>';
    } else {
      $('depList').innerHTML = items.map(x => {
        const descendant = Store.isDescendant(x.id, id);
        const summary = isSummary(x);
        const dis = descendant || summary;
        const reason = descendant ? 'sub-tugas dari tugas ini' : (summary ? 'ringkasan' : '');
        const checked = target.deps.includes(x.id) ? 'checked' : '';
        return `<label class="dep-item${dis ? ' disabled' : ''}">
          <input type="checkbox" value="${x.id}" ${checked} ${dis ? 'disabled title="' + reason + '"' : ''}>
          <span>${escapeHtml(x.name)}</span>
          <span class="dep-meta">${dis ? reason : x.duration + ' hari'}</span>
        </label>`;
      }).join('');
    }

    $('depModalTitle').textContent = `Dependensi — ${target.name}`;
    $('depModal').hidden = false;
  }

  function closeDeps() {
    $('depModal').hidden = true;
    depTargetId = null;
  }

  function saveDeps() {
    if (!depTargetId) return closeDeps();
    const boxes = Array.from($('depList').querySelectorAll('input[type=checkbox]'));
    const chosen = [];
    let rejected = 0;

    for (const b of boxes) {
      if (!b.checked) continue;
      const cand = [...chosen, b.value];
      if (cycleExists(depTargetId, cand)) { rejected++; continue; }
      chosen.push(b.value);
    }

    Store.updateTask(depTargetId, { deps: chosen });
    if (rejected) toast(`${rejected} dependensi dibatalkan karena menciptakan siklus.`, 'error');
    else toast('Dependensi disimpan.', 'ok');
    closeDeps();
  }

  /* apakah targetId → deps → ... kembali ke targetId? */
  function cycleExists(targetId, deps) {
    const seen = new Set();
    const stack = [...deps];
    while (stack.length) {
      const id = stack.pop();
      if (id === targetId) return true;
      if (seen.has(id)) continue;
      seen.add(id);
      const t = Store.getTask(id);
      if (t) stack.push(...t.deps);
    }
    return false;
  }

  function escapeHtml(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  /* ================= EKSPOR / IMPOR ================= */
  function doExport() {
    try {
      const blob = new Blob([Store.exportJSON()], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'proyek-gantt.json';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast('Proyek diekspor ke proyek-gantt.json', 'ok');
    } catch (e) {
      toast('Gagal mengekspor: ' + e.message, 'error');
    }
  }

  function doImport(file) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        Store.importJSON(String(reader.result));
        toast('Proyek berhasil diimpor.', 'ok');
      } catch (e) {
        toast('Impor gagal: ' + e.message, 'error');
      }
    };
    reader.onerror = () => toast('Gagal membaca file.', 'error');
    reader.readAsText(file);
  }

  /* ================= FORM TAMBAH TUGAS ================= */
  function openTaskModal() {
    const today = Store.todayISO();
    clearTaskErrors();
    $('fName').value = '';
    $('fStart').value = today;
    $('fDur').value = '3';
    $('fEnd').value = Store.addDays(today, 2);
    $('fProg').value = '0';
    $('fOwner').value = '';
    renderDepOptions([]);
    $('taskModal').hidden = false;
    setTimeout(() => $('fName').focus(), 0);
  }

  function closeTaskModal() {
    $('taskModal').hidden = true;
  }

  function renderDepOptions(checked) {
    const st = Store.getState();
    // hanya tugas tanpa anak (bukan ringkasan) yang boleh jadi predecessor
    const items = st.tasks.filter(x => !st.tasks.some(c => c.parentId === x.id));
    const set = new Set(checked || []);
    if (!items.length) {
      $('fDeps').innerHTML =
        '<span class="fld-hint">Belum ada tugas lain untuk dijadikan predecessor.</span>';
      return;
    }
    $('fDeps').innerHTML = items.map(x => `
      <label class="dep-opt">
        <input type="checkbox" value="${x.id}" ${set.has(x.id) ? 'checked' : ''}>
        <span>${escapeHtml(x.name)}</span>
      </label>`).join('');
  }

  function clearTaskErrors() {
    ['errName', 'errStart', 'errDur', 'errEnd', 'errProg'].forEach(i => { $(i).hidden = true; });
    ['fName', 'fStart', 'fDur', 'fEnd', 'fProg'].forEach(i => $(i).classList.remove('invalid'));
    $('taskError').hidden = true;
  }

  function setTaskError(errId, fieldId, msg) {
    $(errId).textContent = msg;
    $(errId).hidden = false;
    $(fieldId).classList.add('invalid');
  }

  /* durasi -> tanggal selesai (durasi 0 = milestone: selesai = mulai) */
  function syncEndFromDur() {
    const s = $('fStart').value;
    const durRaw = $('fDur').value.trim();
    const d = parseInt(durRaw, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(s) && /^\d+$/.test(durRaw) && d <= 3650) {
      $('fEnd').value = Store.addDays(s, Math.max(d, 1) - 1);
    }
  }

  /* tanggal selesai -> durasi */
  function syncDurFromEnd() {
    const s = $('fStart').value;
    const e = $('fEnd').value;
    if (/^\d{4}-\d{2}-\d{2}$/.test(s) && /^\d{4}-\d{2}-\d{2}$/.test(e)) {
      const diff = Scheduler.dayDiff(s, e);
      if (diff >= 0 && diff <= 3650) $('fDur').value = diff + 1;
    }
  }

  /* validasi form — kembalikan values bila valid, null bila tidak */
  function validateTaskForm() {
    clearTaskErrors();
    let ok = true;

    const name = $('fName').value.trim();
    const start = $('fStart').value;
    const durRaw = $('fDur').value.trim();
    const end = $('fEnd').value;
    const progRaw = $('fProg').value.trim();

    if (!name) {
      setTaskError('errName', 'fName', 'Nama tugas wajib diisi.');
      ok = false;
    }

    const startOk = /^\d{4}-\d{2}-\d{2}$/.test(start);
    if (!startOk) {
      setTaskError('errStart', 'fStart', 'Tanggal mulai wajib diisi.');
      ok = false;
    }

    const durOk = /^\d{1,4}$/.test(durRaw) && parseInt(durRaw, 10) <= 3650;
    if (!durOk) {
      setTaskError('errDur', 'fDur', 'Durasi harus bilangan bulat 0–3650.');
      ok = false;
    }

    if (end && !/^\d{4}-\d{2}-\d{2}$/.test(end)) {
      setTaskError('errEnd', 'fEnd', 'Format tanggal selesai tidak valid.');
      ok = false;
    } else if (startOk && end && Scheduler.dayDiff(start, end) < 0) {
      setTaskError('errEnd', 'fEnd', 'Tanggal selesai tidak boleh sebelum tanggal mulai.');
      ok = false;
    }

    const progOk = /^\d{1,3}$/.test(progRaw) && parseInt(progRaw, 10) <= 100;
    if (!progOk) {
      setTaskError('errProg', 'fProg', 'Progress harus angka 0–100.');
      ok = false;
    }

    if (!ok) {
      $('taskError').hidden = false; // ada data tidak valid → tidak disimpan
      return null;
    }

    // lengkapi tanggal selesai bila dikosongkan (sumber kebenaran = durasi)
    if (!end) $('fEnd').value = Store.addDays(start, Math.max(parseInt(durRaw, 10), 1) - 1);

    // predecessor: hanya id tugas yang masih valid (tugas baru belum bisa berada di siklus)
    const deps = Array.from($('fDeps').querySelectorAll('input[type=checkbox]:checked'))
      .map(b => b.value)
      .filter(id => Store.getTask(id));

    return {
      name,
      manualStart: start,
      duration: parseInt(durRaw, 10),
      progress: parseInt(progRaw, 10),
      assignee: $('fOwner').value.trim(),
      deps
    };
  }

  function saveTaskForm() {
    const values = validateTaskForm();
    if (!values) return;

    const t = Store.addTask(values); // commit → render otomatis (tabel + Gantt)
    closeTaskModal();
    toast(`Tugas "${t.name}" ditambahkan.`, 'ok');

    const row = refs.rows.querySelector(`.row[data-id="${t.id}"]`);
    if (row && row.scrollIntoView) row.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }

  /* ================= TOOLBAR ================= */
  function wireToolbar() {
    $('btnAddTask').onclick = openTaskModal;

    // form tambah tugas
    $('taskClose').onclick = closeTaskModal;
    $('taskCancel').onclick = closeTaskModal;
    $('taskSave').onclick = saveTaskForm;
    $('taskModal').addEventListener('click', e => {
      if (e.target === $('taskModal')) closeTaskModal();
    });
    $('fStart').addEventListener('change', syncEndFromDur);
    $('fDur').addEventListener('change', syncEndFromDur);
    $('fEnd').addEventListener('change', syncDurFromEnd);
    // Enter pada input (bukan checkbox) = Simpan
    $('taskModal').addEventListener('keydown', e => {
      if (e.key === 'Enter' && e.target.tagName === 'INPUT' && e.target.type !== 'checkbox') {
        e.preventDefault();
        saveTaskForm();
      }
    });
    // bersihkan penanda error saat diketik ulang
    [['fName', 'errName'], ['fStart', 'errStart'], ['fDur', 'errDur'],
     ['fEnd', 'errEnd'], ['fProg', 'errProg']].forEach(pair => {
      $(pair[0]).addEventListener('input', () => {
        $(pair[0]).classList.remove('invalid');
        $(pair[1]).hidden = true;
        $('taskError').hidden = true;
      });
    });

    $('btnSample').onclick = async () => {
      const st = Store.getState();
      if (st.tasks.length) {
        const ok = await confirmDlg('Muat Data Contoh?',
          'Data proyek saat ini akan ditimpa dengan data contoh. Lanjutkan?');
        if (!ok) return;
      }
      Store.loadSample();
      toast('Data contoh dimuat.', 'ok');
      Gantt.scrollToToday();
    };

    $('btnClear').onclick = async () => {
      if (!Store.getState().tasks.length) return;
      const ok = await confirmDlg('Hapus Semua Tugas?',
        'Seluruh tugas akan dihapus permanen dari penyimpanan lokal.');
      if (ok) { Store.clearAll(); toast('Semua tugas dihapus.'); }
    };

    $('btnZoomIn').onclick = () => Gantt.zoom(1);   // refresh dari dalam Gantt
    $('btnZoomOut').onclick = () => Gantt.zoom(-1);
    $('btnToday').onclick = () => Gantt.scrollToToday();

    $('chkCritical').onchange = e => {
      Gantt.setShowCritical(e.target.checked);
      render();
      const n = Store.getState().tasks.length;
      if (e.target.checked && n) {
        const res = Scheduler.compute(Store.getState());
        toast(`Jalur kritis: ${res.project.criticalCount} tugas`);
      }
    };

    $('btnExport').onclick = doExport;
    $('btnImport').onclick = () => $('fileImport').click();
    $('fileImport').onchange = e => {
      const f = e.target.files && e.target.files[0];
      if (f) doImport(f);
      e.target.value = '';
    };

    // modal dependensi
    $('depClose').onclick = closeDeps;
    $('depCancel').onclick = closeDeps;
    $('depSave').onclick = saveDeps;
    $('depModal').addEventListener('click', e => {
      if (e.target === $('depModal')) closeDeps();
    });

    // modal konfirmasi
    $('confirmYes').onclick = () => closeConfirm(true);
    $('confirmNo').onclick = () => closeConfirm(false);

    document.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        if (!$('taskModal').hidden) closeTaskModal();
        else if (!$('depModal').hidden) closeDeps();
        else if (!$('confirmModal').hidden) closeConfirm(false);
      }
    });
  }

  /* ================= INIT ================= */
  async function init() {
    const firstRun = !localStorage.getItem('ganttProject.v1');
    Store.init();
    const remote = await Store.loadRemote();
    if (firstRun && !Store.getState().tasks.length && !remote.connected) {
      Store.loadSample(); // sekali jalan: isi data contoh agar langsung terlihat
    }

    Table.init(refs.rows, {
      openDeps,
      confirmDelete: async id => {
        const t = Store.getTask(id);
        if (!t) return;
        const kids = Store.childrenOf(id);
        const ok = await confirmDlg('Hapus Tugas?',
          kids.length
            ? `"${t.name}" dan ${kids.length} sub-tugas di dalamnya akan dihapus.`
            : `"${t.name}" akan dihapus.`);
        if (ok) { Store.deleteTask(id); toast('Tugas dihapus.'); }
      }
    });

    Gantt.init(refs, { refresh: render });

    Store.subscribe(render);
    wireToolbar();
    render();
    Gantt.scrollToToday();
    if (remote.connected) toast('Database MySQL terhubung. Perubahan disimpan ke server.', 'ok');
    else toast('Database belum dikonfigurasi. Data sementara disimpan di perangkat ini.', 'error');
  }

  document.addEventListener('DOMContentLoaded', init);
})();
