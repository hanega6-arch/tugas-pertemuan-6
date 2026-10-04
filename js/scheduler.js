/* ==========================================================
   scheduler.js — penjadwalan otomatis
   - Topological sort dependensi (Finish-to-Start)
   - Hitung tanggal mulai/selesai setiap tugas
   - Tugas induk dirangkum dari anak-anaknya (summary)
   - Backward pass untuk jalur kritis (critical path)
   ========================================================== */
const Scheduler = (() => {

  const P = Store.parseISO;
  const ISO = Store.toISO;
  const addDays = Store.addDays;

  const dayDiff = (a, b) => Math.round((P(b) - P(a)) / 86400000); // b - a, dalam hari

  function compute(state) {
    const tasks = state.tasks;
    const map = new Map(tasks.map(t => [t.id, t]));
    const warnings = [];

    /* ---------- peta anak & kedalaman ---------- */
    const children = new Map();
    for (const t of tasks) {
      if (t.parentId && map.has(t.parentId)) {
        if (!children.has(t.parentId)) children.set(t.parentId, []);
        children.get(t.parentId).push(t);
      }
    }
    const isParent = id => (children.get(id) || []).length > 0;

    const depth = new Map();
    const depthOf = t => {
      if (depth.has(t.id)) return depth.get(t.id);
      depth.set(t.id, 0); // penanda kunjung, cegah loop parent cycle
      let d = 0;
      if (t.parentId && map.has(t.parentId)) d = depthOf(map.get(t.parentId)) + 1;
      depth.set(t.id, d);
      return d;
    };
    tasks.forEach(depthOf);

    /* ---------- topological sort dependensi ---------- */
    const indeg = new Map();
    const succ = new Map(); // id -> [id]
    for (const t of tasks) {
      const deps = t.deps.filter(d => map.has(d) && d !== t.id);
      indeg.set(t.id, deps.length);
      for (const d of deps) {
        if (!succ.has(d)) succ.set(d, []);
        succ.get(d).push(t.id);
      }
    }
    const queue = tasks.filter(t => indeg.get(t.id) === 0).map(t => t.id);
    const order = [];
    while (queue.length) {
      const id = queue.shift();
      order.push(id);
      for (const s of (succ.get(id) || [])) {
        indeg.set(s, indeg.get(s) - 1);
        if (indeg.get(s) === 0) queue.push(s);
      }
    }
    if (order.length < tasks.length) {
      // sisa = bagian dari siklus → pakai urutan asli & beri peringatan
      const seen = new Set(order);
      for (const t of tasks) if (!seen.has(t.id)) order.push(t.id);
      warnings.push('Terdapat dependency siklik — urutan terdekat yang dipakai.');
    }

    /* ---------- forward pass: jadwal langsung ---------- */
    const direct = new Map();
    for (const id of order) {
      const t = map.get(id);
      let start = t.manualStart || state.projectStart;
      for (const d of t.deps) {
        const ds = direct.get(d);
        if (!ds) continue;
        const after = addDays(ds.finish, 1);
        if (after > start) start = after;
      }
      const dur = Math.max(0, t.duration);
      direct.set(t.id, { start, finish: addDays(start, Math.max(dur - 1, 0)) });
    }

    /* ---------- agregasi tugas induk (depth desc) ---------- */
    const parents = tasks.filter(t => isParent(t.id))
      .sort((a, b) => depth.get(b.id) - depth.get(a.id));

    const info = new Map(); // id -> {start, finish, duration, progress, isParent, isMilestone}
    for (const t of tasks) {
      info.set(t.id, {
        start: direct.get(t.id).start,
        finish: direct.get(t.id).finish,
        duration: Math.max(0, t.duration),
        progress: t.progress,
        isParent: isParent(t.id),
        isMilestone: !isParent(t.id) && t.duration === 0,
        critical: false
      });
    }
    for (const t of parents) {
      const kids = children.get(t.id);
      let start = info.get(kids[0].id).start;
      let finish = start;
      let wSum = 0, pSum = 0;
      for (const k of kids) {
        const ki = info.get(k.id);
        if (ki.start < start) start = ki.start;
        if (ki.finish > finish) finish = ki.finish;
        const w = Math.max(1, ki.duration);
        wSum += w;
        pSum += w * ki.progress;
      }
      const pi = info.get(t.id);
      pi.start = start;
      pi.finish = finish;
      pi.duration = dayDiff(start, finish) + 1;
      pi.progress = wSum ? Math.round(pSum / wSum) : 0;
    }

    /* ---------- backward pass: jalur kritis ---------- */
    let projectEnd = null;
    for (const i of info.values()) {
      if (projectEnd === null || i.finish > projectEnd) projectEnd = i.finish;
    }
    const latest = new Map(); // id -> latestStart
    for (let i = order.length - 1; i >= 0; i--) {
      const id = order[i];
      const t = map.get(id);
      const i0 = info.get(id);
      const s = (succ.get(id) || []).filter(x => map.has(x));
      let latestFinish;
      if (s.length) {
        latestFinish = null;
        for (const sid of s) {
          const ls = latest.get(sid);
          if (ls === undefined) continue;
          const cand = addDays(ls, -1);
          if (latestFinish === null || cand < latestFinish) latestFinish = cand;
        }
        if (latestFinish === null) latestFinish = projectEnd;
      } else {
        latestFinish = projectEnd;
      }
      // durasi >= 1: start = finish - (dur-1); milestone (0): start = finish
      const lag = i0.duration > 0 ? i0.duration - 1 : 0;
      latest.set(id, addDays(latestFinish, -lag));
    }
    // leaf / non-ringkasan: slack <= 0 → kritis
    for (const t of tasks) {
      const i0 = info.get(t.id);
      if (i0.isParent) continue;
      if (i0.duration < 1) { i0.critical = false; continue; }
      const slack = dayDiff(i0.start, latest.get(t.id));
      i0.critical = slack <= 0;
    }
    // induk kritis jika semua anaknya kritis
    for (const t of parents) {
      const kids = children.get(t.id);
      info.get(t.id).critical = kids.every(k => info.get(k.id).critical);
    }

    /* ---------- ringkasan proyek ---------- */
    let pStart = null, pFinish = null;
    for (const i of info.values()) {
      if (pStart === null || i.start < pStart) pStart = i.start;
      if (pFinish === null || i.finish > pFinish) pFinish = i.finish;
    }
    const leaves = tasks.filter(t => !isParent(t.id));
    const progress = leaves.length
      ? Math.round(leaves.reduce((s, t) => s + info.get(t.id).progress, 0) / leaves.length)
      : 0;

    const today = Store.todayISO();
    for (const t of tasks) {
      const i0 = info.get(t.id);
      i0.late = !i0.isParent && i0.finish < today && t.progress < 100;
    }

    return {
      info,            // Map id -> {start, finish, duration, progress, isParent, isMilestone, critical, late}
      children,
      isParent,
      warnings,
      project: {
        start: pStart,          // null bila tidak ada tugas
        finish: pFinish,
        duration: pStart ? dayDiff(pStart, pFinish) + 1 : 0,
        progress,
        count: tasks.length,
        criticalCount: tasks.filter(t => info.get(t.id).critical && !info.get(t.id).isParent).length
      },
      dayDiff
    };
  }

  return { compute, dayDiff };
})();
