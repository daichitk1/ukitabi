/**
 * Rebuild the deployed Three.js file without editing its minified code by hand.
 *
 * Run `node tools/hoshibi/patch-3d.mjs` or add --check for a read-only check.
 * The original sources are not in this repository. Treat the exact historical
 * bundle as input, not the older hoshibi mirror (which has different defaults).
 * Re-checking a generated file also works in a checkout with no Git history.
 * To change the transformations, keep the original commit locally or restore
 * its unmodified bundle first so that every edit can be replayed from scratch.
 */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const root = fileURLToPath(new URL('../../', import.meta.url));
const asset = 'public/hoshibi/assets/index-Dpu3RqPz.js';
const file = resolve(root, asset);
const revision = 'e0a2543863747a5655a1cdd9f2bbd85238f28e45';
const original = 'a8ca618d5699cbc54552a92e0a7664d228046dc073e23edbe74b0bbb19c2861a';
const digest = text => createHash('sha256').update(text).digest('hex');
const current = readFileSync(file, 'utf8');
const generator = digest(readFileSync(new URL(import.meta.url)));
const pristine = digest(current) === original;

// Never silently discard manual edits. The footer checks the whole generated
// payload, including all of the engine and application code left untouched.
if (!pristine) {
  const footer = /\n\/\/ hoshibi-generated sha256:([a-f0-9]{64})(?: generator:([a-f0-9]{64}))?\n$/.exec(current);
  if (!footer || digest(current.slice(0, footer.index)) !== footer[1]) {
    throw new Error('Unrecognized 3D bundle. Review local changes before regenerating.');
  }
  if (footer[2] === generator) {
    console.log('3D bundle verified.');
    process.exit(0);
  }
}
let source = pristine ? current : execFileSync('git', ['show', revision + ':' + asset], {
  cwd: root, maxBuffer: 4 * 1024 * 1024, encoding: 'utf8'
});
if (digest(source) !== original) throw new Error('The original bundle does not match the expected release.');

function patch(label, before, after) {
  if (!source.includes(before) || source.indexOf(before) !== source.lastIndexOf(before)) {
    throw new Error('Expected exactly one match for ' + label);
  }
  source = source.replace(before, () => after);
}

// Share the query between the environment, cabin and journey. A selected ticket
// takes precedence over stale query values. Keep old camera/time/phase URLs intact.
patch('boarding', 'tY=new URLSearchParams(location.search);p2.debug=', `tY=new URLSearchParams(location.search);
const hbTicket=window.hoshibiBoarding;
const hbIOS=/iPhone|iPad|iPod/.test(navigator.userAgent)
  ||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
const hbCompat=!!hbTicket&&(hbTicket.retry||tY.get('display')==='compat');
const hbSafe=hbIOS||hbCompat;
// Use the short edge so rotating the phone never changes the asset tier.
const hbMobile=(matchMedia('(pointer: coarse)').matches||navigator.maxTouchPoints>0)
  &&Math.min(innerWidth,innerHeight)<=1024;
const hbAutoQuality=hbMobile||hbSafe?0:1;
if(hbTicket){
  for(const [key,options] of Object.entries({
    plan:['leo','moon','mars','saturn'],seat:['earth','stars'],pace:['auto','slow','fast']
  })){
    if(!options.includes(hbTicket[key])) throw new Error('Invalid ticket '+key);
    tY.set(key,hbTicket[key]);
  }
  if(hbMobile&&innerHeight>innerWidth&&!tY.has('yaw')){
    // Keep both the seat and the nearest window in a narrow portrait view.
    tY.set('yaw',hbTicket.seat==='stars'?'14':'-14');
  }
}
p2.debug=`);
// Use an opaque retained surface on iOS. The renderer normally requests
// alpha even for an opaque scene, and WebKit owns the presentation layer.
patch('opaque mobile surface','let e={alpha:!0,depth:r,stencil:i,antialias:o,premultipliedAlpha:s,preserveDrawingBuffer:c,',
  'let e={alpha:!hbSafe,depth:r,stencil:i,antialias:o,premultipliedAlpha:s,preserveDrawingBuffer:c,');
patch('retain mobile frame','preserveDrawingBuffer:tY.has(`shot`)',
  "preserveDrawingBuffer:hbSafe||tY.has('shot')");
patch('seat before cabin build', 'let n=new URLSearchParams(location.search),r=new Ti;r.name=`cabin`',
  'let n=tY,r=new Ti;r.name=`cabin`');
patch('planet destination', 'let u=fA.get(`plan`),d=', 'let u=tY.get(`plan`),d=');
patch('ticket already accepted', 'N=Sq({S:e,root:t,onBoard:F,onOpen:e=>M.togglePanel(e)})',
  'N=hbTicket?{show(){if(!hbMobile)h2.emit("preload-people")},hide(){}}:Sq({S:e,root:t,onBoard:F,onOpen:e=>M.togglePanel(e)})');
// Cabin initialization is already awaited by hoshibiReady. A failed cabin
// must not also reject the independent, fire-and-forget crew preload.
patch('cancel crew on cabin failure', 'await n.ready;for(let i of wF)',
  'try{await n.ready}catch{return}for(let i of wF)');
patch('reuse gesture context', 't=new(window.AudioContext||window.webkitAudioContext),E(),e.audio.started=!0',
  't=window.hoshibiAudioContext||new(window.AudioContext||window.webkitAudioContext),E(),e.audio.started=!0');

// Restore quality before constructing textures, shadow maps or render targets.
// The old late restore changed the selector alone, leaving the engine on medium.
patch('quality bootstrap',
  'var oY=[{dpr:.75,msaa:0},{dpr:1,msaa:4},{dpr:1.5,msaa:4}],sY=tY.get(`q`);sY!==null&&(p2.settings.quality=+sY),p2.quality=p2.settings.quality===`auto`?1:+p2.settings.quality;',
  `// Some WebGL2 devices can sample float textures but cannot render to them.
const hbFloat=!hbSafe&&aY.extensions.has('EXT_color_buffer_float')&&aY.extensions.has('EXT_float_blend');
const hbHDR=!hbCompat&&(hbFloat||aY.extensions.has('EXT_color_buffer_half_float'))?y:f;
const hbMeter=hbFloat?v:f;
const hbMeterFilter=hbFloat&&!aY.extensions.has('OES_texture_float_linear')?o:l;
const oY=[
  {dpr:.75,msaa:0,pixels:921600},
  {dpr:1,msaa:4,pixels:2073600},
  {dpr:1.5,msaa:4,pixels:8294400}
];
function hbQuality(value){
  if(value==='auto')return value;
  if([0,1,2,'0','1','2'].includes(value))return Number(value);
}
function hbSavedQuality(){
  try{return hbQuality(JSON.parse(localStorage.getItem('hoshibi.settings'))?.quality)}catch{}
}
p2.settings.quality=hbRequestedQuality;
p2.quality=hbStartupQuality;`);
// The "low" asset tier is locked during a flight. Changing the render
// resolution in the cabin must not interrupt the flight with new downloads.
patch('low asset paths', 'function hbQuality(value){', `
const hbLowUrl=path=>path.replace('./assets/','./assets/low/').replace(/\\.\\w+$/,'.webp');
const hbRequestedQuality=hbQuality(hbTicket?.quality)??hbQuality(tY.get('q'))??hbSavedQuality()??'auto';
const hbStartupQuality=hbRequestedQuality==='auto'?hbAutoQuality:hbRequestedQuality;
function hbTexture(path){
  if(hbStartupQuality!==0)return path;
  if(path.startsWith('./assets/earth/') || path===pw.milkywayFallback || path===pw.moonAlbedo[0])return hbLowUrl(path);
  if(path.startsWith('./assets/people/') && /\\/(skin[MN]?|suitN?|hair|brows|teeth)\\.(jpg|webp)$/.test(path))return hbLowUrl(path);
  return path;
}
function hbQuality(value){`);
patch('return to automatic quality in flight', '_.value===`auto`?1:+_.value',
  "_.value==='auto'?hbAutoQuality:+_.value");
patch('small exterior textures','let o=await ae.loadAsync(t);return o.colorSpace=',
  'let o=await ae.loadAsync(hbTexture(t));return o.colorSpace=');
patch('small crew textures','n=3)=>new Promise(r=>o.load(e,e=>{e.flipY=',
  'n=3)=>new Promise(r=>o.load(hbTexture(e),e=>{e.flipY=');
patch('small cabin textures','cj.load(sj+e,t,void 0,n)',
  'cj.load(hbStartupQuality===0?hbLowUrl(sj+e):sj+e,t,void 0,n)');
patch('precomputed cabin normals','let n=await(await fetch(sj+', 'let n=hbStartupQuality===0?null:await(await fetch(sj+');
patch('read normal map directly','normalMap:u(dj(r,n[e].strength),!1)',
  'normalMap:u(hbStartupQuality===0?new sr(r):dj(r,n[e].strength),!1)');

patch('remove late quality restore', 't.quality!=null&&n.get(`q`)===null&&(e.settings.quality=t.quality),t.hud===!1', 't.hud===!1');
patch('resolution budgets',
  'let t=Math.min(window.devicePixelRatio||1,2)*e.dpr;p2.settings.quality===`auto`&&(t=Math.min(t,Math.sqrt(2073600/(mY*hY))));',
  `let limit=e.pixels;
if(p2.settings.quality==='auto'&&p2.quality===1)limit=1440000;
let t=Math.min(Math.min(window.devicePixelRatio||1,2)*e.dpr,p2.quality===0?1:Infinity,Math.sqrt(limit/Math.max(1,mY*hY)));
if(hbTicket?.retry&&p2.quality===0)t=Math.min(t,.7);`);

// Do not clear a valid frame when Safari changes the position of its toolbar
// without changing the actual canvas size. Use the dimensions WebGL granted.
patch('canvas size','mY=window.innerWidth,hY=window.innerHeight;',
  `mY=aY.domElement.clientWidth||window.innerWidth;
  hY=aY.domElement.clientHeight||window.innerHeight;
  if(!mY||!hY)return;`);
patch('physical pixels','aY.setPixelRatio(t),aY.setSize(mY,hY,!1),lY.setSize(Math.round(mY*t),Math.round(hY*t),e.msaa),',
  `const canvas=aY.domElement,gl=aY.getContext();
  if(canvas.width!==Math.floor(mY*t)||canvas.height!==Math.floor(hY*t)||t!==aY.getPixelRatio())
    aY.setDrawingBufferSize(mY,hY,t);
  const width=gl.drawingBufferWidth,height=gl.drawingBufferHeight;
  if(!width||!height)return;
  const samples=hbSafe?0:e.msaa;
  if(lY.target.width!==width||lY.target.height!==height||lY.target.samples!==samples)
    lY.setSize(width,height,samples);
  `);
patch('exterior viewport','uY.setSize?.(Math.round(mY*t),Math.round(hY*t))}window.addEventListener(`resize`,gY)',
  `uY.setSize?.(width,height)}
let hbResize=0;
function hbScheduleSize(){
  if(!hbResize)hbResize=requestAnimationFrame(()=>{hbResize=0;gY()});
}
if(typeof ResizeObserver==='function')new ResizeObserver(hbScheduleSize).observe(aY.domElement);
window.addEventListener('pageshow',hbScheduleSize);
window.addEventListener('resize',hbScheduleSize)`);

// The full cabin shader has 64 extra uniform vectors for box occlusion.
// On small GPUs omit that code at compile time, not just by setting strength=0.
patch('portable cabin lighting','function wN(e,{direct:t=.55,grime:n=!1}={}){let r=e.onBeforeCompile;',
  'function wN(e,{direct:t=.55,grime:n=!1}={}){if(hbSafe)return e;let r=e.onBeforeCompile;');
patch('portable shadows','e.shadowMap.enabled=!0,e.shadowMap.type=1;let a=bM(e);',
  'e.shadowMap.enabled=!hbSafe,e.shadowMap.type=1;let a=bM(e);');

// Submit the cloud map in a smaller batch on mobile GPUs. It is generated
// once, before the frame-time based quality adjustment can help.
patch('mobile cloud map', 'let s=a>=1?4096:2048,c=new ur(s,s/2,',
  'let s=a>=1?4096:hbMobile?1024:2048,c=new ur(s,s/2,');
// On GPUs without float render targets, meter the sky using normalized bytes
// and keep the engine's analytic cabin exposure. The extra 3D cloud pass
// packs depth and opacity in a single float, so use the distant clouds only.
patch('atmosphere target','function Sw(e){let t={type:y,format:D,',
  'function Sw(e){let t={type:hbHDR,format:D,');
patch('sky view target','x=new ur(e>=1?128:64,64,{type:y,',
  'x=new ur(e>=1?128:64,64,{type:hbHDR,');
patch('main target','lY=function(e){let t={type:y,depthBuffer:!0,',
  'lY=function(e){let t={type:hbHDR,depthBuffer:!0,');
patch('reflection target','S=new ur(a,o,{samples:l,type:y})',
  'S=new ur(a,o,{samples:l,type:hbHDR})');
patch('cabin environment map','new ag(e,{minFilter:d,generateMipmaps:t,type:y,colorSpace:ft,depthBuffer:n})',
  'new ag(e,{minFilter:d,generateMipmaps:t,type:hbHDR,colorSpace:ft,depthBuffer:n})');
patch('release temporary cabin maps','return new s_(e).fromScene(t,.035,.05,30).texture',
  `const generator=new s_(e);
  try{return generator.fromScene(t,.035,.05,30).texture}
  finally{generator.dispose()}`);
patch('bloom targets','r.push(new ur(s,c,{type:y,depthBuffer:!1})),i.push(new ur(s,c,{type:y,depthBuffer:!1}))',
  'r.push(new ur(s,c,{type:hbHDR,depthBuffer:!1})),i.push(new ur(s,c,{type:hbHDR,depthBuffer:!1}))');
patch('sky meter target','let g={type:v,format:D,depthBuffer:!1,minFilter:l,magFilter:l}',
  'let g={type:hbMeter,format:D,depthBuffer:!1,minFilter:hbMeterFilter,magFilter:hbMeterFilter}');
patch('sky meter readback','function En(t,n,r,i){r(!0),',
  `const hbReadback=hbFloat?null:new Uint8Array(64*36*4);
function En(t,n,r,i){
  if(!hbFloat){
    e.readRenderTargetPixels(t,0,0,t.width,t.height,hbReadback);
    for(let j=0;j<n.length;j++)n[j]=hbReadback[j]/255;
    i(true);
    return;
  }
  r(!0),`);
patch('cabin probe','f=!u.has(`noprobe`)','f=hbFloat&&!u.has(`noprobe`)');
patch('window meter','function CY(e){nY||','function CY(e){!hbFloat||nY||');
patch('cloud depth','s.uVolK.value=1-_A(20,40,o)',
  's.uVolK.value=hbFloat&&!hbTicket?.retry?1-_A(20,40,o):0');
// The new terminal already covers the canvas. Avoid a second opaque fade
// over the first frame on phones, especially during shader compilation.
patch('mobile cabin transition','M.fade.classList.add(`on`),setTimeout(()=>{N.hide(),I(`seated`),setTimeout(()=>M.fade.classList.remove(`on`),350)},900)',
  `(hbMobile&&hbTicket
    ?(N.hide(),I('seated'))
    :(M.fade.classList.add('on'),setTimeout(()=>{N.hide(),I('seated'),setTimeout(()=>M.fade.classList.remove('on'),350)},900)))`);

// Measure real frame intervals, not the dt capped for simulation. Ignore the
// initial warm-up and background-tab gap. Only auto can change during a flight.
// Sustained low frame rate triggers a single downgrade, never an up/down loop.
patch('adaptive quality',
  'var eX=0,tX=0,nX=0,rX=4;function iX(e){if(p2.settings.quality!==`auto`||(eX+=e,tX++,(nX+=e)<2))return;let t=eX/tX;nX=tX=eX=0,rX>0?rX--:t>.025&&p2.quality>0&&(h2.emit(`quality`,p2.quality-1),rX=2)}',
  `let hbLast=0,hbFrames=0,hbElapsed=0;
function hbResetTiming(){hbLast=hbFrames=hbElapsed=0}
document.addEventListener('visibilitychange',hbResetTiming);
h2.on('quality',hbResetTiming);
function iX(){
  if(p2.settings.quality!=='auto'||!p2.quality||document.hidden||iY)return;
  const now=performance.now(),dt=now-hbLast;
  hbLast=now;
  if(++hbFrames<=5)return;
  hbElapsed+=Math.min(dt,250);
  if(hbElapsed<1600||hbFrames<13)return;
  if(hbElapsed/(hbFrames-5)>38)h2.emit('quality',0);
  hbFrames=5;hbElapsed=0;
}`);

// At low quality skip both halves of the bloom pyramid, including allocation.
// Keep the final exposure, tone mapping, dithering and fade for every quality.
patch('bloom textures', 'let s=e,c=a;for(let e=0;e<6;e++)',
  'let s=e,c=a;for(let e=0;e<(p2.quality===0?0:6);e++)');
patch('bloom down', 'for(let t=0;t<6;t++){let i=r[t];a.m.uniforms.tSrc.value=c',
  'for(let t=0;t<r.length;t++){let i=r[t];a.m.uniforms.tSrc.value=c');
patch('bloom up', 'let l=null;for(let t=5;t>=0;t--)s.m.uniforms.tSrc.value=r[t].texture',
  'let l=null;for(let t=r.length-1;t>=0;t--)s.m.uniforms.tSrc.value=r[t].texture');
patch('skip bloom sampling', 'vec3 b = texture2D(tBloom, vUv).rgb;',
  'vec3 b = bloomAmt > 0.0 ? texture2D(tBloom, vUv).rgb : vec3(0.0);');
patch('bloom strength', 'u.m.uniforms.bloomAmt.value=o?.03:.07',
  'u.m.uniforms.bloomAmt.value=l?(o?.03:.07):0');

// Retain animated volume clouds, including launch and reentry. At low quality
// reduce the ray count, per-ray iterations, and final upsampling kernel only.
// The normal and high presets retain their existing 4x4 reconstruction.
patch('cloud integration', 'iA=[64,96,128],aA=[2,4,4]', 'iA=[40,96,128],aA=[2,4,4]');
patch('cloud buffer', 's.uVolK.value>0){let t=i>=2?2.5:2,',
  's.uVolK.value>0){let t=i>=2?2.5:i===0?3:2,');
patch('cloud reconstruction',
  'for (int k = 0; k < 16; k++){\n          ivec2 o2 = ivec2(k & 3, k >> 2) - 1;',
  `bool compactCloud = uCSteps <= 40.0;
        for (int k = 0; k < 16; k++){
          if (compactCloud && k >= 4) break;
          ivec2 o2 = compactCloud ? ivec2(k & 1, k >> 1) : ivec2(k & 3, k >> 2) - 1;`);

// Decode the existing compressed assets in native code when possible. Avoid
// allocating one boxed number per byte of the crew mesh in older browsers.
patch('mesh and star decoding', 'i=Uint8Array.from(atob(r),e=>e.charCodeAt(0))',
  `i=Uint8Array.fromBase64?Uint8Array.fromBase64(r):(()=>{
    const raw=atob(r),bytes=new Uint8Array(raw.length);
    for(let k=0;k<bytes.length;k++)bytes[k]=raw.charCodeAt(k);
    return bytes;
  })()`);
// Safari versions that already have WebGL2 but lack native gzip streams
// must still be able to read the star catalogue and character meshes.
patch('gzip fallback', ',a=new Blob([i]).stream().pipeThrough(new DecompressionStream(`gzip`));',
  `;if(typeof DecompressionStream!=='function'){
    const {gunzipSync}=await import('./gunzip.js');
    return gunzipSync(i).buffer;
  }
  const a=new Blob([i]).stream().pipeThrough(new DecompressionStream('gzip'));`);

// Start the independent sky, lunar textures and star catalogue alongside Earth.
// The deployed package only contains the contours, not the former NASA jpg.
// The moon is optional, preserving the original failure handling.
patch('sky and stars',
  'let[n,r,i,a,o]=await Promise.all([oe(pw.earthDay,!0),oe(pw.earthLights,!1),oe(pw.earthTopo,!1),oe(pw.earthWater,!1),oe(pw.earthLand,!1)]),c;try{c=await oe(pw.milkyway,!0),t.exteriorInfo={milkyway:`nasa`}}catch{c=await oe(pw.milkywayFallback,!1),t.exteriorInfo={milkyway:`contours`}}',
  `let[n,r,i,a,o,c,moonImages,stars]=await Promise.all([
    oe(pw.earthDay,true),oe(pw.earthLights,false),oe(pw.earthTopo,false),
    oe(pw.earthWater,false),oe(pw.earthLand,false),oe(pw.milkywayFallback,false),
    Promise.all([oe(pw.moonAlbedo[0],true),oe(pw.moonHeight,false)]).catch(error=>({error})),
    cT(pw.stars,s)
  ]);
  t.exteriorInfo={milkyway:'contours'};`);
patch('lunar textures', 'let[e,t]=await Promise.all([oe(pw.moonAlbedo[0],!0),oe(pw.moonHeight,!1)]);',
  'if(moonImages.error)throw moonImages.error;let[e,t]=moonImages;');
patch('star catalogue', 'j=await cT(pw.stars,s),j.uniforms.tMeter', 'j=stars,j.uniforms.tMeter');

// This release ships procedural planet textures and a procedural ring shader.
// Use those directly, without probing four missing optional NASA files.
patch('mars texture',
  'e(`./assets/planets/mars.jpg`,!1).then(e=>{r.tMAlb.value=c(e),r.uNasa.value=1,s.source=`image`}).catch(()=>e(`./assets/planets/mars-color.jpg`,!1).then(e=>{r.tMAlb.value=c(e),s.source=`procedural`}))',
  'e(`./assets/planets/mars-color.jpg`,!1).then(e=>{r.tMAlb.value=c(e),s.source=`procedural`})');
patch('gas giant textures',
  'e(`./assets/planets/${t}.jpg`,!1).then(e=>{r[t].tGMap.value=c(e),s[t]=`image`}).catch(()=>e(`./assets/planets/${t}-color.jpg`,!1).then(e=>{r[t].tGMap.value=c(e),s[t]=`procedural`}))',
  'e(`./assets/planets/${t}-color.jpg`,!1).then(e=>{r[t].tGMap.value=c(e),s[t]=`procedural`})');
patch('procedural rings',
  't===`saturn`&&a.push(new lm().loadAsync(`./assets/planets/saturn-rings.png`).then(e=>{n.value=ck(e),s.rings=`image`}).catch(()=>{})),i[t]=Promise.all(a)',
  'i[t]=Promise.all(a)');

// Earth-only journeys never enter heliocentric rendering. For a specific
// ticket, avoid requesting assets for unvisited planets at startup. The
// heliocentric renderer keeps its own small maps for planets seen en route.
// Do not delay normal boarding on full-size destination imagery: rt() starts
// loading it at the first frame. Preserve deterministic deep-link captures.
patch('planet requests',
  'F.marsA.loadSmall(),F.giantA.loadSmall(`jupiter`),F.giantA.loadSmall(`saturn`);let u=tY.get(`plan`),d=u===`mars`?',
  `(!hbTicket||hbTicket.plan!=='leo')&&(F.marsA.loadSmall(),F.giantA.loadSmall('jupiter'),F.giantA.loadSmall('saturn'));
  let u=tY.get('plan'),d=hbTicket?[]:u==='mars'?`);

// Check the pixels while the WebGL drawing buffer still belongs to this
// frame. Checking after presentation can read zeros on a healthy browser.
patch('screen output',
  'lY.begin(),uY.render(aY,cY,lY.target),aY.setRenderTarget(lY.target),CY(e),aY.clearDepth(),nY||aY.render(dY.scene,dY.camera),lY.end({exposure:p2.view.exposure,flash:p2.settings.reduceFlash}),iX(e)',
  'hbDraw(e),iX(e)');
patch('mobile presentation','function cX(){aX.update();',`
let hbDirect=hbCompat;
let hbCheck=!!hbTicket;
let hbMirror=null;
const hbGL=aY.getContext();
function hbHasImage(){
  const gl=hbGL,w=gl.drawingBufferWidth,h=gl.drawingBufferHeight;
  if(!w||!h||gl.isContextLost())return false;
  // Sample a few interior patches. Skip transparent pixels, dithering and
  // very near black. Only run this at boarding, never during flight fades.
  const px=new Uint8Array(4*4*4);
  for(const [x,y] of [[.5,.5],[.25,.72],[.75,.72],[.25,.29],[.75,.29]]){
    gl.readPixels(Math.floor(w*x)-2,Math.floor(h*y)-2,4,4,gl.RGBA,gl.UNSIGNED_BYTE,px);
    for(let i=0;i<px.length;i+=4)
      if(px[i+3]&&Math.max(px[i],px[i+1],px[i+2])>7)return true;
  }
  return false;
}
function hbDraw(dtFrame){
  if(!hbDirect){
    lY.begin();
    if(hbCheck&&hbGL.checkFramebufferStatus(hbGL.FRAMEBUFFER)!==hbGL.FRAMEBUFFER_COMPLETE){
      hbDirect=true;
    }else{
      uY.render(aY,cY,lY.target);
      aY.setRenderTarget(lY.target);
      CY(dtFrame);
      aY.clearDepth();
      if(!nY)aY.render(dY.scene,dY.camera);
      lY.end({exposure:Number.isFinite(p2.view.exposure)?p2.view.exposure:1,flash:p2.settings.reduceFlash});
      if(hbCheck&&!hbHasImage())hbDirect=true;
    }
  }
  if(hbDirect){
    // Same ship, camera, passengers and journey. Bypass the HDR framebuffer
    // and full-screen post-processing entirely, including the bloom shader.
    aY.outputColorSpace=dt;
    aY.setRenderTarget(null);
    aY.setClearColor(0,1);
    aY.clear(true,true,true);
    uY.render(aY,cY,null);
    aY.setRenderTarget(null);
    aY.clearDepth();
    if(!nY)aY.render(dY.scene,dY.camera);
  }
  if(hbCompat){
    // A separately composited canvas works around WebKit presenting a black
    // WebGL layer even when readPixels sees a valid frame.
    const source=aY.domElement;
    if(!hbMirror){
      const surface=document.createElement('canvas');
      surface.id='flightSurface';
      surface.setAttribute('aria-hidden','true');
      hbMirror=surface.getContext('2d',{alpha:false});
      if(hbMirror)source.after(surface);
    }
    if(hbMirror){
      const surface=hbMirror.canvas;
      if(surface.width!==source.width)surface.width=source.width;
      if(surface.height!==source.height)surface.height=source.height;
      hbMirror.drawImage(source,0,0);
    }
  }
}
function cX(){aX.update();`);

// board() is the original handler after a ticket is accepted. It keeps the
// cabin fade, audio start, phase timing, journey controls and final record.
// Dynamic import reports synchronous initialization failures. The promise
// reports network, decoding and first-frame errors to the loading screen.
patch('ready promise',
  'async function(){gY(),await Promise.all([uY.ready,dY.ready,fY.ready,pY.ready].filter(Boolean)),document.body.classList.add(`ready`),aY.setAnimationLoop(cX)}();',
  `window.hoshibiReady=(async function(){
  gY();
  await Promise.all([uY.ready,dY.ready,fY.ready,pY.ready].filter(Boolean));
  if(hbTicket){
    hbTicket.drawing?.();
    await new Promise(resolve=>requestAnimationFrame(()=>setTimeout(resolve,0)));
  }
  if(hbTicket&&pY.mode==='plan')pY.board();
  document.body.classList.add('ready');
  cX();
  if(hbCheck&&hbDirect){
    for(let tries=0;!hbHasImage();tries++){
      if(tries===2)throw new Error('3D_FRAME_EMPTY');
      await new Promise(requestAnimationFrame);
      cX();
    }
  }
  hbCheck=false;
  aY.domElement.dataset.render=hbDirect?'direct':'standard';
  if(aY.getContext().isContextLost())throw new Error('WebGL context lost');
  aY.setAnimationLoop(cX);
})();`);

const result = source + '\n// hoshibi-generated sha256:' + digest(source) + ' generator:' + generator + '\n';
if (result === current) {
  console.log('3D bundle verified.');
} else if (process.argv.includes('--check')) {
  throw new Error('Regenerate the 3D bundle with node tools/hoshibi/patch-3d.mjs');
} else {
  // Check syntax before touching the deployed file.
  execFileSync(process.execPath, ['--input-type=module', '--check'], { input: result });
  writeFileSync(file, result);
  console.log('3D bundle regenerated.');
}
