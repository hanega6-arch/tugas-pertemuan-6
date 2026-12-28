/* ==========================================================
   store.js — model data, localStorage, ekspor/impor JSON
   Model tugas:
     { id, name, parentId|null, duration (hari, 0 = milestone),
       progress (0-100), assignee, deps: [taskId], manualStart: ISO|null,
       collapsed: bool }
   Tugas induk (punya anak) dijadikan ringkasan: tanggal & progress
   dihitung dari anak-anaknya oleh scheduler.
   ========================================================== */
const Store = (() => {
  const KEY = 'ganttProject.v1';
  let state = null;
  const listeners = [];
  let remoteReady = false;
  let remoteTimer = null;

  /* ---------- util tanggal (date lokal, tanpa timezone) ---------- */
  const pad = n => String(n).padStart(2, '0');
  const toISO = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseISO = s => {
    const [y, m, d] = String(s).split('-').map(Number);
    return new Date(y, (m || 1) - 1, d || 1);
  };
  const todayISO = () => toISO(new Date());
  const addDays = (iso, n) => {
    const d = parseISO(iso);
    d.setDate(d.getDate() + n);
    return toISO(d);
  };

  const uid = () =>
    't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  /* ---------- defaults ---------- */
  function defaultState() {
    return {
      projectName: 'Proyek Sistem Informasi',
      projectStart: todayISO(),
      tasks: []
    };
  }

  function newTask(props) {
    return Object.assign({
      id: uid(),
      name: 'Tugas baru',
      parentId: null,
      duration: 3,
      progress: 0,
      assignee: '',
      deps: [],
      manualStart: null,
      collapsed: false
    }, props || {});
  }

  /* ---------- persist ---------- */
  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch (e) {
      console.warn('Gagal menyimpan ke localStorage:', e);
    }
  }

  // Database MySQL melalui api.php; localStorage tetap menjadi cadangan offline.
  function queueRemoteSave() {
    if (!remoteReady) return;
    clearTimeout(remoteTimer);
    remoteTimer = setTimeout(async () => {
      try {
        const response = await fetch('api.php', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(state)
        });
        const result = await response.json();
        if (!response.ok || !result.ok) throw new Error(result.message || 'Gagal menyimpan ke database.');
        window.dispatchEvent(new CustomEvent('gantt:database-saved'));
      } catch (e) {
        console.warn('Sinkronisasi database gagal; data lokal tetap tersimpan:', e);
        window.dispatchEvent(new CustomEvent('gantt:database-error', { detail: e.message }));
      }
    }, 500);
  }

  async function loadRemote() {
    try {
      const response = await fetch('api.php', { cache: 'no-store' });
      const result = await response.json();
      if (!response.ok || !result.ok) throw new Error(result.message || 'Database belum siap.');
      remoteReady = true;
      if (result.state && Array.isArray(result.state.tasks)) {
        const remoteState = sanitize(result.state);
        // Jangan menimpa data lokal yang sudah ada dengan database baru yang masih kosong.
        if (remoteState.tasks.length === 0 && state.tasks.length > 0) {
          queueRemoteSave();
          return { connected: true, hasState: false };
        }
        state = remoteState;
        save();
        listeners.forEach(fn => { try { fn(state); } catch (e) { console.error(e); } });
      } else {
        queueRemoteSave();
      }
      return { connected: true, hasState: !!result.state };
    } catch (e) {
      remoteReady = false;
      console.warn('Database belum terhubung; menggunakan localStorage:', e);
      return { connected: false, message: e.message };
    }
  }

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return sanitize(parsed);
    } catch (e) {
      console.warn('Gagal memuat data tersimpan:', e);
      return null;
    }
  }

  /* ---------- sanitasi (dipakai load & impor) ---------- */
  function sanitize(data) {
    if (!data || typeof data !== 'object' || !Array.isArray(data.tasks)) {
      throw new Error('Format data tidak valid: field "tasks" tidak ditemukan.');
    }
    const clean = defaultState();
    clean.projectName = String(data.projectName || clean.projectName);
    clean.projectStart = /^\d{4}-\d{2}-\d{2}$/.test(data.projectStart || '')
      ? data.projectStart : todayISO();

    const seen = new Set();
    const tasks = [];
    for (const t of data.tasks) {
      if (!t || typeof t !== 'object') continue;
      let id = typeof t.id === 'string' && t.id && !seen.has(t.id) ? t.id : uid();
      seen.add(id);
      const dur = Number(t.duration);
      const prog = Number(t.progress);
      tasks.push({
        id,
        name: String(t.name || 'Tugas').slice(0, 200),
        parentId: typeof t.parentId === 'string' ? t.parentId : null,
        duration: Number.isFinite(dur) ? Math.max(0, Math.round(dur)) : 1,
        progress: Number.isFinite(prog) ? Math.min(100, Math.max(0, Math.round(prog))) : 0,
        assignee: String(t.assignee || '').slice(0, 80),
        deps: Array.isArray(t.deps) ? t.deps.filter(x => typeof x === 'string') : [],
        manualStart: /^\d{4}-\d{2}-\d{2}$/.test(t.manualStart || '') ? t.manualStart : null,
        collapsed: !!t.collapsed
      });
    }
    // buang dependensi & parent yang menggantung
    const ids = new Set(tasks.map(t => t.id));
    for (const t of tasks) {
      if (t.parentId && !ids.has(t.parentId)) t.parentId = null;
      t.deps = t.deps.filter(d => ids.has(d) && d !== t.id);
    }
    clean.tasks = tasks;
    return clean;
  }

  /* ---------- query ---------- */
  const getTask = id => state.tasks.find(t => t.id === id) || null;
  const childrenOf = id => state.tasks.filter(t => t.parentId === id);

  function isDescendant(candidateId, ancestorId) {
    let cur = getTask(candidateId);
    while (cur && cur.parentId) {
      if (cur.parentId === ancestorId) return true;
      cur = getTask(cur.parentId);
    }
    return false;
  }

  /* ---------- mutations ---------- */
  function commit() {
    save();
    queueRemoteSave();
    listeners.forEach(fn => { try { fn(state); } catch (e) { console.error(e); } });
  }

  function init() {
    try {
      state = load() || defaultState();
    } catch (e) {
      state = defaultState();
    }
    return state;
  }

  function subscribe(fn) { listeners.push(fn); }

  function addTask(props) {
    const t = newTask(Object.assign({ name: 'Tugas baru' }, props));
    state.tasks.push(t);
    commit();
    return t;
  }

  function addSubtask(parentId) {
    const parent = getTask(parentId);
    const t = newTask({
      name: 'Sub-tugas baru',
      parentId,
      duration: 2,
      manualStart: parent ? parent.manualStart : null
    });
    state.tasks.push(t);
    if (parent) parent.collapsed = false;
    commit();
    return t;
  }

  function updateTask(id, patch) {
    const t = getTask(id);
    if (!t) return;
    Object.assign(t, patch);
    commit();
  }

  function deleteTask(id) {
    // hapus beserta seluruh sub-tugas
    const toDelete = new Set([id]);
    let grew = true;
    while (grew) {
      grew = false;
      for (const t of state.tasks) {
        if (t.parentId && toDelete.has(t.parentId) && !toDelete.has(t.id)) {
          toDelete.add(t.id);
          grew = true;
        }
      }
    }
    state.tasks = state.tasks.filter(t => !toDelete.has(t.id));
    // bersihkan dependensi yang menggantung
    for (const t of state.tasks) {
      t.deps = t.deps.filter(d => !toDelete.has(d));
    }
    commit();
  }

  function setProject(patch) {
    Object.assign(state, patch);
    commit();
  }

  function clearAll() {
    state.tasks = [];
    state.projectStart = todayISO();
    commit();
  }

  /* ---------- ekspor / impor ---------- */
  function exportJSON() {
    return JSON.stringify({
      app: 'gantt-project',
      version: 1,
      exportedAt: new Date().toISOString(),
      projectName: state.projectName,
      projectStart: state.projectStart,
      tasks: state.tasks
    }, null, 2);
  }

  function importJSON(text) {
    const parsed = JSON.parse(text); // lempar SyntaxError ke pemanggil
    state = sanitize(parsed);
    commit();
    return state;
  }

  /* ---------- data contoh ---------- */
  function sampleTasks() {
    const base = null; // semua dijadwalkan otomatis dari projectStart
    const T = (name, duration, progress, assignee, deps, manualStart) => ({
      name, duration, progress, assignee, deps: deps || [], manualStart: base || manualStart || null
    });
    // dibangun berurutan agar id bisa dirujuk: pakai index sementara
    const plan = [
      { key: 'a', parent: true, data: T('1. Analisis Kebutuhan', 0, 0, 'Kelompok 3') },
      { key: 'a1', parent: false, data: T('Wawancara Pengguna', 3, 100, 'Andi', []) },
      { key: 'a2', parent: false, data: T('Observasi Sistem Berjalan', 2, 100, 'Budi', ['a1']) },
      { key: 'a3', parent: false, data: T('Dokumen RPS / RKD', 3, 70, 'Citra', ['a2']) },
      { key: 'd', parent: true, data: T('2. Desain', 0, 0, 'Kelompok 3') },
      { key: 'd1', parent: false, data: T('Desain ERD & Diagram Alir', 3, 30, 'Citra', ['a3']) },
      { key: 'd2', parent: false, data: T('Desain UI/UX', 4, 0, 'Dewi', ['d1']) },
      { key: 'd3', parent: false, data: T('Review Desain', 1, 0, 'Kelompok 3', ['d2']) },
      { key: 'i', parent: true, data: T('3. Implementasi', 0, 0, 'Kelompok 3') },
      { key: 'i1', parent: false, data: T('Setup Environment', 2, 0, 'Andi', ['d3']) },
      { key: 'i2', parent: false, data: T('Pengodingan Modul Utama', 7, 0, 'Budi', ['i1']) },
      { key: 'i3', parent: false, data: T('Integrasi Database', 3, 0, 'Andi', ['i2']) },
      { key: 'p', parent: true, data: T('4. Pengujian', 0, 0, 'Kelompok 3') },
      { key: 'p1', parent: false, data: T('Unit Test', 3, 0, 'Dewi', ['i3']) },
      { key: 'p2', parent: false, data: T('User Acceptance Test', 2, 0, 'Citra', ['p1']) },
      { key: 'm1', parent: false, data: T('Serah Terima Proyek', 0, 0, 'Kelompok 3', ['p2']) }
    ];
    const ids = {};
    return plan.map(p => {
      const t = newTask(Object.assign({}, p.data, { parentId: null }));
      ids[p.key] = t.id;
      return { p, t };
    }).map(({ p, t }) => {
      t.deps = p.data.deps.map(k => ids[k]);
      t.parentId = p.parent
        ? null
        : (p.key[0] === 'a' ? ids['a']
          : p.key[0] === 'd' ? ids['d']
          : p.key[0] === 'i' ? ids['i']
          : ids['p']);
      // milestone
      if (p.key === 'm1') { t.duration = 0; t.parentId = null; }
      return t;
    });
  }

  function loadSample() {
    state.projectName = 'Proyek Pengembangan Sistem Informasi';
    state.projectStart = todayISO();
    state.tasks = sampleTasks();
    commit();
  }

  return {
    init, subscribe, commit,
    getState: () => state,
    getTask, childrenOf, isDescendant,
    addTask, addSubtask, updateTask, deleteTask, setProject, clearAll,
    exportJSON, importJSON, loadSample, loadRemote,
    todayISO, parseISO, toISO, addDays, uid, newTask
  };
})();
