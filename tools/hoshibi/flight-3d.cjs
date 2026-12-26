// Real WebGL smoke test, no draw interception. SwiftShader can take minutes.
const {chromium, webkit, devices} = require('playwright');
const assert = require('node:assert/strict');
const base = process.env.HOSHIBI_URL || 'http://localhost:3000/';
const useWebKit = process.env.WEBKIT === '1';
const mobile = useWebKit || process.env.MOBILE_3D === '1';
const viewport = useWebKit ? {width:390,height:664} :
  mobile ? {width:360,height:740} : {width:480,height:300};
const display = new URL(base).searchParams.get('display') || 'auto';
const blackFrame = process.env.BLACK_FRAME === '1';
const frameTimeout = useWebKit ? 600000 : 240000;
const capture = process.env.HOSHIBI_CAPTURES;

// Read the composited screenshot. WebGL can discard the drawing buffer after
// presentation, making a later readPixels() return black even on a good frame.
async function checkMobileView(page) {
  const name = useWebKit ? 'seated-webkit-'+(display==='compat'?'compat':'auto') : 'seated-mobile-auto';
  const png = await page.screenshot({scale:'css',timeout:useWebKit?frameTimeout:180000,
    path:capture ? capture+'/'+name+'.png' : undefined});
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
  const browser = useWebKit
    ? await webkit.launch({executablePath:webkit.executablePath(),timeout:120000})
    : await chromium.launch({executablePath:process.env.CHROMIUM || undefined,
      args:process.env.SOFTWARE_GL ? ['--enable-unsafe-swiftshader','--use-angle=swiftshader'] : []});
  const errors=[], seen=new Set();
  try {
    // Use the iPhone Safari user agent and screen, including the browser chrome
    // inset in the viewport. This is a WebKit emulation, not Apple GPU hardware.
    const p=await browser.newPage({...(useWebKit ? devices['iPhone 14'] : {}),locale:'ja-JP',viewport,
      deviceScaleFactor:mobile?3:1,isMobile:mobile,hasTouch:mobile});
    if (useWebKit) p.setDefaultTimeout(frameTimeout);
    p.on('pageerror',e=>errors.push(e.message));
    p.on('console',m=>{if(m.type()==='error') errors.push(m.text().slice(0,300));});
    p.on('response',r=>{
      const path = new URL(r.url()).pathname;
      if (r.status()>=400) errors.push(path);
      seen.add(path);
    });
    if (blackFrame) await p.addInitScript(() => {
      // Only the first frame's five probes see black. Leave rendering and
      // the subsequent direct-output frame intact for the screenshot check.
      const gl=WebGL2RenderingContext.prototype, read=gl.readPixels;
      let blank=5;
      gl.readPixels=function(x,y,w,h,format,type,data,...rest) {
        if (blank && w===4 && h===4 && type===this.UNSIGNED_BYTE &&
            data instanceof Uint8Array && !this.getParameter(this.READ_FRAMEBUFFER_BINDING)) {
          blank--;
          data.fill(0);
          return;
        }
        return read.call(this,x,y,w,h,format,type,data,...rest);
      };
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
    if (useWebKit) {
      const device=await p.evaluate(()=>({ua:navigator.userAgent,dpr:devicePixelRatio,touch:navigator.maxTouchPoints}));
      console.log({display,viewport,...device});
      assert.match(device.ua,/iPhone.*Safari/);
      assert.equal(device.dpr,3);
      // Headless WebKit can report zero touch points, even when touch events
      // are enabled. Exercise tap() on each boarding control below.
    }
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
    await p.waitForFunction(()=>{
      const status=document.querySelector('#status');
      if (status && !status.hidden && status.querySelector('.loader')?.hidden) throw new Error(status.innerText);
      return window.__hoshibi?.S?.phase==='seated' && status?.hidden;
    },undefined,{timeout:frameTimeout});
    await p.waitForFunction(()=>{
      const fade = document.querySelector('#ui .fade');
      return window.__hoshibiPeople?.live.length===2 && (!fade || Number(getComputedStyle(fade).opacity)<.05);
    },undefined,{timeout:frameTimeout});
    const report=await p.evaluate(()=>{
      const {S, renderer} = window.__hoshibi;
      const gl = renderer.getContext();
      return {plan:S.plan.id,seat:S.plan.seat,q:S.quality,saved:S.settings.quality,
        path:renderer.domElement.dataset.render,
        mirror:!!document.getElementById('flightSurface'),
        retry:!!document.querySelector('#ui .restore-display'),
        viewport:[gl.drawingBufferWidth,gl.drawingBufferHeight],lost:gl.isContextLost(),
        framebufferComplete:gl.checkFramebufferStatus(gl.FRAMEBUFFER)===gl.FRAMEBUFFER_COMPLETE,
        touchAction:getComputedStyle(document.querySelector('#view')).touchAction,
        people:window.__hoshibiPeople.live.map(person=>person.who).sort(),
        transfer:performance.getEntriesByType('resource').reduce((v,e)=>v+e.encodedBodySize,0),
        duplicate:!!document.querySelector('.pl'), phase:S.phase};
    });
    console.log(report,errors);
    assert.equal(report.plan,'leo');
    assert.equal(report.retry,true);
    if (blackFrame || display==='compat') assert.equal(report.path,'direct');
    if (display==='compat') assert.equal(report.mirror,true);
    assert.equal(report.q,0);
    assert.equal(report.saved,mobile?'auto':0);
    assert.equal(report.lost,false);
    assert.equal(report.framebufferComplete,true);
    assert.deepEqual(report.people,['crew','self']);
    assert.equal(report.duplicate,false);
    if (mobile) {
      const [width,height] = report.viewport;
      assert.ok(width>0 && width<=viewport.width && height>0 && height<=viewport.height);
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
