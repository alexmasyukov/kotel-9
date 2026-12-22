#!/bin/bash
# Полная пересборка: исходник -> low-poly -> запекание -> GLB. ./build_all.sh
cd "$(dirname "$0")"; B=${BLENDER:-/Applications/Blender.app/Contents/MacOS/Blender}
F='baked|error|trace|line [0-9]|TOTAL|culled'
$B -b --factory-startup --python build_source.py 2>&1 | grep -iE 'error|trace|line [0-9]'
part(){ n=$1; shift; $B -b kotel9_source.blend --python optimize.py -- $n "$@" 2>&1 | grep -iE "$F"; $B -b stage_$n.blend --python bake.py -- "$@" 2>&1 | grep -iE "$F"; }
rm -f stage_*.blend stage_*.json
part 1 generator & part 2 robot worker tree_a tree_b lamp ice sled & part 3 bunkhouse mine tent crates cart heathub & part 4 workshop canteen greenhouse sawmill beacon airship & wait
$B -b --factory-startup --python finalize.py 2>&1 | grep -iE 'error|trace|line [0-9]'
rm -f stage_*.blend stage_*.json *.blend1
