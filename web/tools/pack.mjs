// Последний шаг конвейера: сжимает геометрию GLB (meshopt) и дописывает размеры файлов в stats.json
import { NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { dedup, prune, quantize, reorder, weld } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import { readFileSync, writeFileSync, statSync, existsSync } from 'node:fs';
const root = new URL('../public/', import.meta.url).pathname, bl = new URL('../../blender/', import.meta.url).pathname;
await MeshoptEncoder.ready; await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions([EXTMeshoptCompression, KHRMeshQuantization]).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const src = existsSync(bl + 'stage_stats.json') ? bl + 'stage_stats.json' : root + 'models/stats.json', stats = JSON.parse(readFileSync(src, 'utf8'));
await Promise.all(Object.keys(stats).map(async (k) => {
  const f = `${root}models/${k}.glb`, d = await io.read(f);
  // позиции остаются float: на них завязаны инстансы и точки крепления; нормали и UV - 8/16 бит
  await d.transform(dedup(), weld(), quantize({ pattern: /^(NORMAL|TEXCOORD_0|JOINTS|WEIGHTS)/, quantizeNormal: 10, quantizeTexcoord: 14 }), reorder({ encoder: MeshoptEncoder, target: 'performance' }), prune({ keepLeaves: true, keepAttributes: true }));
  d.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  await io.write(f, d);
  stats[k].kb = Math.round([f, ...['color', 'normal', 'orm'].map((m) => `${root}textures/${k}_${m}.ktx2`)].reduce((s, p) => s + statSync(p).size, 0) / 1024);
}));
writeFileSync(root + 'models/stats.json', JSON.stringify(stats));
console.log('packed', Object.keys(stats).length, 'models,', Object.values(stats).reduce((s, v) => s + v.kb, 0), 'KB,', Object.values(stats).reduce((s, v) => s + v.web_tris, 0), 'tris');
