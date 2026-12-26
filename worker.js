// ASSETS が Range を無視して 200 を返す場合も、Safari が必要とする 206 を返す。
// 長さのない応答は初回だけ計測する。動画本体は保持しない。
const lengths = new Map();
const maxEntries = 32;
const maxBuffer = 25 * 1024 * 1024;

// 末尾へのシークやサイズ計測では小さなチャンクごとの JS 呼び出しを減らす。
const block = 512 * 1024;
function assetReader(body, skip) {
  if (skip >= block && typeof ReadableStreamBYOBReader !== 'undefined'
      && typeof ReadableStreamBYOBReader.prototype.readAtLeast === 'function') {
    try { return body.getReader({ mode: 'byob' }); }
    catch { /* 計測後の通常ストリームは BYOB 非対応 */ }
  }
  return body.getReader();
}

function read(reader, count) {
  return reader.readAtLeast ? reader.readAtLeast(count, new Uint8Array(count)) : reader.read();
}

async function measure(body, key, range) {
  const reader = assetReader(body, Infinity);
  // 終点が既知なら、それを超えた部分は長さだけ数える。
  const last = range[1] && range[2] ? Number(range[2]) : Infinity;
  const parts = [];
  let size = 0;
  for (;;) {
    const { done, value } = await read(reader, block);
    if (done) break;
    size += value.byteLength;
    if (size > maxBuffer) {
      await reader.cancel();
      return null;
    }
    if (size - value.byteLength <= last) parts.push(value);
  }
  if (key) {
    if (lengths.size >= maxEntries) lengths.delete(lengths.keys().next().value);
    lengths.set(key, size);
  }
  let index = 0;
  return { size, body: new ReadableStream({
    pull(controller) {
      if (index < parts.length) controller.enqueue(parts[index++]);
      else controller.close();
    }
  }) };
}

// 先頭から start までは捨て、end を含むチャンクで上流を止める。
function selectBytes(body, start, end) {
  const reader = assetReader(body, start);
  let offset = 0;
  const selected = new ReadableStream({
    async pull(controller) {
      while (offset <= end) {
        const count = Math.min(block, end + 1 - offset);
        const { done, value } = await read(reader, count);
        if (done) throw new Error('Unexpected end of asset');
        const base = offset;
        offset += value.byteLength;
        if (offset <= start) continue;
        controller.enqueue(value.subarray(Math.max(0, start - base), end + 1 - base));
        if (offset > end) {
          controller.close();
          await reader.cancel();
        }
        return;
      }
    },
    cancel(reason) { return reader.cancel(reason); }
  }, { highWaterMark: 0 });
  return selected;
}

// Workers は通常の ReadableStream では Content-Length を取り除く。
function withLength(selected, length) {
  if (typeof FixedLengthStream === 'undefined') return selected;
  const fixed = new FixedLengthStream(length);
  selected.pipeTo(fixed.writable).catch(() => {}); // 切断と読込エラーはストリームに伝播
  return fixed.readable;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.hostname === 'hoshibi.cat-and-mountain.com') {
      url.pathname = '/hoshibi' + url.pathname;
      request = new Request(url, request);
    }
    const range = /^bytes=(\d*)-(\d*)$/.exec((request.headers.get('range') || '').trim());
    const partial = request.method === 'GET' && range && (range[1] || range[2]);
    const asked = new Headers(request.headers);
    if (!partial) asked.delete('range');
    const file = await env.ASSETS.fetch(new Request(request.url, { method: request.method, headers: asked }));
    if (file.status !== 200) return file;

    const headers = new Headers(file.headers);
    headers.set('accept-ranges', 'bytes');
    if (!partial) return new Response(file.body, { headers });

    const tag = headers.get('etag');
    const key = tag?.startsWith('"') && tag.length <= 128 && url.pathname.length <= 512
      ? [url.host, url.pathname, tag, headers.get('content-encoding')].join('|') : null;
    let body = file.body;
    let size = headers.has('content-length') ? Number(headers.get('content-length')) : lengths.get(key);
    if (!Number.isSafeInteger(size) || size < 0) {
      const measured = await measure(body, key, range);
      if (!measured) return new Response(null, { status: 502 });
      ({ body, size } = measured);
    }

    const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
    const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    if (start > end) {
      await body?.cancel();
      return new Response(null, { status: 416, headers: { 'content-range': `bytes */${size}` } });
    }
    headers.set('content-range', `bytes ${start}-${end}/${size}`);
    headers.set('content-length', String(end - start + 1));
    const selected = start === 0 && end === size - 1 ? body : selectBytes(body, start, end);
    return new Response(withLength(selected, end - start + 1), { status: 206, headers });
  },
};
