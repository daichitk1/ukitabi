// Cloudflare の静的配信は Range に 200（丸ごと）で答えるため、iPhone の Safari で動画が再生できない。
// 動画の要求だけここを通し、頼まれた範囲を 206 で返す。
export default {
  async fetch(request, env) {
    // hoshibi.cat-and-mountain.com は、public/hoshibi/ の中身をトップとして返す
    const url = new URL(request.url);
    if (url.hostname === 'hoshibi.cat-and-mountain.com') {
      url.pathname = '/hoshibi' + url.pathname;
      request = new Request(url, request);
    }
    const range = /^bytes=(\d*)-(\d*)$/.exec((request.headers.get('range') || '').trim());
    const asked = new Headers(request.headers);
    asked.delete('range');
    const file = await env.ASSETS.fetch(new Request(request.url, { method: request.method, headers: asked }));
    if (file.status !== 200) return file;

    const headers = new Headers(file.headers);
    headers.set('accept-ranges', 'bytes');
    if (request.method !== 'GET' || !range || (!range[1] && !range[2])) return new Response(file.body, { headers });

    const data = await file.arrayBuffer();
    const size = data.byteLength;
    // "bytes=-500" は末尾の500バイト
    const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
    const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    if (start > end) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${size}` } });

    headers.set('content-range', `bytes ${start}-${end}/${size}`);
    headers.set('content-length', String(end - start + 1));
    return new Response(data.slice(start, end + 1), { status: 206, headers });
  },
};
