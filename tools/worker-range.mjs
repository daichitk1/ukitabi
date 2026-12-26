// node --test tools/worker-range.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import worker from '../worker.js';

const movie = readFileSync(new URL('../public/film/sea-show-w.mp4', import.meta.url));
const size = movie.length;
const chunk = 65536;

// ASSETS may ignore Range. Simulate a source with backpressure and record actual pulls.
async function request(range, { host = 'ukitabi', method = 'GET', native = false, length = true, etag } = {}) {
  const url = 'https://' + host + '.cat-and-mountain.com/film/sea-show-w.mp4';
  const req = new Request(url, { method, headers: range ? { range } : {} });
  let bytes = 0, calls = 0;
  const start = performance.now();
  const res = await worker.fetch(req, { ASSETS: { fetch(upstream) {
    calls++;
    assert.equal(new URL(upstream.url).pathname, (host === 'hoshibi' ? '/hoshibi' : '') + '/film/sea-show-w.mp4');
    if (native && upstream.headers.get('range') === 'bytes=0-1') {
      bytes = 2;
      return new Response(movie.subarray(0, 2), {status: 206, headers: {'content-range': 'bytes 0-1/' + size}});
    }
    const body = new ReadableStream({pull(controller) {
      const part = movie.subarray(bytes, bytes + chunk);
      bytes += part.length;
      controller.enqueue(part);
      if (bytes === size) controller.close();
    }}, {highWaterMark: 0});
    return new Response(method === 'HEAD' ? null : body, {headers: length ? {'content-length': size} : etag ? {etag} : {}});
  }}});
  const data = Buffer.from(await res.arrayBuffer());
  console.log(host, method, range, res.status, calls, bytes, data.length, (performance.now() - start).toFixed(2), 'ms');
  assert.equal(calls, 1);
  return { res, data, bytes };
}

for (const host of ['ukitabi', 'hoshibi']) {
  test(host + ' GET / HEAD', async () => {
    const full = await request(null, {host});
    assert.equal(full.res.status, 200);
    assert.ok(full.data.equals(movie));
    const head = await request('bytes=0-1', {host, method:'HEAD'});
    assert.equal(head.res.status, 200);
    assert.equal(head.bytes, 0);
  });
  for (const [range, a, b] of [['0-1',0,1], ['65534-65538',65534,65538], ['-2',size-2,size-1],
    [(size-4)+'-',size-4,size-1], [(size-2)+'-'+size,size-2,size-1]]) {
    test(host + ' ' + range, async () => {
      const {res,data,bytes} = await request('bytes='+range, {host});
      assert.equal(res.status, 206);
      assert.equal(res.headers.get('content-range'), 'bytes '+a+'-'+b+'/'+size);
      assert.equal(Number(res.headers.get('content-length')), b-a+1);
      assert.ok(data.equals(movie.subarray(a,b+1)));
      assert.ok(bytes <= b+1+chunk, 'read past requested chunks');
    });
  }
  for (const range of [size+'-', '4-2', '-0']) {
    test(host + ' 416 ' + range, async () => {
      const {res,bytes,data} = await request('bytes='+range,{host});
      assert.equal(res.status, 416);
      assert.equal(res.headers.get('content-range'), 'bytes */'+size);
      assert.equal(data.length, 0);
      assert.equal(bytes, 0);
    });
  }
}
test('native Range', async () => {
  const {bytes,res,data} = await request('bytes=0-1',{native:true});
  assert.equal(res.status, 206);
  assert.equal(bytes, 2);
  assert.ok(data.equals(movie.subarray(0,2)));
});
test('missing content length', async () => {
  const {res,data} = await request('bytes=-2',{length:false});
  assert.equal(res.status, 206);
  assert.ok(data.equals(movie.subarray(-2)));
});
test('same strong ETag without length, then new version', async () => {
  for (const [etag, expected] of [['"first"',size], ['"first"',chunk], ['"second"',size]]) {
    const {bytes,data} = await request('bytes=0-1',{length:false,etag});
    assert.equal(bytes, expected);
    assert.ok(data.equals(movie.subarray(0,2)));
  }
});
test('route each homepage to its own index', async () => {
  for (const host of ['hoshibi','ukitabi']) {
    const response = await worker.fetch(new Request('https://' + host + '.cat-and-mountain.com/'), {
      ASSETS: { fetch(req) {
        const path = new URL(req.url).pathname;
        return new Response(readFileSync(new URL('../public' + path + 'index.html', import.meta.url)));
      } }
    });
    assert.equal(response.status, 200);
    assert.match(await response.text(), host === 'hoshibi' ? /<title>星灯/ : /<title>買ったつもりの店/);
  }
});
test('stop unknown-size reads at the buffer limit', async () => {
  let cancelled = false;
  const block = new Uint8Array(1024 * 1024);
  let reads = 0;
  const body = new ReadableStream({
    pull(controller) {
      assert.ok(++reads <= 26);
      controller.enqueue(block);
    },
    cancel() { cancelled = true; }
  }, {highWaterMark:0});
  const req = new Request('https://ukitabi.cat-and-mountain.com/large', {headers: {range:'bytes=0-1'}});
  const response = await worker.fetch(req, {ASSETS: {fetch: () => new Response(body)}});
  assert.equal(response.status, 502);
  assert.equal(cancelled, true);
});
