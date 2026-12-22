// Мелкие копии всех текстур (четверть исходного размера) одним файлом: с ними город появляется сразу, чёткие догружаются следом.
// Формат textures/small.bin: длина оглавления (uint32), оглавление JSON { имя: [начало, длина] }, затем файлы KTX2 подряд
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { availableParallelism, tmpdir } from 'node:os';
import { join } from 'node:path';
const run = promisify(execFile), src = new URL('../../blender/textures/', import.meta.url).pathname, out = new URL('../public/textures/small.bin', import.meta.url).pathname;
const tmp = await mkdtemp(join(tmpdir(), 'k9-small-')), names = (await readdir(src)).filter((f) => /_(color|normal|orm)\.png$/.test(f)).map((f) => f.slice(0, -4)).sort(), files = {}, queue = [...names];
const OPT = { color: ['-q', '170'], normal: ['-normal_map', '-q', '200'], orm: ['-q', '130', '-linear', '-mip_linear'] };
await Promise.all(Array.from({ length: Math.max(1, availableParallelism() - 2) }, async () => {
  for (let n; (n = queue.shift());) {
    const f = join(tmp, n + '.ktx2'); await run('basisu', ['-ktx2', '-mipmap', ...OPT[n.split('_').pop()], '-resample_factor', '0.25', '-file', `${src}${n}.png`, '-output_file', f]); files[n] = await readFile(f);
  }
}));
let at = 0; const index = {}; for (const n of names) { index[n] = [at, files[n].length]; at += files[n].length; }
const head = Buffer.from(JSON.stringify(index)), len = Buffer.alloc(4); len.writeUInt32LE(head.length);
await writeFile(out, Buffer.concat([len, head, ...names.map((n) => files[n])])); await rm(tmp, { recursive: true });
console.log('small.bin:', names.length, 'textures,', Math.round((at + head.length + 4) / 1024), 'KB');
