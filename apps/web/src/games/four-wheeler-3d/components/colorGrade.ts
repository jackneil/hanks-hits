"use client";

/**
 * A film-style colour grade for the whole world, at no extra cost.
 *
 * Instead of a post-processing pass (an extra full-screen render), the grade
 * rides inside three.js's tone mapping step, which every material already
 * runs as its last line. The renderer is set to CustomToneMapping in Game.tsx
 * and this fills in that hook:
 *
 *   1. the same ACES filmic curve the game used before,
 *   2. a split tone: warm, sunny highlights and slightly cool shadows, the
 *      sun-drenched look of a modern open-world game,
 *   3. a small saturation lift so grass and sky are rich without going
 *      cartoony.
 *
 * It costs a handful of multiplies per pixel, so phones get it too.
 */

import { ShaderChunk } from "three";

const MARKER = "/* hanks-grade-v1 */";

const GRADE = /* glsl */ `vec3 CustomToneMapping( vec3 color ) { ${MARKER}
  vec3 graded = ACESFilmicToneMapping( color );
  float luma = dot( graded, vec3( 0.2126, 0.7152, 0.0722 ) );
  vec3 shadowTint = vec3( 0.95, 0.99, 1.06 );
  vec3 lightTint = vec3( 1.05, 1.0, 0.9 );
  graded *= mix( shadowTint, lightTint, smoothstep( 0.03, 0.55, luma ) );
  graded = max( mix( vec3( luma ), graded, 1.12 ), 0.0 );
  return graded;
}`;

const STOCK = "vec3 CustomToneMapping( vec3 color ) { return color; }";

/**
 * Install the grade into three's shader library. Safe to call repeatedly.
 * Returns false if this three.js build looks different, so the caller can
 * fall back to plain ACES instead of rendering with no tone curve at all.
 */
export function installColorGrade(): boolean {
  const chunk = ShaderChunk.tonemapping_pars_fragment;
  if (chunk.includes(MARKER)) return true;
  if (!chunk.includes(STOCK)) return false;
  ShaderChunk.tonemapping_pars_fragment = chunk.replace(STOCK, GRADE);
  return true;
}
