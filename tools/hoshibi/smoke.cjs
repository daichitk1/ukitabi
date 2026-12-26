// With the Playwright package available, point this at a local static server.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const url = process.env.HOSHIBI_URL || 'http://localhost:3000/';
const capture = process.env.HOSHIBI_CAPTURES;
const take = (page, key) => capture ? page.screenshot({path:capture+'/'+key+'.png'}) : Promise.resolve();
const sizes = async page => page.evaluate(() =>
  [...performance.getEntriesByType('navigation'), ...performance.getEntriesByType('resource')]
    .reduce((sum, r) => sum + r.encodedBodySize, 0));

async function exercise(browser, width, height) {
  const errors = [], requests = [];
  const page = await browser.newPage({viewport:{width,height},isMobile:width < 620,
    hasTouch:width < 620,locale:'ja-JP'});
  page.on('pageerror', err => errors.push(err.message));
  page.on('request', req => requests.push(new URL(req.url()).pathname));
  page.on('response', response => { if (response.status() >= 400) errors.push(response.url()); });
  const click = selector => page.locator(selector).click();
  const select = value => click('input[value="'+value+'"] + span');
  const waitForScene = name => page.waitForSelector('#lite[data-scene="'+name+'"] .panorama img');
  await page.goto(url);
  await page.waitForSelector('.destination');
  assert.equal(await page.locator('.destination').count(),4);
  assert.ok(!requests.some(path => /\/(assets|lite)\//.test(path)));
  const initial = await sizes(page);
  assert.ok(initial < 300000, 'initial transfer ' + initial);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await click('[data-panel=route]');
  assert.equal(await page.locator('#content li').count(), 5);
  await click('[data-close]');
  await click('[data-panel=settings]');
  await page.selectOption('#panel select','0');
  await click('[data-close]');
  await page.reload();
  await click('[data-panel=settings]');
  assert.equal(await page.inputValue('#panel select'),'0');
  await page.keyboard.press('Escape');
  await select('lite');
  for (const id of ['mars','moon','saturn']) {
    await select(id);
    assert.ok(await page.isDisabled('input[value=lite]'));
    assert.ok(await page.isChecked('input[value="3d"]'));
  }
  await select('leo');
  assert.ok(await page.isChecked('input[value=lite]'));
  await select('stars');
  await select('fast');
  await click('#booking .gold');
  assert.ok((await page.innerText('.boarding-pass')).includes('2D'));
  await click('.ticket-cta [data-close]');
  await click('#booking .gold');
  await click('#board');
  await waitForScene('launch');
  await page.waitForSelector('#status',{state:'hidden'});
  await page.waitForLoadState('networkidle');
  const first = await sizes(page);
  assert.ok(first < 1000000, 'through first view ' + first);
  assert.ok(!requests.some(path=>/\/(sunrise|entry|landing)\.webp/.test(path)));
  await click('#playback');
  await take(page,'launch-'+width);
  const frozen = await page.inputValue('#progress');
  await page.waitForTimeout(300);
  assert.equal(await page.inputValue('#progress'),frozen);
  await click('#information');
  assert.ok(await page.isHidden('.instruments'));
  await click('#sound');
  assert.equal(await page.getAttribute('#sound','aria-pressed'),'false');
  await click('#information');
  const pos = () => page.locator('.panorama').evaluate(x=>x.style.transform);
  const before = await pos();
  await page.mouse.move(width/2,height/2);
  await page.mouse.down();
  await page.mouse.move(width*.8,height*.35,{steps:5});
  await page.mouse.up();
  assert.notEqual(await pos(),before);
  await click('#next');
  await waitForScene('night');
  await take(page,'night-'+width);
  await click('#closer');
  assert.equal(await page.getAttribute('#closer','aria-pressed'),'true');
  await click('#next');
  await waitForScene('sunrise');
  await take(page,'sunrise-'+width);
  await click('#closer');
  await click('#previous');
  await waitForScene('night');
  await page.locator('#progress').evaluate(el => {
    el.value = 83; el.dispatchEvent(new Event('input'));
  });
  await waitForScene('entry');
  await click('#next');
  await waitForScene('landing');
  await click('#next');
  await page.waitForSelector('.record[open]');
  await take(page,'record-'+width);
  await click('#again');
  await waitForScene('launch');
  await page.waitForFunction(() => +document.querySelector('#progress').value > .25);
  await click('#return');
  // Wait for the terminal module to restore the trip, not only its static HTML.
  await page.waitForSelector('.destination');
  assert.ok(await page.isChecked('input[value=lite]'));
  assert.ok(!requests.some(path=>path.includes('/assets/')), 'Lite must not fetch any 3D assets');
  assert.deepEqual(errors,[]);
  console.log({width,height,initial,first});
  await page.close();
}

async function unavailable(browser) {
  const p = await browser.newPage();
  await p.addInitScript(() => { window.WebGL2RenderingContext = undefined; });
  await p.goto(url+'?plan=mars');
  await p.locator('#booking .gold').click();
  await p.locator('#board').click();
  await p.waitForSelector('#status .loader[hidden]', {state:'attached'});
  assert.ok(await p.isHidden('#retry3d'));
  await p.locator('#fallback').click();
  await p.waitForSelector('.destination');
  assert.ok(await p.isChecked('input[value=lite]'));
  assert.ok(await p.isChecked('input[value=leo]'));
  await p.close();
}

async function interrupted(browser) {
  const p = await browser.newPage({isMobile:true,hasTouch:true,viewport:{width:375,height:720}});
  // Delay the renderer, then signal the same event as GPU context loss.
  // Avoid allocating a WebGL canvas in this navigation test.
  await p.route('**/assets/index-*.js*',route=>route.fulfill({
    contentType:'text/javascript',
    body:'window.hoshibiReady = new Promise(() => {});',
  }));
  await p.clock.install();
  await p.goto(url+'?mode=3d&plan=moon&seat=stars&pace=fast');
  const tap = selector => p.locator(selector).tap();
  await tap('#booking .gold');
  await tap('#board');
  await p.waitForFunction(()=>!!window.hoshibiReady);
  await p.clock.fastForward(21000);
  assert.ok(await p.isVisible('#retry3d'));
  assert.ok(await p.isVisible('#status .loader'));
  await p.locator('#view').dispatchEvent('webglcontextlost');
  assert.ok(await p.isHidden('#status .loader'));
  for (let attempt=0; attempt<2; attempt++) {
    await tap('#retry3d');
    await p.waitForSelector('#board');
    assert.match(await p.innerText('.ticket-note'),/通常版 3D/);
    await tap('#board');
    await p.waitForFunction(()=>!!window.hoshibiReady);
    const ticket=await p.evaluate(()=>{
      const {plan,seat,pace,quality,retry}=window.hoshibiBoarding;
      return {plan,seat,pace,quality,retry};
    });
    assert.deepEqual(ticket,{plan:'moon',seat:'stars',pace:'fast',quality:0,retry:true});
    await p.locator('#view').dispatchEvent('webglcontextlost');
  }
  await tap('#back');
  await p.waitForSelector('.destination');
  assert.ok(await p.isChecked('input[value=moon]'));
  assert.ok(await p.isChecked('input[value="3d"]'));
  await p.close();
}

async function test() {
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM || undefined});
  try {
    for (const [w,h] of [[390,844],[1366,768],[844,390]]) await exercise(browser,w,h);
    await unavailable(browser);
    await interrupted(browser);
    console.log('HOSHIBI terminal, Lite and fallback passed');
  } finally { await browser.close(); }
}
test().catch(error=>{ console.error(error);process.exitCode=1; });
