// Filtered air noise for the cabin, engine and descent. No audio downloads.
export function ambience(ctx) {
  if (!ctx) return () => {};
  const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() - .5) * 2;
  const wind = ctx.createBufferSource();
  wind.buffer = buffer;
  wind.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 160;
  const gain = ctx.createGain();
  gain.gain.value = 0;
  wind.connect(filter).connect(gain).connect(ctx.destination);
  wind.start();

  return ({scene, t}, silent) => {
    const ignition = scene.key === 'launch' && t > .24;
    const arrival = scene.key === 'landing' && t > .73;
    const volume = ignition ? .66 : scene.key === 'entry' ? .36 : arrival ? .2 : .07;
    filter.frequency.setTargetAtTime(ignition ? 290 : scene.key === 'entry' ? 640 : 170, ctx.currentTime, .45);
    gain.gain.setTargetAtTime(silent ? 0 : volume, ctx.currentTime, silent ? .025 : .35);
  };
}
