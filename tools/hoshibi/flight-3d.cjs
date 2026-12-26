// Real WebGL smoke test, no draw interception. SwiftShader can take minutes.
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const base = process.env.HOSHIBI_URL || 'http://localhost:3000/';
(async()=>{
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM || undefined,
    args:process.env.SOFTWARE_GL ? ['--enable-unsafe-swiftshader','--use-angle=swiftshader'] : []});
  const errors=[], seen=new Set();
  try {
    const p=await browser.newPage({viewport:{width:480,height:300},locale:'ja-JP'});
    p.on('pageerror',e=>errors.push(e.message));
    p.on('console',m=>{if(m.type()==='error') errors.push(m.text().slice(0,300));});
    p.on('response',r=>{
      const path = new URL(r.url()).pathname;
      if (r.status()>=400) errors.push(path);
      seen.add(path);
    });
    await p.goto(base);
    await p.locator('[data-panel=settings]').click();
    await p.selectOption('#panel select','0');
    await p.locator('[data-close]').click();
    await p.reload();
    await p.locator('#booking .gold').click();
    assert.ok(![...seen].some(url=>url.includes('/assets/earth/')));
    await p.locator('#board').click();
    await p.waitForFunction(()=>window.__hoshibi?.S?.phase==='seated' && document.querySelector('#status').hidden,undefined,{timeout:240000});
    await p.waitForFunction(()=>window.__hoshibiPeople?.live.length===2,undefined,{timeout:240000});
    const report=await p.evaluate(()=>{
      const {S, renderer} = window.__hoshibi;
      return {plan:S.plan.id,seat:S.plan.seat,q:S.quality,saved:S.settings.quality,
        viewport:[renderer.domElement.width,renderer.domElement.height],
        transfer:performance.getEntriesByType('resource').reduce((v,e)=>v+e.encodedBodySize,0),
        duplicate:!!document.querySelector('.pl'), phase:S.phase};
    });
    console.log(report,errors);
    assert.equal(report.plan,'leo');
    assert.equal(report.q,0);
    assert.equal(report.saved,0);
    assert.equal(report.duplicate,false);
    assert.deepEqual(report.viewport,[360,225]);
    assert.ok([...seen].some(url=>url.endsWith('/low/people/crew/hair.webp')));
    assert.ok([...seen].some(url=>url.endsWith('/low/cabin/cushion_height.webp')));
    assert.ok(![...seen].some(url=>url.includes('/lite/')||url.includes('/assets/earth/')));
    assert.deepEqual(errors,[]);
    if (process.env.HOSHIBI_CAPTURES) await p.screenshot({path:process.env.HOSHIBI_CAPTURES+'/seated-low.png',timeout:120000});
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
