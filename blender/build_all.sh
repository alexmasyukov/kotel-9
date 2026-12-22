#!/bin/bash
# Полная пересборка: исходник -> low-poly -> запекание -> KTX2 + GLB (meshopt). ./build_all.sh
cd "$(dirname "$0")"; B=${BLENDER:-/Applications/Blender.app/Contents/MacOS/Blender}
F='baked|error|trace|line [0-9]|TOTAL|culled'
$B -b --factory-startup --python build_source.py 2>&1 | grep -iE 'error|trace|line [0-9]'
part(){ n=$1; shift; $B -b kotel9_source.blend --python optimize.py -- $n "$@" 2>&1 | grep -iE "$F"; $B -b stage_$n.blend --python bake.py -- "$@" 2>&1 | grep -iE "$F"; }
rm -f stage_*.blend stage_*.json
part 1 generator walker tent crates road grate pipe & part 2 robot worker tree_a tree_b lamp ice sled landship heathub & part 3 bunkhouse mine cliffmine cart thumper depot pipeloop pipevalve & part 4 workshop canteen greenhouse sawmill beacon airship clock & part 5 walldrill foundry infirmary gasholder crane lift windmill & wait
T=../web/public/textures; mkdir -p $T
# WebP для kotel9_web.blend, KTX2 (Basis) для браузера
ls textures/*.png | xargs -P 8 -I{} sh -c 'cwebp -quiet -q 92 "$1" -o "${1%.png}.webp"' _ {}
ls textures/*.png | xargs -P 4 -I{} sh -c 'f=$(basename "$1" .png); case $f in
  *_normal) o="-normal_map -q 255";; *_orm) o="-q 100 -linear -mip_linear";; *) o="-q 210 -resample_factor 0.5";; esac
  basisu -ktx2 -mipmap $o -file "$1" -output_file "$2/$f.ktx2" >/dev/null || echo "error basisu $f"' _ {} $T
$B -b --factory-startup --python finalize.py 2>&1 | grep -iE 'error|trace|line [0-9]'
node ../web/tools/small.mjs
node ../web/tools/pack.mjs
rm -f stage_*.blend stage_*.json *.blend1
