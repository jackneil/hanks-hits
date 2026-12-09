"use client";
import { getGameAudio, type GameAudioChannel } from "@/shared/lib/audio";

/**
 * The Mudfest Swamp's one alligator (lib/gator.ts has the rules).
 *
 * A friendly American alligator about 3.5 m long: dark olive, bumpy back
 * with rows of osteoderm ridges, a cream belly, a long flat snout, yellow
 * eyes with slit pupils and a tail that sways side to side. It floats with
 * only its eyes, nostrils and back ridges out of the water. Geometry and
 * materials are built once; two levels of detail; nothing new per frame.
 * No collider: the snap is a proximity check, so nothing gets stuck on it.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import { useFrame } from "@react-three/fiber";
import { Detailed } from "@react-three/drei";
import * as THREE from "three";
import { useFourWheeler3dStore } from "../lib/store";
import { useAdventureSession } from "../lib/adventureSession";
import { useActivitiesSession } from "../lib/activitiesSession";
import { useGameContext } from "../lib/gameContext";
import { devHandleEnabled } from "../lib/devParams";
import { MUDFEST_SWAMP, swampPasses } from "../lib/swamp";
import { isOnHillWinch } from "../lib/hillWinch";
import { useWinch, winchBrake } from "../lib/winchSession";
import {
  GATOR_HINT,
  PUSH_NUDGE,
  PUSH_STEP,
  createGator,
  stepGator,
} from "../lib/gator";

const W = MUDFEST_SWAMP.water;
/** Tail segments, nose-to-tip order after the body. */
const TAIL = 5;
/** Splash drops thrown by a snap. */
const SPLASH = 18;
const NO_EVENT = { snap: false, pushX: 0, pushZ: 0 } as const;

/** Shape helpers: unit shapes squashed once into gator parts. */
function ellipsoid(rx: number, ry: number, rz: number, w = 18, h = 12) {
  const g = new THREE.SphereGeometry(1, w, h);
  g.scale(rx, ry, rz);
  return g;
}
/** A flat, tapering snout: a box whose front end is pinched narrow. */
function snout(length: number, back: number, front: number, height: number) {
  const g = new THREE.BoxGeometry(back, height, length, 2, 1, 6);
  const pos = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i) / length + 0.5; // 0 back .. 1 tip
    const w = back + (front - back) * z;
    pos.setX(i, (pos.getX(i) / back) * w);
    // Round the tip a touch.
    if (z > 0.9) pos.setY(i, pos.getY(i) * (1 - (z - 0.9) * 2));
  }
  g.translate(0, 0, length / 2);
  g.computeVertexNormals();
  return g;
}

const WAKE_WIDTH = 2.8;
const WAKE_LENGTH = 4.5;
/**
 * The wake: two soft ripple lines spreading back from the snout in a V, with
 * a fainter ripple inside, fading out behind. White with soft alpha only,
 * and clear (alpha 0) on every edge of the square, so no hard edges show.
 */
function makeWakeTexture(): THREE.DataTexture {
  const w = 64,
    h = 128;
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      // t: 0 at the point of the V (the gator's snout) .. 1 far behind.
      // (Row 0 is v = 0, which the plane puts at its front edge.)
      const t = y / (h - 1);
      const across = Math.abs((x / (w - 1) - 0.5) * 2);
      const spread = 0.06 + 0.82 * t;
      const d = across - spread;
      const line = Math.exp(-((d / 0.07) ** 2)) + 0.45 * Math.exp(-(((d + 0.2) / 0.06) ** 2));
      const fade = Math.pow(1 - t, 1.6) * Math.min(1, t / 0.08);
      const rim = Math.min(1, (1 - across) / 0.12);
      const a = Math.max(0, Math.min(1, line * fade * rim));
      const i = (y * w + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 255;
      data[i + 3] = Math.round(a * 255);
    }
  const tex = new THREE.DataTexture(data, w, h);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function useGatorParts() {
  return useMemo(() => {
    // Bumpy skin: a tiny procedural scale texture (made once).
    const size = 64;
    const data = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const cell = ((x >> 3) + (y >> 3)) % 2;
        const edge = x % 8 === 0 || y % 8 === 0 ? 0.55 : 1;
        const n = (Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1;
        const v = Math.round(255 * edge * (0.82 + cell * 0.1 + Math.abs(n) * 0.08));
        const i = (y * size + x) * 4;
        data[i] = data[i + 1] = data[i + 2] = v;
        data[i + 3] = 255;
      }
    const wakeTexture = makeWakeTexture();
    const scales = new THREE.DataTexture(data, size, size);
    scales.wrapS = scales.wrapT = THREE.RepeatWrapping;
    scales.repeat.set(6, 3);
    scales.needsUpdate = true;

    const mats = {
      back: new THREE.MeshStandardMaterial({ color: "#3f4a26", roughness: 0.85, map: scales, bumpMap: scales, bumpScale: 0.6 }),
      ridge: new THREE.MeshStandardMaterial({ color: "#323b1d", roughness: 0.9, flatShading: true }),
      belly: new THREE.MeshStandardMaterial({ color: "#d9cfa4", roughness: 0.8 }),
      mouth: new THREE.MeshStandardMaterial({ color: "#c98f86", roughness: 0.7 }),
      tooth: new THREE.MeshStandardMaterial({ color: "#f4efdf", roughness: 0.4 }),
      eye: new THREE.MeshStandardMaterial({ color: "#e8c22a", roughness: 0.25, emissive: "#3a2c00", emissiveIntensity: 0.4 }),
      pupil: new THREE.MeshBasicMaterial({ color: "#111111" }),
      nostril: new THREE.MeshBasicMaterial({ color: "#1b1d12" }),
      // Soft ripples only: a fading alpha texture, never darker than the water.
      wake: new THREE.MeshBasicMaterial({
        color: "#eef1e2",
        map: wakeTexture,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
      drop: new THREE.MeshBasicMaterial({ color: "#e6eadb", transparent: true, opacity: 0.7, depthWrite: false }),
    };
    const geos = {
      body: ellipsoid(0.36, 0.17, 0.85),
      belly: ellipsoid(0.33, 0.1, 0.8),
      neck: ellipsoid(0.24, 0.13, 0.32),
      skull: ellipsoid(0.2, 0.1, 0.22),
      upperJaw: snout(0.58, 0.3, 0.13, 0.09),
      lowerJaw: snout(0.56, 0.27, 0.11, 0.06),
      mouth: snout(0.5, 0.22, 0.08, 0.02),
      eyeBump: ellipsoid(0.06, 0.05, 0.07, 10, 8),
      eye: new THREE.SphereGeometry(0.038, 10, 8),
      lid: ellipsoid(0.045, 0.045, 0.045, 10, 8),
      pupil: new THREE.BoxGeometry(0.008, 0.05, 0.01),
      nostril: new THREE.SphereGeometry(0.018, 6, 5),
      noseBump: ellipsoid(0.07, 0.035, 0.06, 10, 6),
      ridge: new THREE.ConeGeometry(0.045, 0.08, 4),
      tooth: new THREE.ConeGeometry(0.012, 0.045, 5),
      leg: new THREE.CapsuleGeometry(0.06, 0.32, 3, 6),
      foot: ellipsoid(0.08, 0.025, 0.1, 8, 6),
      tail: (() => {
        // One tapered segment; each link is scaled smaller toward the tip.
        const g = new THREE.CylinderGeometry(0.2, 0.26, 0.5, 10, 1);
        g.rotateX(Math.PI / 2);
        g.translate(0, 0, -0.25);
        g.scale(1, 0.55, 1);
        return g;
      })(),
      // Far away: one long squashed shape for body and head, one for the tail.
      lowBody: ellipsoid(0.34, 0.16, 1.45, 10, 6),
      lowTail: (() => {
        const g = new THREE.ConeGeometry(0.24, 1.6, 6, 1);
        g.rotateX(-Math.PI / 2);
        g.translate(0, 0, -0.8);
        g.scale(1, 0.5, 1);
        return g;
      })(),
      wake: (() => {
        // Flat on the water: the point of the V at z = 0, trailing back.
        const g = new THREE.PlaneGeometry(WAKE_WIDTH, WAKE_LENGTH);
        g.rotateX(-Math.PI / 2);
        g.translate(0, 0, -WAKE_LENGTH / 2);
        return g;
      })(),
      drop: new THREE.SphereGeometry(0.045, 6, 4),
    };
    return { mats, geos, scales, wakeTexture };
  }, []);
}

/** Osteoderm ridges: rows of little knobs down the back (placed once). */
function Ridges({ geo, mat }: { geo: THREE.BufferGeometry; mat: THREE.Material }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const spots = useMemo(() => {
    const out: [number, number, number, number][] = [];
    for (let i = 0; i < 11; i++) {
      const z = 0.7 - i * 0.14;
      const along = 1 - (z / 0.85) ** 2;
      const top = 0.17 * Math.sqrt(Math.max(0, along));
      for (const x of [-0.16, -0.07, 0.07, 0.16]) out.push([x, top - Math.abs(x) * 0.25, z, Math.abs(x) < 0.1 ? 1 : 0.75]);
    }
    return out;
  }, []);
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    const o = new THREE.Object3D();
    spots.forEach(([x, y, z, s], i) => {
      o.position.set(x, y, z);
      o.scale.setScalar(s);
      o.rotation.set(0, Math.PI / 4, 0);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
  }, [spots]);
  return <instancedMesh ref={ref} args={[geo, mat, spots.length]} />;
}

/** Two rows of teeth along a jaw (points down for the top jaw, up for the bottom). */
function Teeth({ geo, mat, top }: { geo: THREE.BufferGeometry; mat: THREE.Material; top: boolean }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const count = 18;
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    const o = new THREE.Object3D();
    for (let i = 0; i < count; i++) {
      const side = i % 2 ? 1 : -1;
      const k = Math.floor(i / 2) / (count / 2 - 1); // 0 back .. 1 tip
      const half = (top ? 0.3 : 0.27) / 2 + ((top ? 0.13 : 0.11) - (top ? 0.3 : 0.27)) / 2 * k;
      o.position.set(side * (half - 0.015), top ? -0.05 : 0.04, 0.06 + k * 0.48);
      o.rotation.set(top ? Math.PI : 0, 0, 0);
      o.scale.setScalar(0.8 + (i % 3) * 0.15);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
  }, [top]);
  return <instancedMesh ref={ref} args={[geo, mat, count]} />;
}

/** SNAP: a hard click and a wet splash, made on the spot (no sound files). */
function useSnapSound() {
  // A sub-mix on the shared game audio bus, so clips hear it too.
  const channel = useRef<GameAudioChannel | null>(null);
  useEffect(
    () => () => {
      channel.current?.dispose();
      channel.current = null;
    },
    [],
  );
  return () => {
    if (typeof window === "undefined") return;
    if (!channel.current || channel.current.disposed)
      channel.current = getGameAudio()?.channel("four-wheeler-3d:gator") ?? null;
    const bus = channel.current;
    if (!bus) return;
    const c = bus.context;
    const now = c.currentTime;
    // The jaws: a short sharp clack.
    const clack = c.createOscillator(),
      cg = c.createGain();
    clack.type = "square";
    clack.frequency.setValueAtTime(900, now);
    clack.frequency.exponentialRampToValueAtTime(160, now + 0.07);
    cg.gain.setValueAtTime(0.14, now);
    cg.gain.exponentialRampToValueAtTime(0.0005, now + 0.09);
    clack.connect(cg).connect(bus.input);
    clack.start(now);
    clack.stop(now + 0.1);
    // The splash: a burst of filtered noise.
    const len = Math.floor(c.sampleRate * 0.5);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2;
    const noise = c.createBufferSource(),
      f = c.createBiquadFilter(),
      ng = c.createGain();
    noise.buffer = buf;
    f.type = "lowpass";
    f.frequency.setValueAtTime(1800, now);
    f.frequency.exponentialRampToValueAtTime(300, now + 0.45);
    ng.gain.setValueAtTime(0.12, now + 0.02);
    noise.connect(f).connect(ng).connect(bus.input);
    noise.start(now + 0.02);
  };
}

export function Gator() {
  const { playerPos } = useGameContext();
  const { mats, geos, scales, wakeTexture } = useGatorParts();
  useEffect(
    () => () => {
      Object.values(mats).forEach((m) => m.dispose());
      Object.values(geos).forEach((g) => g.dispose());
      scales.dispose();
      wakeTexture.dispose();
    },
    [mats, geos, scales, wakeTexture],
  );
  const state = useRef(createGator());
  const root = useRef<THREE.Group>(null);
  const headPivot = useRef<THREE.Group>(null);
  const jaw = useRef<THREE.Group>(null);
  const lids = useRef<(THREE.Mesh | null)[]>([]);
  const tail = useRef<(THREE.Group | null)[]>([]);
  const lowTail = useRef<THREE.Mesh>(null);
  const wake = useRef<THREE.Mesh>(null);
  const splash = useRef<THREE.InstancedMesh>(null);
  const live = useRef({
    clock: 0,
    drops: Array.from({ length: SPLASH }, () => ({ x: 0, y: -99, z: 0, vx: 0, vy: 0, vz: 0 })),
    player: { x: 0, z: 0 },
    /** Development only: hold still (for a screenshot). */
    frozen: false,
  });
  const snapSound = useSnapSound();
  // Browser checks (development builds only): where it is, and a way to set
  // it down somewhere for a screenshot.
  useEffect(() => {
    if (!devHandleEnabled()) return;
    const w = window as Window & { __fw3dGator?: unknown };
    w.__fw3dGator = {
      state: () => ({ ...state.current }),
      place: (x: number, z: number, heading: number) => {
        Object.assign(state.current, { x, z, heading, tx: x + Math.sin(heading) * 30, tz: z + Math.cos(heading) * 30, phase: "cruise", sink: 0, cooldown: 0 });
      },
      /** Hold a pose still (jaw 0..1), or let it go again with null. */
      hold: (jaw: number | null) => {
        live.current.frozen = jaw !== null;
        if (jaw !== null) Object.assign(state.current, { jaw, phase: jaw > 0 ? "lunge" : "cruise", speed: 0.6 });
      },
    };
    return () => {
      delete w.__fw3dGator;
    };
  }, []);
  const dummy = useMemo(() => new THREE.Object3D(), []);

  useFrame((_, raw) => {
    const dt = Math.min(raw, 0.1);
    const L = live.current;
    L.clock += dt;
    const s = state.current;
    const store = useFourWheeler3dStore.getState();
    const a = store.progress.adventure;
    const riding = store.mode === "vehicle";
    const activeId = a.activeVehicleId ?? "";
    const ride = riding ? a.fleet[activeId] : null;
    const p = playerPos.current;
    L.player.x = p.x;
    L.player.z = p.z;
    const towed =
      winchBrake.rideId !== null || isOnHillWinch(activeId) || useWinch.getState().phase === "attached";
    const ev = L.frozen ? NO_EVENT : stepGator(s, {
      dt,
      player: L.player,
      towed,
      bigRide: Boolean(ride && swampPasses(ride)),
      rand: Math.random,
    });

    if (ev.snap) {
      store.setHint(GATOR_HINT);
      if (store.progress.settings.soundEnabled) snapSound();
      // A gentle push back: a step on foot, a little nudge in a ride.
      if (riding) {
        useActivitiesSession.setState({
          impulse: { x: ev.pushX * PUSH_NUDGE, y: 0.3, z: ev.pushZ * PUSH_NUDGE },
        });
      } else if (store.mode === "foot") {
        const session = useAdventureSession.getState();
        const snap = session.playerSnapshot;
        session.relocate(
          { x: snap.x + ev.pushX * PUSH_STEP, y: snap.y, z: snap.z + ev.pushZ * PUSH_STEP },
          snap.heading,
        );
      }
      // Throw a splash up around the snout.
      const nx = s.x + Math.sin(s.heading) * 1.4,
        nz = s.z + Math.cos(s.heading) * 1.4;
      for (const d of L.drops) {
        const ang = Math.random() * Math.PI * 2,
          sp = 0.8 + Math.random() * 1.8;
        d.x = nx;
        d.y = W + 0.1;
        d.z = nz;
        d.vx = Math.cos(ang) * sp;
        d.vz = Math.sin(ang) * sp;
        d.vy = 2.5 + Math.random() * 2.5;
      }
    }

    // Place and pose the model.
    const g = root.current;
    if (g) {
      const lift = s.phase === "lunge" || s.phase === "turn" ? 0.1 : 0;
      g.position.set(s.x, W - 0.13 - s.sink * 0.75 + lift + Math.sin(L.clock * 1.3) * 0.012, s.z);
      g.rotation.y = s.heading;
    }
    if (headPivot.current) headPivot.current.rotation.x = -(s.jaw * 0.25 + (s.phase === "lunge" ? 0.08 : 0));
    if (jaw.current) jaw.current.rotation.x = s.jaw * 0.75;
    const shut = s.blinkIn < 0 ? 1 : 0;
    for (const lid of lids.current) if (lid) lid.scale.y = 0.2 + shut * 0.85;
    // The tail sways, faster and wider when it hurries.
    const sway = 0.18 + Math.min(1, s.speed / 2) * 0.25,
      rate = 2 + s.speed * 2;
    for (let i = 0; i < TAIL; i++) {
      const seg = tail.current[i];
      if (seg) seg.rotation.y = Math.sin(L.clock * rate - i * 0.75) * sway * (0.5 + i * 0.18);
    }
    if (lowTail.current) lowTail.current.rotation.y = Math.sin(L.clock * rate) * sway;
    // A wake while it swims at the surface.
    if (wake.current) {
      const cruising = s.phase === "cruise" || s.phase === "away";
      (wake.current.material as THREE.MeshBasicMaterial).opacity = cruising ? Math.min(0.5, s.speed * 0.5) * (1 - s.sink) : 0;
      wake.current.visible = cruising && s.sink < 0.9;
      wake.current.position.set(s.x + Math.sin(s.heading) * 1.6, W + 0.02, s.z + Math.cos(s.heading) * 1.6);
      wake.current.rotation.y = s.heading;
    }
    // Splash drops fly up and fall back in.
    const m = splash.current;
    if (m) {
      L.drops.forEach((d, i) => {
        if (d.y > W - 0.2) {
          d.vy -= 9.8 * dt;
          d.x += d.vx * dt;
          d.y += d.vy * dt;
          d.z += d.vz * dt;
        } else d.y = -99;
        dummy.position.set(d.x, d.y, d.z);
        dummy.scale.setScalar(d.y < -50 ? 0 : 1);
        dummy.updateMatrix();
        m.setMatrixAt(i, dummy.matrix);
      });
      m.instanceMatrix.needsUpdate = true;
    }
  });

  // Eye: a bump, the yellow eye, a slit pupil and an eyelid that blinks.
  const eye = (side: number, i: number) => (
    <group key={side} position={[side * 0.11, 0.11, 0.08]}>
      <mesh geometry={geos.eyeBump} material={mats.back} />
      <mesh geometry={geos.eye} material={mats.eye} position={[side * 0.012, 0.03, 0.01]} />
      <mesh geometry={geos.pupil} material={mats.pupil} position={[side * 0.02, 0.03, 0.046]} />
      <mesh
        ref={(mesh) => {
          lids.current[i] = mesh;
        }}
        geometry={geos.lid}
        material={mats.back}
        position={[side * 0.012, 0.06, 0.01]}
        scale={[1, 0.2, 1]}
      />
    </group>
  );

  return (
    <group name="mudfest-gator">
      <group ref={root}>
        <Detailed distances={[0, 45, 160]}>
          {/* Up close: every scale, tooth and blink. */}
          <group>
            <mesh geometry={geos.body} material={mats.back} />
            <mesh geometry={geos.belly} material={mats.belly} position={[0, -0.07, 0]} />
            <Ridges geo={geos.ridge} mat={mats.ridge} />
            {/* Legs tucked back along the sides while it swims. */}
            {[
              [-1, 0.45],
              [1, 0.45],
              [-1, -0.5],
              [1, -0.5],
            ].map(([side, z], i) => (
              <group key={i} position={[side * 0.33, -0.08, z]} rotation={[Math.PI / 2 - 0.2, 0, side * 0.5]}>
                <mesh geometry={geos.leg} material={mats.back} position={[0, -0.16, 0]} />
                <mesh geometry={geos.foot} material={mats.back} position={[0, -0.34, 0.02]} />
              </group>
            ))}
            {/* Neck and head, with the jaw on its own hinge. */}
            <mesh geometry={geos.neck} material={mats.back} position={[0, 0.0, 0.85]} />
            <group ref={headPivot} position={[0, 0.02, 1.05]}>
              <mesh geometry={geos.skull} material={mats.back} position={[0, 0.03, 0.05]} />
              <mesh geometry={geos.upperJaw} material={mats.back} position={[0, 0.02, 0.12]} />
              <mesh geometry={geos.mouth} material={mats.mouth} position={[0, -0.03, 0.14]} />
              <Teeth geo={geos.tooth} mat={mats.tooth} top />
              <mesh geometry={geos.noseBump} material={mats.back} position={[0, 0.07, 0.66]} />
              {[-1, 1].map((side) => (
                <mesh key={side} geometry={geos.nostril} material={mats.nostril} position={[side * 0.03, 0.1, 0.68]} />
              ))}
              {eye(-1, 0)}
              {eye(1, 1)}
              <group ref={jaw} position={[0, -0.04, 0.12]}>
                <mesh geometry={geos.lowerJaw} material={mats.belly} position={[0, -0.03, 0]} />
                <mesh geometry={geos.mouth} material={mats.mouth} position={[0, 0.005, 0.02]} />
                <Teeth geo={geos.tooth} mat={mats.tooth} top={false} />
              </group>
            </group>
            {/* The tail: a chain of links, each smaller toward the tip. */}
            <group position={[0, 0.0, -0.72]}>
              {(() => {
                let node: ReactNode = null;
                for (let i = TAIL - 1; i >= 0; i--) {
                  const k = 1 - i * 0.17;
                  node = (
                    <group
                      key={i}
                      ref={(grp) => {
                        tail.current[i] = grp;
                      }}
                      position={[0, 0, i === 0 ? 0 : -0.5 * (1 - (i - 1) * 0.17)]}
                    >
                      <mesh geometry={geos.tail} material={mats.back} scale={[k, k, 1 - i * 0.08]} />
                      <mesh geometry={geos.ridge} material={mats.ridge} position={[0, 0.13 * k, -0.15]} scale={k} />
                      <mesh geometry={geos.ridge} material={mats.ridge} position={[0, 0.12 * k, -0.38]} scale={k * 0.9} />
                      {node}
                    </group>
                  );
                }
                return node;
              })()}
            </group>
          </group>
          {/* Farther off: two simple shapes. */}
          <group>
            <mesh geometry={geos.lowBody} material={mats.back} position={[0, 0, 0.35]} />
            <mesh ref={lowTail} geometry={geos.lowTail} material={mats.back} position={[0, 0, -0.75]} />
          </group>
          {/* Very far: nothing (it is mostly under water anyway). */}
          <group />
        </Detailed>
      </group>
      <mesh ref={wake} geometry={geos.wake} material={mats.wake} renderOrder={3} />
      <instancedMesh ref={splash} args={[geos.drop, mats.drop, SPLASH]} frustumCulled={false} />
    </group>
  );
}

export default Gator;
