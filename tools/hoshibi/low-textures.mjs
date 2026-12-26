/**
 * Generate the small 3D texture set with ImageMagick 7. The quality tier is
 * chosen once before loading; normal/high still use every original map.
 */
import {execFileSync} from 'node:child_process';
import {mkdirSync, readFileSync, statSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname} from 'node:path';

process.chdir(fileURLToPath(new URL('../../public/hoshibi/assets/', import.meta.url)));
const materials = JSON.parse(readFileSync('cabin/heights.json', 'utf8'));
let oldSize=0, newSize=0;
function convert(input, size, quality, pixels) {
  const output = 'low/' + input.replace(/\.[a-z]+$/,'.webp');
  mkdirSync(dirname(output), {recursive:true});
  const src = pixels ? ['-size',size,'-depth','8','rgb:-'] : [input,'-resize',size+'>'];
  const options = quality ? ['-quality',String(quality)] : ['-define','webp:lossless=true'];
  execFileSync('magick',[...src,'-strip',...options,output],{input:pixels});
  oldSize += statSync(input).size;
  newSize += statSync(output).size;
}

// Same wrapped, smoothed height gradients as dj() in the original cabin.
// Sample the normal field down to a maximum of 384 pixels per side for low.
function bake(name, strength) {
  const src = 'cabin/'+name+'_height.png';
  const [w,h] = execFileSync('magick',['identify','-format','%w %h',src]).toString().split(' ').map(Number);
  const input = execFileSync('magick',[src,'-depth','8','gray:-'],{maxBuffer:4*1024*1024});
  const data = new Float32Array(w*h);
  for (let y=0;y<h;y++) for (let x=0;x<w;x++) {
    for (let j=-1;j<=1;j++) for (let i=-1;i<=1;i++) {
      data[y*w+x] += input[(y+j+h)%h*w + (x+i+w)%w]*(i ? 1 : 2)*(j ? 1 : 2)/16;
    }
  }
  const outW = Math.min(w,384), outH = Math.min(h,384);
  const out = Buffer.alloc(outW*outH*3);
  for(let y=0;y<outH;y++) for(let x=0;x<outW;x++) {
    const u = Math.floor(x*w/outW), v = Math.floor(y*h/outH);
    const dx = (data[v*w+(u-1+w)%w] - data[v*w+(u+1)%w])*strength/2;
    const dy = (data[(v+1)%h*w+u] - data[(v-1+h)%h*w+u])*strength/2;
    const len = Math.hypot(dx,dy,1);
    const offset = (y*outW+x)*3;
    out[offset] = (1+dx/len)*127.5;
    out[offset+1] = (1+dy/len)*127.5;
    out[offset+2] = (1+1/len)*127.5;
  }
  // Lossless for normals and channel-packed material properties.
  convert(src,outW+'x'+outH,0,out);
}
for(const [name, {strength}] of Object.entries(materials)) {
  bake(name,strength);
  if (name !== 'brushed') convert('cabin/'+name+'_albedo.png','512',82);
  if (name !== 'velcro') convert('cabin/'+name+'_orm.png','384',0);
}
for (const map of ['earth-blue-marble.jpg','clouds-far-4096.jpg']) convert('earth/'+map,'2048',83);
for (const map of ['earth-land','earth-lights','earth-topology','earth-water']) convert('earth/'+map+'.png',map==='earth-topology'?'1024':'2048',0);
convert('sky/milkyway-contours.png','2048',0);
convert('moon/moon-albedo-2048.jpg','1024',85);
for (const who of ['self','crew']) {
  for(const map of ['skin','skinM','skinN','suit','suitN']) convert('people/'+who+'/'+map+'.jpg','768',85);
}
for (const map of ['hair','brows','teeth']) convert('people/crew/'+map+'.webp',map==='hair'?'768':'384',85);
console.log('Low 3D textures, before and after in bytes:',oldSize,newSize);
