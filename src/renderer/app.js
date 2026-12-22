'use strict';

/* ==========================================================================
   Tally — renderer logic
   Tasks + settings live in a small JSON file written by the main process.
   This file is dependency-free so the widget boots instantly.
   ========================================================================== */

const api = window.tally;

// ---------------------------------------------------------------------------
// Tiny helpers
// ---------------------------------------------------------------------------

const byId = (id) => document.getElementById(id);

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function icon(name, extraClass = '') {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', extraClass ? `ico ${extraClass}` : 'ico');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', `#i-${name}`);
  svg.appendChild(use);
  return svg;
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function sanitizeTitle(value) {
  return String(value == null ? '' : value).replace(/\s+/g, ' ').trim().slice(0, 200);
}

function truncate(text, max = 40) {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function uid() {
  if (window.crypto && typeof window.crypto.randomUUID === 'function') {
    try { return window.crypto.randomUUID(); } catch { /* fall through */ }
  }
  const bytes = new Uint8Array(16);
  window.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

// ---------------------------------------------------------------------------
// Dates
// ---------------------------------------------------------------------------

const DAY_MS = 86400000;
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function pad2(n) { return String(n).padStart(2, '0'); }

function dayKey(date = new Date()) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function parseDayKey(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function addDays(key, amount) {
  const d = parseDayKey(key);
  d.setDate(d.getDate() + amount);
  return dayKey(d);
}

/** Whole calendar days from `fromKey` to `toKey` (positive when toKey is later). */
function calendarDiff(fromKey, toKey) {
  const a = parseDayKey(fromKey);
  const b = parseDayKey(toKey);
  return Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / DAY_MS);
}

function dayKeyOfIso(iso) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : dayKey(d);
}

function formatDateLine(date) {
  return `${WEEKDAYS[date.getDay()]} · ${date.getDate()} ${MONTHS[date.getMonth()]}`.toUpperCase();
}

function greetingFor(date) {
  const h = date.getHours();
  if (h >= 5 && h < 12) return 'Good morning.';
  if (h >= 12 && h < 17) return 'Good afternoon.';
  if (h >= 17 && h < 22) return 'Good evening.';
  return 'Still up?';
}

function formatDayShort(key, withYear = false) {
  const d = parseDayKey(key);
  return `${WEEKDAYS_SHORT[d.getDay()]}, ${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}${withYear ? ` ${d.getFullYear()}` : ''}`;
}

/** Label for a day relative to today: Today / Tomorrow / Yesterday / Mon, 29 Dec. */
function formatDayLabel(key, today) {
  const delta = calendarDiff(today, key);
  if (delta === 0) return 'Today';
  if (delta === 1) return 'Tomorrow';
  if (delta === -1) return 'Yesterday';
  return formatDayShort(key, parseDayKey(key).getFullYear() !== parseDayKey(today).getFullYear());
}

function nextMondayKey(baseKey) {
  const dow = parseDayKey(baseKey).getDay(); // 0 Sun .. 6 Sat
  const ahead = ((1 - dow + 7) % 7) || 7;     // next Monday, 1..7 days ahead
  return addDays(baseKey, ahead);
}

function formatTime(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  try {
    return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  } catch {
    return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  }
}

// ---------------------------------------------------------------------------
// DOM references
// ---------------------------------------------------------------------------

const ui = {
  app: byId('app'),
  expanded: byId('expanded'),
  medium: byId('medium'),
  compact: byId('compact'),
  tooltip: byId('tooltip'),
  confetti: byId('confetti'),

  btnPin: byId('btn-pin'),
  btnSize: byId('btn-size'),
  btnSettings: byId('btn-settings'),
  btnHide: byId('btn-hide'),

  mSizeBtn: byId('m-size-btn'),
  mAddBtn: byId('m-add-btn'),
  mAddForm: byId('m-add-form'),
  mAddInput: byId('m-add-input'),
  mAddSubmit: byId('m-add-submit'),
  mScroll: byId('m-scroll'),
  mList: byId('m-list'),

  views: Array.from(document.querySelectorAll('.view')),
  viewMain: byId('view-main'),
  viewHistory: byId('view-history'),
  viewSettings: byId('view-settings'),

  dateLine: byId('date-line'),
  greeting: byId('greeting'),
  heroSub: byId('hero-sub'),
  progressWrap: byId('progress-wrap'),
  ringFill: byId('ring-fill'),
  progressPct: byId('progress-pct'),

  addForm: byId('add-form'),
  addInput: byId('add-input'),
  addSubmit: byId('add-submit'),
  btnPriority: byId('btn-priority'),
  btnSchedule: byId('btn-schedule'),
  scheduleLabel: byId('schedule-label'),
  schedulePop: byId('schedule-pop'),
  scheduleDate: byId('schedule-date'),
  nextweekLabel: byId('nextweek-label'),

  btnSearch: byId('btn-search'),
  btnHistory: byId('btn-history'),
  historyCount: byId('history-count'),
  leftPill: byId('left-pill'),
  searchRow: byId('search-row'),
  searchInput: byId('search-input'),
  searchClear: byId('search-clear'),

  listScroll: byId('list-scroll'),
  taskList: byId('task-list'),
  emptyState: byId('empty-state'),
  upcomingWrap: byId('upcoming-wrap'),
  upcomingCount: byId('upcoming-count'),
  upcomingList: byId('upcoming-list'),

  saveState: byId('save-state'),
  saveLabel: byId('save-label'),

  btnClearHistory: byId('btn-clear-history'),
  statStreak: byId('stat-streak'),
  statStreakUnit: byId('stat-streak-unit'),
  statWeek: byId('stat-week'),
  statTotal: byId('stat-total'),
  chartTotal: byId('chart-total'),
  weekChart: byId('week-chart'),
  historyList: byId('history-list'),

  themeOptions: Array.from(document.querySelectorAll('.theme-opt')),
  sizeOptions: Array.from(document.querySelectorAll('[data-mode-set]')),
  setPin: byId('set-pin'),
  setLogin: byId('set-login'),
  setSound: byId('set-sound'),
  shortcutKey: byId('shortcut-key'),
  btnExport: byId('btn-export'),
  btnFolder: byId('btn-folder'),
  versionLabel: byId('version-label'),
  btnQuit: byId('btn-quit'),

  toast: byId('toast'),
  toastIconUse: document.querySelector('#toast-icon use'),
  toastText: byId('toast-text'),
  toastAction: byId('toast-action'),

  compactLeft: byId('compact-left'),
  compactProgress: byId('compact-progress'),
  compactBarFill: byId('compact-bar-fill'),
  compactNext: byId('compact-next'),
  compactAdd: byId('compact-add'),
  compactExpand: byId('compact-expand'),
};

// ---------------------------------------------------------------------------
// App state
// ---------------------------------------------------------------------------

const RING_CIRCUMFERENCE = 2 * Math.PI * 34;
const MAX_TITLE_LENGTH = 200;

let todayKey = dayKey(new Date());
let activeView = 'main';
let currentGreeting = '';

let addPriority = false;
let addSchedule = null; // null = today, otherwise YYYY-MM-DD (strictly after today)

let searchOpen = false;
let searchQuery = '';
let clearHistoryArmed = false;
let clearHistoryTimer = null;
let focusAddAfterExpand = false;

let saveSeq = 0;

const MODES = ['large', 'medium', 'compact'];

// One size control: each click steps down a size, and Compact expands back to Large.
const NEXT_MODE = { large: 'medium', medium: 'compact', compact: 'large' };
const NEXT_MODE_ICON = { large: 'medium', medium: 'compact', compact: 'expand' };
const NEXT_MODE_LABEL = {
  large: 'Switch to medium view',
  medium: 'Switch to compact mode',
  compact: 'Switch to large view',
};

function normalizeMode(value) {
  return MODES.includes(value) ? value : 'large';
}

function normalizeWindowPrefs(prefs) {
  let mode = prefs && typeof prefs.mode === 'string' ? prefs.mode : '';
  if (!MODES.includes(mode)) {
    if (prefs && prefs.compact) mode = 'compact';
    else if (prefs && prefs.medium) mode = 'medium';
    else mode = 'large';
  }
  return { mode, alwaysOnTop: !!(prefs && prefs.alwaysOnTop) };
}

const state = {
  data: { version: 1, tasks: [], settings: { theme: 'dark', sound: true }, meta: {} },
  windowPrefs: { mode: 'large', alwaysOnTop: false },
  loginEnabled: false,
  shortcutLabel: null,
  version: '1.0.0',
  dataDir: '',
};

function currentMode() {
  return state.windowPrefs.mode;
}

const rowTimers = new Map();
let dragTaskId = null;
let dropTarget = null;
let editingTaskId = null;

function normalizeLoadedData(raw) {
  const base = { version: 1, tasks: [], settings: { theme: 'dark', sound: true }, meta: {} };
  if (!raw || typeof raw !== 'object') return base;
  const tasks = Array.isArray(raw.tasks) ? raw.tasks.filter((t) => t && typeof t.title === 'string').map((t, i) => ({
    id: typeof t.id === 'string' ? t.id : uid(),
    title: sanitizeTitle(t.title),
    createdAt: t.createdAt || new Date().toISOString(),
    scheduledFor: /^\d{4}-\d{2}-\d{2}$/.test(t.scheduledFor) ? t.scheduledFor : todayKey,
    completed: t.completed === true,
    completedAt: t.completed === true ? (t.completedAt || new Date().toISOString()) : null,
    priority: t.priority === true,
    order: Number.isFinite(t.order) ? t.order : i,
  })).filter((t) => t.title) : [];
  const settings = raw.settings && typeof raw.settings === 'object' ? raw.settings : {};
  return {
    version: 1,
    tasks,
    settings: {
      theme: settings.theme === 'light' ? 'light' : 'dark',
      sound: settings.sound !== false,
    },
    meta: raw.meta && typeof raw.meta === 'object' ? { ...raw.meta } : {},
  };
}

// ---------------------------------------------------------------------------
// Derived data
// ---------------------------------------------------------------------------

function allTasks() { return state.data.tasks; }

function findTask(id) {
  return state.data.tasks.find((task) => task.id === id) || null;
}

function activeToday() {
  return state.data.tasks
    .filter((task) => !task.completed && task.scheduledFor <= todayKey)
    .sort((a, b) => a.order - b.order);
}

function activeUpcoming() {
  return state.data.tasks
    .filter((task) => !task.completed && task.scheduledFor > todayKey)
    .sort((a, b) => a.scheduledFor.localeCompare(b.scheduledFor) || a.order - b.order);
}

function completedTasks() {
  return state.data.tasks
    .filter((task) => task.completed)
    .sort((a, b) => String(b.completedAt || '').localeCompare(String(a.completedAt || '')));
}

function completedOn(key) {
  return state.data.tasks.filter((task) => task.completed && task.completedAt && dayKeyOfIso(task.completedAt) === key);
}

function computeStreak(doneDaySet) {
  let cursor = doneDaySet.has(todayKey) ? todayKey : addDays(todayKey, -1);
  let streak = 0;
  while (doneDaySet.has(cursor)) {
    streak += 1;
    cursor = addDays(cursor, -1);
  }
  return streak;
}

// ---------------------------------------------------------------------------
// Saving, theme, sound
// ---------------------------------------------------------------------------

function setSaveLabel(mode) {
  ui.saveState.classList.toggle('saving', mode === 'saving');
  ui.saveState.classList.toggle('error', mode === 'error');
  ui.saveLabel.textContent = mode === 'saving' ? 'Saving…' : mode === 'error' ? 'Save failed' : 'Saved';
}

async function persist() {
  const seq = ++saveSeq;
  setSaveLabel('saving');
  try {
    await api.save(clone(state.data));
    if (seq === saveSeq) setSaveLabel('saved');
    return true;
  } catch (error) {
    console.error('Could not save Tally data:', error);
    if (seq === saveSeq) setSaveLabel('error');
    showToast({ icon: 'info', text: 'Could not save — check disk space' });
    return false;
  }
}

function applyTheme() {
  const theme = state.data.settings.theme === 'light' ? 'light' : 'dark';
  document.body.dataset.theme = theme;
  for (const option of ui.themeOptions) {
    option.setAttribute('aria-checked', String(option.dataset.themeSet === theme));
  }
}

// --- Soft synthesized sounds (no audio files needed) ---
let audioCtx = null;

function getAudioContext() {
  if (!audioCtx) {
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return null;
    try { audioCtx = new Ctor(); } catch { return null; }
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function tone(ctx, frequency, startOffset, duration, peak, type = 'sine') {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.value = frequency;
  osc.connect(gain);
  gain.connect(ctx.destination);
  const t0 = ctx.currentTime + startOffset;
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(peak, t0 + 0.016);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
  osc.start(t0);
  osc.stop(t0 + duration + 0.04);
}

function playSound(kind) {
  if (!state.data.settings.sound) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (kind === 'complete') {
      tone(ctx, 659.25, 0, 0.26, 0.05);
      tone(ctx, 987.77, 0.075, 0.36, 0.04);
      tone(ctx, 1318.5, 0.075, 0.28, 0.012, 'triangle');
    } else if (kind === 'allDone') {
      [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((freq, i) => {
        tone(ctx, freq, 0.05 + i * 0.085, 0.44, 0.048);
      });
    } else if (kind === 'soft') {
      tone(ctx, 783.99, 0, 0.22, 0.035);
    }
  } catch {
    // Sound is a nice-to-have; never let it break an action.
  }
}

// ---------------------------------------------------------------------------
// Toast + tooltip
// ---------------------------------------------------------------------------

let toastTimer = null;
let toastCallback = null;

function hideToast() {
  clearTimeout(toastTimer);
  toastTimer = null;
  toastCallback = null;
  ui.toast.classList.remove('show');
}

function showToast({ icon: iconName = 'check', text, action = null, onAction = null, duration = 0 }) {
  // The slim compact bar has no room for a toast (e.g. a midnight rollover).
  if (currentMode() === 'compact') return;
  clearTimeout(toastTimer);
  ui.toastIconUse.setAttribute('href', `#i-${iconName}`);
  ui.toastText.textContent = text;
  toastCallback = onAction || null;
  ui.toastAction.hidden = !action;
  if (action) ui.toastAction.textContent = action;
  ui.toast.classList.add('show');
  const ms = duration || (action ? 6500 : 3200);
  toastTimer = setTimeout(hideToast, ms);
}

ui.toastAction.addEventListener('click', () => {
  const callback = toastCallback;
  hideToast();
  if (callback) callback();
});

let tipTimer = null;
let tipTarget = null;
// Re-rendering the DOM under a resting mouse can fire a synthetic `pointerover`;
// ignore those until the pointer genuinely moves again.
let tipSuppressed = false;

function hideTip() {
  clearTimeout(tipTimer);
  tipTimer = null;
  tipTarget = null;
  ui.tooltip.classList.remove('show');
  ui.tooltip.hidden = true;
}

function showTip(target) {
  const text = target.getAttribute('data-tip');
  if (!text || !target.isConnected) return;
  tipTarget = target;
  ui.tooltip.textContent = text;
  ui.tooltip.classList.remove('show');
  ui.tooltip.hidden = false;
  const rect = target.getBoundingClientRect();
  const width = ui.tooltip.offsetWidth;
  const height = ui.tooltip.offsetHeight;
  let left = rect.left + rect.width / 2 - width / 2;
  left = Math.max(6, Math.min(window.innerWidth - width - 6, left));
  let top = rect.bottom + 7;
  if (top + height > window.innerHeight - 6) top = rect.top - height - 7;
  if (top < 6) top = rect.bottom + 7;
  ui.tooltip.style.left = `${Math.round(left)}px`;
  ui.tooltip.style.top = `${Math.round(top)}px`;
  requestAnimationFrame(() => {
    if (tipTarget === target) ui.tooltip.classList.add('show');
  });
}

// ---------------------------------------------------------------------------
// Confetti (tiny canvas burst when the day is cleared)
// ---------------------------------------------------------------------------

let confettiRaf = 0;

function burstConfetti() {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const canvas = ui.confetti;
  const rect = canvas.getBoundingClientRect();
  if (rect.width < 10 || rect.height < 10) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(rect.width * dpr);
  canvas.height = Math.round(rect.height * dpr);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const palette = ['#ffb568', '#ff8b62', '#ffd08a', '#68e3b0', '#b7a8ff', '#fff4e2'];
  const count = 78;
  const originX = rect.width * 0.8;
  const originY = 98;
  const parts = [];

  for (let i = 0; i < count; i += 1) {
    const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
    const speed = 2.2 + Math.random() * 5.4;
    parts.push({
      x: originX + (Math.random() - 0.5) * 14,
      y: originY + (Math.random() - 0.5) * 14,
      vx: Math.cos(angle) * speed * (Math.random() < 0.5 ? 1 : 0.72),
      vy: Math.sin(angle) * speed * 0.82 - 2.2,
      gravity: 0.125 + Math.random() * 0.055,
      drag: 0.984,
      size: 4 + Math.random() * 5,
      aspect: 0.5 + Math.random() * 0.8,
      rot: Math.random() * Math.PI * 2,
      vr: (Math.random() - 0.5) * 0.28,
      color: palette[i % palette.length],
      life: 0,
      maxLife: 95 + Math.random() * 45,
      round: Math.random() < 0.3,
    });
  }

  cancelAnimationFrame(confettiRaf);
  const startedAt = performance.now();

  const frame = (now) => {
    ctx.clearRect(0, 0, rect.width, rect.height);
    let alive = false;
    for (const p of parts) {
      if (p.life > p.maxLife) continue;
      alive = true;
      p.life += 1;
      p.vx *= p.drag;
      p.vy = p.vy * p.drag + p.gravity;
      p.x += p.vx;
      p.y += p.vy;
      p.rot += p.vr;
      const alpha = Math.max(0, Math.min(1, (p.maxLife - p.life) / 34));
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      if (p.round) {
        ctx.beginPath();
        ctx.arc(0, 0, p.size * 0.5, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const flip = Math.max(0.22, Math.abs(Math.cos(p.life * 0.14 + p.rot)));
        ctx.fillRect(-p.size / 2, (-p.size * p.aspect * flip) / 2, p.size, p.size * p.aspect * flip);
      }
      ctx.restore();
    }
    if (alive && now - startedAt < 2800) {
      confettiRaf = requestAnimationFrame(frame);
    } else {
      ctx.clearRect(0, 0, rect.width, rect.height);
    }
  };
  confettiRaf = requestAnimationFrame(frame);
}

// ---------------------------------------------------------------------------
// Rendering — hero, counts, compact
// ---------------------------------------------------------------------------

function renderHero() {
  const now = new Date();
  const active = activeToday();
  const doneToday = completedOn(todayKey);
  const total = active.length + doneToday.length;
  const fraction = total ? doneToday.length / total : 0;
  const pct = Math.round(fraction * 100);

  currentGreeting = greetingFor(now);
  ui.dateLine.textContent = formatDateLine(now);
  ui.greeting.textContent = currentGreeting;
  ui.progressPct.textContent = `${pct}%`;
  ui.ringFill.style.strokeDashoffset = String(RING_CIRCUMFERENCE * (1 - fraction));
  ui.progressWrap.classList.toggle('complete', total > 0 && active.length === 0);
  ui.progressWrap.setAttribute('aria-label', total
    ? `${doneToday.length} of ${total} tasks done today`
    : 'No tasks yet today');

  const doneDays = new Set(completedTasks().map((task) => dayKeyOfIso(task.completedAt)));
  const streak = computeStreak(doneDays);

  ui.heroSub.replaceChildren();
  if (total === 0) {
    ui.heroSub.append(el('span', '', 'A clear slate — add your first task.'));
  } else {
    ui.heroSub.append(el('span', '', `${doneToday.length} of ${total} done`));
    if (streak > 0) {
      ui.heroSub.append(el('span', 'dot'));
      const wrap = el('span', 'streak-inline');
      wrap.append(icon('flame'), el('span', '', `${streak}-day streak`));
      ui.heroSub.append(wrap);
    } else if (active.length === 0) {
      ui.heroSub.append(el('span', 'dot'), el('span', '', 'All clear'));
    }
  }
}

function updateCounts() {
  const active = activeToday();
  const doneToday = completedOn(todayKey);
  ui.leftPill.textContent = active.length > 0 ? `${active.length} left` : (doneToday.length > 0 ? 'All clear' : '0 left');
  ui.leftPill.classList.toggle('clear', active.length === 0 && doneToday.length > 0);

  const totalDone = allTasks().filter((task) => task.completed).length;
  ui.historyCount.hidden = totalDone === 0;
  ui.historyCount.textContent = String(totalDone);

  try {
    api.updateSummary({ left: active.length, done: doneToday.length });
  } catch {
    // Tooltip summary is optional.
  }
}

function renderCompact() {
  const active = activeToday();
  const doneToday = completedOn(todayKey);
  const total = active.length + doneToday.length;
  const upcoming = activeUpcoming();

  if (active.length > 0) ui.compactLeft.textContent = `${active.length} task${active.length === 1 ? '' : 's'} left`;
  else if (total > 0) ui.compactLeft.textContent = 'All clear';
  else ui.compactLeft.textContent = 'Nothing planned';

  ui.compactProgress.textContent = `${doneToday.length} of ${total} done`;
  ui.compactBarFill.style.width = `${total ? (doneToday.length / total) * 100 : 0}%`;
  const allDone = total > 0 && active.length === 0;
  ui.compactBarFill.classList.toggle('full', allDone);
  ui.compactNext.classList.toggle('done', allDone);

  if (active.length > 0) {
    ui.compactNext.textContent = `Next · ${active[0].title}`;
  } else if (allDone) {
    ui.compactNext.textContent = `All done for today — ${doneToday.length} cleared.`;
  } else if (upcoming.length > 0) {
    ui.compactNext.textContent = `Upcoming · ${upcoming[0].title} · ${formatDayLabel(upcoming[0].scheduledFor, todayKey)}`;
  } else {
    ui.compactNext.textContent = 'Tap + to add your first task';
  }
}

// ---------------------------------------------------------------------------
// Rendering — task list
// ---------------------------------------------------------------------------

function clearRowTimers(id) {
  const timers = rowTimers.get(id);
  if (timers) {
    timers.forEach((timer) => clearTimeout(timer));
    rowTimers.delete(id);
  }
}

function clearAllRowTimers() {
  for (const timers of rowTimers.values()) timers.forEach((timer) => clearTimeout(timer));
  rowTimers.clear();
}

function showEmpty(kind, { title, sub, slim = false }) {
  const art = el('div', `empty-art${kind === 'done' ? ' done' : ''}`);
  const iconName = kind === 'done' ? 'check' : kind === 'search' ? 'search' : kind === 'scheduled' ? 'calendar' : 'sparkle';
  art.append(icon(iconName));
  ui.emptyState.replaceChildren(
    art,
    el('h3', 'empty-title', title),
    el('p', 'empty-sub', sub),
  );
  ui.emptyState.classList.toggle('slim', slim);
  ui.emptyState.hidden = false;
}

function actionButton(action, iconName, tip, extraClass = '') {
  const button = el('button', `icon-btn ${extraClass}`.trim());
  button.type = 'button';
  button.dataset.action = action;
  button.dataset.tip = tip;
  button.setAttribute('aria-label', tip);
  button.append(icon(iconName));
  return button;
}

function buildTaskRow(task, { upcoming = false, enteringId = null, draggable = false } = {}) {
  const row = el('div', 'task');
  row.dataset.id = task.id;
  if (task.priority) row.classList.add('priority');
  if (upcoming) row.classList.add('upcoming');
  if (task.id === enteringId) row.classList.add('entering');
  if (draggable && !upcoming) row.draggable = true;
  row.setAttribute('role', 'listitem');

  const check = el('button', 'task-check');
  check.type = 'button';
  check.dataset.action = 'complete';
  check.setAttribute('role', 'checkbox');
  check.setAttribute('aria-checked', 'false');
  check.setAttribute('aria-label', `Mark “${truncate(task.title, 48)}” as done`);
  check.dataset.tip = 'Mark done';
  check.append(icon('check'));

  const body = el('div', 'task-body');
  const title = el('div', 'task-title', task.title);
  const meta = el('div', 'task-meta');

  if (upcoming) {
    const ahead = calendarDiff(todayKey, task.scheduledFor);
    const badge = el('span', `badge ${ahead <= 1 ? 'soon' : 'when'}`);
    badge.append(icon('calendar'), el('span', '', formatDayLabel(task.scheduledFor, todayKey)));
    meta.append(badge);
  } else {
    const late = calendarDiff(task.scheduledFor, todayKey);
    if (late > 0) {
      const badge = el('span', 'badge carried');
      badge.append(icon('history'), el('span', '', late === 1 ? 'From yesterday' : `Carried ${late} days`));
      meta.append(badge);
    }
  }
  if (task.priority) {
    const badge = el('span', 'badge important');
    badge.append(icon('flag'), el('span', '', 'Important'));
    meta.append(badge);
  }

  body.append(title, meta);

  const actions = el('div', 'task-actions');
  const flag = actionButton('flag', 'flag', task.priority ? 'Remove important' : 'Mark important', `flag-btn${task.priority ? ' on' : ''}`);
  flag.setAttribute('aria-pressed', String(task.priority));
  actions.append(
    flag,
    actionButton('edit', 'pencil', 'Edit task'),
    actionButton('delete', 'trash', 'Delete task', 'del-btn'),
  );

  row.append(check, body, actions);
  return row;
}

function renderList({ enteringId = null } = {}) {
  clearAllRowTimers();
  dragTaskId = null;
  dropTarget = null;
  editingTaskId = null;
  tipSuppressed = true;

  const todayTasks = activeToday();
  const upcoming = activeUpcoming();
  const doneToday = completedOn(todayKey);
  const query = searchQuery.trim().toLowerCase();
  const searching = query.length > 0;
  const visibleToday = searching ? todayTasks.filter((task) => task.title.toLowerCase().includes(query)) : todayTasks;
  const visibleUpcoming = searching ? upcoming.filter((task) => task.title.toLowerCase().includes(query)) : upcoming;

  ui.taskList.replaceChildren(...visibleToday.map((task) => buildTaskRow(task, {
    upcoming: false,
    enteringId,
    draggable: !searching,
  })));
  ui.upcomingList.replaceChildren(...visibleUpcoming.map((task) => buildTaskRow(task, {
    upcoming: true,
    enteringId,
    draggable: false,
  })));
  ui.upcomingWrap.hidden = visibleUpcoming.length === 0;
  ui.upcomingCount.textContent = String(visibleUpcoming.length);

  if (searching) {
    if (visibleToday.length + visibleUpcoming.length === 0) {
      showEmpty('search', { title: 'No matches.', sub: 'Try a different word, or clear the search.', slim: false });
    } else {
      ui.emptyState.hidden = true;
    }
  } else if (todayTasks.length === 0) {
    if (doneToday.length > 0) {
      showEmpty('done', {
        title: 'All done for today.',
        sub: `You cleared ${doneToday.length} task${doneToday.length === 1 ? '' : 's'} — enjoy the rest of your day.`,
        slim: visibleUpcoming.length > 0,
      });
    } else if (visibleUpcoming.length > 0) {
      showEmpty('scheduled', {
        title: 'Nothing due today.',
        sub: 'Your upcoming tasks are lined up below.',
        slim: true,
      });
    } else {
      showEmpty('clear', {
        title: 'A clear slate.',
        sub: 'Add your first task above — even the small ones count.',
        slim: false,
      });
    }
  } else {
    ui.emptyState.hidden = true;
  }

  updateCounts();
  if (tipTarget && !tipTarget.isConnected) hideTip();
}

// ---------------------------------------------------------------------------
// Rendering — medium view (simple, scrollable, list-first)
// ---------------------------------------------------------------------------

function mediumSectionHead(label, count) {
  const head = el('div', 'm-section-head');
  head.append(el('span', 'm-section-label', label), el('span', 'm-section-count', String(count)));
  return head;
}

function mediumBadge(className, iconName, text) {
  const badge = el('span', `badge ${className}`);
  badge.append(icon(iconName), el('span', '', text));
  return badge;
}

function buildMediumEmpty(hasCompleted) {
  const wrap = el('div', 'm-empty');
  const art = el('div', `m-empty-art${hasCompleted ? ' done' : ''}`);
  art.append(icon(hasCompleted ? 'check' : 'plus'));
  wrap.append(
    art,
    el('div', 'm-empty-title', hasCompleted ? 'All clear.' : 'Nothing here yet.'),
    el('div', 'm-empty-sub', hasCompleted
      ? 'Click the + in the corner to add something new.'
      : 'Click the + in the corner to add your first task.'),
  );
  return wrap;
}

function buildMediumTask(task, { enteringId = null } = {}) {
  const row = el('div', 'm-task');
  row.dataset.id = task.id;
  if (task.priority) row.classList.add('priority');
  if (task.id === enteringId) row.classList.add('entering');

  const body = el('div', 'm-task-body');
  const title = el('div', 'm-task-title task-title', task.title);
  const meta = el('div', 'm-task-meta');

  if (task.scheduledFor > todayKey) {
    const ahead = calendarDiff(todayKey, task.scheduledFor);
    meta.append(mediumBadge(ahead <= 1 ? 'soon' : 'when', 'calendar', formatDayLabel(task.scheduledFor, todayKey)));
  } else {
    const late = calendarDiff(task.scheduledFor, todayKey);
    if (late > 0) {
      meta.append(mediumBadge('carried', 'history', late === 1 ? 'From yesterday' : `Carried ${late} days`));
    }
  }
  if (task.priority) meta.append(mediumBadge('important', 'flag', 'Important'));
  body.append(title, meta);

  const tools = el('div', 'm-task-tools');
  tools.append(actionButton('delete', 'trash', 'Delete task', 'm-del'));

  const check = el('button', 'm-check');
  check.type = 'button';
  check.dataset.action = 'complete';
  check.setAttribute('role', 'checkbox');
  check.setAttribute('aria-checked', 'false');
  check.setAttribute('aria-label', `Mark “${truncate(task.title, 48)}” as done`);
  check.dataset.tip = 'Mark done';
  check.append(icon('check'));

  row.append(body, tools, check);
  return row;
}

function renderMedium({ enteringId = null } = {}) {
  tipSuppressed = true;
  if (editingTaskId) editingTaskId = null;

  const todayTasks = activeToday();
  const upcoming = activeUpcoming();
  const nodes = [];

  // Medium is the simple list: only open tasks live here. Completed ones
  // collapse upward and vanish (Undo stays available in the toast, and the
  // full widget's History keeps the permanent record).
  if (todayTasks.length === 0 && upcoming.length === 0) {
    nodes.push(buildMediumEmpty(completedTasks().length > 0));
  } else {
    if (todayTasks.length > 0) {
      nodes.push(mediumSectionHead('Today', todayTasks.length));
      nodes.push(...todayTasks.map((task) => buildMediumTask(task, { enteringId })));
    }
    if (upcoming.length > 0) {
      nodes.push(mediumSectionHead('Upcoming', upcoming.length));
      nodes.push(...upcoming.map((task) => buildMediumTask(task, { enteringId })));
    }
  }

  ui.mList.replaceChildren(...nodes);
  if (tipTarget && !tipTarget.isConnected) hideTip();
}

// ---------------------------------------------------------------------------
// Rendering — history
// ---------------------------------------------------------------------------

function updateClearButton() {
  const hasHistory = allTasks().some((task) => task.completed);
  ui.btnClearHistory.hidden = !hasHistory;
  ui.btnClearHistory.classList.toggle('armed', clearHistoryArmed);
  ui.btnClearHistory.textContent = clearHistoryArmed ? 'Tap again to clear' : 'Clear';
}

function buildHistoryRow(task) {
  const row = el('div', 'history-item');
  row.dataset.id = task.id;

  const check = el('span', 'history-check');
  check.append(icon('check'));

  const body = el('div', 'history-body');
  const title = el('div', 'history-title', task.title);
  const meta = el('div', 'history-meta');
  const completedDay = dayKeyOfIso(task.completedAt);
  const time = formatTime(task.completedAt);
  meta.append(el('span', '', time ? `Done at ${time}` : 'Done'));

  const shift = calendarDiff(task.scheduledFor, completedDay);
  if (shift > 0) {
    const badge = el('span', 'badge when');
    badge.append(icon('calendar'), el('span', '', 'Done early'));
    meta.append(badge);
  } else if (shift < 0) {
    const badge = el('span', 'badge carried');
    badge.append(icon('history'), el('span', '', 'Carried over'));
    meta.append(badge);
  }
  if (task.priority) {
    const badge = el('span', 'badge important');
    badge.append(icon('flag'), el('span', '', 'Important'));
    meta.append(badge);
  }
  body.append(title, meta);

  const actions = el('div', 'history-actions');
  const future = task.scheduledFor > todayKey;
  const restore = actionButton('restore', 'undo', future ? 'Bring back to Upcoming' : 'Bring back to Today', 'restore-btn');
  const remove = actionButton('history-delete', 'trash', 'Delete from history', 'del-btn');
  actions.append(restore, remove);

  row.append(check, body, actions);
  return row;
}

function renderHistory() {
  const completed = completedTasks();
  const doneDays = new Set(completed.map((task) => dayKeyOfIso(task.completedAt)));
  const streak = computeStreak(doneDays);

  const todayDate = parseDayKey(todayKey);
  const isoDow = (todayDate.getDay() + 6) % 7; // Monday = 0
  const weekStart = addDays(todayKey, -isoDow);
  const weekEnd = addDays(weekStart, 6);
  const weekCount = completed.filter((task) => {
    const key = dayKeyOfIso(task.completedAt);
    return key >= weekStart && key <= weekEnd;
  }).length;

  ui.statStreak.textContent = String(streak);
  ui.statStreakUnit.textContent = streak === 1 ? 'day' : 'days';
  ui.statWeek.textContent = String(weekCount);
  ui.statTotal.textContent = String(completed.length);

  // 7-day chart ending today
  const countByDay = new Map();
  for (const task of completed) {
    const key = dayKeyOfIso(task.completedAt);
    countByDay.set(key, (countByDay.get(key) || 0) + 1);
  }
  const days = [];
  for (let i = 6; i >= 0; i -= 1) days.push(addDays(todayKey, -i));
  const counts = days.map((key) => countByDay.get(key) || 0);
  const maxCount = Math.max(1, ...counts);
  const weekTotal = counts.reduce((sum, n) => sum + n, 0);
  ui.chartTotal.textContent = `${weekTotal} completed`;

  const cols = days.map((key, index) => {
    const count = counts[index];
    const isToday = key === todayKey;
    const col = el('div', `chart-col${count > 0 ? ' has-count' : ' empty'}${isToday ? ' today' : ''}`);
    const label = formatDayShort(key);
    col.dataset.tip = `${label}${isToday ? ' (today)' : ''} · ${count} completed`;
    col.setAttribute('role', 'img');
    col.setAttribute('aria-label', `${label}: ${count} completed`);
    col.append(el('span', 'chart-val', count > 0 ? String(count) : ''));
    const barWrap = el('div', 'chart-bar-wrap');
    const bar = el('div', 'chart-bar');
    const height = count === 0 ? 3 : Math.max(12, Math.round((count / maxCount) * 100));
    bar.style.height = `${height}%`;
    barWrap.append(bar);
    col.append(barWrap);
    col.append(el('span', 'chart-day', WEEKDAYS_SHORT[parseDayKey(key).getDay()][0]));
    return col;
  });
  ui.weekChart.replaceChildren(...cols);

  updateClearButton();

  if (completed.length === 0) {
    const wrap = el('div', 'empty-state');
    const art = el('div', 'empty-art');
    art.append(icon('history'));
    wrap.append(
      art,
      el('h3', 'empty-title', 'Nothing finished yet.'),
      el('p', 'empty-sub', 'Check off a task and your wins will be kept here.'),
    );
    ui.historyList.replaceChildren(wrap);
    return;
  }

  const groups = new Map();
  for (const task of completed) {
    const key = dayKeyOfIso(task.completedAt);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(task);
  }
  const nodes = [];
  for (const [key, items] of groups.entries()) {
    const group = el('div', 'history-group');
    const head = el('div', 'history-group-head');
    head.append(
      el('span', 'history-group-title', formatDayLabel(key, todayKey)),
      el('span', 'history-group-count', `${items.length} done`),
    );
    group.append(head);
    for (const task of items) group.append(buildHistoryRow(task));
    nodes.push(group);
  }
  ui.historyList.replaceChildren(...nodes);
}

// ---------------------------------------------------------------------------
// Rendering — settings + window mode
// ---------------------------------------------------------------------------

function renderShortcutRow() {
  if (!ui.shortcutKey) return;
  const combo = ui.shortcutKey.parentElement;
  const row = ui.shortcutKey.closest('.shortcut-row');
  if (!combo || !row) return;
  const label = state.shortcutLabel;
  row.classList.toggle('unavailable', !label);
  combo.replaceChildren();
  if (label) {
    for (const part of label.split('+').map((s) => s.trim()).filter(Boolean)) combo.append(el('kbd', '', part));
  } else {
    combo.append(el('kbd', '', 'Unavailable'));
  }
}

function renderSettingsState() {
  const pinned = !!state.windowPrefs.alwaysOnTop;
  ui.btnPin.setAttribute('aria-pressed', String(pinned));
  ui.btnPin.dataset.tip = pinned ? 'Stop keeping on top' : 'Keep on top';
  ui.btnSettings.classList.toggle('active', activeView === 'settings');

  ui.setPin.setAttribute('aria-checked', String(pinned));
  ui.setLogin.setAttribute('aria-checked', String(!!state.loginEnabled));
  ui.setSound.setAttribute('aria-checked', String(!!state.data.settings.sound));
  for (const option of ui.sizeOptions) {
    option.setAttribute('aria-checked', String(option.dataset.modeSet === currentMode()));
  }
  ui.versionLabel.textContent = state.version;
  renderShortcutRow();
}

function renderSizeControl() {
  const mode = currentMode();
  const iconName = NEXT_MODE_ICON[mode];
  const label = NEXT_MODE_LABEL[mode];
  for (const button of [ui.btnSize, ui.mSizeBtn]) {
    if (!button) continue;
    const use = button.querySelector('use');
    if (use) use.setAttribute('href', `#i-${iconName}`);
    button.dataset.tip = label;
    button.setAttribute('aria-label', label);
  }
}

function applyWindowPrefs(prefs) {
  const previous = currentMode();
  state.windowPrefs = normalizeWindowPrefs(prefs);
  const mode = currentMode();
  renderSizeControl();

  ui.expanded.hidden = mode !== 'large';
  ui.medium.hidden = mode !== 'medium';
  ui.compact.hidden = mode !== 'compact';
  document.body.dataset.mode = mode;
  document.body.classList.toggle('is-compact', mode === 'compact');
  document.body.classList.toggle('is-medium', mode === 'medium');
  hideTip();
  tipSuppressed = true;
  if (mode !== 'medium') closeMediumAdd();

  if (mode === 'compact') {
    hideToast();
    closeSchedulePop();
    if (previous !== mode) closeSearch({ render: false });
    renderSettingsState();
    renderCompact();
    return;
  }

  if (mode === 'medium') {
    closeSchedulePop();
    if (previous !== mode) {
      closeSearch({ render: false });
      hideToast();
    }
    renderAll();
    return;
  }

  // Full widget.
  renderAll();
  if (focusAddAfterExpand) {
    focusAddAfterExpand = false;
    requestAnimationFrame(() => {
      ui.addInput.focus({ preventScroll: true });
      ui.addInput.select();
    });
  }
}

function renderAll({ enteringId = null } = {}) {
  applyTheme();
  renderHero();
  renderList({ enteringId });
  renderMedium({ enteringId });
  renderCompact();
  renderHistory();
  renderSettingsState();
}

// ---------------------------------------------------------------------------
// Task actions
// ---------------------------------------------------------------------------

function rowFor(id) {
  const medium = currentMode() === 'medium';
  const scope = medium ? ui.mList : ui.listScroll;
  const selector = medium ? '.m-task' : '.task';
  return Array.from(scope.querySelectorAll(selector)).find((node) => node.dataset.id === id) || null;
}

/** Re-render whichever active list is currently on screen. */
function refreshActiveList() {
  if (currentMode() === 'medium') renderMedium();
  else renderList();
}

function renderQuickState() {
  renderHero();
  updateCounts();
  renderCompact();
  renderHistory();
}

function completeTask(id) {
  const task = findTask(id);
  if (!task || task.completed) return;
  task.completed = true;
  task.completedAt = new Date().toISOString();

  const remaining = activeToday().length;
  const doneToday = completedOn(todayKey).length;
  const total = remaining + doneToday;
  const allDone = remaining === 0 && total > 0;

  // Either view: show the tick, then let the row collapse away (upwards in the
  // medium list, to the right in the full widget) before re-rendering the list.
  const row = rowFor(id);
  if (row) {
    row.classList.add('completing');
    const t1 = setTimeout(() => {
      if (task.completed) row.classList.add('leaving');
    }, 170);
    const t2 = setTimeout(() => {
      rowTimers.delete(id);
      if (task.completed) refreshActiveList();
    }, 560);
    rowTimers.set(id, [t1, t2]);
  } else {
    refreshActiveList();
  }

  renderQuickState();
  persist();

  showToast({
    icon: 'check',
    text: allDone ? 'All done for today — lovely.' : 'Task completed',
    action: 'Undo',
    onAction: () => undoComplete(id),
  });

  playSound(allDone ? 'allDone' : 'complete');
  if (allDone) {
    setTimeout(() => {
      if (dayKey(new Date()) === todayKey) burstConfetti();
    }, 230);
  }
}

function undoComplete(id) {
  clearRowTimers(id);
  const task = findTask(id);
  if (!task || !task.completed) return;
  task.completed = false;
  task.completedAt = null;
  persist();
  renderAll({ enteringId: id });
  showToast({ icon: 'undo', text: 'Task brought back' });
}

function togglePriority(id) {
  const task = findTask(id);
  if (!task) return;
  task.priority = !task.priority;
  persist();
  renderAll();
}

function deleteTask(id) {
  const index = state.data.tasks.findIndex((task) => task.id === id);
  if (index < 0) return;
  const snapshot = clone(state.data.tasks[index]);
  const wasCompleted = snapshot.completed;
  clearRowTimers(id);
  state.data.tasks.splice(index, 1);
  persist();
  renderAll();
  showToast({
    icon: 'trash',
    text: wasCompleted ? 'Removed from history' : 'Task deleted',
    action: 'Undo',
    onAction: () => {
      if (state.data.tasks.some((task) => task.id === snapshot.id)) return;
      state.data.tasks.splice(Math.min(index, state.data.tasks.length), 0, snapshot);
      persist();
      renderAll({ enteringId: wasCompleted ? null : snapshot.id });
      showToast({ icon: 'undo', text: 'Task restored' });
    },
  });
}

function restoreTask(id) {
  const task = findTask(id);
  if (!task || !task.completed) return;
  clearRowTimers(id);
  task.completed = false;
  task.completedAt = null;
  persist();
  renderAll({ enteringId: task.id });
  showToast({
    icon: 'undo',
    text: task.scheduledFor > todayKey ? 'Moved back to Upcoming' : 'Brought back to Today',
  });
}

function onClearHistoryClick() {
  if (!allTasks().some((task) => task.completed)) return;
  if (!clearHistoryArmed) {
    clearHistoryArmed = true;
    updateClearButton();
    clearTimeout(clearHistoryTimer);
    clearHistoryTimer = setTimeout(() => {
      clearHistoryArmed = false;
      updateClearButton();
    }, 3200);
    return;
  }
  clearTimeout(clearHistoryTimer);
  clearHistoryArmed = false;
  const snapshot = clone(state.data.tasks.filter((task) => task.completed));
  state.data.tasks = state.data.tasks.filter((task) => !task.completed);
  persist();
  renderAll();
  showToast({
    icon: 'trash',
    text: 'History cleared',
    action: 'Undo',
    onAction: () => {
      const existing = new Set(state.data.tasks.map((task) => task.id));
      const restore = snapshot.filter((task) => !existing.has(task.id));
      if (!restore.length) return;
      state.data.tasks.push(...restore);
      persist();
      renderAll();
      showToast({ icon: 'undo', text: 'History restored' });
    },
  });
}

function startEdit(id) {
  if (editingTaskId) return;
  const task = findTask(id);
  const row = rowFor(id);
  if (!task || !row || task.completed) return;
  const titleEl = row.querySelector('.task-title');
  if (!titleEl) return;

  editingTaskId = id;
  row.draggable = false;
  row.classList.add('editing');
  titleEl.hidden = true;

  const input = el('input', 'edit-input');
  input.type = 'text';
  input.maxLength = MAX_TITLE_LENGTH;
  input.value = task.title;
  input.spellcheck = false;
  input.setAttribute('aria-label', 'Edit task');
  titleEl.parentElement.insertBefore(input, titleEl);

  let finished = false;
  const finish = (save, focusAdd) => {
    if (finished) return;
    finished = true;
    if (editingTaskId === id) editingTaskId = null;
    const nextTitle = save ? sanitizeTitle(input.value) : task.title;
    if (save && nextTitle && nextTitle !== task.title) {
      task.title = nextTitle;
      persist();
      renderAll();
    } else {
      refreshActiveList();
    }
    if (focusAdd) {
      requestAnimationFrame(() => {
        if (activeView === 'main' && currentMode() === 'large') ui.addInput.focus({ preventScroll: true });
      });
    }
  };

  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      finish(true, true);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      finish(false, true);
    }
  });
  input.addEventListener('blur', () => finish(true, false));
  input.addEventListener('click', (event) => event.stopPropagation());
  input.addEventListener('dblclick', (event) => event.stopPropagation());

  requestAnimationFrame(() => {
    input.focus({ preventScroll: true });
    const end = input.value.length;
    try { input.setSelectionRange(end, end); } catch { /* ignore */ }
  });
}

// --- Drag to reorder (today's active tasks) ---

function clearDropHints() {
  for (const node of ui.taskList.querySelectorAll('.drop-before, .drop-after')) {
    node.classList.remove('drop-before', 'drop-after');
  }
}

function endDrag() {
  dragTaskId = null;
  dropTarget = null;
  for (const node of ui.taskList.querySelectorAll('.dragging, .drop-before, .drop-after')) {
    node.classList.remove('dragging', 'drop-before', 'drop-after');
  }
}

function reorderTasks(draggedId, targetId, before) {
  const list = activeToday();
  const dragged = list.find((task) => task.id === draggedId);
  if (!dragged) return;
  const reordered = list.filter((task) => task.id !== draggedId);
  let index = reordered.findIndex((task) => task.id === targetId);
  if (index < 0) return;
  if (!before) index += 1;
  reordered.splice(index, 0, dragged);
  reordered.forEach((task, i) => { task.order = i; });
  persist();
  renderList();
}

// ---------------------------------------------------------------------------
// Add + schedule + search
// ---------------------------------------------------------------------------

function normalizeAddSchedule(key) {
  if (typeof key !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return null;
  return key > todayKey ? key : null;
}

function setAddSchedule(key) {
  addSchedule = normalizeAddSchedule(key);
  applyScheduleUi();
}

function updateAddUi() {
  ui.addSubmit.disabled = !sanitizeTitle(ui.addInput.value);
  ui.btnPriority.setAttribute('aria-pressed', String(addPriority));
}

function applyScheduleUi() {
  addSchedule = normalizeAddSchedule(addSchedule);
  const effective = addSchedule || todayKey;
  const tomorrow = addDays(todayKey, 1);
  const nextMon = nextMondayKey(todayKey);
  const withYear = parseDayKey(effective).getFullYear() !== parseDayKey(todayKey).getFullYear();
  const label = !addSchedule ? 'Today' : effective === tomorrow ? 'Tomorrow' : formatDayShort(effective, withYear);

  ui.scheduleLabel.textContent = label;
  ui.btnSchedule.classList.toggle('active', !!addSchedule);
  const tip = addSchedule ? `Scheduled for ${label} — click to change` : 'When is this task for?';
  ui.btnSchedule.dataset.tip = tip;

  const nextDate = parseDayKey(nextMon);
  ui.nextweekLabel.textContent = `Next Monday · ${nextDate.getDate()} ${MONTHS_SHORT[nextDate.getMonth()]}`;

  ui.scheduleDate.min = todayKey;
  ui.scheduleDate.value = effective;

  for (const item of ui.schedulePop.querySelectorAll('.pop-item')) {
    const kind = item.dataset.schedule;
    let selected = false;
    if (kind === 'today') selected = effective === todayKey;
    else if (kind === 'tomorrow') selected = effective === tomorrow;
    else if (kind === 'nextweek') selected = effective === nextMon && effective !== tomorrow;
    item.classList.toggle('selected', selected);
  }
}

function openSchedulePop() {
  applyScheduleUi();
  ui.schedulePop.hidden = false;
  ui.btnSchedule.setAttribute('aria-expanded', 'true');
}

function closeSchedulePop() {
  if (!ui.schedulePop || ui.schedulePop.hidden) return;
  ui.schedulePop.hidden = true;
  if (ui.btnSchedule) ui.btnSchedule.setAttribute('aria-expanded', 'false');
}

function onSchedulePopClick(event) {
  const item = event.target.closest ? event.target.closest('.pop-item') : null;
  if (!item) return;
  const kind = item.dataset.schedule;
  if (kind === 'today') setAddSchedule(null);
  else if (kind === 'tomorrow') setAddSchedule(addDays(todayKey, 1));
  else if (kind === 'nextweek') setAddSchedule(nextMondayKey(todayKey));
  closeSchedulePop();
  ui.addInput.focus({ preventScroll: true });
}

function onScheduleDateChange() {
  const value = ui.scheduleDate.value;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value) && value >= todayKey) {
    setAddSchedule(value);
    closeSchedulePop();
    ui.addInput.focus({ preventScroll: true });
  } else {
    applyScheduleUi();
  }
}

function shakeForm(form) {
  form.classList.remove('shake');
  void form.offsetWidth;
  form.classList.add('shake');
  setTimeout(() => form.classList.remove('shake'), 360);
}

function createTask(title, { scheduledFor = todayKey, priority = false } = {}) {
  const minOrder = state.data.tasks.reduce((min, task) => Math.min(min, Number.isFinite(task.order) ? task.order : 0), 0);
  return {
    id: uid(),
    title,
    createdAt: new Date().toISOString(),
    scheduledFor,
    completed: false,
    completedAt: null,
    priority,
    order: minOrder - 1,
  };
}

function addTask(rawTitle) {
  const title = sanitizeTitle(rawTitle);
  if (!title) {
    shakeForm(ui.addForm);
    ui.addInput.focus({ preventScroll: true });
    return false;
  }
  const scheduledFor = normalizeAddSchedule(addSchedule) || todayKey;
  const task = createTask(title, { scheduledFor, priority: addPriority });
  state.data.tasks.push(task);

  addPriority = false;
  addSchedule = null;
  ui.addInput.value = '';
  if (searchOpen) closeSearch({ render: false });
  closeSchedulePop();
  updateAddUi();
  applyScheduleUi();
  persist();
  renderAll({ enteringId: task.id });
  try { ui.listScroll.scrollTo({ top: 0, behavior: 'smooth' }); } catch { ui.listScroll.scrollTop = 0; }

  if (scheduledFor > todayKey) {
    const label = formatDayLabel(scheduledFor, todayKey);
    showToast({
      icon: 'calendar',
      text: label === 'Tomorrow' ? 'Scheduled for tomorrow' : `Scheduled for ${label}`,
    });
  }
  ui.addInput.focus({ preventScroll: true });
  return true;
}

function onAddSubmit(event) {
  event.preventDefault();
  addTask(ui.addInput.value);
}

// --- Medium view: "+" reveals a tiny inline add box -------------------------

function updateMediumAddUi() {
  ui.mAddSubmit.disabled = !sanitizeTitle(ui.mAddInput.value);
}

function openMediumAdd({ focus = true } = {}) {
  if (currentMode() !== 'medium') return;
  ui.mAddForm.hidden = false;
  ui.mAddBtn.setAttribute('aria-expanded', 'true');
  ui.mAddBtn.dataset.tip = 'Close add';
  ui.mAddBtn.setAttribute('aria-label', 'Close add');
  updateMediumAddUi();
  if (focus) requestAnimationFrame(() => ui.mAddInput.focus({ preventScroll: true }));
}

function closeMediumAdd() {
  if (ui.mAddForm.hidden) return;
  ui.mAddForm.hidden = true;
  ui.mAddBtn.setAttribute('aria-expanded', 'false');
  ui.mAddBtn.dataset.tip = 'Add a task';
  ui.mAddBtn.setAttribute('aria-label', 'Add a task');
  ui.mAddInput.value = '';
  updateMediumAddUi();
}

function toggleMediumAdd() {
  if (ui.mAddForm.hidden) openMediumAdd();
  else closeMediumAdd();
}

function onMediumAddSubmit(event) {
  event.preventDefault();
  const title = sanitizeTitle(ui.mAddInput.value);
  if (!title) {
    shakeForm(ui.mAddForm);
    ui.mAddInput.focus({ preventScroll: true });
    return;
  }
  // Tasks added from the medium widget are plain open-ended tasks: they stay
  // until completed or deleted, and carry over automatically day after day.
  const task = createTask(title, { scheduledFor: todayKey, priority: false });
  state.data.tasks.push(task);
  ui.mAddInput.value = '';
  updateMediumAddUi();
  persist();
  renderAll({ enteringId: task.id });
  try { ui.mScroll.scrollTo({ top: 0, behavior: 'smooth' }); } catch { ui.mScroll.scrollTop = 0; }
  ui.mAddInput.focus({ preventScroll: true });
}

function openSearch() {
  if (activeView !== 'main') return;
  searchOpen = true;
  ui.searchRow.hidden = false;
  ui.searchInput.value = searchQuery;
  ui.searchInput.focus({ preventScroll: true });
  ui.searchInput.select();
}

function closeSearch({ render = true, focusAdd = false } = {}) {
  searchOpen = false;
  searchQuery = '';
  ui.searchInput.value = '';
  ui.searchRow.hidden = true;
  if (render) renderList();
  if (focusAdd && currentMode() === 'large') ui.addInput.focus({ preventScroll: true });
}

function onSearchInput() {
  searchQuery = ui.searchInput.value;
  ui.listScroll.scrollTop = 0;
  renderList();
}

// ---------------------------------------------------------------------------
// Views, window modes, day rollover
// ---------------------------------------------------------------------------

function openView(name) {
  if (!['main', 'history', 'settings'].includes(name)) return;
  const previous = activeView;
  activeView = name;
  for (const view of ui.views) {
    view.classList.toggle('active', view.id === `view-${name}`);
  }
  closeSchedulePop();
  hideTip();
  tipSuppressed = true;
  renderSettingsState();
  ui.btnSettings.dataset.tip = name === 'settings' ? 'Back to today' : 'Settings';

  if (name === 'history') {
    renderHistory();
    const scroller = ui.viewHistory.querySelector('.panel-scroll');
    if (scroller) scroller.scrollTop = 0;
  } else if (name === 'settings') {
    const scroller = ui.viewSettings.querySelector('.panel-scroll');
    if (scroller) scroller.scrollTop = 0;
  } else if (previous !== 'main') {
    refreshDay();
    requestAnimationFrame(() => {
      if (currentMode() === 'large') ui.addInput.focus({ preventScroll: true });
    });
  }
}

function onDayRollover(newKey) {
  const previous = todayKey;
  todayKey = newKey;
  addSchedule = normalizeAddSchedule(addSchedule);
  const carried = state.data.tasks.some((task) => !task.completed && task.scheduledFor <= previous);
  applyScheduleUi();
  renderAll();
  if (carried) {
    showToast({ icon: 'sparkle', text: 'A new day — unfinished tasks carried over' });
  }
}

function refreshDay() {
  const now = new Date();
  const key = dayKey(now);
  if (key !== todayKey) {
    onDayRollover(key);
    return true;
  }
  const greet = greetingFor(now);
  if (greet !== currentGreeting) renderHero();
  return false;
}

async function setPinned(next) {
  try {
    const prefs = await api.setAlwaysOnTop(!!next);
    if (prefs) applyWindowPrefs(prefs);
  } catch (error) {
    console.error('Could not change always-on-top:', error);
  }
}

async function setWindowMode(mode) {
  const next = normalizeMode(mode);
  if (currentMode() === next) return;
  hideTip();
  closeSchedulePop();
  try {
    const prefs = await api.setMode(next);
    if (prefs) applyWindowPrefs(prefs);
  } catch (error) {
    console.error('Could not change window size:', error);
  }
}

function cycleWindowMode() {
  setWindowMode(NEXT_MODE[currentMode()]);
}

async function expandWidget(focusAdd) {
  if (focusAdd) focusAddAfterExpand = true;
  if (currentMode() !== 'compact') {
    focusAddAfterExpand = false;
    if (focusAdd) {
      if (currentMode() === 'medium') {
        openMediumAdd();
      } else {
        ui.addInput.focus({ preventScroll: true });
        ui.addInput.select();
      }
    }
    return;
  }
  try {
    const prefs = await api.setMode('large');
    if (prefs) applyWindowPrefs(prefs);
  } catch (error) {
    focusAddAfterExpand = false;
    console.error('Could not expand the widget:', error);
  }
}

function handleSummon() {
  closeSchedulePop();
  refreshDay();
  const mode = currentMode();
  if (mode === 'compact') return;
  if (mode === 'medium') {
    openMediumAdd();
    requestAnimationFrame(() => {
      ui.mAddInput.focus({ preventScroll: true });
      ui.mAddInput.select();
    });
    return;
  }
  if (activeView !== 'main') {
    openView('main');
    return;
  }
  requestAnimationFrame(() => {
    ui.addInput.focus({ preventScroll: true });
    ui.addInput.select();
  });
}

// ---------------------------------------------------------------------------
// Settings actions
// ---------------------------------------------------------------------------

function setTheme(theme) {
  const next = theme === 'light' ? 'light' : 'dark';
  if (state.data.settings.theme === next) {
    applyTheme();
    return;
  }
  state.data.settings.theme = next;
  applyTheme();
  renderSettingsState();
  persist();
}

function toggleSound() {
  state.data.settings.sound = !state.data.settings.sound;
  renderSettingsState();
  if (state.data.settings.sound) playSound('soft');
  persist();
}

let loginBusy = false;

async function toggleLogin() {
  if (loginBusy) return;
  loginBusy = true;
  const next = !state.loginEnabled;
  try {
    const result = await api.setLogin(next);
    if (result && result.ok) {
      state.loginEnabled = !!result.enabled;
      showToast({
        icon: 'power',
        text: state.loginEnabled ? 'Tally will start when you sign in' : 'Launch at login turned off',
      });
    } else {
      if (result) state.loginEnabled = !!result.enabled;
      showToast({ icon: 'info', text: 'Could not update the startup shortcut' });
    }
  } catch {
    showToast({ icon: 'info', text: 'Could not update the startup shortcut' });
  } finally {
    loginBusy = false;
    renderSettingsState();
  }
}

let exporting = false;

async function exportBackup() {
  if (exporting) return;
  exporting = true;
  try {
    await persist();
    const result = await api.exportBackup();
    if (result && result.ok) showToast({ icon: 'download', text: 'Backup saved' });
    else if (result && !result.canceled) showToast({ icon: 'info', text: 'Export failed' });
  } catch {
    showToast({ icon: 'info', text: 'Export failed' });
  } finally {
    exporting = false;
  }
}

// ---------------------------------------------------------------------------
// Delegated handlers
// ---------------------------------------------------------------------------

function handleTaskAreaClick(event) {
  const button = event.target.closest ? event.target.closest('button') : null;
  if (!button) return;
  const action = button.dataset.action;
  if (!action) return;
  const holder = button.closest('[data-id]');
  const id = holder && holder.dataset.id;
  if (!id) return;

  if (action === 'complete') completeTask(id);
  else if (action === 'flag') togglePriority(id);
  else if (action === 'edit') startEdit(id);
  else if (action === 'delete') deleteTask(id);
}

function handleTaskDblClick(event) {
  const title = event.target.closest ? event.target.closest('.task-title') : null;
  if (!title) return;
  const row = title.closest('.task');
  if (!row || row.classList.contains('completing')) return;
  startEdit(row.dataset.id);
}

function handleMediumClick(event) {
  const button = event.target.closest ? event.target.closest('button') : null;
  if (!button) return;
  const action = button.dataset.action;
  if (!action) return;
  const holder = button.closest('[data-id]');
  const id = holder && holder.dataset.id;
  if (!id) return;

  if (action === 'complete') completeTask(id);
  else if (action === 'delete') deleteTask(id);
}

function handleMediumDblClick(event) {
  const title = event.target.closest ? event.target.closest('.m-task-title') : null;
  if (!title) return;
  const row = title.closest('.m-task');
  if (!row || row.classList.contains('completing')) return;
  startEdit(row.dataset.id);
}

function handleHistoryClick(event) {
  const button = event.target.closest ? event.target.closest('button') : null;
  if (!button) return;
  const action = button.dataset.action;
  const holder = button.closest('.history-item');
  const id = holder && holder.dataset.id;
  if (!id) return;

  if (action === 'restore') restoreTask(id);
  else if (action === 'history-delete') deleteTask(id);
}

// ---------------------------------------------------------------------------
// Wiring
// ---------------------------------------------------------------------------

let loginShortcutInfo = null;

function bindEvents() {
  // Add + schedule
  ui.addForm.addEventListener('submit', onAddSubmit);
  ui.addInput.addEventListener('input', updateAddUi);
  ui.btnPriority.addEventListener('click', () => {
    addPriority = !addPriority;
    updateAddUi();
    ui.addInput.focus({ preventScroll: true });
  });
  ui.btnSchedule.addEventListener('click', () => {
    if (ui.schedulePop.hidden) openSchedulePop();
    else closeSchedulePop();
  });
  ui.schedulePop.addEventListener('click', onSchedulePopClick);
  ui.scheduleDate.addEventListener('change', onScheduleDateChange);
  document.addEventListener('pointerdown', (event) => {
    if (ui.schedulePop.hidden) return;
    if (ui.schedulePop.contains(event.target) || ui.btnSchedule.contains(event.target)) return;
    closeSchedulePop();
  }, true);

  // Search
  ui.btnSearch.addEventListener('click', () => {
    if (searchOpen) closeSearch({ focusAdd: true });
    else openSearch();
  });
  ui.searchInput.addEventListener('input', onSearchInput);
  ui.searchClear.addEventListener('click', () => closeSearch({ focusAdd: true }));

  // List interactions
  ui.listScroll.addEventListener('click', handleTaskAreaClick);
  ui.listScroll.addEventListener('dblclick', handleTaskDblClick);
  ui.mList.addEventListener('click', handleMediumClick);
  ui.mList.addEventListener('dblclick', handleMediumDblClick);
  ui.historyList.addEventListener('click', handleHistoryClick);

  // Medium view: "+" only reveals a small inline add box
  ui.mAddBtn.addEventListener('click', toggleMediumAdd);
  ui.mAddForm.addEventListener('submit', onMediumAddSubmit);
  ui.mAddInput.addEventListener('input', updateMediumAddUi);
  ui.mAddInput.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closeMediumAdd();
    }
  });

  // Drag reorder
  ui.taskList.addEventListener('dragstart', (event) => {
    const row = event.target.closest ? event.target.closest('.task') : null;
    if (!row || searchQuery.trim() || editingTaskId) { event.preventDefault(); return; }
    if (event.target.closest('button, input')) { event.preventDefault(); return; }
    dragTaskId = row.dataset.id;
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
      try { event.dataTransfer.setData('text/plain', dragTaskId); } catch { /* ignore */ }
    }
    setTimeout(() => {
      if (dragTaskId === row.dataset.id) row.classList.add('dragging');
    }, 0);
  });
  ui.taskList.addEventListener('dragover', (event) => {
    if (!dragTaskId) return;
    const row = event.target.closest ? event.target.closest('.task') : null;
    if (!row || row.dataset.id === dragTaskId) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
    const rect = row.getBoundingClientRect();
    const before = event.clientY < rect.top + rect.height / 2;
    clearDropHints();
    row.classList.add(before ? 'drop-before' : 'drop-after');
    dropTarget = { id: row.dataset.id, before };
  });
  ui.taskList.addEventListener('drop', (event) => {
    if (!dragTaskId) return;
    event.preventDefault();
    const draggedId = dragTaskId;
    const target = dropTarget;
    endDrag();
    if (target && target.id !== draggedId) reorderTasks(draggedId, target.id, target.before);
  });
  ui.taskList.addEventListener('dragend', endDrag);

  // Navigation
  ui.btnHistory.addEventListener('click', () => openView('history'));
  ui.btnClearHistory.addEventListener('click', onClearHistoryClick);
  document.querySelectorAll('[data-back]').forEach((button) => {
    button.addEventListener('click', () => openView('main'));
  });

  // Titlebar + compact bar
  ui.btnPin.addEventListener('click', () => setPinned(!state.windowPrefs.alwaysOnTop));
  ui.btnSize.addEventListener('click', cycleWindowMode);
  ui.mSizeBtn.addEventListener('click', cycleWindowMode);
  ui.btnSettings.addEventListener('click', () => openView(activeView === 'settings' ? 'main' : 'settings'));
  ui.btnHide.addEventListener('click', () => {
    closeSchedulePop();
    hideTip();
    api.hide();
  });
  ui.btnQuit.addEventListener('click', () => api.quit());

  ui.compact.addEventListener('click', (event) => {
    if (event.target.closest && event.target.closest('button')) return;
    expandWidget(false);
  });
  ui.compactAdd.addEventListener('click', () => expandWidget(true));
  ui.compactExpand.addEventListener('click', () => expandWidget(false));

  // Settings
  ui.themeOptions.forEach((option) => {
    option.addEventListener('click', () => setTheme(option.dataset.themeSet));
  });
  ui.sizeOptions.forEach((option) => {
    option.addEventListener('click', () => setWindowMode(option.dataset.modeSet));
  });
  ui.setPin.addEventListener('click', () => setPinned(!state.windowPrefs.alwaysOnTop));
  ui.setLogin.addEventListener('click', toggleLogin);
  ui.setSound.addEventListener('click', toggleSound);
  ui.btnExport.addEventListener('click', exportBackup);
  ui.btnFolder.addEventListener('click', () => {
    api.openDataFolder().catch(() => showToast({ icon: 'info', text: 'Could not open the data folder' }));
  });

  // Window events
  window.addEventListener('blur', () => {
    closeSchedulePop();
    hideTip();
  });

  // Tooltips (one shared floating label so scroll areas never clip them)
  const closestTip = (node) => (node && node.closest ? node.closest('[data-tip]') : null);
  document.addEventListener('pointermove', () => { tipSuppressed = false; }, true);
  document.addEventListener('pointerover', (event) => {
    if (tipSuppressed) return;
    const target = closestTip(event.target);
    if (!target || target === tipTarget) return;
    clearTimeout(tipTimer);
    tipTimer = setTimeout(() => showTip(target), 360);
  });
  document.addEventListener('pointerout', (event) => {
    const target = closestTip(event.target);
    if (!target) return;
    if (event.relatedTarget && target.contains(event.relatedTarget)) return;
    if (target === tipTarget) hideTip();
    else if (tipTimer) { clearTimeout(tipTimer); tipTimer = null; }
  });
  document.addEventListener('pointerdown', () => {
    if (tipTimer) { clearTimeout(tipTimer); tipTimer = null; }
    if (tipTarget) hideTip();
  }, true);
  document.addEventListener('focusin', (event) => {
    const target = closestTip(event.target);
    if (!target) return;
    let keyboardFocus = false;
    try { keyboardFocus = event.target.matches(':focus-visible'); } catch { /* ignore */ }
    if (keyboardFocus) showTip(target);
  });
  document.addEventListener('focusout', () => { if (tipTarget) hideTip(); });
  document.addEventListener('scroll', () => { if (tipTarget || tipTimer) hideTip(); }, true);

  // Keyboard shortcuts
  document.addEventListener('keydown', (event) => {
    const target = event.target;
    const isTyping = !!(target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable));

    if (event.key === 'Escape') {
      if (!ui.schedulePop.hidden) {
        event.preventDefault();
        closeSchedulePop();
        return;
      }
      if (target === ui.searchInput) {
        event.preventDefault();
        closeSearch({ focusAdd: true });
        return;
      }
      if (isTyping) return;
      if (activeView !== 'main') {
        event.preventDefault();
        openView('main');
        return;
      }
      if (searchOpen) {
        event.preventDefault();
        closeSearch({ focusAdd: true });
        return;
      }
      hideTip();
      return;
    }

    // "/" opens search whenever you're not mid-way through typing a task.
    const addInputIdle = target === ui.addInput && ui.addInput.value === '';
    if (event.key === '/' && (!isTyping || addInputIdle) && !event.ctrlKey && !event.metaKey && !event.altKey) {
      if (activeView !== 'main' || currentMode() !== 'large') return;
      event.preventDefault();
      openSearch();
    }
  });

  // Main-process notifications
  api.onWindowPrefs((prefs) => applyWindowPrefs(prefs));
  api.onLoginChanged((enabled) => {
    state.loginEnabled = !!enabled;
    renderSettingsState();
  });
  api.onSummon(handleSummon);
  api.onWake(() => refreshDay());
}

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------

async function init() {
  bindEvents();

  let info = null;
  try {
    info = await api.init();
  } catch (error) {
    console.error('Tally failed to load its data:', error);
  }

  state.data = normalizeLoadedData(info && info.data ? info.data : null);
  state.windowPrefs = normalizeWindowPrefs(info && info.windowPrefs);
  state.loginEnabled = !!(info && info.loginEnabled);
  state.shortcutLabel = info ? info.shortcutLabel : null;
  state.version = (info && info.version) || '1.0.0';
  state.dataDir = (info && info.dataDir) || '';
  todayKey = dayKey(new Date());
  addSchedule = null;

  applyTheme();
  applyScheduleUi();
  updateAddUi();
  renderAll();
  applyWindowPrefs(state.windowPrefs);
  setSaveLabel('saved');

  if (currentMode() === 'large') {
    setTimeout(() => {
      if (currentMode() === 'large' && document.activeElement !== ui.addInput && activeView === 'main') {
        ui.addInput.focus({ preventScroll: true });
      }
    }, 60);
  }

  setInterval(() => refreshDay(), 15000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refreshDay();
  });
  window.addEventListener('focus', () => refreshDay());
  window.addEventListener('resize', () => {
    if (tipTarget) hideTip();
  });
}

init();

