"use client";
/**
 * The slide-outs and awnings on an RV or camper (lib/rvExtras.ts), drawn in
 * the ride model's own frame. Everything is built once per ride type: the
 * slide boxes (body skin, flat roof, trim flange, window), the rubber seals
 * and awning rollers that never move, and the awning fabric, lead rail,
 * valance and arms that do. Each frame only sets a few positions, and only
 * while something is moving; far away the whole set hides.
 */
import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { MeterKit } from "./carBodies";
import { PartMeshes, mergeBuckets, type Buckets } from "./vehicleParts";
import {
  AWNING_PITCH,
  ease,
  rigOf,
  rigProgress,
  rvExtrasSpec,
  type AwningSpec,
  type RvExtrasSpec,
  type SlideSpec,
} from "../../lib/rvExtras";
import { useFourWheeler3dStore } from "../../lib/store";

/** How far a closed slide's face stands proud of the wall. */
const CLOSED_PROUD = 0.035;
/** Beyond this the slides and awnings are too small to matter. */
const FAR_METERS = 220;
/** The roller tube's radius and how far it sits off the wall. */
const ROLLER_R = 0.075;
const ROLLER_OUT = 0.085;

type Point = [number, number, number];

/** The slide box in its own frame: its outer face at x = 0, the box reaching back in (-side). */
function slideBox(s: SlideSpec): Record<string, THREE.BufferGeometry> {
  const b: Buckets = {};
  const k = new MeterKit(b);
  const sd = s.side,
    h = s.y1 - s.y0,
    yc = (s.y0 + s.y1) / 2,
    len = s.length;
  // Deeper than it slides, so some of it always stays inside the wall.
  const deep = s.depth + 0.25;
  k.box("paint", [deep, h, len], [-sd * (deep / 2), yc, 0], 0.03);
  // The flange around the face that seals against the wall when it's in.
  k.box("trim", [0.04, 0.06, len + 0.1], [sd * 0.005, s.y1 + 0.01, 0], 0.01);
  k.box("trim", [0.04, 0.06, len + 0.1], [sd * 0.005, s.y0 - 0.01, 0], 0.01);
  for (const e of [-1, 1]) k.box("trim", [0.04, h + 0.1, 0.06], [sd * 0.005, yc, e * (len / 2 + 0.02)], 0.01);
  // The flat roof's drip edge and the dark underside.
  k.box("dark", [deep, 0.03, len + 0.02], [-sd * (deep / 2), s.y1 + 0.015, 0], 0.005);
  k.box("dark", [deep, 0.04, len - 0.02], [-sd * (deep / 2), s.y0 - 0.02, 0], 0.005);
  // A big window in the face, in a black frame.
  const wh = Math.min(0.75, h - 0.7),
    wl = Math.min(1.6, len - 0.6),
    wy = s.y0 + h * 0.6;
  if (wh > 0.2 && wl > 0.3) {
    k.box("gloss", [0.03, wh + 0.08, wl + 0.08], [sd * 0.012, wy, 0], 0.04);
    k.box("glass", [0.034, wh, wl], [sd * 0.016, wy, 0], 0.04);
  }
  return mergeBuckets(b);
}

/** Turn awning-frame geometry into the ride's frame. */
function awningMatrix(a: AwningSpec) {
  return new THREE.Matrix4().makeRotationY(a.yaw).setPosition(a.x, a.y, a.z);
}

/** What never moves: the rubber seals round every slide opening, the rollers and their brackets. */
function hardware(spec: RvExtrasSpec): Record<string, THREE.BufferGeometry> {
  const b: Buckets = {};
  const k = new MeterKit(b);
  for (const s of spec.slides) {
    const x = s.side * (spec.hw + 0.012),
      h = s.y1 - s.y0,
      yc = (s.y0 + s.y1) / 2;
    k.box("rubber", [0.025, 0.05, s.length + 0.14], [x, s.y1 + 0.03, s.z], 0.01);
    k.box("rubber", [0.025, 0.05, s.length + 0.14], [x, s.y0 - 0.03, s.z], 0.01);
    for (const e of [-1, 1]) k.box("rubber", [0.025, h + 0.12, 0.05], [x, yc, s.z + e * (s.length / 2 + 0.045)], 0.01);
  }
  for (const a of spec.awnings) {
    const m = awningMatrix(a);
    const local: Buckets = {};
    const lk = new MeterKit(local);
    const half = a.length / 2;
    const topper = Boolean(a.slide);
    const r = topper ? 0.05 : ROLLER_R;
    // The roller tube, its end caps and the wall brackets.
    lk.tube("trim", [ROLLER_OUT, 0, -half], [ROLLER_OUT, 0, half], r);
    for (const e of [-1, 1]) {
      lk.box("dark", [0.12, r * 2.4, 0.05], [ROLLER_OUT * 0.6, 0, e * (half + 0.02)], 0.01);
      // Angled arms stand on a bracket low on the wall.
      if (a.arms === "angled" && !topper) lk.box("metal", [0.05, 0.12, 0.08], [0.03, -a.armDrop, e * (half - 0.12)], 0.01);
    }
    for (const [key, list] of Object.entries(local)) for (const g of list) k.add(key, g.applyMatrix4(m));
  }
  return mergeBuckets(b);
}

const FABRICS = new Map<string, THREE.MeshStandardMaterial>();
/** Awning canvas: stripes running out from the wall, both faces drawn. */
function fabricMaterial([base, stripe]: [string, string]) {
  const key = `${base}|${stripe}`;
  let m = FABRICS.get(key);
  if (!m) {
    const canvas = typeof document !== "undefined" ? document.createElement("canvas") : null;
    const g = canvas?.getContext("2d");
    if (canvas && g) {
      canvas.width = 4;
      canvas.height = 64;
      g.fillStyle = base;
      g.fillRect(0, 0, 4, 64);
      g.fillStyle = stripe;
      g.fillRect(0, 0, 4, 22);
      g.fillRect(0, 40, 4, 4);
      const t = new THREE.CanvasTexture(canvas);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.colorSpace = THREE.SRGBColorSpace;
      m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.9, side: THREE.DoubleSide });
    } else {
      // No 2D canvas (a test): plain fabric.
      m = new THREE.MeshStandardMaterial({ color: base, roughness: 0.9, side: THREE.DoubleSide });
    }
    FABRICS.set(key, m);
  }
  return m;
}
const RAIL = new THREE.MeshStandardMaterial({ color: "#d9dcdf", metalness: 0.6, roughness: 0.35 });
const ARM = new THREE.MeshStandardMaterial({ color: "#c3c7cb", metalness: 0.7, roughness: 0.35 });
const LED = new THREE.MeshStandardMaterial({ color: "#fff4d6", emissive: "#ffd98a", emissiveIntensity: 2.2, toneMapped: false });

/** The canvas: one meter out (x 0..1), the awning's length along z, stripes every 0.6 m. */
function fabricGeometry(length: number) {
  const g = new THREE.PlaneGeometry(1, length).rotateX(-Math.PI / 2).translate(0.5, 0, 0);
  const uv = g.getAttribute("uv") as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * (length / 0.6));
  return g;
}
/** The valance hanging from the lead rail, facing out. */
function valanceGeometry(length: number) {
  const g = new THREE.PlaneGeometry(length, 0.2).rotateY(Math.PI / 2).translate(0.01, -0.1, 0);
  const uv = g.getAttribute("uv") as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getX(i) * (length / 0.6));
  return g;
}
const STRUT = new THREE.CylinderGeometry(0.022, 0.022, 1, 8).translate(0, 0.5, 0);
const UP = new THREE.Vector3(0, 1, 0);
const va = new THREE.Vector3(),
  vb = new THREE.Vector3();

/** Stretch a unit strut from a to b. */
function strut(mesh: THREE.Mesh | null, a: Point, b: Point) {
  if (!mesh) return;
  va.set(...a);
  vb.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const len = vb.length();
  mesh.position.copy(va);
  mesh.scale.set(1, Math.max(0.001, len), 1);
  if (len > 1e-6) mesh.quaternion.setFromUnitVectors(UP, vb.multiplyScalar(1 / len));
}

type AwningParts = {
  fabric: THREE.BufferGeometry;
  valance: THREE.BufferGeometry;
  rail: THREE.BufferGeometry;
  led: THREE.BufferGeometry;
};
const PARTS = new Map<string, { slides: Record<string, THREE.BufferGeometry>[]; hardware: Record<string, THREE.BufferGeometry>; awnings: AwningParts[] }>();
function partsFor(spec: RvExtrasSpec) {
  let hit = PARTS.get(spec.type);
  if (!hit) {
    hit = {
      slides: spec.slides.map(slideBox),
      hardware: hardware(spec),
      awnings: spec.awnings.map((a) => ({
        fabric: fabricGeometry(a.length),
        valance: valanceGeometry(a.length - 0.05),
        rail: new THREE.CylinderGeometry(0.03, 0.03, a.length, 10).rotateX(Math.PI / 2),
        led: new THREE.BoxGeometry(0.02, 0.012, a.length * 0.9),
      })),
    };
    PARTS.set(spec.type, hit);
  }
  return hit;
}

/** True for the hours the awning lights glow. */
function nightTime() {
  const hour = useFourWheeler3dStore.getState().clock;
  return hour < 6.5 || hour > 19.5;
}

export function RvExtrasModel({ type, id, paint, mud = 0 }: { type: string; id?: string; paint: string; mud?: number }) {
  const spec = rvExtrasSpec(type);
  if (!spec) return null;
  return <Extras spec={spec} id={id} paint={paint} mud={mud} />;
}

function Extras({ spec, id, paint, mud }: { spec: RvExtrasSpec; id?: string; paint: string; mud: number }) {
  const parts = useMemo(() => partsFor(spec), [spec]);
  const fabric = fabricMaterial(spec.fabric);
  const root = useRef<THREE.Group>(null);
  const slides = useRef<(THREE.Group | null)[]>([]);
  const awnings = useRef<{ pivot: THREE.Group | null; cloth: THREE.Group | null; rail: THREE.Group | null; arms: (THREE.Mesh | null)[]; led: THREE.Mesh | null }[]>(
    spec.awnings.map(() => ({ pivot: null, cloth: null, rail: null, arms: [null, null, null, null], led: null })),
  );
  const last = useRef({ slides: -1, awnings: -1, night: false, rig: null as unknown });
  const lod = useRef({ wait: 0, far: false });
  const at = useMemo(() => new THREE.Vector3(), []);

  useFrame(({ camera }, dt) => {
    const g = root.current;
    if (!g) return;
    lod.current.wait -= dt;
    if (lod.current.wait <= 0) {
      lod.current.wait = 0.5;
      lod.current.far = g.getWorldPosition(at).distanceTo(camera.position) > FAR_METERS;
      g.visible = !lod.current.far;
    }
    if (lod.current.far) return;
    const rig = rigOf(id);
    const p = rigProgress(rig);
    const night = p.awnings > 0.5 && nightTime();
    const l = last.current;
    if (p.slides === l.slides && p.awnings === l.awnings && night === l.night && rig === l.rig) return;
    l.slides = p.slides;
    l.awnings = p.awnings;
    l.night = night;
    l.rig = rig;
    const slideAmount = ease(p.slides),
      awningAmount = ease(p.awnings);
    spec.slides.forEach((s, i) => {
      const group = slides.current[i];
      if (!group) return;
      const depth = rig?.depth[s.id] ?? s.depth;
      group.position.x = s.side * (spec.hw + CLOSED_PROUD + depth * slideAmount);
    });
    spec.awnings.forEach((a, i) => {
      const r = awnings.current[i];
      const full = rig?.reach[a.id] ?? a.reach;
      const amount = a.slide ? slideAmount : awningAmount;
      const reach = full * amount;
      const shown = reach > 0.03;
      if (r.cloth) {
        r.cloth.visible = shown;
        r.cloth.scale.x = Math.max(0.001, reach);
      }
      const rx = ROLLER_OUT + reach * Math.cos(AWNING_PITCH),
        ry = -reach * Math.sin(AWNING_PITCH);
      if (r.rail) {
        r.rail.visible = shown;
        r.rail.position.set(rx, ry, 0);
      }
      if (r.led) r.led.visible = night && !a.slide && shown;
      if (a.slide) return;
      const half = a.length / 2;
      for (const [k, e] of [
        [0, -1],
        [1, 1],
      ] as const) {
        const z = e * (half - 0.12);
        if (a.arms === "angled") {
          // From the low wall bracket up to the lead rail (stowed upright against the wall).
          strut(r.arms[k * 2], [0.03, -a.armDrop, z], [Math.max(0.05, rx), ry - 0.02, z]);
          if (r.arms[k * 2 + 1]) r.arms[k * 2 + 1]!.visible = false;
        } else {
          // Two links with an elbow, folded flat along the wall when it's in.
          const link = Math.max(0.3, full * 0.55);
          const start: Point = [0.04, -0.12, z],
            end: Point = [Math.max(0.06, rx), ry - 0.03, z];
          const d = Math.hypot(end[0] - start[0], end[1] - start[1]);
          const fold = Math.sqrt(Math.max(0, link * link - (d / 2) * (d / 2)));
          const elbow: Point = [(start[0] + end[0]) / 2, (start[1] + end[1]) / 2, z - e * fold];
          strut(r.arms[k * 2], start, elbow);
          strut(r.arms[k * 2 + 1], elbow, end);
        }
      }
    });
  });

  return (
    <group ref={root} name="rv-extras">
      <PartMeshes parts={parts.hardware} paint={paint} mud={mud} shadows="body" />
      {spec.slides.map((s, i) => (
        <group
          key={s.id}
          ref={(g) => {
            slides.current[i] = g;
          }}
          position={[s.side * (spec.hw + CLOSED_PROUD), 0, s.z]}
        >
          <PartMeshes parts={parts.slides[i]} paint={paint} mud={mud} shadows="body" />
        </group>
      ))}
      {spec.awnings.map((a, i) => (
        <group key={a.id} position={[a.x, a.y, a.z]} rotation={[0, a.yaw, 0]}>
          <group
            ref={(g) => {
              awnings.current[i].pivot = g;
            }}
          >
            {/* The canvas, sloping down a little so the rain runs off. */}
            <group position={[ROLLER_OUT, -0.01, 0]} rotation={[0, 0, -AWNING_PITCH]}>
              <group
                ref={(g) => {
                  awnings.current[i].cloth = g;
                }}
                visible={false}
              >
                <mesh geometry={parts.awnings[i].fabric} material={fabric} castShadow receiveShadow />
              </group>
            </group>
            <group
              ref={(g) => {
                awnings.current[i].rail = g;
              }}
              visible={false}
            >
              <mesh geometry={parts.awnings[i].rail} material={RAIL} />
              {!a.slide && <mesh geometry={parts.awnings[i].valance} material={fabric} />}
            </group>
            {!a.slide && (
              <mesh
                ref={(m) => {
                  awnings.current[i].led = m;
                }}
                geometry={parts.awnings[i].led}
                material={LED}
                position={[ROLLER_OUT + 0.02, -ROLLER_R - 0.012, 0]}
                visible={false}
              />
            )}
            {!a.slide &&
              [0, 1, 2, 3].map((k) => (
                <mesh
                  key={k}
                  ref={(m) => {
                    awnings.current[i].arms[k] = m;
                  }}
                  geometry={STRUT}
                  material={ARM}
                  castShadow
                />
              ))}
          </group>
        </group>
      ))}
    </group>
  );
}
