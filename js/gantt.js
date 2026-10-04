/* ==========================================================
   gantt.js — render diagram Gantt
   - Header timeline (bulan + hari), weekend & penanda hari ini
   - Batang tugas (ringkasan / normal / milestone / kritis)
   - Garis dependency (SVG) + drag & resize batang
   ========================================================== */
const Gantt = (() => {
  const ROW_H = 34;
  const LEVELS = [6, 10, 16, 24, 32]; // px per hari
  const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

  let els = {};          // { workspace, wsGrid, monthRow, dayRow, rows, depLayer, todayLine, todayFlag }
  let handlers = {};     // { refresh(), zoomLabel(px) }
  let zi = 2;            // indeks zoom default = 16px
  let showCritical = false;
  let cache = null;      // { rows, res, range, colw } — terakhir dirender

  const colw = () => LEVELS[zi];

  function init(refs, h) {
    els = refs;
    handlers = h || {};
    attachDrag();
  }

  function setShowCritical(v) { showCritical = !!v; }

  /* ---------- rentang waktu ---------- */
  function computeRange(state, res) {
    const today = Store.todayISO();
    let min = today, max = today;
    for (const t of state.tasks) {
      const i = res.info.get(t.id);
      if (i.start < min) min = i.start;
      if (i.finish > max) max = i.finish;
    }
    // jaga agar rentang tetap wajar (tanggal ekstrem tidak menggantungkan UI)
    const LIM = 3650; // ±10 tahun
    if (Scheduler.dayDiff(today, max) > LIM) max = Store.addDays(today, LIM);
    if (Scheduler.dayDiff(min, today) > LIM) min = Store.addDays(today, -LIM);
    // pad + ratakan ke Senin / Minggu agar gradasi weekend sejajar
    let d = Store.parseISO(Store.addDays(min, -7));
    while (d.getDay() !== 1) d.setDate(d.getDate() - 1);
    const start = Store.toISO(d);

    d = Store.parseISO(Store.addDays(max, 14));
    while (d.getDay() !== 0) d.setDate(d.getDate() + 1);
    const end = Store.toISO(d);

    return { start, end, totalDays: Scheduler.dayDiff(start, end) + 1 };
  }

  /* ---------- render utama ---------- */
  function render(rows, res) {
    const state = Store.getState();
    const cw = colw();
    const range = computeRange(state, res);
    const laneW = range.totalDays * cw;
    const today = Store.todayISO();
    const todayIdx = Scheduler.dayDiff(range.start, today);

    els.wsGrid.style.setProperty('--colw', cw + 'px');
    els.wsGrid.style.setProperty('--lane-w', laneW + 'px');

    renderHeader(range, cw, today, todayIdx, laneW);
    renderBars(rows, res, range, cw);
    renderDeps(rows, res, range, cw, laneW);
    renderToday(todayIdx, cw);

    cache = { rows, res, range, colw: cw };
  }

  /* ---------- header timeline ---------- */
  function renderHeader(range, cw, today, todayIdx, laneW) {
    // baris bulan
    let html = '';
    let idx = 0;
    let d = Store.parseISO(range.start);
    let first = true;
    while (idx < range.totalDays) {
      const y = d.getFullYear(), m = d.getMonth();
      let days = 0;
      const probe = new Date(d.getTime());
      while (idx + days < range.totalDays &&
             probe.getFullYear() === y && probe.getMonth() === m) {
        days++;
        probe.setDate(probe.getDate() + 1);
      }
      const label = (first || m === 0) ? `${BULAN[m]} ${y}` : BULAN[m];
      html += `<div class="month-cell" style="width:${days * cw}px" title="${BULAN[m]} ${y}">${label}</div>`;
      idx += days;
      d = probe;
      first = false;
    }
    els.monthRow.innerHTML = html;

    // baris hari
    let dh = '';
    d = Store.parseISO(range.start);
    for (let k = 0; k < range.totalDays; k++) {
      const dow = d.getDay();
      const cls = ['day-cell'];
      if (dow === 0 || dow === 6) cls.push('we');
      if (d.getDate() === 1) cls.push('mstart');
      const iso = Store.toISO(d);
      if (iso === today) cls.push('today');
      const label = cw >= 12 ? d.getDate() : '';
      dh += `<div class="${cls.join(' ')}" style="width:${cw}px" title="${iso}">${label}</div>`;
      d.setDate(d.getDate() + 1);
    }
    els.dayRow.innerHTML = dh;

    // penanda "hari ini" di header
    if (todayIdx >= 0 && todayIdx < range.totalDays) {
      els.todayFlag.hidden = false;
      els.todayFlag.style.left = (todayIdx * cw + cw / 2) + 'px';
    } else {
      els.todayFlag.hidden = true;
    }
  }

  /* ---------- batang ---------- */
  function renderBars(rows, res, range, cw) {
    const rowEls = els.rows.querySelectorAll('.row');
    rowEls.forEach(rowEl => {
      const id = rowEl.dataset.id;
      const lane = rowEl.querySelector('.row-right');
      if (!lane) return;
      lane.querySelectorAll('.bar').forEach(b => b.remove());

      const info = res.info.get(id);
      if (!info) return;
      const t = Store.getTask(id);
      const x = Scheduler.dayDiff(range.start, info.start) * cw;
      const w = Math.max(1, info.duration) * cw;

      const cls = ['bar'];
      if (info.isParent) cls.push('summary');
      else if (info.isMilestone) cls.push('milestone');
      if (showCritical && info.critical) cls.push('critical');
      if (info.late && !info.isParent) cls.push('late');

      const bar = document.createElement('div');
      bar.className = cls.join(' ');
      bar.dataset.id = id;

      if (info.isMilestone) {
        bar.style.left = (x + cw / 2 - 7) + 'px';
        bar.title = `Milestone: ${t.name} — ${info.start}`;
      } else {
        bar.style.left = x + 'px';
        bar.style.width = w + 'px';
        bar.title = `${t.name}\n${info.start} → ${info.finish} (${info.duration} hari)\nProgress: ${info.progress}%`;
        const fill = document.createElement('div');
        fill.className = 'fill';
        fill.style.width = info.progress + '%';
        bar.appendChild(fill);
        if (w >= 70 && !info.isParent) {
          const lbl = document.createElement('span');
          lbl.className = 'bar-label';
          lbl.textContent = t.name;
          bar.appendChild(lbl);
        }
        if (!info.isParent) {
          const grip = document.createElement('div');
          grip.className = 'grip';
          grip.title = 'Geser tepi untuk ubah durasi';
          bar.appendChild(grip);
        }
      }
      lane.appendChild(bar);
    });
  }

  /* ---------- garis dependency ---------- */
  function renderDeps(rows, res, range, cw, laneW) {
    const rowEls = Array.from(els.rows.querySelectorAll('.row'));
    const pos = new Map();
    rowEls.forEach((el, i) => pos.set(el.dataset.id, i));

    const h = rowEls.length * ROW_H;
    const svg = els.depLayer;
    svg.setAttribute('width', laneW);
    svg.setAttribute('height', h);
    svg.setAttribute('viewBox', `0 0 ${laneW} ${h}`);

    let paths = '';
    for (const { task: t } of rows) {
      const tPos = pos.get(t.id);
      if (tPos === undefined) continue;
      const ti = res.info.get(t.id);
      const y2 = tPos * ROW_H + ROW_H / 2;
      const x1 = Scheduler.dayDiff(range.start, ti.start) * cw;

      for (const p of t.deps) {
        const pPos = pos.get(p);
        if (pPos === undefined) continue; // pred tidak tampil (terlipat)
        const pi = res.info.get(p);
        if (!pi) continue;
        const y1 = pPos * ROW_H + ROW_H / 2;
        const x2 = (Scheduler.dayDiff(range.start, pi.finish) + 1) * cw;
        const mx = Math.max(x2 + 10, x1 - 10);
        const crit = showCritical && ti.critical && pi.critical;
        paths += `<path class="dep-line${crit ? ' critical' : ''}" ` +
          `d="M ${x2} ${y1} H ${mx} V ${y2} H ${Math.max(mx, x1 - 5)}" ` +
          `marker-end="url(#${crit ? 'arwC' : 'arw'})"/>`;
      }
    }

    svg.innerHTML =
      `<defs>
         <marker id="arw" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto">
           <path d="M0,0 L7,3.5 L0,7 Z" fill="#64748b"/>
         </marker>
         <marker id="arwC" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto">
           <path d="M0,0 L7,3.5 L0,7 Z" fill="#dc2626"/>
         </marker>
       </defs>${paths}`;
  }

  /* ---------- garis hari ini ---------- */
  function renderToday(todayIdx, cw) {
    if (todayIdx < 0) { els.todayLine.hidden = true; return; }
    els.todayLine.hidden = false;
    els.todayLine.style.left =
      `calc(var(--left-w) + ${todayIdx * cw + cw / 2}px)`;
  }

  /* ---------- drag & resize ---------- */
  function attachDrag() {
    els.rows.addEventListener('mousedown', e => {
      if (e.button !== 0 || !cache) return;
      const bar = e.target.closest('.bar');
      if (!bar) return;
      const id = bar.dataset.id;
      const info = cache.res.info.get(id);
      if (!info || info.isParent) return; // ringkasan tidak bisa digeser

      e.preventDefault();
      const cw = cache.colw;
      const mode = (e.target.classList.contains('grip') && !info.isMilestone)
        ? 'resize' : 'move';
      const startX = e.clientX;
      const origLeft = parseFloat(bar.style.left) || 0;
      const origDur = info.duration;
      let delta = 0;

      bar.classList.add('drag-ghost');
      document.body.style.userSelect = 'none';

      const onMove = ev => {
        delta = Math.round((ev.clientX - startX) / cw);
        if (mode === 'move') {
          bar.style.left = (origLeft + delta * cw) + 'px';
        } else {
          bar.style.width = (Math.max(1, origDur + delta) * cw) + 'px';
        }
      };
      const onUp = () => {
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
        document.body.style.userSelect = '';
        bar.classList.remove('drag-ghost');
        if (delta !== 0) {
          if (mode === 'move') {
            Store.updateTask(id, { manualStart: Store.addDays(info.start, delta) });
          } else {
            Store.updateTask(id, { duration: Math.max(1, origDur + delta) });
          }
        } else {
          // tidak bergerak → render ulang untuk mengembalikan posisi
          if (handlers.refresh) handlers.refresh();
        }
      };
      document.addEventListener('mousemove', onMove);
      document.addEventListener('mouseup', onUp);
    });
  }

  /* ---------- zoom ---------- */
  function zoom(dir) {
    const next = Math.min(LEVELS.length - 1, Math.max(0, zi + dir));
    if (next === zi) return;
    zi = next;
    if (handlers.refresh) handlers.refresh();
  }

  /* ---------- gulir ke hari ini ---------- */
  function scrollToToday() {
    if (!cache) return;
    const cw = cache.colw;
    const idx = Scheduler.dayDiff(cache.range.start, Store.todayISO());
    if (idx < 0) return;
    const x = Math.max(0, idx * cw - 200);
    els.workspace.scrollTo
      ? els.workspace.scrollTo({ left: x, behavior: 'smooth' })
      : (els.workspace.scrollLeft = x);
  }

  return {
    init, render, zoom, scrollToToday, setShowCritical,
    getZoomPx: () => colw()
  };
})();
