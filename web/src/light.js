// Свет подешевле при той же картинке: правим общие куски шейдеров three до сборки материалов
import * as THREE from 'three';

const VOGEL = [...Array(5)].map((_, i) => { const r = Math.sqrt((i + .5) / 5), a = i * 2.399963229728653; return `vec2(${(Math.cos(a) * r).toFixed(7)},${(Math.sin(a) * r).toFixed(7)})`; });

function swap(chunk, from, to) {
  const s = THREE.ShaderChunk[chunk], out = typeof from === 'string' ? s.replaceAll(from, to) : s.replace(from, to);
  if (out === s) console.warn('Шейдер three изменился, ускорение света не включено:', chunk); else THREE.ShaderChunk[chunk] = out;
}

export function tuneLight() {
  // лампа погашена, не достаёт или светит в изнанку: вклад всё равно нулевой, поэтому ни блики, ни тень не считаем. Так днём отключается и прожектор маяка
  swap('lights_fragment_begin', 'RE_Direct( directLight,', 'if ( directLight.visible && dot( geometryNormal, directLight.direction ) > 0. ) RE_Direct( directLight,');
  swap('lights_fragment_begin', '( directLight.visible && receiveShadow )', '( directLight.visible && receiveShadow && dot( geometryNormal, directLight.direction ) > 0. )');
  // у солнца в городе две карты теней: зданий и движущегося (shadow.js). Вторую прикладываем к первому источнику, а сам второй не считаем
  swap('lights_fragment_begin', 'getDirectionalLightInfo( directionalLight, directLight );', `getDirectionalLightInfo( directionalLight, directLight );
		#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS == 2
			#if UNROLLED_LOOP_INDEX == 0
				directionalLightShadow = directionalLightShadows[ 1 ];
				if ( receiveShadow && dot( geometryNormal, directLight.direction ) > 0. ) directLight.color *= getShadow( directionalShadowMap[ 1 ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ 1 ] );
			#else
				directLight.visible = false;
			#endif
		#endif`);
  // тень от топки мягкая и далёкая: ей хватает трёх точек вместо пяти
  swap('shadowmap_pars_fragment', /for \( int i = 0; i < 5; i \+\+ \) \{([\s\S]*?)\n\t\t\t\}\s*shadow \*= 0\.2;/, (m, body) => `for ( int i = 0; i < 3; i ++ ) {${body}\n\t\t\t}\n\t\t\tshadow /= 3.;`);
  // те же пять точек размытия тени, но готовые: на пиксель нужен один поворот вместо пяти синусов, косинусов и корней
  swap('shadowmap_pars_fragment', /vec2 vogelDiskSample\([^)]*\) \{[\s\S]*?\n\t\t\}/g, `const vec2 VOGEL[5] = vec2[5](${VOGEL.join(',')});
		vec2 vogelDiskSample( int i, int n, float phi ) { float c = cos( phi ), s = sin( phi ); return mat2( c, s, -s, c ) * VOGEL[ i ]; }`);
}
