/**
 * King of the Sea's wave livery (Hank: "a big wave painted on it, on the
 * doors and on the front, like a picture painted onto the paint").
 *
 * One canvas picture, drawn once for the whole game: a big curling ocean
 * wave, deep blue to turquoise, white foam claws and spray curling toward
 * the image's left edge (our own surf art, no logos).
 *
 * It is painted INTO the body paint, not stuck on top: the Roadster's paint
 * material (TeslaModel.tsx) gets a copy whose base color blends the picture
 * in before lighting, so the clearcoat, reflections and curves all sit over
 * it like real paint, and glass, wheels and trim (other materials) never
 * get it. The picture is placed from the body's own coordinates:
 *   - on each door, between the wheel arches, crest toward the nose on both
 *     sides (mirrored on the left, so it reads right from either side)
 *   - across the hood and nose, crest toward the windshield's middle
 * A repaint changes the base color and keeps the wave.
 */
import * as THREE from "three";

/**
 * Which way the model's nose points along its own z axis: +z (checked in
 * the dealership viewer: -z is the tail with "T E S L A" and the tail lights).
 */
export const NOSE_SIGN = 1;

let waveTexture: THREE.Texture | null = null;

/** The wave picture: transparent around the wave, built once. */
export function waveLiveryTexture(): THREE.Texture {
  if (waveTexture) return waveTexture;
  const W = 1024,
    H = 512;
  const c = typeof document !== "undefined" ? document.createElement("canvas") : null;
  if (!c || !c.getContext("2d")) {
    // No canvas (tests): an empty picture keeps everything working.
    waveTexture = new THREE.DataTexture(new Uint8Array(4), 1, 1);
    waveTexture.needsUpdate = true;
    return waveTexture;
  }
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;
  drawWave(g, W, H);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  waveTexture = t;
  return t;
}

/** The art: a curling wave whose crest rolls toward x = 0 (the nose). */
function drawWave(g: CanvasRenderingContext2D, W: number, H: number) {
  g.clearRect(0, 0, W, H);
  // The body of the wave: rising from the right, curling over to the left.
  const body = new Path2D();
  body.moveTo(W, H);
  body.lineTo(W, H * 0.62);
  body.bezierCurveTo(W * 0.82, H * 0.6, W * 0.66, H * 0.44, W * 0.56, H * 0.22);
  body.bezierCurveTo(W * 0.48, H * 0.06, W * 0.3, H * 0.02, W * 0.18, H * 0.12);
  body.bezierCurveTo(W * 0.08, H * 0.2, W * 0.06, H * 0.36, W * 0.14, H * 0.44);
  body.bezierCurveTo(W * 0.2, H * 0.5, W * 0.3, H * 0.42, W * 0.28, H * 0.33);
  body.bezierCurveTo(W * 0.36, H * 0.4, W * 0.36, H * 0.62, W * 0.22, H * 0.72);
  body.bezierCurveTo(W * 0.12, H * 0.8, W * 0.04, H * 0.86, 0, H * 0.9);
  body.lineTo(0, H);
  body.closePath();
  const deep = g.createLinearGradient(W * 0.9, H, W * 0.3, 0);
  // Lighter toward the crest so it shows even on the deep blue paint.
  deep.addColorStop(0, "#0a3f8f");
  deep.addColorStop(0.35, "#1572c4");
  deep.addColorStop(0.7, "#1fb8d8");
  deep.addColorStop(1, "#6af2e2");
  g.fillStyle = deep;
  g.fill(body);
  // Turquoise light running up the face of the wave.
  g.save();
  g.clip(body);
  for (let i = 0; i < 7; i++) {
    g.strokeStyle = `rgba(120, 235, 230, ${0.28 - i * 0.03})`;
    g.lineWidth = 10 - i;
    g.beginPath();
    g.moveTo(W * (0.98 - i * 0.04), H * (0.95 - i * 0.02));
    g.bezierCurveTo(W * (0.78 - i * 0.03), H * (0.7 - i * 0.03), W * (0.62 - i * 0.02), H * (0.5 - i * 0.03), W * (0.5 - i * 0.02), H * (0.24 + i * 0.02));
    g.stroke();
  }
  g.restore();
  // White foam along the lip, with claws curling forward.
  g.fillStyle = "#f6fbff";
  const lip = new Path2D();
  lip.moveTo(W * 0.6, H * 0.3);
  lip.bezierCurveTo(W * 0.5, H * 0.08, W * 0.3, H * 0.0, W * 0.17, H * 0.1);
  lip.bezierCurveTo(W * 0.08, H * 0.17, W * 0.05, H * 0.33, W * 0.13, H * 0.42);
  lip.bezierCurveTo(W * 0.1, H * 0.3, W * 0.16, H * 0.18, W * 0.27, H * 0.14);
  lip.bezierCurveTo(W * 0.4, H * 0.1, W * 0.5, H * 0.18, W * 0.6, H * 0.3);
  lip.closePath();
  g.fill(lip);
  // Foam claws hanging off the crest.
  for (let i = 0; i < 9; i++) {
    const x = W * (0.12 + i * 0.045),
      y = H * (0.12 + Math.sin(i * 1.3) * 0.03);
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x - W * 0.035, y + H * 0.05, x - W * 0.012, y + H * 0.1);
    g.quadraticCurveTo(x - W * 0.004, y + H * 0.05, x + W * 0.02, y + H * 0.02);
    g.closePath();
    g.fill();
  }
  // Spray flying forward off the crest.
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  // A little fine spray only (big round drops read as polka dots).
  for (let i = 0; i < 26; i++) {
    const a = rand(),
      x = W * (0.05 + a * 0.22),
      y = H * (0.03 + rand() * 0.12 + a * 0.06),
      r = 1.5 + rand() * 3;
    g.globalAlpha = 0.55 + rand() * 0.45;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  g.globalAlpha = 1;
  // One continuous band of foam where the wave breaks along the bottom.
  // Its top is a single smooth swell (no bumps, which read as polka dots).
  g.fillStyle = "rgba(246, 251, 255, 0.92)";
  const foam = new Path2D();
  foam.moveTo(0, H);
  for (let i = 0; i <= 64; i++) {
    const x = (W * i) / 64;
    foam.lineTo(x, H * (0.91 + 0.012 * Math.sin((i / 64) * Math.PI * 2 * 1.5)));
  }
  foam.lineTo(W, H);
  foam.closePath();
  g.fill(foam);
  // A soft white edge all round, so it sits on any paint color.
  g.save();
  g.globalCompositeOperation = "destination-over";
  g.strokeStyle = "rgba(255,255,255,0.95)";
  g.lineWidth = 26;
  g.stroke(body);
  g.restore();
}

/** Where on the body the picture goes, as fractions of the body's box. */
export const WAVE_PLACES = {
  /** Doors: between the arches (along the car), sill to beltline (up). */
  door: { from: 0.27, to: 0.73, low: 0.27, high: 0.64 },
  /** Hood and nose: the front part of the car. */
  hood: { from: 0.64 },
} as const;

const liveryPaints = new Map<string, THREE.MeshPhysicalMaterial | THREE.MeshStandardMaterial>();

/**
 * The Roadster's paint with the wave painted in, one per base material and
 * color, shared by every King of the Sea wearing it. `setLiveryBox` tells it
 * where the body is (the merged body's box, in the model's own units).
 */
export function wavePaint(base: THREE.Material, paint: string): THREE.Material {
  const key = `${base.uuid}|${paint.toLowerCase()}`;
  const hit = liveryPaints.get(key);
  if (hit) return hit;
  const m = base.clone() as THREE.MeshStandardMaterial;
  if ("color" in m && m.color instanceof THREE.Color) m.color.set(paint);
  const uniforms = {
    uWave: { value: waveLiveryTexture() },
    uBoxMin: { value: new THREE.Vector3(-1, 0, -2) },
    uBoxMax: { value: new THREE.Vector3(1, 1.2, 2) },
  };
  m.userData.livery = uniforms;
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vCarPos;\nvarying vec3 vCarNormal;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvCarPos = position;\nvCarNormal = objectNormal;");
    const d = WAVE_PLACES.door,
      h = WAVE_PLACES.hood;
    const f = (n: number) => n.toFixed(4);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        "#include <common>\nvarying vec3 vCarPos;\nvarying vec3 vCarNormal;\nuniform sampler2D uWave;\nuniform vec3 uBoxMin;\nuniform vec3 uBoxMax;",
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
{
  vec3 size = max(uBoxMax - uBoxMin, vec3(1e-3));
  vec3 q = (vCarPos - uBoxMin) / size;
  // 0 at the tail, 1 at the nose.
  float fwd = ${NOSE_SIGN > 0 ? "q.z" : "1.0 - q.z"};
  vec3 n = normalize(vCarNormal);
  vec4 ink = vec4(0.0);
  // Doors: the side faces between the arches. Crest toward the nose on both sides.
  float side = smoothstep(0.45, 0.65, abs(n.x));
  if (side > 0.0) {
    vec2 uv = vec2((${f(d.to)} - fwd) / ${f(d.to - d.from)}, (q.y - ${f(d.low)}) / ${f(d.high - d.low)});
    if (uv.x > 0.0 && uv.x < 1.0 && uv.y > 0.0 && uv.y < 1.0) ink = texture2D(uWave, uv) * side;
  }
  // Hood (faces up) and nose (faces forward), in front of the windshield.
  if (fwd > ${f(h.from)}) {
    float span = 1.0 - ${f(h.from)};
    float up = smoothstep(0.35, 0.6, n.y);
    float front = smoothstep(0.35, 0.6, ${NOSE_SIGN > 0 ? "n.z" : "-n.z"}) * (1.0 - up);
    vec2 top = vec2(q.x, (fwd - ${f(h.from)}) / span);
    // Picture's bottom at the nose: it reads from in front of the car.
    // (above the picture's bottom foam band: the hood shows the curl itself)
    vec2 uvTop = vec2(top.x, 0.13 + (1.0 - top.y) * 0.87);
    // The nose's front face shows the body of the wave, not the foam row.
    vec2 uvFront = vec2(q.x, 0.25 + clamp(q.y / 0.6, 0.0, 1.0) * 0.55);
    vec4 a = texture2D(uWave, uvTop) * up;
    vec4 b = texture2D(uWave, uvFront) * front;
    vec4 hoodInk = a + b;
    ink = max(ink, hoodInk);
  }
  diffuseColor.rgb = mix(diffuseColor.rgb, ink.rgb / max(ink.a, 1e-3), clamp(ink.a, 0.0, 1.0));
}`,
      );
  };
  m.customProgramCacheKey = () => "king-of-the-sea-wave";
  liveryPaints.set(key, m);
  return m;
}

/** Tell the wave paints where the body is (the merged body's bounding box). */
export function setLiveryBox(m: THREE.Material, box: THREE.Box3) {
  const u = m.userData.livery as { uBoxMin: { value: THREE.Vector3 }; uBoxMax: { value: THREE.Vector3 } } | undefined;
  if (!u) return;
  u.uBoxMin.value.copy(box.min);
  u.uBoxMax.value.copy(box.max);
}

/** True for a material that carries the wave. */
export const hasWave = (m: THREE.Material) => !!m.userData.livery;
