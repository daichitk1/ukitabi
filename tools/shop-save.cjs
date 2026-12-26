// python3 -m http.server 8000 --bind 127.0.0.1 -d public
// CHROMIUM=/usr/bin/chromium node tools/shop-save.cjs
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const url = 'http://127.0.0.1:8000/';

async function exercise(browser, width, height) {
  const context = await browser.newContext({ viewport: { width, height },
    reducedMotion: 'reduce', hasTouch: width < 1000, isMobile: width < 1000 });
  // Always block the external 3D links, including the first request of a popup.
  await context.route('**/*', route => route.request().url().startsWith(url)
    ? route.continue() : route.abort());
  const page = await context.newPage();
  const click = selector => width < 1000 ? page.tap(selector) : page.click(selector);
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('tsumori-1')));
  const fill = () => page.evaluate(() => {
    for (let n = 2 ** 20; n; n >>= 1) {
      try {
        while ((localStorage.pad || '').length < 8 * 1024 * 1024) {
          localStorage.setItem('pad', (localStorage.pad || '') + 'x'.repeat(n));
        }
        throw new Error('No storage limit below 8 MiB');
      } catch (error) {
        if (error.name !== 'QuotaExceededError') throw error;
      }
    }
  });
  const free = () => page.evaluate(() => localStorage.removeItem('pad'));
  page.setDefaultTimeout(8000);
  await page.goto(url);
  await click('[data-grant]');
  const initial = await saved();
  assert.equal(initial.bal, 20000000000);
  await click('[data-tour=sea]');
  await fill();
  await click('[data-buy-go]');
  assert.deepEqual(await saved(), initial);
  assert.ok(await page.isVisible('#save-error'), '購入失敗を窓口の手前で通知');
  assert.equal(context.pages().length, 1);
  assert.equal(await page.isVisible('[data-ride]'), false);
  const dialog = await page.locator("#save-error").boundingBox();
  const cancel = await page.locator("#save-cancel").boundingBox();
  assert.ok(dialog.y + dialog.height - cancel.y - cancel.height <= 24);
  const box = await page.locator('#save-retry').boundingBox();
  assert.ok(box.height >= 44 && box.x >= 0 && box.x + box.width <= width && box.y + box.height <= height);
  await click('#save-retry');
  assert.deepEqual(await saved(), initial);
  await free();
  await click('#save-retry');
  await page.waitForSelector('[data-ride]');
  const bought = await saved();
  assert.equal(bought.tickets.length, 1);
  assert.equal(bought.lines.length, 2);
  assert.equal(bought.bal, initial.bal - bought.tickets[0].cost);
  await page.reload();
  await click('[data-again-no="0"]');
  await page.evaluate(() => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (...args) {
      Storage.prototype.setItem = set;
      throw new DOMException('Blocked', 'SecurityError');
    };
  });
  await click('[data-ride]');
  assert.deepEqual(await saved(), bought);
  await click('#save-retry');
  await page.waitForSelector('#theatre[open]');
  assert.equal((await saved()).tickets[0].used, true);
  await page.reload();
  assert.ok(await page.isVisible('[data-again-no="0"]'));
  await click('[data-reset]');
  assert.equal((await saved()).given, false);
  // An older tab must not overwrite a concurrent change.
  await page.evaluate(() => localStorage.setItem('tsumori-1', 'invalid'));
  await click('[data-grant]');
  assert.equal(await page.innerText('#save-retry'), 'ページを読み直す');
  await click('#save-cancel');
  await page.reload();
  await click('[data-grant]');
  await click('#save-temporary');
  assert.ok(await page.isVisible('#save-note'));
  assert.equal(await page.evaluate(() => localStorage.getItem('tsumori-1')), 'invalid');
  console.log(width, height, 'ok');
  await context.close();
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
  try {
    for (const [width, height] of [[375,812], [390,844], [844,390], [1440,900]])
      await exercise(browser, width, height);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
