import {icon} from '../boarding/icons.js';
import {scenes, duration, locate} from './journey.js';
import {ambience} from './ambience.js';

const clamp = (n, a, b) => Math.min(b, Math.max(a,n));
const stamp = seconds => Math.floor(seconds/60) + ':' + String(Math.floor(seconds%60)).padStart(2,'0');
const imageUrl = key => new URL('./' + key + '.webp', import.meta.url).href;

export async function start({seat, pace, settings, audio, returnUrl, save}) {
  const cabin = document.createElement('section');
  cabin.id = 'lite';
  cabin.setAttribute('aria-label','地球一周のフライト');
  const stars = seat === 'stars';
  const seatNo = stars ? '2D' : '2A';
  const control = (id, name, glyph, show=false) =>
    '<button type="button" id="'+id+'" title="'+name+'" aria-label="'+name+'">'+icon(glyph)+
      (show ? '<span>'+name+'</span>' : '')+'</button>';
  cabin.innerHTML = `
    <header class="rail">
      <a class="exit" id="return" aria-label="計画に戻る">${icon('home')}<span>計画に戻る</span></a>
      <div class="serial"><b>SM 001</b><span>地球一周</span> ${seatNo} <small>Lite</small></div>
      <nav>${control('information','飛行情報','eye')}${control('sound','音声','volume')}</nav>
    </header>
    <div class="rim">
      <div class="aperture" tabindex="0" aria-label="窓の景色。ドラッグか矢印キーで見回せます">
        <div class="panorama"></div>
        <div class="tint"></div>
        <div class="instruments">
          <div class="position"><small></small><h2></h2></div>
          <div class="height"><small>高度</small><span></span> km</div>
        </div>
        <div class="captions"><p aria-live="polite"></p></div>
        <div class="hint">ドラッグで見回す</div>
        <div class="buffering" hidden>景色を読み込んでいます…</div>
      </div>
    </div>
    <div class="deck">
      <div class="transport">${control('previous','前の見どころ','prev')}${control('playback','一時停止','pause')}${control('next','次の見どころ','next')}</div>
      <div class="track"><time></time><input type="range" id="progress" aria-label="フライトの再生位置" min="0" max="${duration}" value="0" step="0.1"><span>${stamp(duration / pace.k)}</span></div>
      ${control('closer','窓に寄る','lean',true)}
    </div>
    <dialog class="record" aria-labelledby="logTitle">
      <img src="./boarding/mark.svg" width="44" height="44" alt="">
      <p>SM 001　／　${seatNo}　／　Lite</p>
      <h2 id="logTitle">地球一周の飛行記録</h2>
      <p>澪島宇宙港に到着しました。</p>
      <dl><dt>最高高度</dt><dd>約400 km</dd><dt>軌道上の速さ</dt><dd>約7.7 km/s</dd>
        <dt>フライトの長さ</dt><dd>${stamp(duration / pace.k)}</dd></dl>
      <button class="gold" id="again">もう一度乗る ${icon('arrow')}</button><a class="exit">計画に戻る</a>
    </dialog>`;
  cabin.inert = true;
  document.body.append(cabin);
  const get = selector => cabin.querySelector(selector);
  cabin.querySelectorAll('.exit').forEach(link => link.href = returnUrl);
  const view = get('.aperture'), range = get('#progress'), record = get('.record');
  const panorama = get('.panorama');
  const sound = ambience(audio);
  let time = 0, state = locate(0), last = 0, interval = -1;
  let paused = false, waiting = false, lean = false;
  let pitch = 0, yaw = 0, drag = null, shown = -1;
  let width = 0, height = 0, overX = 0, overY = 0, request = 0, pending = -1;
  function measure() {
    width = view.clientWidth;
    height = view.clientHeight;
    // Preserve the part of a landscape image outside a portrait-sized window.
    overX = Math.max(0, (height * 16/9 - width) / 2);
    overY = Math.max(0, (width * 9/16 - height) / 2);
    panorama.style.inset = (-overY)+'px '+(-overX)+'px';
    look();
  }
  const frames = new Map();

  function prepare(index) {
    if (!frames.has(index)) {
      const img = new Image();
      img.alt = '';
      img.draggable = false;
      img.decoding = 'async';
      img.src = imageUrl(scenes[index].key);
      frames.set(index,img);
    }
    return frames.get(index);
  }
  // Defer the scene after next. Keep no previous images alive in the DOM.
  async function enter(index) {
    if (index === pending) return;
    pending = index;
    const img = prepare(index);
    waiting = true;
    updateSound();
    get('.buffering').textContent = '景色を読み込んでいます…';
    get('.buffering').hidden = false;
    try {
      await img.decode();
      if (index !== pending || index !== state.index) return;
      pending = -1;
      panorama.replaceChildren(img);
      shown = index;
      cabin.dataset.scene = scenes[index].key;
      pitch = yaw = 0;
      for (const key of frames.keys()) if (key !== index && key !== index+1) frames.delete(key);
      if (index+1 < scenes.length) prepare(index+1);
      get('.position small').textContent = '0'+(index+1)+'　/　05';
      get('.position h2').textContent = scenes[index].name;
      get('.buffering').hidden = true;
      waiting = false;
      last = performance.now();
      interval = -1;
      update();
      updateSound();
      schedule();
    } catch (err) {
      if (index !== pending || index !== state.index) return;
      pending = -1;
      frames.delete(index);
      if (shown === -1) throw err;
      waiting = false;
      paused = true;
      get('.buffering').textContent = '読み込めませんでした。再生で再試行できます。';
      playback();
    }
  }

  function updateSound() {
    sound(state, settings.muted || paused || document.hidden || waiting || record.open);
  }
  function syncSettings() {
    const mute = settings.muted;
    get('#sound').innerHTML = icon(mute ? 'mute' : 'volume');
    get('#sound').setAttribute('aria-pressed', String(!mute));
    get('#sound').title = mute ? '音声をオンにする' : '音声をオフにする';
    get('#information').setAttribute('aria-pressed', String(settings.hud));
    cabin.classList.toggle('quiet',!settings.hud);
    cabin.classList.toggle('dim',settings.reduceFlash);
    updateSound();
  }
  function playback() {
    get('#playback').innerHTML = icon(paused ? 'play' : 'pause');
    const label = paused ? '再生' : '一時停止';
    get('#playback').title = label;
    get('#playback').setAttribute('aria-label', label);
    last = performance.now();
    updateSound();
    schedule();
  }
  function look() {
    const {t,index} = state;
    const staticView = settings.reduceMotion;
    const travel = staticView ? .5 : t;
    const lift = clamp((travel-.24)*1.33,0,1);
    const drift = [0, 1, -.48, .6, 0][index] * (travel-.5);
    const vertical = [lift*.8-.15, .04, -.05, -.15, .15][index];
    const z = (lean ? 1.54 : 1.22) + [lift*.35, .06, travel*.13, .1, travel*.46][index];
    const skyBias = stars && index !== 4 ? .71 : 0;
    const x = clamp(yaw + drift * Math.min(1, width/height), -1, 1);
    const y = clamp(pitch+vertical+skyBias,-1,1);
    const shake = !staticView && index===0 && t>.24 && t<.68 ? 1.4*Math.sin(time*25) : 0;
    const dx = (overX + width*(z-1)/2)*x;
    const dy = Math.max(0,overY + height*(z-1)/2 - 2)*y;
    panorama.style.transform = 'translate3d('+dx+'px,'+(dy+shake)+'px,0) scale('+z+')';
  }
  function update() {
    look();
    // Fade through the darkened glass at scene boundaries.
    const edge = Math.min(state.index ? state.t : 1, 1-state.t);
    const fade = paused ? 0 : 1-clamp(edge*state.span/.85,0,1);
    get('.tint').style.opacity = String(fade);
    const second = Math.floor(time*5);
    if (second === interval) return;
    interval = second;
    updateProgress();
    get('.height span').textContent = String(Math.round(state.height));
    const subtitle = get('.captions p');
    if (subtitle.textContent !== state.caption) subtitle.textContent = state.caption;
    get('.hint').hidden = time > 5 || !!drag || paused;
    updateSound();
  }
  function updateProgress() {
    range.value = time;
    range.style.setProperty('--elapsed',time / duration * 100+'%');
    range.setAttribute('aria-valuetext',stamp(time/pace.k)+'　'+state.scene.name);
    get('time').textContent = stamp(time/pace.k);
  }
  function seek(at) {
    time = clamp(at,0,duration);
    state = locate(time);
    if (shown !== state.index) {
      updateProgress();
      enter(state.index);
    } else {
      pending = -1;
      waiting = false;
      get('.buffering').hidden = true;
      interval = -1;
      update();
      schedule();
    }
    if (time >= duration && !record.open) {
      record.showModal();
      updateSound();
    }
  }
  function schedule() {
    if (!request && !document.hidden && !paused && !waiting && !record.open) {
      request = requestAnimationFrame(frame);
    }
  }
  function frame(now) {
    request = 0;
    if (!document.hidden && !paused && !waiting && !record.open && now-last >= 32) {
      time = Math.min(duration,time+Math.min(.2,(now-last)/1000)*pace.k);
      last = now;
      state = locate(time);
      if (state.index !== shown || time === duration) seek(time);
      else update();
    }
    schedule();
  }

  measure();
  syncSettings();
  try {
    await enter(0);
  } catch (error) {
    cabin.remove();
    audio?.close().catch(() => {});
    throw error;
  }
  cabin.inert = false;
  view.focus({preventScroll:true});
  get('#playback').onclick = () => {
    paused = !paused;
    interval = -1;
    update();
    if (!paused && state.index !== shown) enter(state.index);
    playback();
  };
  get('#previous').onclick = () => seek(scenes[Math.max(0,state.index-1)].start+1);
  get('#next').onclick = () => seek((scenes[state.index+1]?.start ?? duration)+1);
  get('#closer').onclick = () => {
    lean = !lean;
    cabin.classList.toggle('near',lean);
    get('#closer').setAttribute('aria-pressed',String(lean));
    get('#closer span').textContent = lean ? '席に戻る' : '窓に寄る';
    get('#closer').title = get('#closer span').textContent;
    get('#closer').setAttribute('aria-label',get('#closer').title);
    requestAnimationFrame(look);
  };
  range.oninput = () => seek(+range.value);
  get('#information').onclick = () => { settings.hud = !settings.hud; syncSettings(); save(); };
  get('#sound').onclick = () => {
    settings.muted = !settings.muted;
    audio?.resume().catch(()=>{});
    syncSettings();
    save();
  };
  record.oncancel = e => { e.preventDefault(); location.href = returnUrl; };
  get('#again').onclick = () => {
    record.close();
    pitch = yaw = 0;
    if (lean) get('#closer').click();
    paused = false;
    playback();
    seek(0);
  };
  view.onpointerdown = e => {
    if (!e.isPrimary) return;
    view.setPointerCapture(e.pointerId);
    drag = {x:e.clientX,y:e.clientY, yaw,pitch};
    get('.hint').hidden = true;
  };
  view.onpointermove = e => {
    if (!drag || !e.isPrimary) return;
    yaw = clamp(drag.yaw + 3*(e.clientX-drag.x)/view.clientWidth,-1.5,1.5);
    pitch = clamp(drag.pitch + 3*(e.clientY-drag.y)/view.clientHeight,-2,1.5);
    look();
  };
  view.onlostpointercapture = () => { drag = null; };
  new ResizeObserver(measure).observe(view);
  window.addEventListener('keydown',e => {
    if (record.open || e.ctrlKey || e.altKey || e.metaKey) return;
    const key = e.key.toLowerCase();
    const shortcuts = {n:'next',m:'sound',h:'information',f:'closer',' ':'playback'};
    if (e.target === range && key.startsWith('arrow')) return;
    if (key === ' ' && e.target.closest('button')) return;
    if (Object.hasOwn(shortcuts,key)) get('#'+shortcuts[key]).click();
    else if (key === 'arrowleft') yaw = clamp(yaw+.2,-1.5,1.5);
    else if (key === 'arrowright') yaw = clamp(yaw-.2,-1.5,1.5);
    else if (key === 'arrowup') pitch = clamp(pitch+.2,-2,1.5);
    else if (key === 'arrowdown') pitch = clamp(pitch-.2,-2,1.5);
    else return;
    e.preventDefault();
    look();
  });
  document.addEventListener('visibilitychange',() => { last = performance.now(); updateSound(); schedule(); });
}
