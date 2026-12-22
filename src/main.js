'use strict';

const {
  app, BrowserWindow, ipcMain, Tray, Menu, nativeImage, screen, shell,
  globalShortcut, powerMonitor, dialog,
} = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const APP_ID = 'com.quorlum.tally';
const SHORTCUT_ACCELERATOR = 'CommandOrControl+Alt+T';
const SHORTCUT_LABEL = 'Ctrl + Alt + T';

const ASSETS_DIR = path.join(__dirname, '..', 'assets');
const ICON_ICO = path.join(ASSETS_DIR, 'icon.ico');

// Three fixed widget sizes: full view, simple medium list, slim compact bar.
const MODE_SIZES = {
  large: { width: 396, height: 692 },
  medium: { width: 372, height: 460 },
  compact: { width: 372, height: 92 },
};
const MODES = ['large', 'medium', 'compact'];
const MODE_LABELS = { large: 'Large', medium: 'Medium', compact: 'Compact (small)' };
const SCREEN_MARGIN = 26;

const IS_TEST = !!process.env.TALLY_TEST;

// Keep tests (and portable experiments) away from the real profile.
if (process.env.TALLY_USER_DATA) {
  app.setPath('userData', path.resolve(process.env.TALLY_USER_DATA));
}

app.setAppUserModelId(APP_ID);

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

function localDayKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

function writeJsonAtomic(file, value) {
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2), 'utf8');
  fs.renameSync(tmp, file);
}

// ---------------------------------------------------------------------------
// Data folder / files
// ---------------------------------------------------------------------------

let dataFilePath = '';
let dataBackupPath = '';
let windowFilePath = '';
let windowBackupPath = '';

function initPaths() {
  const dir = app.getPath('userData');
  fs.mkdirSync(dir, { recursive: true });
  dataFilePath = path.join(dir, 'data.json');
  dataBackupPath = path.join(dir, 'data.backup.json');
  windowFilePath = path.join(dir, 'window.json');
  windowBackupPath = path.join(dir, 'window.backup.json');
}

function defaultData() {
  return {
    version: 1,
    tasks: [],
    settings: { theme: 'dark', sound: true },
    meta: { createdAt: new Date().toISOString() },
  };
}

function sanitizeTitle(value) {
  if (typeof value !== 'string') return '';
  return value.replace(/\s+/g, ' ').trim().slice(0, 200);
}

function sanitizeDayKey(value, fallback) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return fallback;
  const [y, m, d] = value.split('-').map(Number);
  const probe = new Date(y, m - 1, d);
  if (probe.getFullYear() !== y || probe.getMonth() !== m - 1 || probe.getDate() !== d) return fallback;
  return value;
}

function sanitizeIso(value) {
  if (typeof value !== 'string') return null;
  const t = Date.parse(value);
  if (!Number.isFinite(t)) return null;
  return new Date(t).toISOString();
}

function sanitizeData(raw) {
  const fallback = defaultData();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return fallback;

  const now = new Date();
  const today = localDayKey(now);
  const seen = new Set();
  const tasks = [];

  if (Array.isArray(raw.tasks)) {
    for (const item of raw.tasks.slice(0, 20000)) {
      if (!item || typeof item !== 'object') continue;
      const title = sanitizeTitle(item.title);
      if (!title) continue;

      let id = typeof item.id === 'string' && item.id.length <= 80 ? item.id : '';
      if (!id || seen.has(id)) id = crypto.randomUUID();
      seen.add(id);

      const completed = item.completed === true;
      const createdAt = sanitizeIso(item.createdAt) || now.toISOString();
      const completedAt = completed ? (sanitizeIso(item.completedAt) || now.toISOString()) : null;

      tasks.push({
        id,
        title,
        createdAt,
        scheduledFor: sanitizeDayKey(item.scheduledFor, localDayKey(new Date(createdAt)) || today),
        completed,
        completedAt,
        priority: item.priority === true,
        order: isFiniteNumber(item.order) ? item.order : tasks.length,
      });
    }
  }

  const rawSettings = raw.settings && typeof raw.settings === 'object' ? raw.settings : {};
  const settings = {
    theme: rawSettings.theme === 'light' ? 'light' : 'dark',
    sound: rawSettings.sound !== false,
  };

  const rawMeta = raw.meta && typeof raw.meta === 'object' ? raw.meta : {};
  const meta = {
    createdAt: sanitizeIso(rawMeta.createdAt) || now.toISOString(),
  };

  return { version: 1, tasks, settings, meta };
}

function loadData() {
  let raw = readJson(dataFilePath);
  if (!raw) raw = readJson(dataBackupPath);
  return sanitizeData(raw);
}

function saveData(raw) {
  const clean = sanitizeData(raw);
  const tmp = `${dataFilePath}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(clean, null, 2), 'utf8');
  try {
    if (fs.existsSync(dataFilePath)) fs.copyFileSync(dataFilePath, dataBackupPath);
  } catch {
    // A failed backup copy must never block saving the real file.
  }
  fs.renameSync(tmp, dataFilePath);
  return { ok: true, savedAt: new Date().toISOString() };
}

// ---------------------------------------------------------------------------
// Window state
// ---------------------------------------------------------------------------

function normalizeMode(value) {
  return MODES.includes(value) ? value : 'large';
}

function defaultWindowState() {
  return { mode: 'large', large: null, medium: null, compact: null, alwaysOnTop: false };
}

function normalizeRect(rect) {
  if (!rect || typeof rect !== 'object') return null;
  if (![rect.x, rect.y, rect.width, rect.height].every(isFiniteNumber)) return null;
  return {
    x: Math.round(rect.x),
    y: Math.round(rect.y),
    width: Math.round(rect.width),
    height: Math.round(rect.height),
  };
}

function loadWindowState() {
  const saved = readJson(windowFilePath) || readJson(windowBackupPath);
  const fresh = !saved || typeof saved !== 'object';
  const raw = fresh ? {} : saved;
  // Older builds stored `compactMode` + `normal`; migrate those cleanly.
  let mode = MODES.includes(raw.mode) ? raw.mode : null;
  if (!mode) mode = raw.compactMode === true ? 'compact' : 'large';
  return {
    mode,
    large: normalizeRect(raw.large || raw.normal),
    medium: normalizeRect(raw.medium),
    compact: normalizeRect(raw.compact),
    // First run: float above other windows so the widget is visible straight away.
    // After that, whatever the user chose (pin button, tray, Settings) is remembered.
    alwaysOnTop: fresh ? true : raw.alwaysOnTop === true,
  };
}

function writeWindowState() {
  try {
    const tmp = `${windowFilePath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(winState, null, 2), 'utf8');
    if (fs.existsSync(windowFilePath)) fs.copyFileSync(windowFilePath, windowBackupPath);
    fs.renameSync(tmp, windowFilePath);
  } catch {
    // Window geometry is nice-to-have; never crash over it.
  }
}

function primaryWorkArea() {
  return screen.getPrimaryDisplay().workArea;
}

function defaultNormalBounds() {
  const wa = primaryWorkArea();
  const width = Math.min(MODE_SIZES.large.width, wa.width);
  const height = Math.min(MODE_SIZES.large.height, Math.max(320, wa.height - 24), wa.height);
  return {
    x: wa.x + wa.width - width - SCREEN_MARGIN,
    y: wa.y + Math.min(SCREEN_MARGIN, Math.max(0, wa.height - height)),
    width,
    height,
  };
}

function clampBoundsToDisplay(rect, mode) {
  const display = screen.getDisplayMatching({
    x: Math.round(rect.x), y: Math.round(rect.y),
    width: Math.max(1, Math.round(rect.width)), height: Math.max(1, Math.round(rect.height)),
  });
  const wa = display.workArea;

  // Tally is a fixed-size widget: only its position is remembered, never its size.
  const size = MODE_SIZES[normalizeMode(mode)];
  const width = Math.min(size.width, wa.width);
  const height = Math.min(size.height, wa.height);

  return {
    x: Math.round(clamp(rect.x, wa.x, wa.x + wa.width - width)),
    y: Math.round(clamp(rect.y, wa.y, wa.y + wa.height - height)),
    width: Math.round(width),
    height: Math.round(height),
  };
}

// ---------------------------------------------------------------------------
// App state
// ---------------------------------------------------------------------------

let win = null;
let tray = null;
let winState = defaultWindowState();
let isQuitting = false;
let shortcutRegistered = false;
let traySummary = null;
let boundsSaveTimer = null;
let boundsSetting = false;

function publicWindowPrefs() {
  return {
    mode: winState.mode,
    large: winState.mode === 'large',
    medium: winState.mode === 'medium',
    compact: winState.mode === 'compact',
    alwaysOnTop: winState.alwaysOnTop,
  };
}

function broadcast(channel, payload) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}

function broadcastWindowPrefs() {
  broadcast('tally:window-prefs', publicWindowPrefs());
}

// ---------------------------------------------------------------------------
// Launch at login (Startup folder shortcut)
// ---------------------------------------------------------------------------

function loginShortcutPath() {
  if (process.env.TALLY_LOGIN_DIR) {
    return path.join(path.resolve(process.env.TALLY_LOGIN_DIR), 'Tally.lnk');
  }
  return path.join(
    app.getPath('appData'),
    'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup', 'Tally.lnk',
  );
}

function isLoginEnabled() {
  try {
    return fs.existsSync(loginShortcutPath());
  } catch {
    return false;
  }
}

function setLoginEnabled(enabled) {
  const shortcutPath = loginShortcutPath();
  if (enabled) {
    fs.mkdirSync(path.dirname(shortcutPath), { recursive: true });
    let target;
    let args;
    let icon;
    if (app.isPackaged) {
      target = process.execPath;
      args = '--autostart';
      icon = process.execPath;
    } else {
      target = process.execPath;
      args = `"${app.getAppPath()}" --autostart`;
      icon = ICON_ICO;
    }
    const ok = shell.writeShortcutLink(shortcutPath, 'create', {
      target,
      args,
      cwd: path.dirname(target),
      description: 'Tally — daily tasks widget',
      icon,
      iconIndex: 0,
      appUserModelId: APP_ID,
    });
    if (!ok) throw new Error('Windows would not create the startup shortcut.');
  } else if (fs.existsSync(shortcutPath)) {
    fs.unlinkSync(shortcutPath);
  }
  rebuildTrayMenu();
  return isLoginEnabled();
}

// ---------------------------------------------------------------------------
// Widget window
// ---------------------------------------------------------------------------

function determineInitialBounds() {
  const mode = normalizeMode(winState.mode);
  const size = MODE_SIZES[mode];
  const saved = winState[mode];
  let rect;
  if (saved) {
    rect = { x: saved.x, y: saved.y, ...size };
  } else {
    // A mode that has never been used opens right-aligned with the full widget.
    const anchor = winState.large || defaultNormalBounds();
    rect = { x: anchor.x + anchor.width - size.width, y: anchor.y, ...size };
  }
  return clampBoundsToDisplay(rect, mode);
}

function createWindow() {
  const bounds = determineInitialBounds();
  winState.mode = normalizeMode(winState.mode);

  win = new BrowserWindow({
    ...bounds,
    title: 'Tally',
    icon: ICON_ICO,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    show: false,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    hasShadow: false,
    alwaysOnTop: winState.alwaysOnTop,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      backgroundThrottling: false,
    },
  });

  win.setMenuBarVisibility(false);
  // Windows sometimes pads a frameless window by a few pixels when it is first
  // created (especially at 125% scaling); pin the content area to the exact design size.
  win.setContentBounds(bounds);

  // Persist whichever mode we ended up in (first-run defaults included).
  winState[winState.mode] = bounds;
  writeWindowState();

  win.once('ready-to-show', () => {
    if (!win || win.isDestroyed()) return;
    const autostart = process.argv.includes('--autostart');
    if (autostart) win.showInactive();
    else win.show();
    win.setSkipTaskbar(true);
    if (winState.alwaysOnTop) win.setAlwaysOnTop(true);
    rebuildTrayMenu();
  });

  win.on('move', scheduleBoundsSave);
  win.on('resize', scheduleBoundsSave);

  win.on('show', () => {
    if (winState.alwaysOnTop) win.setAlwaysOnTop(true);
    win.setSkipTaskbar(true);
    rebuildTrayMenu();
  });
  win.on('hide', rebuildTrayMenu);

  win.on('close', (event) => {
    if (isQuitting) return;
    event.preventDefault();
    win.hide();
  });

  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event) => event.preventDefault());
  win.webContents.on('context-menu', (_event, params) => {
    if (!win || win.isDestroyed()) return;
    popupWidgetMenu(win, params);
  });

  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

function sizeMenuTemplate() {
  return MODES.map((mode) => ({
    label: MODE_LABELS[mode],
    type: 'radio',
    checked: winState.mode === mode,
    click: () => setWindowMode(mode),
  }));
}

function popupWidgetMenu(targetWin, params) {
  let template;
  if (params.isEditable) {
    template = [
      { role: 'cut', enabled: params.editFlags.canCut },
      { role: 'copy', enabled: params.editFlags.canCopy },
      { role: 'paste', enabled: params.editFlags.canPaste },
      { type: 'separator' },
      { role: 'selectAll' },
    ];
  } else {
    template = [
      { label: 'Quick add', click: summon },
      { type: 'separator' },
      { label: 'Size', submenu: sizeMenuTemplate() },
      {
        label: 'Always on top',
        type: 'checkbox',
        checked: winState.alwaysOnTop,
        click: (item) => setAlwaysOnTop(item.checked),
      },
      { type: 'separator' },
      {
        label: 'Hide Tally',
        click: () => {
          saveCurrentBounds();
          if (win && !win.isDestroyed()) win.hide();
        },
      },
      { label: 'Quit Tally', click: quitApp },
    ];
  }
  Menu.buildFromTemplate(template).popup({ window: targetWin });
}

function scheduleBoundsSave() {
  if (boundsSetting || !win || win.isDestroyed()) return;
  clearTimeout(boundsSaveTimer);
  boundsSaveTimer = setTimeout(saveCurrentBounds, 180);
}

function saveCurrentBounds() {
  clearTimeout(boundsSaveTimer);
  boundsSaveTimer = null;
  if (boundsSetting || !win || win.isDestroyed()) return;
  // Content bounds (not outer window bounds) so Windows' 125% DPI rounding never drifts.
  const b = win.getContentBounds();
  winState[winState.mode] = b;
  writeWindowState();
}

function applyWindowMode() {
  if (!win || win.isDestroyed()) return;
  boundsSetting = true;
  clearTimeout(boundsSaveTimer);

  const mode = normalizeMode(winState.mode);
  const size = MODE_SIZES[mode];
  const base = winState[mode] || (() => {
    const anchor = winState.large || defaultNormalBounds();
    return { x: anchor.x + anchor.width - size.width, y: anchor.y };
  })();
  const target = clampBoundsToDisplay({ ...base, ...size }, mode);
  win.setContentBounds(target);
  winState[mode] = target;

  writeWindowState();
  boundsSetting = false;
  rebuildTrayMenu();
  broadcastWindowPrefs();
}

function setWindowMode(value) {
  const mode = normalizeMode(value);
  if (winState.mode === mode) {
    broadcastWindowPrefs();
    return publicWindowPrefs();
  }
  if (win && !win.isDestroyed()) {
    saveCurrentBounds();
    if (!winState[mode]) {
      // First time in this size: keep the widget's top-right corner where it was.
      const current = win.getContentBounds();
      const size = MODE_SIZES[mode];
      winState[mode] = {
        x: current.x + current.width - size.width,
        y: current.y,
        width: size.width,
        height: size.height,
      };
    }
  }
  winState.mode = mode;
  applyWindowMode();
  return publicWindowPrefs();
}

// Backwards-compatible helper for older callers: true = compact, false = large.
function setCompactMode(value) {
  return setWindowMode(value ? 'compact' : 'large');
}

function setAlwaysOnTop(value) {
  winState.alwaysOnTop = !!value;
  if (win && !win.isDestroyed()) {
    win.setAlwaysOnTop(winState.alwaysOnTop);
    if (winState.alwaysOnTop && win.isVisible()) win.moveTop();
  }
  writeWindowState();
  rebuildTrayMenu();
  broadcastWindowPrefs();
  return publicWindowPrefs();
}

function summon() {
  if (!win || win.isDestroyed()) return;
  // Compact bar has no room to add, so quick add expands it to the full widget.
  // Medium stays medium and opens its inline add box.
  if (winState.mode === 'compact') setWindowMode('large');
  if (!win.isVisible()) win.show();
  win.focus();
  win.setAlwaysOnTop(winState.alwaysOnTop);
  win.webContents.send('tally:summon');
}

function toggleVisibility() {
  if (!win || win.isDestroyed()) return;
  if (win.isVisible()) {
    saveCurrentBounds();
    win.hide();
  } else {
    win.show();
    win.focus();
  }
}

function quitApp() {
  isQuitting = true;
  saveCurrentBounds();
  writeWindowState();
  app.quit();
}

// ---------------------------------------------------------------------------
// Tray
// ---------------------------------------------------------------------------

function trayImage() {
  const img = nativeImage.createFromPath(ICON_ICO);
  return img.isEmpty() ? nativeImage.createEmpty() : img;
}

function tooltipFor(summary) {
  if (!summary || !Number.isFinite(summary.left)) return 'Tally — daily tasks';
  const left = Math.max(0, summary.left);
  if (left === 0) return 'Tally — all clear';
  return `Tally — ${left} task${left === 1 ? '' : 's'} left`;
}

function rebuildTrayMenu() {
  if (!tray) return;
  const visible = !!(win && !win.isDestroyed() && win.isVisible());
  const menu = Menu.buildFromTemplate([
    { label: visible ? 'Hide Tally' : 'Show Tally', click: toggleVisibility },
    { label: `Quick add   (${SHORTCUT_LABEL})`, click: summon },
    { type: 'separator' },
    {
      label: 'Always on top',
      type: 'checkbox',
      checked: winState.alwaysOnTop,
      click: (item) => setAlwaysOnTop(item.checked),
    },
    { label: 'Size', submenu: sizeMenuTemplate() },
    {
      label: 'Launch at login',
      type: 'checkbox',
      checked: isLoginEnabled(),
      click: (item) => {
        try {
          setLoginEnabled(item.checked);
        } catch (error) {
          rebuildTrayMenu();
          dialog.showErrorBox('Tally', String(error && error.message ? error.message : error));
          return;
        }
        broadcast('tally:login', isLoginEnabled());
      },
    },
    { type: 'separator' },
    { label: 'Quit Tally', click: quitApp },
  ]);
  tray.setContextMenu(menu);
}

function createTray() {
  try {
    tray = new Tray(trayImage());
    tray.setToolTip(tooltipFor(traySummary));
    tray.on('click', toggleVisibility);
    tray.on('double-click', summon);
    rebuildTrayMenu();
  } catch {
    tray = null;
  }
}

// ---------------------------------------------------------------------------
// IPC
// ---------------------------------------------------------------------------

function registerIpc() {
  ipcMain.handle('tally:init', () => ({
    data: loadData(),
    windowPrefs: publicWindowPrefs(),
    loginEnabled: isLoginEnabled(),
    shortcutLabel: shortcutRegistered ? SHORTCUT_LABEL : null,
    version: app.getVersion(),
    dataDir: app.getPath('userData'),
  }));

  ipcMain.handle('tally:save', (_event, data) => saveData(data));

  ipcMain.handle('tally:set-always-on-top', (_event, value) => setAlwaysOnTop(value));

  ipcMain.handle('tally:set-mode', (_event, value) => setWindowMode(value));

  ipcMain.handle('tally:set-compact', (_event, value) => setCompactMode(value));

  ipcMain.handle('tally:set-login', (_event, value) => {
    try {
      const enabled = setLoginEnabled(!!value);
      broadcast('tally:login', enabled);
      return { ok: true, enabled };
    } catch (error) {
      rebuildTrayMenu();
      return { ok: false, enabled: isLoginEnabled(), error: String(error && error.message ? error.message : error) };
    }
  });

  ipcMain.handle('tally:hide', () => {
    saveCurrentBounds();
    if (win && !win.isDestroyed()) win.hide();
    return true;
  });

  ipcMain.on('tally:update-summary', (_event, summary) => {
    if (!summary || typeof summary !== 'object') return;
    traySummary = { left: Number(summary.left), done: Number(summary.done) };
    if (tray) tray.setToolTip(tooltipFor(traySummary));
  });

  ipcMain.handle('tally:export-backup', async () => {
    if (!win || win.isDestroyed()) return { ok: false, canceled: true };
    const { canceled, filePath } = await dialog.showSaveDialog(win, {
      title: 'Export Tally backup',
      defaultPath: path.join(app.getPath('documents'), `Tally-backup-${localDayKey()}.json`),
      filters: [{ name: 'JSON backup', extensions: ['json'] }],
    });
    if (canceled || !filePath) return { ok: false, canceled: true };
    try {
      const source = fs.existsSync(dataFilePath)
        ? fs.readFileSync(dataFilePath, 'utf8')
        : JSON.stringify(defaultData(), null, 2);
      fs.writeFileSync(filePath, source, 'utf8');
      return { ok: true, path: filePath };
    } catch (error) {
      return { ok: false, error: String(error && error.message ? error.message : error) };
    }
  });

  ipcMain.handle('tally:open-data-folder', async () => {
    const error = await shell.openPath(app.getPath('userData'));
    return { ok: !error, error };
  });

  ipcMain.handle('tally:quit', () => {
    quitApp();
    return true;
  });
}

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------

if (!IS_TEST && !app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    summon();
  });

  app.whenReady().then(() => {
    initPaths();
    winState = loadWindowState();
    registerIpc();
    createWindow();
    createTray();

    try {
      shortcutRegistered = globalShortcut.register(SHORTCUT_ACCELERATOR, summon);
    } catch {
      shortcutRegistered = false;
    }

    try {
      powerMonitor.on('resume', () => broadcast('tally:wake', 'resume'));
      powerMonitor.on('unlock-screen', () => broadcast('tally:wake', 'unlock'));
    } catch {
      // Optional convenience.
    }

    const reclamp = () => {
      if (!win || win.isDestroyed()) return;
      saveCurrentBounds();
      const mode = winState.mode;
      const current = win.getContentBounds();
      const target = clampBoundsToDisplay(current, mode);
      if (JSON.stringify(current) !== JSON.stringify(target) && !boundsSetting) {
        win.setContentBounds(target);
      }
    };
    screen.on('display-metrics-changed', reclamp);
    screen.on('display-removed', reclamp);
    screen.on('display-added', reclamp);
  });

  app.on('before-quit', () => {
    isQuitting = true;
    clearTimeout(boundsSaveTimer);
    if (win && !win.isDestroyed()) saveCurrentBounds();
    globalShortcut.unregisterAll();
  });

  app.on('will-quit', () => {
    globalShortcut.unregisterAll();
    if (tray) {
      tray.destroy();
      tray = null;
    }
  });

  // Keep running in the tray when the window hides (or is closed).
  app.on('window-all-closed', () => {});
}
