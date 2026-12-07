/* ===== FitStreak — all logic (vanilla JS, data saved in localStorage) ===== */
(() => {
  'use strict';

  /* ---------- constants ---------- */
  const STORAGE_KEY = 'fitstreak.v1';
  const XP_DAILY = 2;        // XP for completing a daily goal
  const XP_WEEKLY = 5;       // XP for completing a weekly goal
  const XP_PER_LEVEL = 10;   // every 10 XP = +1 level
  const REMIND_EVERY_MS = 30 * 60 * 1000; // repeat warning every 30 min
  const EMOJIS = ['🏃', '🚴', '🏊', '🧘', '🏋️', '📚', '🚶', '⚽', '🏀', '🎸', '💧', '🥗', '😴', '🧠', '✍️'];

  /* ---------- tiny helpers ---------- */
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const pad = n => String(n).padStart(2, '0');
  const dateStr = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const todayStr = () => dateStr(new Date());
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const parseDate = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const fmtDate = s => parseDate(s).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  const fmtTime = ts => new Date(ts).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });

  // Week runs Monday → Sunday
  function weekStart(d = new Date()) {
    const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
    return dateStr(x);
  }

  /* ---------- state ---------- */
  let state = load();

  function load() {
    try {
      const s = JSON.parse(localStorage.getItem(STORAGE_KEY));
      if (s && Array.isArray(s.activities)) return { activities: s.activities, logs: s.logs || [], awards: s.awards || [] };
    } catch (e) { /* ignore */ }
    return { activities: [], logs: [], awards: [] };
  }
  function save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) { /* storage unavailable */ }
  }

  /* ---------- calculations ---------- */
  const minsOn = (id, date) => state.logs.filter(l => l.actId === id && l.date === date).reduce((n, l) => n + l.mins, 0);
  const minsInWeek = (id, ws) => state.logs.filter(l => l.actId === id && l.week === ws).reduce((n, l) => n + l.mins, 0);
  const totalXP = () => state.awards.reduce((n, a) => n + a.xp, 0);
  const levelOf = xp => Math.floor(xp / XP_PER_LEVEL) + 1;
  const totalMins = () => state.logs.reduce((n, l) => n + l.mins, 0);
  const hasAward = key => state.awards.some(a => a.key === key);

  function streak() {
    const days = new Set(state.logs.map(l => l.date));
    const d = new Date();
    if (!days.has(dateStr(d))) d.setDate(d.getDate() - 1); // today not logged yet → count up to yesterday
    let n = 0;
    while (days.has(dateStr(d))) { n++; d.setDate(d.getDate() - 1); }
    return n;
  }

  // "Fav task" = activity whose goals you hit most often (ties → most minutes)
  function favTask() {
    let best = null;
    state.activities.forEach(a => {
      const goals = state.awards.filter(x => x.actId === a.id).length;
      const mins = state.logs.filter(l => l.actId === a.id).reduce((n, l) => n + l.mins, 0);
      if (!mins) return;
      if (!best || goals > best.goals || (goals === best.goals && mins > best.mins)) best = { a, goals, mins };
    });
    return best;
  }

  const BADGES = [
    { id: 'first',  ico: '🌱', name: 'First Step',      test: () => state.logs.length >= 1 },
    { id: 'goal',   ico: '🎯', name: 'Goal Getter',     test: () => state.awards.some(a => a.type === 'daily') },
    { id: 'week',   ico: '🏅', name: 'Weekly Winner',   test: () => state.awards.some(a => a.type === 'weekly') },
    { id: 's3',     ico: '🔥', name: '3-Day Streak',    test: () => streak() >= 3 },
    { id: 's7',     ico: '⚡', name: '7-Day Streak',    test: () => streak() >= 7 },
    { id: 's30',    ico: '🏆', name: '30-Day Streak',   test: () => streak() >= 30 },
    { id: 'multi',  ico: '🧩', name: 'Multitasker',     test: () => state.activities.length >= 3 },
    { id: 'extra',  ico: '🚀', name: 'Overachiever',    test: () => state.activities.some(a => minsInWeek(a.id, weekStart()) > a.weekly) },
    { id: 'hours',  ico: '⏱️', name: '10 Hours Logged', test: () => totalMins() >= 600 },
    { id: 'lv3',    ico: '⭐', name: 'Level 3',         test: () => levelOf(totalXP()) >= 3 },
    { id: 'lv5',    ico: '👑', name: 'Level 5',         test: () => levelOf(totalXP()) >= 5 },
    { id: 'lv10',   ico: '💎', name: 'Level 10',        test: () => levelOf(totalXP()) >= 10 },
  ];

  /* ---------- toasts ---------- */
  function toast(msg, cls = '', ms = 3500) {
    const t = document.createElement('div');
    t.className = 'toast ' + cls;
    t.innerHTML = msg;
    $('#toasts').appendChild(t);
    setTimeout(() => t.remove(), ms);
  }

  /* ---------- navigation ---------- */
  function show(id) {
    $$('.panel').forEach(p => p.classList.toggle('active', p.id === id));
    $$('.nav-btn').forEach(b => b.classList.toggle('active', b.dataset.target === id));
    if (location.hash !== '#' + id) history.replaceState(null, '', '#' + id);
    window.scrollTo({ top: 0 });
    renderAll();
  }
  $$('.nav-btn').forEach(b => b.addEventListener('click', () => show(b.dataset.target)));

  /* ---------- 1. ADD ACTIVITY ---------- */
  const nameInput = $('#actName');
  $('#emojiRow').innerHTML = EMOJIS.map(e => `<button type="button" aria-label="Add ${e}">${e}</button>`).join('');
  $('#emojiRow').addEventListener('click', e => {
    if (e.target.tagName === 'BUTTON') { nameInput.value += e.target.textContent + ' '; nameInput.focus(); }
  });

  $('#addForm').addEventListener('submit', e => {
    e.preventDefault();
    const err = $('#addError');
    const name = nameInput.value.trim();
    const daily = parseInt($('#actDaily').value, 10);
    const weekly = parseInt($('#actWeekly').value, 10);
    const desc = $('#actDesc').value.trim();
    err.hidden = true;

    if (!name) return fail('Please enter an activity name.');
    if (!(daily > 0) || !(weekly > 0)) return fail('Daily and weekly goals must be above 0.');
    if (weekly < daily) return fail('Weekly goal should be at least your daily goal.');
    if (state.activities.some(a => a.name.toLowerCase() === name.toLowerCase())) return fail('You already have an activity with that name.');

    state.activities.push({ id: uid(), name, daily, weekly, desc, createdAt: Date.now() });
    save();
    e.target.reset();
    toast(`✅ <b>${esc(name)}</b> added!`, 'red');
    renderAll();
    checkAlert();

    function fail(m) { err.textContent = m; err.hidden = false; }
  });

  function renderActivityList() {
    const box = $('#activityList');
    if (!state.activities.length) {
      box.innerHTML = '<div class="empty">No activities yet.<br>Add your first one above 👆</div>';
      return;
    }
    box.innerHTML = state.activities.map(a => `
      <div class="card act">
        <div class="act-row">
          <div>
            <div class="act-name">${esc(a.name)}</div>
            <div class="act-meta">Daily ${a.daily} min · Weekly ${a.weekly} min</div>
          </div>
          <button class="icon-btn" data-del="${a.id}" aria-label="Delete ${esc(a.name)}">🗑️</button>
        </div>
        ${a.desc ? `<div class="act-meta">${esc(a.desc)}</div>` : ''}
      </div>`).join('');
  }
  $('#activityList').addEventListener('click', e => {
    const id = e.target.closest('[data-del]')?.dataset.del;
    if (!id) return;
    const a = state.activities.find(x => x.id === id);
    if (a && confirm(`Delete "${a.name}"? Your history for it will be kept.`)) {
      state.activities = state.activities.filter(x => x.id !== id);
      save(); renderAll(); checkAlert();
    }
  });

  /* ---------- 2. DAILY TRACKER ---------- */
  function renderDaily() {
    $('#todayLabel').textContent = '📅 ' + fmtDate(todayStr());
    const q = $('#searchInput').value.trim().toLowerCase();
    const list = state.activities.filter(a => a.name.toLowerCase().includes(q));
    const box = $('#dailyList');

    if (!state.activities.length) { box.innerHTML = '<div class="empty">No activities yet.<br>Head to “Add Activity” to create one ➕</div>'; return; }
    if (!list.length) { box.innerHTML = '<div class="empty">No activity matches your search 🔍</div>'; return; }

    const t = todayStr();
    box.innerHTML = list.map(a => {
      const done = minsOn(a.id, t);
      const pct = Math.min(100, Math.round(done / a.daily * 100));
      return `
        <div class="card act">
          <div class="act-row">
            <div>
              <div class="act-name">${esc(a.name)}</div>
              <div class="act-meta">${done} / ${a.daily} mins today ${done >= a.daily ? '<span class="done">· Done ✔</span>' : ''}</div>
            </div>
            <button class="btn btn-primary btn-sm" data-upd="${a.id}">Update</button>
          </div>
          <div class="bar"><div class="bar-fill" style="width:${pct}%"></div></div>
        </div>`;
    }).join('');
  }
  $('#searchInput').addEventListener('input', renderDaily);
  $('#dailyList').addEventListener('click', e => {
    const id = e.target.closest('[data-upd]')?.dataset.upd;
    if (id) openUpdate(id);
  });

  /* ---- update popup ---- */
  let currentId = null;
  function openUpdate(id) {
    currentId = id;
    $('#updMins').value = '';
    $('#updError').hidden = true;
    fillUpdate();
    $('#updateModal').hidden = false;
    setTimeout(() => $('#updMins').focus(), 50);
  }
  function fillUpdate() {
    const a = state.activities.find(x => x.id === currentId);
    if (!a) return;
    const done = minsOn(a.id, todayStr());
    const wk = minsInWeek(a.id, weekStart());
    $('#updTitle').textContent = a.name;
    $('#updDaily').textContent = `${a.daily} / ${done} mins`;
    $('#updBar').style.width = Math.min(100, done / a.daily * 100) + '%';
    $('#updDesc').textContent = a.desc || 'No description added.';
    const weeklyDone = wk >= a.weekly;
    $('#extraField').hidden = !weeklyDone;           // visible only once the weekly goal is complete
    $('#updExtra').textContent = `${Math.max(0, wk - a.weekly)} mins`;
  }

  $('#updSave').addEventListener('click', () => {
    const a = state.activities.find(x => x.id === currentId);
    const err = $('#updError');
    const mins = parseInt($('#updMins').value, 10);
    if (!a) return;
    if (!(mins > 0) || mins > 1440) { err.textContent = 'Enter the minutes you did (1 – 1440).'; err.hidden = false; return; }
    err.hidden = true;

    const xpBefore = totalXP();
    const d = todayStr(), ws = weekStart();
    state.logs.push({ id: uid(), actId: a.id, name: a.name, mins, date: d, week: ws, ts: Date.now() });

    const gained = [];
    const dKey = `d:${a.id}:${d}`, wKey = `w:${a.id}:${ws}`;
    if (minsOn(a.id, d) >= a.daily && !hasAward(dKey)) {
      state.awards.push({ key: dKey, type: 'daily', actId: a.id, name: a.name, xp: XP_DAILY, date: d, ts: Date.now() });
      gained.push(`🎯 Daily goal done: +${XP_DAILY} XP`);
    }
    if (minsInWeek(a.id, ws) >= a.weekly && !hasAward(wKey)) {
      state.awards.push({ key: wKey, type: 'weekly', actId: a.id, name: a.name, xp: XP_WEEKLY, date: d, ts: Date.now() });
      gained.push(`🏅 Weekly goal done: +${XP_WEEKLY} XP`);
    }
    save();

    toast(`✅ +${mins} mins on <b>${esc(a.name)}</b>`);
    gained.forEach((g, i) => setTimeout(() => toast(g, 'red', 4000), 400 * (i + 1)));
    const lvBefore = levelOf(xpBefore), lvAfter = levelOf(totalXP());
    if (lvAfter > lvBefore) setTimeout(() => toast(`🎉 LEVEL UP! You're now Level ${lvAfter}`, 'red', 5000), 400 * (gained.length + 1));

    $('#updMins').value = '';
    fillUpdate();
    renderAll();
    checkAlert();
    // close popup after save so the list refreshes visibly
    setTimeout(() => { $('#updateModal').hidden = true; }, 350);
  });

  /* ---------- 3. WEEKLY GOALS ---------- */
  const R = 46, C = 2 * Math.PI * R;
  function renderWeekly() {
    const ws = weekStart();
    const end = parseDate(ws); end.setDate(end.getDate() + 6);
    $('#weekLabel').textContent = `📆 ${fmtDate(ws).replace(/, \d{4}$/, '')} → ${fmtDate(dateStr(end)).replace(/, \d{4}$/, '')}`;

    const box = $('#weeklyGrid');
    if (!state.activities.length) { box.innerHTML = '<div class="empty" style="grid-column:1/-1">No weekly goals yet.<br>Add an activity first ➕</div>'; return; }

    box.innerHTML = state.activities.map(a => {
      const wk = minsInWeek(a.id, ws);
      const pct = Math.min(100, Math.round(wk / a.weekly * 100));
      const full = wk >= a.weekly;
      return `
        <div class="card ring-card">
          <div class="ring ${full ? 'full' : ''}">
            <svg viewBox="0 0 100 100">
              <circle class="track" cx="50" cy="50" r="${R}"></circle>
              <circle class="prog" cx="50" cy="50" r="${R}" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - pct / 100)}"></circle>
            </svg>
            <div class="ring-pct">${pct}%</div>
          </div>
          <div class="ring-name">${esc(a.name)}</div>
          <div class="act-meta">${Math.min(wk, a.weekly)} / ${a.weekly} mins</div>
          ${full ? `<div class="extra-tag">🎉 Goal done${wk > a.weekly ? ` · +${wk - a.weekly} extra` : ''}</div>` : ''}
        </div>`;
    }).join('');
  }

  /* ---------- 4. DASHBOARD ---------- */
  function renderDashboard() {
    const xp = totalXP(), lv = levelOf(xp);
    const into = xp % XP_PER_LEVEL;
    $('#dashLevel').textContent = lv;
    $('#dashXP').textContent = `${xp} XP`;
    $('#xpBar').style.width = (into / XP_PER_LEVEL * 100) + '%';
    $('#xpNext').textContent = `${XP_PER_LEVEL - into} XP to Level ${lv + 1}`;

    $('#statStreak').textContent = streak();
    $('#statMins').textContent = totalMins();
    $('#statGoals').textContent = state.awards.length;

    const fav = favTask();
    $('#favTask').innerHTML = fav
      ? `<div class="big" style="color:var(--red-dark)">${esc(fav.a.name)}</div>
         <div class="small">${fav.goals} goal${fav.goals === 1 ? '' : 's'} completed · ${fav.mins} mins logged</div>`
      : 'Log some activity to find out!';

    $('#badges').innerHTML = BADGES.map(b => {
      const ok = b.test();
      return `<div class="badge ${ok ? '' : 'locked'}" title="${ok ? 'Unlocked' : 'Locked'}"><span class="b-ico">${b.ico}</span>${b.name}</div>`;
    }).join('');
  }

  function renderHeader() {
    const xp = totalXP();
    $('#headerLevel').textContent = `Lv ${levelOf(xp)} · ${xp} XP`;
  }

  /* ---- history popup ---- */
  $('#openHistory').addEventListener('click', () => {
    const body = $('#historyBody');
    const events = [
      ...state.logs.map(l => ({ ts: l.ts, date: l.date, kind: 'log', text: esc(l.name), right: `+${l.mins} min` })),
      ...state.awards.map(a => ({ ts: a.ts + 1, date: a.date, kind: 'xp', text: `${a.type === 'weekly' ? '🏅 Weekly' : '🎯 Daily'} goal — ${esc(a.name)}`, right: `+${a.xp} XP` })),
    ].sort((x, y) => y.ts - x.ts);

    if (!events.length) body.innerHTML = '<div class="empty">No history yet. Start tracking! 💪</div>';
    else {
      let html = '', last = '';
      events.forEach(ev => {
        if (ev.date !== last) { html += `<div class="hist-day">${fmtDate(ev.date)}</div>`; last = ev.date; }
        html += `<div class="hist-item"><div>${ev.text}<div class="t">${fmtTime(ev.ts)}</div></div><div class="hist-mins">${ev.right}</div></div>`;
      });
      body.innerHTML = html;
    }
    $('#historyModal').hidden = false;
  });

  $('#resetBtn').addEventListener('click', () => {
    if (confirm('This deletes ALL activities, history, XP and badges. Continue?')) {
      state = { activities: [], logs: [], awards: [] };
      save(); renderAll(); checkAlert();
      toast('Data reset.');
    }
  });

  /* ---------- modal close ---------- */
  $$('.modal').forEach(m => {
    m.addEventListener('click', e => { if (e.target === m || e.target.hasAttribute('data-close')) m.hidden = true; });
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') $$('.modal').forEach(m => (m.hidden = true)); });
  $('#updMins').addEventListener('keydown', e => { if (e.key === 'Enter') $('#updSave').click(); });

  /* ---------- SMART ALERT ---------- */
  function noActivityToday() {
    const t = todayStr();
    return state.activities.length > 0 && !state.logs.some(l => l.date === t);
  }
  function checkAlert() {
    $('#alertBanner').hidden = !noActivityToday();
    const canAsk = 'Notification' in window && Notification.permission === 'default';
    $('#alertNotify').hidden = !canAsk || !noActivityToday();
  }
  function remind() {
    if (!noActivityToday()) return;
    toast("😴 You're Still Sleeping? Your Goals Are Pending, Wakee uppp ⏰", 'red', 6000);
    if ('Notification' in window && Notification.permission === 'granted') {
      try { new Notification('FitStreak 🔥', { body: "You're Still Sleeping? Your Goals Are Pending, Wakee uppp ⏰" }); } catch (e) { /* ignore */ }
    }
  }
  $('#alertGo').addEventListener('click', () => show('daily'));
  $('#alertNotify').addEventListener('click', async () => {
    try { await Notification.requestPermission(); } catch (e) { /* ignore */ }
    checkAlert();
  });
  setInterval(() => { checkAlert(); remind(); }, REMIND_EVERY_MS);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) checkAlert(); });

  /* ---------- render ---------- */
  function renderAll() {
    renderHeader();
    renderActivityList();
    renderDaily();
    renderWeekly();
    renderDashboard();
  }

  /* ---------- init ---------- */
  const start = location.hash.slice(1);
  show(['add', 'daily', 'weekly', 'dashboard'].includes(start) ? start : (state.activities.length ? 'daily' : 'add'));
  checkAlert();
  if (noActivityToday()) setTimeout(remind, 800); // warn straight away on open
})();
