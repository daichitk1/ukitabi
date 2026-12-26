// Real WebGL smoke test, no draw interception. SwiftShader can take minutes.
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const base = process.env.HOSHIBI_URL || 'http://localhost:3000/';
const mobile = process.env.MOBILE_3D === '1';
const capture = process.env.HOSHIBI_CAPTURES;

// Read the composited screenshot. WebGL can discard the drawing buffer after
// presentation, making a later readPixels() return black even on a good frame.
async function checkMobileView(page) {
  const png = await page.screenshot({scale:'css',timeout:180000,
    path:capture ? capture+'/seated-mobile-auto.png' : undefined});
  const litFraction = await page.evaluate(async base64 => {
    const image = new Image();
    image.src = 'data:image/png;base64,' + base64;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 96;
    const ctx = canvas.getContext('2d');
    // Exclude the toolbar, captions and HUD. Downsample to ignore isolated
    // bright glints, while allowing for a dim cabin and small camera movements.
    ctx.drawImage(image,0,image.height*.2,image.width,image.height*.4,0,0,64,96);
    const pixels = ctx.getImageData(0,0,64,96).data;
    let lit = 0;
    for (let i=0;i<pixels.length;i+=4) {
      if (Math.max(pixels[i],pixels[i+1],pixels[i+2]) > 20) lit++;
    }
    return lit / (64*96);
  },png.toString('base64'));
  console.log({litFraction});
  assert.ok(litFraction > .02, 'The mobile 3D view appears black');
}

(async()=>{
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM || undefined,
    args:process.env.SOFTWARE_GL ? ['--enable-unsafe-swiftshader','--use-angle=swiftshader'] : []});
  const errors=[], seen=new Set();
  try {
    const p=await browser.newPage({locale:'ja-JP',viewport:mobile ?
      {width:360,height:740} : {width:480,height:300},
      deviceScaleFactor:mobile?3:1,isMobile:mobile,hasTouch:mobile});
    p.on('pageerror',e=>errors.push(e.message));
    p.on('console',m=>{if(m.type()==='error') errors.push(m.text().slice(0,300));});
    p.on('response',r=>{
      const path = new URL(r.url()).pathname;
      if (r.status()>=400) errors.push(path);
      seen.add(path);
    });
    // Emulate WebGL2 browsers that lack float attachments or native gzip.
    if (process.env.LIMITED_GL==='1') await p.addInitScript(() => {
      window.DecompressionStream = undefined;
      const gl = WebGL2RenderingContext.prototype;
      const get = gl.getExtension, list = gl.getSupportedExtensions;
      const supported = name => !/^EXT_color_buffer_(half_)?float$/.test(name);
      gl.getExtension = function(name) { return supported(name) ? get.call(this,name) : null; };
      gl.getSupportedExtensions = function() { return list.call(this).filter(supported); };
    });
    await p.goto(base);
    if (mobile) {
      // Start with a fresh profile and leave quality on the default auto.
      await p.locator('input[value="3d"] + span').tap();
      assert.ok(await p.isChecked('input[value="3d"]'));
      await p.locator('#booking .gold').tap();
    } else {
      await p.locator('[data-panel=settings]').click();
      await p.selectOption('#panel select','0');
      await p.locator('[data-close]').click();
      await p.reload();
      await p.locator('#booking .gold').click();
    }
    assert.ok(![...seen].some(url=>url.includes('/assets/earth/')));
    if (mobile) await p.locator('#board').tap();
    else await p.locator('#board').click();
    await p.waitForFunction(()=>window.__hoshibi?.S?.phase==='seated' && document.querySelector('#status').hidden,undefined,{timeout:240000});
    await p.waitForFunction(()=>{
      const fade = document.querySelector('#ui .fade');
      return window.__hoshibiPeople?.live.length===2 && (!fade || Number(getComputedStyle(fade).opacity)<.05);
    },undefined,{timeout:240000});
    const report=await p.evaluate(()=>{
      const {S, renderer} = window.__hoshibi;
      const gl = renderer.getContext();
      return {plan:S.plan.id,seat:S.plan.seat,q:S.quality,saved:S.settings.quality,
        viewport:[gl.drawingBufferWidth,gl.drawingBufferHeight],lost:gl.isContextLost(),
        touchAction:getComputedStyle(document.querySelector('#view')).touchAction,
        people:window.__hoshibiPeople.live.map(person=>person.who).sort(),
        transfer:performance.getEntriesByType('resource').reduce((v,e)=>v+e.encodedBodySize,0),
        duplicate:!!document.querySelector('.pl'), phase:S.phase};
    });
    console.log(report,errors);
    assert.equal(report.plan,'leo');
    assert.equal(report.q,0);
    assert.equal(report.saved,mobile?'auto':0);
    assert.equal(report.lost,false);
    assert.deepEqual(report.people,['crew','self']);
    assert.equal(report.duplicate,false);
    if (mobile) {
      const [width,height] = report.viewport;
      assert.ok(width>0 && width<=360 && height>0 && height<=740);
      assert.equal(report.touchAction,'none');
      assert.ok(await p.isVisible('#view'));
      assert.equal(await p.locator('#lite').count(),0);
      await checkMobileView(p);
    } else {
      assert.deepEqual(report.viewport,[360,225]);
      if (capture) await p.screenshot({path:capture+'/seated-low.png',timeout:120000});
    }
    assert.ok([...seen].some(url=>url.endsWith('/low/people/crew/hair.webp')));
    assert.ok([...seen].some(url=>url.endsWith('/low/cabin/cushion_height.webp')));
    if (process.env.LIMITED_GL==='1') assert.ok([...seen].some(url=>url.endsWith('/assets/gunzip.js')));
    assert.ok(![...seen].some(url=>url.includes('/lite/')||url.includes('/assets/earth/')));
    assert.deepEqual(errors,[]);
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
