// One loop is 120 seconds at normal pace. Times and distances are illustrative.
// Keyframes interpolate height within each view. A cue is [fraction, caption].
export const scenes = [
  {
    key:'launch', name:'澪島宇宙港', start:0,
    alt:[[0,0],[.25,0],[.46,12],[.72,99],[1,260]],
    cues:[[0,'ご搭乗ありがとうございます。まもなく、夕暮れの澪島を出発します。'],
      [.16,'3、2、1……'],[.25,'発射。整備塔を離れました。'],
      [.49,'上昇しています。海岸線が小さくなっていきます。'],
      [.72,'高度100キロ。ここから先が宇宙です。']],
  },
  {
    key:'night', name:'北アメリカの夜景', start:24,
    alt:[[0,260],[.65,400],[1,400]],
    cues:[[0,'エンジン停止。軌道に入りました。'],
      [.21,'秒速7.7キロ。街の明かりが、海岸線に沿って続いています。'],
      [.51,'北アメリカの西海岸から、メキシコ上空へ向かいます。'],
      [.79,'進行方向の空が、少しずつ明るくなってきました。']],
  },
  {
    key:'sunrise', name:'南アメリカの日の出', start:50,
    alt:[[0,400],[.8,400],[1,120]],
    cues:[[0,'南アメリカの上空です。地平線から日が昇ります。'],
      [.28,'青い光の帯が見えますか。あの薄い層が地球の大気です。'],
      [.63,'まもなく、帰りの噴射を始めます。'],
      [.83,'軌道を離れました。大気圏に向けて高度を下げています。']],
  },
  {
    key:'entry', name:'大気圏再突入', start:76,
    alt:[[0,120],[.4,76],[.8,39],[1,8]],
    cues:[[0,'大気圏に入ります。船体を包む空気が高温になり、光り始めます。'],
      [.33,'地上との通信が、一時的に途絶えています。'],
      [.61,'通信が回復しました。日本の灯りが見えてきました。'],
      [.83,'まもなく澪島です。滑走路へ向かいます。']],
  },
  {
    key:'landing', name:'澪島への帰還', start:99,
    alt:[[0,8],[.38,1.2],[.74,0],[1,0]],
    cues:[[0,'澪島宇宙港。海沿いの滑走路に着陸します。'],
      [.4,'着陸装置を降ろしました。'],[.74,'着陸。おかえりなさい。'],
      [.9,'汐見宇宙航路をご利用いただき、ありがとうございました。']],
  },
];
export const duration = 120;

export function locate(time) {
  let index = 0;
  while (scenes[index+1]?.start <= time) index++;
  const scene = scenes[index];
  const span = (scenes[index+1]?.start ?? duration) - scene.start;
  const t = Math.min(1, Math.max(0, (time - scene.start) / span));
  const next = scene.alt.findIndex(([at]) => t < at);
  let height = scene.alt[scene.alt.length-1][1];
  if (next > 0) {
    const [left, a] = scene.alt[next-1];
    const [right, b] = scene.alt[next];
    height = a + (b - a) * (t - left) / (right - left);
  }
  let caption = '';
  for (const [at, message] of scene.cues) if (t >= at) caption = message;
  return {index, scene, t, span, height, caption};
}
