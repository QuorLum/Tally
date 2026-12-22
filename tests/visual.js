'use strict';

/* Extra visual scenarios: carried-over badges, rich history, empty history, all-done confetti. */

const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { _electron: electron } = require('playwright-core');

const ROOT = path.join(__dirname, '..');
const SHOTS = process.env.TALLY_SHOTS || path.join(os.tmpdir(), 'tally-shots');
const RUN = path.join(os.tmpdir(), 'tally-visual');
let activeApp = null;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function key(offset = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function isoAt(dayOffset, hour, minute = 0) {
  const d = new Date();
  d.setDate(d.getDate() + dayOffset);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
}

function makeTask(id, title, extra = {}) {
  return {
    id,
    title,
    createdAt: isoAt(-6, 9),
    scheduledFor: key(0),
    completed: false,
    completedAt: null,
    priority: false,
    order: 0,
    ...extra,
  };
}

function richData() {
  const tasks = [
    makeTask('a1', 'Pay the electricity bill before the late fee', { scheduledFor: key(-1), priority: true, order: 0 }),
    makeTask('a2', 'Return the library books', { scheduledFor: key(-3), order: 1 }),
    makeTask('a3', 'Book dentist appointment', { order: 2 }),
    makeTask('a4', 'Draft the launch email and send it to Maya for review', { order: 3 }),
    makeTask('a5', 'Water the fig tree', { priority: true, order: 4 }),
    makeTask('a6', 'Renew car insurance', { scheduledFor: key(1), priority: true, order: 5 }),
    makeTask('a7', 'Plan next week’s meals', { scheduledFor: key(6), order: 6 }),
    makeTask('a8', 'Email the accountant the Q4 invoices', { scheduledFor: key(2), order: 7 }),
    // Completed history spread over a week
    makeTask('h1', 'Morning stretch + 20 min run', { completed: true, completedAt: isoAt(0, 8, 10), order: 10 }),
    makeTask('h2', 'Reply to Sam about the offsite', { completed: true, completedAt: isoAt(0, 9, 45), priority: true, order: 11 }),
    makeTask('h3', 'Renew domain for the portfolio', { completed: true, completedAt: isoAt(-1, 18, 20), scheduledFor: key(-1), order: 12 }),
    makeTask('h4', 'Clear inbox to zero', { completed: true, completedAt: isoAt(-2, 17, 5), scheduledFor: key(-2), order: 13 }),
    makeTask('h5', 'Meal prep for two days', { completed: true, completedAt: isoAt(-2, 11, 30), scheduledFor: key(-2), order: 14 }),
    makeTask('h6', 'Call the bank about the card', { completed: true, completedAt: isoAt(-2, 10, 0), scheduledFor: key(-3), order: 15 }),
    makeTask('h7', 'Finish chapter 4 notes', { completed: true, completedAt: isoAt(-4, 20, 15), scheduledFor: key(-4), order: 16 }),
    makeTask('h8', 'Back up laptop to the SSD', { completed: true, completedAt: isoAt(-4, 19, 0), scheduledFor: key(-4), order: 17 }),
    makeTask('h9', 'Schedule the dentist', { completed: true, completedAt: isoAt(-5, 9, 5), scheduledFor: key(-5), order: 18 }),
    makeTask('h10', 'Book train tickets for January', { completed: true, completedAt: isoAt(-5, 14, 40), scheduledFor: key(3), order: 19 }),
  ];
  return { version: 1, tasks, settings: { theme: 'dark', sound: false }, meta: { createdAt: isoAt(-30, 9) } };
}

async function launch(profile, { compact = false } = {}) {
  fs.mkdirSync(profile, { recursive: true });
  const app = await electron.launch({
    executablePath: require('electron'),
    args: [ROOT],
    cwd: ROOT,
    env: { ...process.env, TALLY_TEST: '1', TALLY_USER_DATA: profile, TALLY_LOGIN_DIR: profile },
  });
  activeApp = app;
  const page = await app.firstWindow();
  await page.waitForSelector('#app');
  await page.waitForFunction(() => document.getElementById('date-line').textContent.length > 0);
  await page.evaluate(() => document.fonts.ready);
  await sleep(700);
  return { app, page };
}

async function closeApp(app) {
  try { await Promise.race([app.close(), sleep(2500)]); } catch { /* ignore */ }
}

async function shot(page, name) {
  const file = path.join(SHOTS, name);
  await page.screenshot({ path: file, omitBackground: true });
  console.log('shot:', file);
}

async function main() {
  const guard = setTimeout(() => { console.error('GLOBAL TIMEOUT'); process.exit(2); }, 150000);
  fs.mkdirSync(SHOTS, { recursive: true });
  fs.rmSync(RUN, { recursive: true, force: true });

  // 1. Empty history
  {
    const profile = path.join(RUN, 'empty');
    fs.mkdirSync(profile, { recursive: true });
    fs.writeFileSync(path.join(profile, 'data.json'), JSON.stringify({ version: 1, tasks: [], settings: { theme: 'dark', sound: false }, meta: {} }));
    const { app, page } = await launch(profile);
    await page.click('#btn-history');
    await sleep(450);
    await shot(page, 'v01-history-empty.png');
    await closeApp(app);
  }

  // 2. Rich day: carried-over badges, upcoming, rich history
  {
    const profile = path.join(RUN, 'rich');
    fs.mkdirSync(profile, { recursive: true });
    fs.writeFileSync(path.join(profile, 'data.json'), JSON.stringify(richData()));
    const { app, page } = await launch(profile);
    await shot(page, 'v02-rich-main.png');
    await page.locator('#list-scroll').evaluate((node) => node.scrollTo(0, node.scrollHeight));
    await sleep(300);
    await shot(page, 'v03-rich-main-bottom.png');
    await page.locator('#list-scroll').evaluate((node) => node.scrollTo(0, 0));
    await page.click('#btn-history');
    await sleep(500);
    await shot(page, 'v04-rich-history.png');
    await page.locator('#view-history .panel-scroll').evaluate((node) => node.scrollTo(0, 260));
    await sleep(300);
    await shot(page, 'v05-rich-history-scrolled.png');

    // Clear history: armed state, then undo toast
    await page.locator('#view-history .panel-scroll').evaluate((node) => node.scrollTo(0, 0));
    await page.click('#btn-clear-history');
    await sleep(250);
    await shot(page, 'v06-clear-armed.png');

    // Switch to light and capture history light
    await page.click('.view.active [data-back]');
    await sleep(300);
    await page.click('#btn-settings');
    await sleep(350);
    await page.click('.theme-opt[data-theme-set="light"]');
    await sleep(350);
    await page.click('.view.active [data-back]');
    await sleep(350);
    await shot(page, 'v07-rich-main-light.png');
    await page.click('#btn-history');
    await sleep(500);
    await shot(page, 'v08-rich-history-light.png');
    await closeApp(app);
  }

  // 3. Finish the last task -> all-done state + confetti
  {
    const profile = path.join(RUN, 'done');
    fs.mkdirSync(profile, { recursive: true });
    const data = {
      version: 1,
      tasks: [
        makeTask('d1', 'Send the final invoice', { priority: true, order: 0 }),
        makeTask('d2', 'Buy coffee beans', { scheduledFor: key(1), order: 1 }),
        makeTask('h1', 'Morning walk', { completed: true, completedAt: isoAt(0, 8, 0), order: 2 }),
        makeTask('h2', 'Review pull requests', { completed: true, completedAt: isoAt(0, 9, 0), order: 3 }),
        makeTask('h3', 'Order groceries', { completed: true, completedAt: isoAt(0, 10, 0), order: 4 }),
      ],
      settings: { theme: 'dark', sound: false },
      meta: {},
    };
    fs.writeFileSync(path.join(profile, 'data.json'), JSON.stringify(data));
    const { app, page } = await launch(profile);
    await shot(page, 'v09-before-all-done.png');
    await page.locator('#task-list .task .task-check').first().click();
    await sleep(420);
    await shot(page, 'v10-all-done-confetti.png');
    await sleep(900);
    await shot(page, 'v11-all-done-settled.png');
    await closeApp(app);
  }

  // 4. Medium view with rich data (dark, scrolled, light)
  {
    const profile = path.join(RUN, 'rich-medium');
    fs.mkdirSync(profile, { recursive: true });
    fs.writeFileSync(path.join(profile, 'data.json'), JSON.stringify(richData()));
    const { app, page } = await launch(profile);
    await page.click('#btn-size');
    await sleep(750);
    await shot(page, 'v12-medium-rich-dark.png');
    await page.locator('#m-scroll').evaluate((node) => node.scrollTo(0, node.scrollHeight));
    await sleep(350);
    await shot(page, 'v13-medium-rich-scrolled.png');
    await page.locator('#m-scroll').evaluate((node) => node.scrollTo(0, 0));
    await page.evaluate(() => window.tally.setMode('large'));
    await sleep(700);
    await page.click('#btn-settings');
    await sleep(350);
    await page.click('.theme-opt[data-theme-set="light"]');
    await sleep(350);
    await page.click('.view.active [data-back]');
    await sleep(300);
    await page.click('#btn-size');
    await sleep(750);
    await shot(page, 'v14-medium-rich-light.png');
    // open add box for a look at the light state
    await page.click('#m-add-btn');
    await sleep(300);
    await shot(page, 'v15-medium-add-light.png');
    await closeApp(app);
  }

  // 5. Medium view empty + all-clear states
  {
    const profile = path.join(RUN, 'medium-empty');
    fs.mkdirSync(profile, { recursive: true });
    fs.writeFileSync(path.join(profile, 'window.json'), JSON.stringify({ mode: 'medium', large: null, medium: null, compact: null, alwaysOnTop: false }));
    fs.writeFileSync(path.join(profile, 'data.json'), JSON.stringify({ version: 1, tasks: [], settings: { theme: 'dark', sound: false }, meta: {} }));
    const { app, page } = await launch(profile);
    await sleep(350);
    await shot(page, 'v16-medium-empty-dark.png');
    await closeApp(app);
  }
  {
    const profile = path.join(RUN, 'medium-clear');
    fs.mkdirSync(profile, { recursive: true });
    const data = richData();
    data.tasks.forEach((task) => { task.completed = true; task.completedAt = task.completedAt || isoAt(0, 10); });
    data.settings.theme = 'light';
    fs.writeFileSync(path.join(profile, 'window.json'), JSON.stringify({ mode: 'medium', large: null, medium: null, compact: null, alwaysOnTop: false }));
    fs.writeFileSync(path.join(profile, 'data.json'), JSON.stringify(data));
    const { app, page } = await launch(profile);
    await sleep(350);
    await shot(page, 'v17-medium-all-clear-light.png');
    await closeApp(app);
  }

  clearTimeout(guard);
  console.log('VISUAL RUN DONE');
  process.exit(0);
}

main().catch(async (error) => {
  console.error('VISUAL FAILED:', error);
  try { if (activeApp) await Promise.race([activeApp.close(), sleep(2500)]); } catch { /* ignore */ }
  process.exit(1);
});
