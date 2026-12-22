'use strict';

/* Smoke test for the packaged build: dist/Tally-win32-x64/Tally.exe */

const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const assert = require('node:assert/strict');
const { _electron: electron } = require('playwright-core');

const ROOT = path.join(__dirname, '..');
const EXE = path.join(ROOT, 'dist', 'Tally-win32-x64', 'Tally.exe');
const RUN = path.join(os.tmpdir(), 'tally-packaged');
const PROFILE = path.join(RUN, 'profile');
const LOGIN = path.join(RUN, 'login');
const SHOTS = process.env.TALLY_SHOTS || path.join(os.tmpdir(), 'tally-shots');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const guard = setTimeout(() => { console.error('GLOBAL TIMEOUT'); process.exit(2); }, 90000);
  assert.ok(fs.existsSync(EXE), 'packaged exe exists');
  fs.rmSync(RUN, { recursive: true, force: true });
  fs.mkdirSync(PROFILE, { recursive: true });
  fs.mkdirSync(LOGIN, { recursive: true });
  fs.mkdirSync(SHOTS, { recursive: true });

  const app = await electron.launch({
    executablePath: EXE,
    args: [],
    env: { ...process.env, TALLY_TEST: '1', TALLY_USER_DATA: PROFILE, TALLY_LOGIN_DIR: LOGIN },
  });
  try {
    const page = await app.firstWindow();
    await page.waitForSelector('#add-input', { state: 'visible' });
    await page.evaluate(() => document.fonts.ready);
    await sleep(800);

    const env = await app.evaluate(({ app: electronApp, BrowserWindow }) => {
      const win = BrowserWindow.getAllWindows()[0];
      return {
        packaged: electronApp.isPackaged,
        version: electronApp.getVersion(),
        name: electronApp.getName(),
        userData: electronApp.getPath('userData'),
        bounds: win.getContentBounds(),
        resizable: win.isResizable(),
      };
    });
    console.log('packaged env:', JSON.stringify(env));
    assert.equal(env.packaged, true);
    assert.equal(env.version, '1.0.0');
    assert.deepEqual({ w: env.bounds.width, h: env.bounds.height }, { w: 396, h: 692 });
    assert.equal(env.resizable, false);

    const fonts = await page.evaluate(() => ({
      manrope: document.fonts.check('600 14px Manrope'),
      serif: document.fonts.check('400 38px "Instrument Serif"'),
      css: Array.from(document.styleSheets).length,
    }));
    console.log('fonts:', JSON.stringify(fonts));
    assert.ok(fonts.manrope && fonts.serif, 'bundled fonts load from app.asar');

    // The HTML loads cleanly from inside the asar archive
    const loaded = await page.evaluate(() => ({ url: location.href, title: document.title }));
    console.log('page:', JSON.stringify(loaded));
    assert.equal(loaded.title, 'Tally');

    // Add a task and confirm persistence goes to the profile
    await page.fill('#add-input', 'Packaged build smoke test');
    await page.press('#add-input', 'Enter');
    await sleep(350);
    const saved = JSON.parse(fs.readFileSync(path.join(PROFILE, 'data.json'), 'utf8'));
    assert.equal(saved.tasks.length, 1);
    assert.equal(saved.tasks[0].title, 'Packaged build smoke test');
    await page.screenshot({ path: path.join(SHOTS, 'p01-packaged.png'), omitBackground: true });

    // Launch at login toggle creates a shortcut to Tally.exe --autostart
    await page.click('#btn-settings');
    await sleep(350);
    await page.click('#set-login');
    await sleep(600);
    const lnk = path.join(LOGIN, 'Tally.lnk');
    assert.ok(fs.existsSync(lnk), 'startup shortcut created by packaged app');
    await page.click('#set-login');
    await sleep(600);
    assert.equal(fs.existsSync(lnk), false, 'startup shortcut removed');

    // Always on top (fresh profile starts pinned)
    assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isAlwaysOnTop()), true, 'fresh install starts always-on-top');
    await page.click('#set-pin');
    await sleep(300);
    assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isAlwaysOnTop()), false, 'settings switch unpins');
    await page.click('#set-pin');
    await sleep(300);
    assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isAlwaysOnTop()), true, 'settings switch pins again');

    // One size button cycles large -> medium -> compact -> large
    await page.click('.view.active [data-back]');
    await sleep(350);
    await page.click('#btn-size');
    await sleep(750);
    const mediumBounds = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getContentBounds());
    console.log('packaged medium bounds:', JSON.stringify(mediumBounds));
    assert.deepEqual({ w: mediumBounds.width, h: mediumBounds.height }, { w: 372, h: 460 });
    assert.ok(await page.locator('#medium').isVisible(), 'medium view visible in packaged build');
    assert.deepEqual(
      await page.locator('#medium .m-head button').evaluateAll((buttons) => buttons.map((b) => b.id)),
      ['m-size-btn', 'm-add-btn'],
      'medium header has the size control and +',
    );
    assert.equal(await page.locator('#m-add-btn').getAttribute('aria-expanded'), 'false');
    await page.click('#m-add-btn');
    await page.waitForSelector('#m-add-input', { state: 'visible' });
    await page.fill('#m-add-input', 'Added from medium view');
    await page.press('#m-add-input', 'Enter');
    await sleep(400);
    const savedMedium = JSON.parse(fs.readFileSync(path.join(PROFILE, 'data.json'), 'utf8'));
    const mediumTask = savedMedium.tasks.find((t) => t.title === 'Added from medium view');
    assert.ok(mediumTask && !mediumTask.completed, 'medium task persisted immediately');
    assert.equal(await page.locator('#m-list .m-task').count(), 2, 'both tasks listed in medium view');
    await page.screenshot({ path: path.join(SHOTS, 'p02-packaged-medium.png'), omitBackground: true });
    const mediumRow = page.locator(`#m-list .m-task[data-id="${mediumTask.id}"]`);
    await mediumRow.locator('.m-check').click();
    await sleep(900);
    assert.equal(await page.locator(`#m-list .m-task[data-id="${mediumTask.id}"]`).count(), 0, 'completed task leaves the medium list');
    const savedAfterMedium = JSON.parse(fs.readFileSync(path.join(PROFILE, 'data.json'), 'utf8'));
    assert.equal(savedAfterMedium.tasks.find((t) => t.id === mediumTask.id).completed, true, 'medium completion persisted');
    assert.equal(await page.locator('#m-list .m-task').count(), 1, 'only the open task remains listed');
    const winJsonAfterMedium = JSON.parse(fs.readFileSync(path.join(PROFILE, 'window.json'), 'utf8'));
    assert.equal(winJsonAfterMedium.mode, 'medium', 'medium mode written to window.json');
    await page.click('#m-size-btn'); // medium -> compact
    await sleep(700);
    const compactBounds = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getContentBounds());
    assert.deepEqual({ w: compactBounds.width, h: compactBounds.height }, { w: 372, h: 92 }, 'size button cycles to compact');
    assert.ok(await page.locator('#compact').isVisible(), 'compact bar visible in packaged build');
    await page.click('#compact-expand'); // compact -> large
    await sleep(700);
    const backBounds = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getContentBounds());
    assert.deepEqual({ w: backBounds.width, h: backBounds.height }, { w: 396, h: 692 }, 'compact expands back to large');
    await page.click('#btn-settings');
    await sleep(350);

    // Quit via the UI button
    await page.click('#btn-quit').catch(() => {});
    await sleep(1200);
    console.log('PACKAGED SMOKE TEST PASSED');
  } finally {
    try { await Promise.race([app.close(), sleep(2000)]); } catch { /* ignore */ }
    clearTimeout(guard);
    process.exit(0);
  }
}

main().catch((error) => {
  console.error('PACKAGED TEST FAILED:', error && error.stack ? error.stack : error);
  process.exit(1);
});
