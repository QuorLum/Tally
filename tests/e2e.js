'use strict';

/*
 * End-to-end check for Tally, driven through Playwright's Electron support.
 * Uses throw-away profile + Startup folders so the real widget is untouched.
 *
 *   node tests/e2e.js            run assertions (screenshots go to Tally-shots in temp)
 *   node tests/e2e.js --shots-only
 */

const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const assert = require('node:assert/strict');
const { _electron: electron } = require('playwright-core');

let activeApp = null;

const ROOT = path.join(__dirname, '..');
const SHOTS = process.env.TALLY_SHOTS || path.join(os.tmpdir(), 'tally-shots');
const RUN_DIR = path.join(os.tmpdir(), 'tally-e2e');
const USER_DATA = path.join(RUN_DIR, 'profile');
const LOGIN_DIR = path.join(RUN_DIR, 'startup');

const shotsOnly = process.argv.includes('--shots-only');

function sleep(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }
function dayKey(offset = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

let shotIndex = 0;
async function shot(page, name) {
  shotIndex += 1;
  const file = path.join(SHOTS, `${String(shotIndex).padStart(2, '0')}-${name}.png`);
  await page.screenshot({ path: file, omitBackground: true });
  return file;
}

async function launch(profile = USER_DATA, loginDir = LOGIN_DIR) {
  const app = await electron.launch({
    executablePath: require('electron'),
    args: [ROOT],
    cwd: ROOT,
    env: {
      ...process.env,
      TALLY_TEST: '1',
      TALLY_USER_DATA: profile,
      TALLY_LOGIN_DIR: loginDir,
    },
  });
  activeApp = app;
  const page = await app.firstWindow();
  await page.waitForSelector('#app');
  await page.waitForFunction(() => document.querySelectorAll('.view').length > 0 && document.getElementById('date-line').textContent.length > 0);
  await page.evaluate(() => document.fonts.ready);
  await sleep(650);
  return { app, page };
}

async function addTask(page, title, { priority = false, schedule = null } = {}) {
  await page.click('#add-input');
  await page.fill('#add-input', title);
  if (priority) await page.click('#btn-priority');
  if (schedule) {
    await page.click('#btn-schedule');
    await page.click(`#schedule-pop .pop-item[data-schedule="${schedule}"]`);
  }
  await page.press('#add-input', 'Enter');
  await sleep(140);
}

async function windowBounds(app) {
  return app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getContentBounds());
}

async function goBack(page) {
  await page.click('.view.active [data-back]');
}

async function main() {
  const guard = setTimeout(() => { console.error('\nGLOBAL TIMEOUT — test hung'); process.exit(2); }, 200000);
  fs.rmSync(SHOTS, { recursive: true, force: true });
  fs.mkdirSync(SHOTS, { recursive: true });
  fs.rmSync(RUN_DIR, { recursive: true, force: true });
  fs.mkdirSync(USER_DATA, { recursive: true });
  fs.mkdirSync(LOGIN_DIR, { recursive: true });

  const errors = [];
  let { app, page } = await launch();
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console.error: ${message.text()}`);
  });

  // --- Fonts and first paint -------------------------------------------------
  assert.ok(await page.locator('#add-input').isVisible(), 'quick add input visible on first launch');
  const fontInfo = await page.evaluate(() => ({
    manrope: document.fonts.check('600 14px Manrope'),
    serif: document.fonts.check('400 38px "Instrument Serif"'),
    loaded: Array.from(document.fonts).filter((f) => f.status === 'loaded').map((f) => `${f.family} ${f.weight} ${f.style}`),
    scrollW: document.documentElement.scrollWidth,
    innerW: window.innerWidth,
    innerH: window.innerHeight,
  }));
  console.log('fonts:', JSON.stringify(fontInfo));
  assert.ok(fontInfo.manrope && fontInfo.serif, 'local fonts should be loaded');
  console.log('bounds:', JSON.stringify(await windowBounds(app)));

  await shot(page, 'empty-dark');

  // --- Seed tasks through the real UI ---------------------------------------
  await addTask(page, 'Review the Q4 budget and send notes to Priya', { priority: true });
  await addTask(page, 'Book dentist appointment');
  await addTask(page, 'Water the fig tree');
  await addTask(page, 'Pick up dry cleaning before 6pm');
  await addTask(page, 'Read 20 pages of The Creative Act');
  await addTask(page, 'Renew car insurance', { schedule: 'tomorrow', priority: true });
  await addTask(page, 'Plan next week\u2019s meals', { schedule: 'nextweek' });
  await addTask(page, 'Send rent receipt to landlord', { priority: true });

  const countMain = await page.locator('#task-list .task').count();
  const countUpcoming = await page.locator('#upcoming-list .task').count();
  assert.equal(countMain, 6, 'six tasks due today');
  assert.equal(countUpcoming, 2, 'two upcoming tasks');
  await sleep(300);
  const fileAfterSeed = JSON.parse(fs.readFileSync(path.join(USER_DATA, 'data.json'), 'utf8'));
  assert.equal(fileAfterSeed.tasks.length, 8, 'data.json written immediately');
  console.log('seeded:', fileAfterSeed.tasks.map((t) => `${t.title.slice(0, 22)} [${t.scheduledFor}]${t.priority ? ' !' : ''}`).join(' | '));

  await shot(page, 'main-dark');

  // --- Complete a task (animation + toast + undo) ---------------------------
  const firstRow = page.locator('#task-list .task').first();
  const firstId = await firstRow.getAttribute('data-id');
  await firstRow.locator('.task-check').click();
  await sleep(260);
  await shot(page, 'completing-toast');
  assert.ok(await page.locator('#toast.show').count(), 'toast visible after completing');
  await sleep(500);
  assert.equal(await page.locator('#task-list .task').count(), 5, 'completed task removed from active list');
  const dataAfterComplete = JSON.parse(fs.readFileSync(path.join(USER_DATA, 'data.json'), 'utf8'));
  assert.equal(dataAfterComplete.tasks.find((t) => t.id === firstId).completed, true);

  // Undo brings it straight back
  await page.click('#toast-action');
  await sleep(250);
  assert.equal(await page.locator('#task-list .task').count(), 6, 'undo restores the task');

  // Complete two more, for a nicer progress ring + history
  for (const title of ['Book dentist appointment', 'Water the fig tree', 'Pick up dry cleaning before 6pm']) {
    const row = page.locator('#task-list .task', { hasText: title }).first();
    await row.locator('.task-check').click();
    await sleep(660);
  }
  await page.waitForFunction(() => !document.getElementById('toast').classList.contains('show'), null, { timeout: 9000 }).catch(() => {});
  await sleep(250);
  await shot(page, 'main-progress-dark');

  // --- Schedule popover ------------------------------------------------------
  await page.click('#btn-schedule');
  await sleep(200);
  const popVisible = await page.locator('#schedule-pop').isVisible();
  assert.ok(popVisible, 'schedule popover opens');
  await shot(page, 'schedule-popover');
  await page.keyboard.press('Escape');
  await sleep(150);
  assert.equal(await page.locator('#schedule-pop').isVisible(), false, 'Escape closes schedule popover');

  // --- History ---------------------------------------------------------------
  await page.click('#btn-history');
  await sleep(450);
  assert.ok(await page.locator('#view-history').isVisible());
  const statTotal = await page.locator('#stat-total').textContent();
  assert.equal(statTotal, '3', 'history counts 3 completed tasks');
  assert.equal(await page.locator('.chart-col').count(), 7, 'seven chart columns');
  await shot(page, 'history-dark');

  // --- Settings + light theme ------------------------------------------------
  await goBack(page);
  await sleep(300);
  await page.click('#btn-settings');
  await sleep(450);
  await shot(page, 'settings-dark');

  await page.click('.theme-opt[data-theme-set="light"]');
  await sleep(500);
  assert.equal(await page.evaluate(() => document.body.dataset.theme), 'light');
  await shot(page, 'settings-light');
  await goBack(page);
  await sleep(450);
  await shot(page, 'main-light');

  await page.click('#btn-history');
  await sleep(450);
  await shot(page, 'history-light');
  await goBack(page);
  await sleep(350);

  // Back to dark for the remaining checks
  await page.click('#btn-settings');
  await sleep(300);
  await page.click('.theme-opt[data-theme-set="dark"]');
  await sleep(300);
  await goBack(page);
  await sleep(350);

  // --- Search ----------------------------------------------------------------
  await page.keyboard.press('/');
  await sleep(200);
  await page.fill('#search-input', 'read');
  await sleep(200);
  assert.equal(await page.locator('#task-list .task').count(), 1, 'search filters today list');
  assert.equal(await page.locator('#upcoming-wrap').isVisible(), false, 'upcoming hidden when no match');
  await page.fill('#search-input', 'ext week');
  await sleep(200);
  assert.equal(await page.locator('#upcoming-list .task').count(), 1, 'search also filters upcoming');
  await page.fill('#search-input', 'zzzz');
  await sleep(200);
  assert.ok(await page.locator('#empty-state').isVisible(), 'search empty state shows');
  await page.keyboard.press('Escape');
  await sleep(200);
  assert.equal(await page.locator('#task-list .task').count(), 3, 'all tasks back after closing search');
  assert.equal(await page.locator('#upcoming-list .task').count(), 2);

  // --- Edit inline -----------------------------------------------------------
  const editRow = page.locator('#task-list .task', { hasText: 'Review the Q4 budget' }).first();
  await editRow.locator('.task-title').dblclick();
  await page.waitForSelector('.edit-input');
  await page.fill('.edit-input', 'Send Q4 budget notes to Priya');
  await page.press('.edit-input', 'Enter');
  await sleep(300);
  assert.ok((await page.locator('#task-list').textContent()).includes('Send Q4 budget notes to Priya'), 'inline edit saved');
  assert.equal(await page.locator('.edit-input').count(), 0, 'edit input closed');
  await shot(page, 'after-edit');

  // --- Flag toggle -----------------------------------------------------------
  const beforeFlag = await page.locator('#task-list .task').first().evaluate((node) => node.classList.contains('priority'));
  await page.locator('#task-list .task').first().hover();
  await page.locator('#task-list .task').first().locator('.flag-btn').click();
  await sleep(250);
  const afterFlag = await page.locator('#task-list .task').first().evaluate((node) => node.classList.contains('priority'));
  assert.notEqual(beforeFlag, afterFlag, 'flag toggles priority');
  if (beforeFlag !== true) {
    await page.locator('#task-list .task').first().locator('.flag-btn').click();
    await sleep(250);
  }

  // --- Delete + undo ---------------------------------------------------------
  const beforeDelete = await page.locator('#task-list .task').count();
  const victim = page.locator('#task-list .task').nth(1);
  const victimTitle = await victim.locator('.task-title').textContent();
  await victim.hover();
  await victim.locator('.del-btn').click();
  await sleep(300);
  assert.equal(await page.locator('#task-list .task').count(), beforeDelete - 1, 'task deleted');
  await page.click('#toast-action');
  await sleep(350);
  assert.equal(await page.locator('#task-list .task').count(), beforeDelete, 'delete undone');
  assert.ok((await page.locator('#task-list').textContent()).includes(victimTitle));

  // --- Drag reorder (synthetic HTML5 DnD) ------------------------------------
  const orderBefore = await page.locator('#task-list .task').evaluateAll((rows) => rows.map((r) => r.dataset.id));
  await page.evaluate(() => {
    const rows = Array.from(document.querySelectorAll('#task-list .task'));
    const from = rows[0];
    const to = rows[2];
    const dt = new DataTransfer();
    from.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
    const rect = to.getBoundingClientRect();
    to.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt, clientY: rect.bottom - 2, clientX: rect.left + 40 }));
    to.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt, clientY: rect.bottom - 2, clientX: rect.left + 40 }));
    from.dispatchEvent(new DragEvent('dragend', { bubbles: true, cancelable: true, dataTransfer: dt }));
  });
  await sleep(350);
  const orderAfter = await page.locator('#task-list .task').evaluateAll((rows) => rows.map((r) => r.dataset.id));
  console.log('order before:', orderBefore.join(','), '\norder after: ', orderAfter.join(','));
  assert.notDeepEqual(orderBefore, orderAfter, 'drag reorder changes order');

  // --- Always on top + login toggle -----------------------------------------
  // A fresh install starts pinned (floating above other windows); toggle it off, then on.
  assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isAlwaysOnTop()), true, 'fresh install floats on top');
  assert.equal(await page.locator('#btn-pin').getAttribute('aria-pressed'), 'true', 'pin button reflects initial state');
  await page.click('#btn-pin');
  await sleep(250);
  assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isAlwaysOnTop()), false, 'unpin turns always-on-top off');
  await page.click('#btn-pin');
  await sleep(250);
  assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isAlwaysOnTop()), true, 'pin turns always-on-top back on');

  await page.click('#btn-settings');
  await sleep(350);
  await page.click('#set-login');
  await sleep(500);
  const lnk = path.join(LOGIN_DIR, 'Tally.lnk');
  assert.ok(fs.existsSync(lnk), 'startup shortcut created');
  await shot(page, 'settings-login-on');
  // Toggle it off again through the UI
  await page.click('#set-login');
  await sleep(500);
  assert.equal(fs.existsSync(lnk), false, 'startup shortcut removed');
  // Leave it ON for the persistence check
  await page.click('#set-login');
  await sleep(500);
  assert.ok(fs.existsSync(lnk), 'startup shortcut left on');

  // Sound toggle (off then back on)
  await page.click('#set-sound');
  await sleep(250);
  assert.equal(await page.locator('#set-sound').getAttribute('aria-checked'), 'false', 'sound toggles off');
  await page.click('#set-sound');
  await sleep(250);
  assert.equal(await page.locator('#set-sound').getAttribute('aria-checked'), 'true', 'sound toggles on');
  await goBack(page);
  await sleep(300);

  // --- Medium view -----------------------------------------------------------
  const largeBounds = await windowBounds(app);
  const largeRight = largeBounds.x + largeBounds.width;

  // One cycling size control replaces the separate medium/compact buttons.
  const sizeControl = await page.evaluate(() => {
    const button = document.getElementById('btn-size');
    return {
      exists: !!button,
      icon: button ? button.querySelector('use').getAttribute('href') : null,
      tip: button ? button.dataset.tip : null,
      label: button ? button.getAttribute('aria-label') : null,
      separateMedium: !!document.getElementById('btn-medium'),
      separateCompact: !!document.getElementById('btn-compact'),
    };
  });
  console.log('size control:', JSON.stringify(sizeControl));
  assert.ok(sizeControl.exists, 'one size button in the title bar');
  assert.equal(sizeControl.separateMedium || sizeControl.separateCompact, false, 'no separate medium/compact buttons remain');
  assert.equal(sizeControl.icon, '#i-medium', 'size button previews the next size');
  assert.equal(sizeControl.tip, 'Switch to medium view', 'size button tooltip names the next size');
  assert.equal(sizeControl.label, 'Switch to medium view', 'size button label names the next size');

  await page.click('#btn-size');
  await sleep(700);
  const mediumBounds = await windowBounds(app);
  console.log('medium bounds:', JSON.stringify(mediumBounds));
  assert.deepEqual({ w: mediumBounds.width, h: mediumBounds.height }, { w: 372, h: 460 }, 'medium view size');
  assert.equal(mediumBounds.y, largeBounds.y, 'medium view keeps the top edge');
  assert.equal(mediumBounds.x + mediumBounds.width, largeRight, 'medium view keeps the right edge');
  assert.ok(await page.locator('#medium').isVisible(), 'medium view visible');
  assert.equal(await page.locator('#expanded').isVisible(), false, 'full widget hidden in medium view');
  assert.equal(await page.locator('#compact').isVisible(), false, 'compact bar hidden in medium view');

  // Medium header: brand, the size cycle button, and the "+" add button
  const mHead = await page.evaluate(() => {
    const head = document.querySelector('#medium .m-head');
    const buttons = Array.from(head.querySelectorAll('button')).map((button) => {
      const rect = button.getBoundingClientRect();
      return {
        id: button.id,
        icon: button.querySelector('use').getAttribute('href'),
        tip: button.dataset.tip,
        left: rect.left,
        right: rect.right,
        top: rect.top,
      };
    });
    const headRect = head.getBoundingClientRect();
    return {
      buttons,
      headRight: headRect.right,
      headTop: headRect.top,
      text: head.textContent.trim().toLowerCase(),
    };
  });
  console.log('medium header:', JSON.stringify(mHead));
  const mAdd = mHead.buttons.find((button) => button.id === 'm-add-btn');
  const mSize = mHead.buttons.find((button) => button.id === 'm-size-btn');
  assert.equal(mHead.buttons.length, 2, 'medium header has the size control and +');
  assert.deepEqual(mHead.buttons.map((button) => button.id), ['m-size-btn', 'm-add-btn'], 'size sits before +');
  assert.ok(mAdd && mAdd.icon === '#i-plus', 'the + adds a task');
  assert.ok(mSize && mSize.icon === '#i-compact' && mSize.tip === 'Switch to compact mode', 'size button cycles to compact next');
  assert.ok(mHead.headRight - mAdd.right <= 24 && mAdd.top - mHead.headTop <= 20, '+ stays in the top-right corner');
  assert.ok(mSize.right <= mAdd.left, 'size control sits beside +');
  assert.equal(mHead.text, 'tally', 'header carries no other control text');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1 && document.getElementById('medium').scrollWidth <= window.innerWidth + 1), 'medium view has no horizontal overflow');
  assert.equal(await page.locator('#m-add-form').isVisible(), false, 'add box starts closed');
  await shot(page, 'medium-dark');

  // + opens the inline add box; Enter adds a task that stays in the list
  await page.click('#m-add-btn');
  await sleep(250);
  assert.ok(await page.locator('#m-add-form').isVisible(), '+ reveals the inline add box');
  assert.equal(await page.evaluate(() => document.activeElement && document.activeElement.id), 'm-add-input', 'add input focused');
  await shot(page, 'medium-add-open');
  await page.fill('#m-add-input', 'Buy oat milk on the way home');
  await page.press('#m-add-input', 'Enter');
  await sleep(250);
  assert.equal(await page.locator('#m-list .m-task').count(), 6, 'new task joins the list (3 today + 1 + 2 upcoming)');
  assert.ok((await page.locator('#m-list .m-task').first().textContent()).includes('Buy oat milk on the way home'), 'new task appears at the top of Today');
  let mediumFile = JSON.parse(fs.readFileSync(path.join(USER_DATA, 'data.json'), 'utf8'));
  const oatTask = mediumFile.tasks.find((t) => t.title === 'Buy oat milk on the way home');
  assert.ok(oatTask && !oatTask.completed && oatTask.scheduledFor === dayKey(0), 'medium-added task saved immediately as an open task');
  assert.equal(oatTask.priority, false, 'medium-added task is a plain task');

  // Adding again keeps the box open for quick entry
  for (let i = 1; i <= 8; i += 1) {
    await page.fill('#m-add-input', `Medium task ${i}`);
    await page.press('#m-add-input', 'Enter');
    await sleep(90);
  }
  await page.click('#m-add-btn'); // second click closes the add box
  await sleep(200);
  assert.equal(await page.locator('#m-add-form').isVisible(), false, 'second + click closes the add box');
  await page.locator('#m-scroll').evaluate((node) => node.scrollTo(0, 0));
  await sleep(200);
  assert.equal(await page.locator('#m-list .m-task').count(), 14, 'all available tasks listed: 12 today + 2 upcoming');
  assert.equal(await page.locator('#m-list .m-section-head').count(), 2, 'Today and Upcoming sections');

  // The list scrolls down to reveal the rest
  const scrollInfo = await page.evaluate(() => {
    const scroller = document.getElementById('m-scroll');
    const before = scroller.scrollTop;
    scroller.scrollTop = scroller.scrollHeight;
    return { before, after: scroller.scrollTop, scrollHeight: scroller.scrollHeight, clientHeight: scroller.clientHeight };
  });
  console.log('medium scroll:', JSON.stringify(scrollInfo));
  assert.ok(scrollInfo.scrollHeight > scrollInfo.clientHeight, 'medium list overflows and can scroll');
  assert.ok(scrollInfo.after > scrollInfo.before + 20, 'scrolling down moves the list');
  await sleep(250);
  const lastRowInView = await page.evaluate(() => {
    const scroller = document.getElementById('m-scroll');
    const rows = Array.from(document.querySelectorAll('#m-list .m-task'));
    const last = rows[rows.length - 1];
    const r = last.getBoundingClientRect();
    const s = scroller.getBoundingClientRect();
    return { text: last.textContent, top: r.top, bottom: r.bottom, sTop: s.top, sBottom: s.bottom };
  });
  console.log('medium last row:', JSON.stringify(lastRowInView));
  assert.ok(lastRowInView.text.includes('Plan next week'), 'last upcoming task is at the bottom');
  assert.ok(lastRowInView.bottom <= lastRowInView.sBottom + 1 && lastRowInView.top >= lastRowInView.sTop - 1, 'last task reachable by scrolling down');
  await shot(page, 'medium-scrolled-dark');
  await page.locator('#m-scroll').evaluate((node) => node.scrollTo(0, 0));
  await sleep(250);
  await shot(page, 'medium-full-dark');

  // Completing ticks, rises, collapses and vanishes from the list
  mediumFile = JSON.parse(fs.readFileSync(path.join(USER_DATA, 'data.json'), 'utf8'));
  const totalBeforeComplete = mediumFile.tasks.length;
  const oatRow = page.locator('#m-list .m-task', { hasText: 'Buy oat milk on the way home' }).first();
  await oatRow.scrollIntoViewIfNeeded();
  await oatRow.locator('.m-check').click();
  await sleep(40);
  assert.ok(await oatRow.evaluate((node) => node.classList.contains('completing')), 'checkbox shows completing state');
  await sleep(200);
  assert.ok(await oatRow.evaluate((node) => node.classList.contains('leaving')), 'completed row starts collapsing away');
  const leavingStyle = await oatRow.evaluate((node) => {
    const cs = getComputedStyle(node);
    return { transform: cs.transform, overflow: cs.overflow, maxHeight: cs.maxHeight };
  });
  console.log('medium leaving style:', JSON.stringify(leavingStyle));
  assert.notEqual(leavingStyle.transform, 'none', 'leaving row animates upward');
  assert.equal(leavingStyle.overflow, 'hidden', 'leaving row collapses its height');
  await sleep(540);
  assert.equal(await page.locator('#m-list .m-task', { hasText: 'Buy oat milk on the way home' }).count(), 0, 'completed task disappears from the medium list');
  assert.equal(await page.locator('#m-list .m-task').count(), 13, 'remaining tasks still listed');
  mediumFile = JSON.parse(fs.readFileSync(path.join(USER_DATA, 'data.json'), 'utf8'));
  assert.equal(mediumFile.tasks.length, totalBeforeComplete, 'completing keeps the task in history data');
  assert.equal(mediumFile.tasks.find((t) => t.id === oatTask.id).completed, true, 'completion persisted to data.json');
  assert.ok(await page.locator('#toast.show').count(), 'toast (with Undo) visible over the medium view');
  await shot(page, 'medium-completed-toast');
  await page.click('#toast-action');
  await sleep(450);
  assert.equal(await page.locator('#m-list .m-task', { hasText: 'Buy oat milk on the way home' }).count(), 1, 'undo brings the task back into the medium list');
  mediumFile = JSON.parse(fs.readFileSync(path.join(USER_DATA, 'data.json'), 'utf8'));
  assert.equal(mediumFile.tasks.find((t) => t.id === oatTask.id).completed, false, 'undo persisted');

  // Edit + delete work from the medium list too
  const taskOne = page.locator('#m-list .m-task', { hasText: 'Medium task 1' }).first();
  await taskOne.scrollIntoViewIfNeeded();
  await taskOne.locator('.m-task-title').dblclick();
  await page.waitForSelector('#m-list .edit-input');
  await page.fill('#m-list .edit-input', 'Medium task one (edited)');
  await page.press('#m-list .edit-input', 'Enter');
  await sleep(400);
  assert.ok((await page.locator('#m-list').textContent()).includes('Medium task one (edited)'), 'inline edit works in the medium view');
  assert.equal(await page.locator('#m-list .edit-input').count(), 0, 'edit box closed');
  mediumFile = JSON.parse(fs.readFileSync(path.join(USER_DATA, 'data.json'), 'utf8'));
  assert.ok(mediumFile.tasks.some((t) => t.title === 'Medium task one (edited)' && !t.completed), 'edit saved immediately');

  const fiveRow = page.locator('#m-list .m-task', { hasText: 'Medium task 5' }).first();
  const fiveId = await fiveRow.getAttribute('data-id');
  await fiveRow.scrollIntoViewIfNeeded();
  await fiveRow.hover();
  await sleep(150);
  await fiveRow.locator('.m-del').click();
  await sleep(400);
  assert.equal(await page.locator(`#m-list .m-task[data-id="${fiveId}"]`).count(), 0, 'task deleted from the medium list');
  mediumFile = JSON.parse(fs.readFileSync(path.join(USER_DATA, 'data.json'), 'utf8'));
  assert.ok(!mediumFile.tasks.some((t) => t.id === fiveId), 'delete persisted');
  await page.click('#toast-action');
  await sleep(450);
  assert.equal(await page.locator(`#m-list .m-task[data-id="${fiveId}"]`).count(), 1, 'delete undone in the medium list');
  mediumFile = JSON.parse(fs.readFileSync(path.join(USER_DATA, 'data.json'), 'utf8'));
  assert.ok(mediumFile.tasks.some((t) => t.id === fiveId), 'undo delete persisted');

  // One control cycles all the way down and back up: medium -> compact -> large
  await page.click('#m-size-btn');
  await sleep(700);
  const compactFromMedium = await windowBounds(app);
  console.log('compact from medium bounds:', JSON.stringify(compactFromMedium));
  assert.deepEqual({ w: compactFromMedium.width, h: compactFromMedium.height }, { w: 372, h: 92 }, 'medium size button cycles to compact');
  assert.ok(await page.locator('#compact').isVisible(), 'compact bar visible after cycling down');
  await page.click('#compact-expand');
  await sleep(700);
  const largeAgain = await windowBounds(app);
  console.log('large again bounds:', JSON.stringify(largeAgain));
  assert.deepEqual(largeAgain, largeBounds, 'large view returns to its remembered bounds');
  assert.ok(await page.locator('#expanded').isVisible(), 'full widget visible again');
  assert.equal(await page.locator('#task-list .task').count(), 12, 'large list shows the 12 open tasks due today');
  assert.equal(await page.locator('#upcoming-list .task').count(), 2, 'large list still shows 2 upcoming tasks');
  assert.equal(await page.locator('#history-count').textContent(), '3', 'history still counts 3 completed tasks');
  assert.equal(await page.locator('#medium').isVisible(), false, 'medium view is hidden behind the full widget');

  // Settings offers all three sizes; the picker switches to medium and keeps its bounds
  await page.click('#btn-settings');
  await sleep(350);
  assert.equal(await page.locator('.size-opt[data-mode-set="large"]').getAttribute('aria-checked'), 'true', 'settings marks Large as current');
  assert.equal(await page.locator('.size-opt').count(), 3, 'settings lists three window sizes');
  await shot(page, 'settings-size-dark');
  await page.click('.size-opt[data-mode-set="medium"]');
  await sleep(700);
  const mediumAgain = await windowBounds(app);
  assert.deepEqual(mediumAgain, mediumBounds, 'medium view returns to its remembered bounds');
  assert.ok(await page.locator('#medium').isVisible(), 'size picker switches to the medium view');

  // --- Quit and relaunch into medium -----------------------------------------
  await app.close().catch(() => {});
  await sleep(700);
  const mediumWinJson = JSON.parse(fs.readFileSync(path.join(USER_DATA, 'window.json'), 'utf8'));
  console.log('window.json (medium):', JSON.stringify(mediumWinJson));
  assert.equal(mediumWinJson.mode, 'medium', 'medium mode persisted in window.json');
  assert.deepEqual(
    { x: mediumWinJson.medium.x, y: mediumWinJson.medium.y, w: mediumWinJson.medium.width, h: mediumWinJson.medium.height },
    { x: mediumAgain.x, y: mediumAgain.y, w: 372, h: 460 },
    'medium bounds persisted in window.json',
  );
  ({ app, page } = await launch());
  page.on('pageerror', (error) => errors.push(`pageerror(medium relaunch): ${error.message}`));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(`console.error(medium relaunch): ${message.text()}`); });
  await sleep(500);
  const mediumReBounds = await windowBounds(app);
  console.log('medium relaunch bounds:', JSON.stringify(mediumReBounds));
  assert.deepEqual(mediumReBounds, mediumBounds, 'medium bounds restored after relaunch');
  assert.ok(await page.locator('#medium').isVisible(), 'medium view restored after relaunch');
  assert.equal(await page.locator('#expanded').isVisible(), false, 'full widget stays hidden after medium relaunch');
  assert.equal(await page.evaluate(() => document.body.dataset.theme), 'dark', 'theme persisted across medium relaunch');
  assert.equal(await page.locator('#m-list .m-task').count(), 14, 'medium tasks persisted across relaunch');
  assert.ok((await page.locator('#m-list').textContent()).includes('Buy oat milk on the way home'), 'medium-added task still available after relaunch');
  assert.ok((await page.locator('#m-list').textContent()).includes('Medium task one (edited)'), 'edited medium task persisted');
  assert.equal(await page.locator('#m-list .m-task.done').count(), 0, 'medium list never lists dismissed tasks');
  assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isAlwaysOnTop()), true, 'always-on-top restored after medium relaunch');
  await shot(page, 'medium-restored-dark');

  // Quick add (global shortcut / tray path) opens the inline add box and stays medium
  await app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows()[0];
    win.show();
    win.focus();
    win.webContents.send('tally:summon');
  });
  await sleep(450);
  assert.ok(await page.locator('#m-add-form').isVisible(), 'summon opens the medium add box');
  assert.equal(await page.evaluate(() => document.activeElement && document.activeElement.id), 'm-add-input', 'summon focuses the medium add input');
  await shot(page, 'medium-summon-add');
  await page.keyboard.press('Escape');
  await sleep(250);
  assert.equal(await page.locator('#m-add-form').isVisible(), false, 'Escape closes the medium add box');
  const mediumAfterSummon = await windowBounds(app);
  assert.deepEqual({ w: mediumAfterSummon.width, h: mediumAfterSummon.height }, { w: 372, h: 460 }, 'summon keeps the medium size');

  // Back to large for the compact checks (dark theme, main view)
  await page.evaluate(() => window.tally.setMode('large'));
  await sleep(700);
  assert.deepEqual(await windowBounds(app), largeBounds, 'large bounds restored after medium relaunch');
  assert.ok(await page.locator('#view-main').isVisible(), 'large view opens on the main panel');

  // --- Compact mode ----------------------------------------------------------
  await page.click('#btn-size'); // large -> medium
  await sleep(650);
  assert.ok(await page.locator('#medium').isVisible(), 'cycling reaches medium');
  await page.click('#m-size-btn'); // medium -> compact
  await sleep(700);
  const compactBounds = await windowBounds(app);
  console.log('compact bounds:', JSON.stringify(compactBounds));
  assert.deepEqual({ w: compactBounds.width, h: compactBounds.height }, { w: 372, h: 92 });
  assert.ok(await page.locator('#compact').isVisible(), 'compact bar visible');
  assert.equal(await page.locator('#expanded').isVisible(), false, 'expanded hidden in compact mode');
  assert.equal(await page.locator('#medium').isVisible(), false, 'medium hidden in compact mode');
  await shot(page, 'compact-dark');
  const overflow = await page.evaluate(() => document.getElementById('compact').scrollWidth <= window.innerWidth + 1);
  assert.ok(overflow, 'compact bar fits without horizontal overflow');

  // Compact -> quick add expands and focuses the input
  await page.click('#compact-add');
  await sleep(700);
  const expandedBounds = await windowBounds(app);
  assert.deepEqual({ w: expandedBounds.width, h: expandedBounds.height }, { w: 396, h: 692 });
  assert.ok(await page.locator('#view-main').isVisible(), 'expanded view returns');
  const focused = await page.evaluate(() => document.activeElement && document.activeElement.id);
  assert.equal(focused, 'add-input', 'quick add focuses add input');

  // Switch to light, then compact - leave the app in compact + light to verify restore
  await page.click('#btn-settings');
  await sleep(300);
  await page.click('.theme-opt[data-theme-set="light"]');
  await sleep(300);
  await goBack(page);
  await sleep(300);
  await page.click('#btn-size'); // large -> medium
  await sleep(650);
  await page.click('#m-size-btn'); // medium -> compact
  await sleep(650);
  await shot(page, 'compact-light');

  // --- Quit through the real path and relaunch ------------------------------
  await app.evaluate(({ BrowserWindow }) => {
    // Simulate what the tray/settings quit does: close with isQuitting so the app can exit.
    const win = BrowserWindow.getAllWindows()[0];
    win.hide();
  });
  await sleep(200);

  // window.json now records the active mode (no legacy compactMode flag)
  const winJson = JSON.parse(fs.readFileSync(path.join(USER_DATA, 'window.json'), 'utf8'));
  console.log('window.json:', JSON.stringify(winJson));
  assert.equal(winJson.mode, 'compact', 'compact mode persisted');
  assert.equal(winJson.compactMode, undefined, 'old compactMode flag is no longer written');
  assert.ok(winJson.large.width === 396 && winJson.large.height === 692, 'large bounds kept alongside compact bounds');
  assert.ok(winJson.medium.width === 372 && winJson.medium.height === 460, 'medium bounds kept alongside compact bounds');

  await app.close().catch(() => {});
  await sleep(650);
  ({ app, page } = await launch());
  page.on('pageerror', (error) => errors.push(`pageerror(compact relaunch): ${error.message}`));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(`console.error(compact relaunch): ${message.text()}`); });
  await sleep(450);
  const reBounds = await windowBounds(app);
  console.log('relaunch bounds:', JSON.stringify(reBounds));
  assert.deepEqual({ w: reBounds.width, h: reBounds.height }, { w: 372, h: 92 }, 'compact bounds restored after relaunch');
  assert.ok(await page.locator('#compact').isVisible(), 'compact view restored after relaunch');
  assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isAlwaysOnTop()), true, 'always-on-top restored after relaunch');
  await shot(page, 'compact-restored');

  // Expand and confirm data + theme survived
  await page.click('#compact-expand');
  await sleep(700);
  assert.equal(await page.evaluate(() => document.body.dataset.theme), 'light', 'light theme persisted');
  assert.equal(await page.locator('#task-list .task').count(), 12, 'active tasks persisted');
  assert.equal(await page.locator('#upcoming-list .task').count(), 2, 'upcoming tasks persisted');
  assert.equal(await page.locator('#history-count').textContent(), '3', 'history persisted');
  await sleep(200);
  await shot(page, 'relaunch-expanded-light');

  // Medium view in the light theme (the size button on the full widget)
  await page.click('#btn-size');
  await sleep(700);
  assert.ok(await page.locator('#medium').isVisible(), 'titlebar size button re-enters medium view');
  assert.equal(await page.evaluate(() => document.body.dataset.theme), 'light', 'light theme applies to medium view');
  await shot(page, 'medium-light');
  await page.evaluate(() => window.tally.setMode('large'));
  await sleep(700);
  assert.ok(await page.locator('#expanded').isVisible(), 'back to the full widget');

  // Login state restored (shortcut still exists)
  assert.ok(fs.existsSync(lnk), 'startup shortcut still present after relaunch');

  // Hide to tray keeps app alive; quit from settings exits cleanly
  await page.click('#btn-hide');
  await sleep(300);
  const visibleAfterHide = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isVisible());
  assert.equal(visibleAfterHide, false, 'hide hides window (still running in tray)');

  await app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows()[0];
    win.show();
    if (win.isMinimized()) win.restore();
  });
  await sleep(400);
  await page.click('#btn-settings');
  await sleep(300);
  const stillAlive = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length);
  assert.equal(stillAlive, 1, 'app still alive after hiding');
  await page.evaluate(() => { window.tally.quit(); }).catch(() => {});
  await sleep(900);
  try { await app.close(); } catch { /* already exited */ }

  // --- Legacy window.json migration (old compactMode: true shape) ------------
  const LEGACY_DATA = path.join(RUN_DIR, 'legacy-profile');
  fs.rmSync(LEGACY_DATA, { recursive: true, force: true });
  fs.mkdirSync(LEGACY_DATA, { recursive: true });
  fs.writeFileSync(path.join(LEGACY_DATA, 'window.json'), JSON.stringify({
    normal: { x: 220, y: 90, width: 396, height: 692 },
    compact: null,
    compactMode: true,
    alwaysOnTop: false,
  }));
  const legacy = await launch(LEGACY_DATA, LOGIN_DIR);
  const legacyBounds = await windowBounds(legacy.app);
  console.log('legacy bounds:', JSON.stringify(legacyBounds));
  assert.deepEqual({ w: legacyBounds.width, h: legacyBounds.height }, { w: 372, h: 92 }, 'old compactMode:true restores the compact bar');
  assert.ok(await legacy.page.locator('#compact').isVisible(), 'legacy compact view restored');
  assert.equal(await legacy.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isAlwaysOnTop()), false, 'saved unpinned state honoured');
  const legacyJson = JSON.parse(fs.readFileSync(path.join(LEGACY_DATA, 'window.json'), 'utf8'));
  console.log('legacy window.json:', JSON.stringify(legacyJson));
  assert.equal(legacyJson.mode, 'compact', 'compactMode migrated to mode');
  assert.ok(legacyJson.large && legacyJson.large.x === 220 && legacyJson.large.y === 90, 'normal bounds migrated to large bounds');
  assert.equal(legacyJson.normal, undefined, 'old normal key replaced');
  assert.equal(legacyJson.compactMode, undefined, 'old compactMode key replaced');
  await legacy.page.evaluate(() => window.tally.setMode('large'));
  await sleep(700);
  const legacyLarge = await windowBounds(legacy.app);
  const legacyWorkArea = await legacy.app.evaluate(({ screen }) => screen.getPrimaryDisplay().workArea);
  const clampToDisplay = (value, min, max) => Math.min(Math.max(value, min), max);
  const expectedLegacyLarge = {
    x: clampToDisplay(220, legacyWorkArea.x, legacyWorkArea.x + legacyWorkArea.width - 396),
    y: clampToDisplay(90, legacyWorkArea.y, legacyWorkArea.y + legacyWorkArea.height - 692),
    w: 396,
    h: 692,
  };
  assert.deepEqual(
    { x: legacyLarge.x, y: legacyLarge.y, w: legacyLarge.width, h: legacyLarge.height },
    expectedLegacyLarge,
    'migrated large bounds restored (clamped to the display)',
  );
  await legacy.app.close().catch(() => {});
  await sleep(600);

  const lingering = require('node:child_process').execSync('tasklist /FI "IMAGENAME eq electron.exe" /NH').toString();
  const left = lingering.split(/\r?\n/).filter((line) => line.toLowerCase().includes('electron.exe'));
  console.log('electron.exe processes after quit:', left.length);

  if (errors.length) {
    console.log('RENDERER ERRORS:\n' + errors.join('\n'));
  }
  console.log(`\nScreenshots: ${SHOTS}`);
  console.log('ALL CHECKS PASSED');
  clearTimeout(guard);
  process.exit(0);
}

main().catch(async (error) => {
  console.error('\nTEST FAILED:', error && error.stack ? error.stack : error);
  try {
    if (activeApp) await Promise.race([activeApp.close(), sleep(2500)]);
  } catch { /* ignore */ }
  process.exit(1);
});
