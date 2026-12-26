import { plans, seats, paces } from './routes.js';
import { icon } from './icons.js';

const $ = selector => document.querySelector(selector);
const form = $('#booking');
const panel = $('#panel');
const content = $('#content');
const params = new URLSearchParams(location.search);
const retry3d = params.get('retry')==='1' && params.get('mode')==='3d';
const engineUrl = new URL('../assets/index-Dpu3RqPz.js?v=boarding-3', import.meta.url).href;
const launchUrl = './lite/launch.webp';
let boarding = false;

function load(key) {
  try { return JSON.parse(localStorage.getItem('hoshibi.' + key)); } catch { return null; }
}
function save(key, data) {
  try { localStorage.setItem('hoshibi.' + key, JSON.stringify(data)); } catch { /* Private browsing */ }
}
function quality(value) {
  if (value === 'auto') return value;
  if ([0, 1, 2, '0', '1', '2'].includes(value)) return Number(value);
}
const saved = load('settings') || {};
const settings = {
  muted: !!saved.muted, hud: saved.hud !== false,
  reduceMotion: saved.reduceMotion ?? matchMedia('(prefers-reduced-motion: reduce)').matches,
  reduceFlash: !!saved.reduceFlash,
  quality: quality(params.get('q')) ?? quality(saved.quality) ?? 'auto',
};
const mode = params.get('mode') || (params.has('q') ? '3d' : load('mode'));
let preferredMode = mode === 'lite' ? 'lite' : '3d';

function choice(list, key) {
  return list.find(item => item.id === key) || list[0];
}
function selection() {
  const { plan, seat, pace, mode } = Object.fromEntries(new FormData(form));
  return {plan:choice(plans,plan), seat:choice(seats,seat), pace:choice(paces,pace), mode};
}
function renderAudio() {
  $('#audio').innerHTML = icon(settings.muted ? 'mute' : 'volume') +
    '<span>音声' + (settings.muted ? 'オフ' : 'オン') + '</span>';
  $('#audio').setAttribute('aria-pressed', String(!settings.muted));
  $('#audio').title = settings.muted ? '音声をオンにする' : '音声をオフにする';
}

function refresh() {
  const isOrbit = form.elements.plan.value === 'leo';
  $('#booking [value="lite"]').disabled = !isOrbit;
  form.elements.mode.value = isOrbit ? preferredMode : '3d';
  const { plan, seat, pace, mode } = selection();
  const lite = mode === 'lite';
  const minutes = lite ? Math.round(120 / pace.k / 60) : plan.experienceMin;
  $('#modeTip').textContent = !isOrbit ? 'この航路は通常版のみで運航します' :
    lite ? '通信量を抑えて、地球一周の見どころを体験' : '客室を自由に見回せる立体映像';
  $('#seatTip').textContent = lite ? (seat.id === 'stars' ? '左の窓から、星空を広く見渡せる席' : '右の窓から、地上の景色を楽しめる席') :
    (seat.notes?.[plan.id] || seat.note);
  $('#paceTip').textContent = lite ? '5つの見どころを約' + minutes + '分で巡ります' : pace.note;
  $('#flightName').innerHTML = '<small>'+plan.flight+'</small>'+plan.name;
  const length = lite || pace.id === 'auto' ? '約'+minutes+'分' : pace.name;
  $('#flightInfo').textContent = '澪島宇宙港 発着　·　'+seat.seatNo+' 席　·　'+
    (lite ? '軽量版　' : '通常版　')+length;
  $('.destination[data-id="leo"] .duration').innerHTML = icon('clock')+'約'+(lite ? minutes : plans[0].experienceMin)+'分';
}

function showDialog(type, title, html) {
  panel.dataset.type = type;
  $('#panelTitle').textContent = title;
  content.innerHTML = html;
  panel.showModal();
  panel.scrollTop = 0;
}

function showOptions() {
  const qualityOptions = [['auto','自動'],[0,'低'],[1,'中'],[2,'高']]
    .map(([v, name]) => '<option value="'+v+'" '+(v===settings.quality?'selected':'')+'>'+name+'</option>').join('');
  const options = [['reduceMotion','揺れを抑える'],['reduceFlash','まぶしさを抑える'],['hud','飛行情報を表示する']]
    .map(([key, label]) => '<label>'+label+'<input type="checkbox" name="'+key+'" '+(settings[key]?'checked':'')+'></label>').join('');
  showDialog('settings','設定','<label>通常版の画質<select name="quality">'+qualityOptions+'</select></label>'+options+
    '<p class="subtitle">スマホの「自動」は小さな画像で3Dを開始します。搭乗後も画質は変更できますが、読み込んだ素材は次の搭乗まで変わりません。</p>');
}

async function showCredits() {
  showDialog('credits','出典と注記','<p>汐見宇宙航路、澪島宇宙港、シャトル「ともしび」、乗務員はすべて架空です。飛行時間や高度は目安です。</p>'+
    '<h3>軽量版と旅行の計画</h3><p>軽量版は地球一周の5場面を再構成したイメージ映像です。天体や地上の位置は実際の眺めと異なります。表紙の地球は生成画像、惑星と窓の風景は下記の素材などを使って描画しています。</p><h3>素材と技術</h3><div id="sources">読み込み中…</div>');
  const target = $('#sources');
  try {
    const data = await (await fetch('./boarding/credits.json')).json();
    target.replaceChildren(...data.map(([name, ...notes]) => {
      const block = document.createElement('details');
      for (const text of [name, ...notes.filter(Boolean)]) {
        const el = document.createElement(block.childElementCount ? 'p' : 'summary');
        el.textContent = text;
        block.append(el);
      }
      return block;
    }));
  } catch { target.textContent = '出典を取得できません。接続を確認してもう一度お試しください。'; }
}

function showRoute() {
  const {plan} = selection();
  showDialog('route', plan.name + 'の航路', '<p>'+plan.lead+'</p><h3>見どころ</h3><ul>'+
    plan.highlights.map(h => '<li>'+h+'</li>').join('')+'</ul><h3>実際の所要時間　'+
    plan.actual+'</h3><p>'+plan.actualNote+'</p>');
}
function showHelp() {
  showDialog('help','遊び方',
    '<p>行き先と座席を決め、搭乗券を受け取ります。すべての便は夕暮れの澪島宇宙港を出発し、自動で飛行します。</p>'+
    '<h3>通常版　3D</h3><p>乗務員の案内に沿ってベルトを締めてください。スワイプやドラッグで見回し、軌道上では窓に寄れます。</p>'+
    '<h3>軽量版　Lite</h3><p>地球一周の5場面を楽しめます。窓をドラッグして景色を動かしたり、窓に寄ったりできます。一時停止や場面の移動もできます。</p>'+
    '<h3>キーボード操作</h3><p>N　次の見どころ　／　F　窓に寄る<br>M　音声切替　／　H　飛行情報の切替<br>軽量版ではスペースキーで一時停止、矢印キーで景色を動かせます。</p>');
}

// Preload only the resource the chosen renderer needs first. A preload does
// not evaluate the 3D module, allocate a WebGL context or start a flight.
function warm(mode) {
  if (document.getElementById('warm-' + mode)) return;
  const link = document.createElement('link');
  link.id = 'warm-' + mode;
  if (mode === 'lite') {
    link.rel = 'preload'; link.as = 'image'; link.href = launchUrl;
  } else {
    link.rel = 'modulepreload'; link.href = engineUrl;
  }
  document.head.append(link);
}

function ticket(event) {
  event.preventDefault();
  const {plan, seat, pace, mode} = selection();
  warm(mode);
  const fields = [
    ['便名 FLIGHT',plan.flight],['日付 DATE',plan.date],['出発 JST',plan.depart],
    ['座席 SEAT',seat.seatNo + (seat.id==='earth'?' 右窓':' 左窓')],['旅のペース',pace.name],['機体', 'ともしび'],
  ];
  showDialog('ticket','搭乗券',
    '<article class="boarding-pass"><div class="pass-main">'+
    '<div class="pass-title">汐見宇宙航路<small>BOARDING PASS</small></div>'+
    '<div class="pass-route"><b>澪島宇宙港</b><span>'+icon('flight')+'</span><b>'+plan.name+'</b></div>'+
    '<div class="pass-fields">'+fields.map(([k,v])=>'<div><small>'+k+'</small>'+v+'</div>').join('')+'</div></div>'+
    '<div class="stub"><div><small>搭乗口 GATE</small>02</div><div><small>座席 SEAT</small>'+seat.seatNo+'</div><div class="barcode"></div></div></article>'+
    '<p class="ticket-note">'+(mode==='lite'?'軽量版 Lite':'通常版 3D')+'　／　澪島宇宙港へ戻る架空のフライトです。</p>'+
    '<div class="ticket-cta"><button data-close>計画に戻る</button><button class="gold" id="board">搭乗する'+icon('arrow')+'</button></div>');
  $('#board').onclick = () => {
    panel.close();
    const opt = {plan:plan.id,seat:seat.id,pace:pace.id,quality:settings.quality};
    begin(mode, opt);
  };
}

function style(href) {
  return new Promise((resolve, reject) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet'; link.href = href;
    link.onload = resolve; link.onerror = reject;
    document.head.append(link);
  });
}

function enableAudio() {
  // Unlock on the click itself for mobile Safari, before loading the renderer.
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    ctx.resume().catch(() => {});
    return ctx;
  } catch { return null; }
}

// Keep navigation available even if asset loading stalls or WebGL is lost
// after boarding. A retry gets a fresh canvas and the same seat and itinerary.
function watch3D(opt) {
  const status = $('#status'), retry = $('#retry3d'), message = $('#status p');
  const trip = opt || {
    plan:choice(plans,params.get('plan')).id,
    seat:choice(seats,params.get('seat')).id,
    pace:choice(paces,params.get('pace')).id,
  };
  retry.href = '?' + new URLSearchParams({
    mode:'3d', q:0, retry:1, plan:trip.plan, seat:trip.seat, pace:trip.pace,
  });
  if (retry3d) retry.textContent = '同じ便で3Dを再試行';
  let failed = false;
  const timer = setTimeout(() => {
    message.textContent = '3Dの準備に時間がかかっています。そのまま待つか、同じ便でもう一度お試しください。';
    retry.hidden = false;
  }, 20000);
  function fail(error) {
    if (failed) return;
    failed = true;
    clearTimeout(timer);
    const unsupported = error?.name==='NotSupportedError';
    console.error('星灯 3D',error);
    status.hidden = false;
    $('#status h2').textContent = unsupported ? 'この環境では3Dを表示できません' : '3Dの表示が中断されました';
    message.textContent = error?.message==='3D_FRAME_EMPTY' ?
      '客室の映像を確認できませんでした。3Dの表示方法を変えて再試行できます。' : unsupported ?
      'WebGL 2に対応したSafariやChromeで開いてください。' :
      'ほかのタブを閉じて、同じ便で再試行できます。通信状況もご確認ください。';
    $('#status .loader').hidden = true;
    retry.hidden = unsupported;
    window.__hoshibi?.renderer.setAnimationLoop(null);
    window.hoshibiAudioContext?.suspend().catch(() => {});
  }
  $('#view').addEventListener('webglcontextlost', () => fail(new Error('WebGL context lost')), {once:true});
  return {
    fail,
    drawing() {
      if (!failed && retry.hidden) message.textContent = '客室と窓の外の景色を描いています。';
    },
    ready() {
      clearTimeout(timer);
      const panel = $('#ui .panel.set');
      if (!failed && panel) {
        const link = document.createElement('a');
        link.className = 'restore-display';
        link.href = retry.href;
        link.textContent = '映像が出ないときは3Dで再搭乗';
        panel.append(link);
      }
      return !failed;
    },
  };
}

async function begin(mode, opt) {
  if (boarding) return;
  boarding = true;
  const lite = mode === 'lite';
  const status = $('#status');
  status.hidden = false;
  $('#port').hidden = true;
  $('#fallback').hidden = lite;
  $('#back').href = opt ? '?'+new URLSearchParams({
    plan:opt.plan, seat:opt.seat, pace:opt.pace, mode:preferredMode,
  }) : './';
  $('#status p').textContent = lite ? '澪島宇宙港の夕景を読み込んでいます' : '客室と窓の外の景色を準備中です。しばらくお待ちください。';
  const monitor = lite ? null : watch3D(opt);
  try {
    if (opt) {
      if (!retry3d) save('settings',settings);
      window.hoshibiAudioContext = enableAudio();
      try {
        history.pushState(null, '', '#flight');
        window.addEventListener('popstate', () => location.replace($('#back').href), {once:true});
      } catch { /* Some embedded browsers deny history changes. */ }
    }
    if (lite) {
      const [flight] = await Promise.all([import('../lite/flight.js'),style('./lite/cabin.css')]);
      await flight.start({ ...opt, pace:choice(paces,opt.pace), settings,
        audio:window.hoshibiAudioContext, returnUrl:$('#back').href, save:() => save('settings',settings) });
    } else {
      if (opt) window.hoshibiBoarding = {...opt, retry:retry3d, drawing:monitor.drawing};
      if (!window.WebGL2RenderingContext) throw new DOMException('WebGL2 unavailable','NotSupportedError');
      await style('./assets/index-Gc3W8tJS.css');
      $('#view').hidden = $('#ui').hidden = false;
      await import(engineUrl);
      await window.hoshibiReady;
      if (!monitor.ready()) return;
    }
    status.hidden = true;
    $('#port').remove();
  } catch (error) {
    if (monitor) return monitor.fail(error);
    console.error('星灯',error);
    $('#status h2').textContent = '搭乗の準備ができませんでした';
    $('#status p').textContent = '通信状況を確認してから、もう一度お試しください。';
    $('#status .loader').hidden = true;
  }
}

function terminal() {
  document.querySelectorAll('[data-icon]').forEach(i => i.outerHTML = icon(i.dataset.icon));
  $('#destinations').innerHTML = plans.map((plan,i) =>
    '<label><input type="radio" name="plan" value="'+plan.id+'">'+
    '<span class="destination" data-id="'+plan.id+'"><img src="./boarding/'+['earth','moon','mars','saturn'][i]+'.webp" alt="">'+
    '<span class="tick">'+icon('check')+'</span><span class="en">'+plan.en+'</span><strong>'+plan.name+
    '</strong><span class="duration">'+icon('clock')+'約'+plan.experienceMin+'分</span></span></label>').join('');
  form.elements.plan.value = choice(plans,params.get('plan') === 'outer' ? 'saturn' : params.get('plan')).id;
  form.elements.seat.value = choice(seats,params.get('seat')).id;
  form.elements.pace.value = choice(paces,params.get('pace')).id;
  form.onchange = e => {
    if (e.target.name === 'mode') {
      preferredMode = e.target.value;
      save('mode',preferredMode);
    }
    refresh();
  };
  form.onsubmit = ticket;
  $('#audio').onclick = () => { settings.muted = !settings.muted; save('settings', settings); renderAudio(); };
  const actions = { settings:showOptions, help:showHelp, credits:showCredits, route:showRoute };
  document.querySelectorAll('[data-panel]').forEach(b => b.onclick = actions[b.dataset.panel]);
  panel.onclick = event => { if (event.target === panel || event.target.closest('[data-close]')) panel.close(); };
  panel.onchange = ({target}) => {
    if (target.name === 'quality') settings.quality = quality(target.value);
    else settings[target.name] = target.checked;
    save('settings',settings);
  };
  renderAudio();
  refresh();
  if (retry3d) {
    // A second retry must navigate to a new document, not just clear #flight.
    params.delete('retry');
    try { history.replaceState(null, '', '?'+params); } catch {}
    $('#booking .gold').click();
  }
}

// Preserve direct-to-scene and capture URLs used by the existing 3D version.
if (['phase','mt','shot','debug','nocabin','acam'].some(key=>params.has(key))) begin('3d');
else terminal();
