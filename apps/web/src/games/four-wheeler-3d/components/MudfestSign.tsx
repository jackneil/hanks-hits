"use client";
/**
 * The big MUDFEST entrance sign by the road into the mud park.
 *
 * Hank: "Make sure the sign is muddy, and it has a real-life monster truck
 * driving through mud, like what the Mudfest is going to look like."
 *
 * Heavy timber posts hold a riveted steel panel. Across the top, MUDFEST in
 * chunky, scuffed letters; below it, a framed picture of our own monster
 * truck blasting through a mud pit with a rooster tail of mud behind it.
 * Mud is splattered and dripping over everything, and lumps of it sit
 * around the post feet.
 *
 * The picture is not a photo: when the sign first mounts, the real game
 * monster truck model is set up in a small offscreen scene (muddy ground, a
 * wave of mud at the front tires, clods frozen mid-air behind the back
 * ones), rendered ONCE into a texture, and that texture is hung in the
 * frame. All other art is painted on canvases in the browser; nothing is
 * downloaded.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { createPortal, useFrame, useThree } from "@react-three/fiber";
import { CuboidCollider, RigidBody } from "@react-three/rapier";
import { MUDFEST_SIGN } from "../lib/mudfest";
import { heightAt } from "../lib/terrain";
import { tuningFor, wheelRadiusAt } from "../lib/vehicles";
import { VehicleModel } from "./models";
import { WheelModel } from "./models/WheelModel";

// ---------------------------------------------------------------------------
// Sizes (meters, in the sign's own frame: +z faces the road).
// ---------------------------------------------------------------------------

const PANEL_W = 8.6;
const PANEL_H = 3.9;
const PANEL_Y = 3.95; // panel middle above the ground
const POST_X = 4.0;
const POST_H = 6.3;
const POST_SIZE = 0.38;
const PICTURE_W = 4.6;
const PICTURE_H = 2.3;
const PICTURE_Y = PANEL_Y - 0.55;

/** A repeatable random, so the mud lands the same way every time. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// ---------------------------------------------------------------------------
// Canvas art
// ---------------------------------------------------------------------------

/** Brown mud splats, spatter and drips on a canvas. */
function paintMud(
  x: CanvasRenderingContext2D,
  w: number,
  h: number,
  rand: () => number,
  amount: number,
  bias: "edges" | "bottom" | "all",
) {
  const place = () => {
    let px = rand() * w,
      py = rand() * h;
    if (bias === "bottom") py = h * (0.55 + 0.45 * Math.sqrt(rand()));
    if (bias === "edges") {
      const side = Math.floor(rand() * 4);
      const d = rand() * rand() * 0.18;
      if (side === 0) py = d * h;
      if (side === 1) py = h - d * h;
      if (side === 2) px = d * w;
      if (side === 3) px = w - d * w;
    }
    return [px, py];
  };
  for (let i = 0; i < amount; i++) {
    const [px, py] = place();
    const r = (0.012 + rand() * rand() * 0.06) * Math.min(w, h * 2);
    // The splat: a wet dark middle fading to a dry, lighter rim.
    const g = x.createRadialGradient(px, py, 0, px, py, r);
    const a = 0.55 + rand() * 0.4;
    g.addColorStop(0, `rgba(38,24,12,${a})`);
    g.addColorStop(0.55, `rgba(70,46,24,${a * 0.9})`);
    g.addColorStop(1, "rgba(92,66,40,0)");
    x.fillStyle = g;
    x.beginPath();
    // Lumpy outline so it is not a perfect circle.
    const lobes = 7 + Math.floor(rand() * 6);
    for (let k = 0; k <= lobes; k++) {
      const ang = (k / lobes) * Math.PI * 2;
      const rr = r * (0.7 + rand() * 0.5);
      const qx = px + Math.cos(ang) * rr,
        qy = py + Math.sin(ang) * rr;
      if (k === 0) x.moveTo(qx, qy);
      else x.lineTo(qx, qy);
    }
    x.fill();
    // Spatter dots flung out from the splat.
    const dots = 6 + Math.floor(rand() * 14);
    for (let k = 0; k < dots; k++) {
      const ang = rand() * Math.PI * 2,
        dd = r * (1 + rand() * 2.2),
        dr = r * (0.04 + rand() * 0.12);
      x.fillStyle = `rgba(52,34,18,${0.5 + rand() * 0.45})`;
      x.beginPath();
      x.arc(px + Math.cos(ang) * dd, py + Math.sin(ang) * dd, dr, 0, Math.PI * 2);
      x.fill();
    }
    // Drips running down from the bigger splats.
    if (r > 0.03 * Math.min(w, h * 2) || rand() < 0.35) {
      const drips = 1 + Math.floor(rand() * 3);
      for (let k = 0; k < drips; k++) {
        const dx = px + (rand() - 0.5) * r * 1.2,
          len = r * (1.2 + rand() * 4),
          dw = Math.max(2, r * (0.08 + rand() * 0.12));
        const dg = x.createLinearGradient(0, py, 0, py + len);
        dg.addColorStop(0, `rgba(48,30,15,${a})`);
        dg.addColorStop(1, `rgba(48,30,15,${a * 0.35})`);
        x.fillStyle = dg;
        x.fillRect(dx - dw / 2, py, dw, len);
        x.beginPath();
        x.arc(dx, py + len, dw * 0.9, 0, Math.PI * 2);
        x.fill();
      }
    }
  }
}

function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")!] as const;
}

function toTexture(c: HTMLCanvasElement) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** The steel face: scuffed dark metal, rivets, MUDFEST, and lots of mud. */
function panelTexture() {
  const W = 2048,
    H = 930;
  const [c, x] = canvas(W, H);
  const rand = rng(7);
  // Weathered dark steel with streaks.
  const bg = x.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, "#3d4246");
  bg.addColorStop(1, "#2a2e31");
  x.fillStyle = bg;
  x.fillRect(0, 0, W, H);
  for (let i = 0; i < 900; i++) {
    x.fillStyle = `rgba(${rand() < 0.5 ? "255,255,255" : "0,0,0"},${rand() * 0.05})`;
    x.fillRect(rand() * W, rand() * H, 2 + rand() * 60, 1 + rand() * 3);
  }
  // Rust bloom around the edges.
  for (let i = 0; i < 60; i++) {
    const px = rand() < 0.5 ? rand() * W : rand() < 0.5 ? rand() * 80 : W - rand() * 80;
    const py = rand() < 0.5 ? rand() * H : rand() < 0.5 ? rand() * 60 : H - rand() * 60;
    const g = x.createRadialGradient(px, py, 0, px, py, 20 + rand() * 50);
    g.addColorStop(0, "rgba(120,62,28,0.35)");
    g.addColorStop(1, "rgba(120,62,28,0)");
    x.fillStyle = g;
    x.fillRect(px - 80, py - 80, 160, 160);
  }
  // Rivets around the frame.
  const rivet = (px: number, py: number) => {
    const g = x.createRadialGradient(px - 3, py - 3, 1, px, py, 10);
    g.addColorStop(0, "#b9bdbf");
    g.addColorStop(0.6, "#5d6366");
    g.addColorStop(1, "#1b1e20");
    x.fillStyle = g;
    x.beginPath();
    x.arc(px, py, 9, 0, Math.PI * 2);
    x.fill();
  };
  for (let px = 40; px < W; px += 96) {
    rivet(px, 32);
    rivet(px, H - 32);
  }
  for (let py = 128; py < H - 64; py += 96) {
    rivet(32, py);
    rivet(W - 32, py);
  }

  // MUDFEST in big, chunky, scuffed letters.
  const word = "MUDFEST";
  x.textAlign = "center";
  x.textBaseline = "middle";
  x.font = "900 300px Impact, 'Arial Black', 'Helvetica Neue', sans-serif";
  const ty = 205;
  x.lineJoin = "round";
  x.lineWidth = 34;
  x.strokeStyle = "#140c06";
  x.strokeText(word, W / 2, ty, W - 160);
  const fill = x.createLinearGradient(0, ty - 140, 0, ty + 140);
  fill.addColorStop(0, "#ffb347");
  fill.addColorStop(0.5, "#f08a1c");
  fill.addColorStop(1, "#b85a10");
  x.fillStyle = fill;
  x.fillText(word, W / 2, ty, W - 160);
  // A thin cream inline catches the light.
  x.lineWidth = 5;
  x.strokeStyle = "rgba(255,238,200,0.55)";
  x.strokeText(word, W / 2, ty - 4, W - 160);
  // Distress: chips knocked out of the paint, showing steel.
  x.save();
  x.globalCompositeOperation = "source-atop";
  for (let i = 0; i < 1400; i++) {
    x.fillStyle = `rgba(42,46,49,${0.4 + rand() * 0.6})`;
    const px = 140 + rand() * (W - 280),
      py = ty - 140 + rand() * 280;
    x.beginPath();
    x.arc(px, py, 1 + rand() * rand() * 9, 0, Math.PI * 2);
    x.fill();
  }
  x.restore();
  // A small line under it, for the trails and the camping.
  x.font = "800 64px 'Arial Black', 'Helvetica Neue', sans-serif";
  x.fillStyle = "#e9dcc0";
  x.strokeStyle = "#140c06";
  x.lineWidth = 10;
  const sub = "MUD PARK  •  TRAILS  •  HILL CLIMB  •  CAMPING";
  x.strokeText(sub, W / 2, 400, W - 220);
  x.fillText(sub, W / 2, 400, W - 220);

  // Mud thrown all over it, heaviest low down, drips running off the top.
  paintMud(x, W, H, rand, 70, "all");
  paintMud(x, W, H, rand, 90, "bottom");
  for (let i = 0; i < 26; i++) {
    const dx = rand() * W,
      len = 30 + rand() * 160,
      dw = 5 + rand() * 12;
    x.fillStyle = `rgba(46,29,14,${0.6 + rand() * 0.35})`;
    x.fillRect(dx - dw / 2, 0, dw, len);
    x.beginPath();
    x.arc(dx, len, dw * 0.85, 0, Math.PI * 2);
    x.fill();
  }
  return toTexture(c);
}

/** Mud flung over the picture frame edges (transparent in the middle). */
function frameMudTexture() {
  const [c, x] = canvas(1024, 512);
  paintMud(x, 1024, 512, rng(21), 120, "edges");
  return toTexture(c);
}

/** Dark, weathered timber with grain, knots and mud caked up the bottom. */
function postTexture() {
  const [c, x] = canvas(256, 1024);
  const rand = rng(3);
  x.fillStyle = "#4a3624";
  x.fillRect(0, 0, 256, 1024);
  for (let i = 0; i < 140; i++) {
    const px = rand() * 256;
    x.strokeStyle = `rgba(${rand() < 0.6 ? "24,15,8" : "120,92,62"},${0.25 + rand() * 0.35})`;
    x.lineWidth = 1 + rand() * 3;
    x.beginPath();
    x.moveTo(px, 0);
    for (let y = 0; y <= 1024; y += 64)
      x.lineTo(px + Math.sin(y * 0.01 + i) * 4 + (rand() - 0.5) * 3, y);
    x.stroke();
  }
  for (let i = 0; i < 6; i++) {
    const px = 30 + rand() * 196,
      py = rand() * 900;
    x.fillStyle = "rgba(28,17,8,0.8)";
    x.beginPath();
    x.ellipse(px, py, 9 + rand() * 8, 18 + rand() * 14, 0, 0, Math.PI * 2);
    x.fill();
  }
  // Caked mud up the bottom of the post, thinning out as it climbs.
  const mud = x.createLinearGradient(0, 1024, 0, 700);
  mud.addColorStop(0, "rgba(58,38,20,0.95)");
  mud.addColorStop(1, "rgba(58,38,20,0)");
  x.fillStyle = mud;
  x.fillRect(0, 700, 256, 324);
  paintMud(x, 256, 1024, rand, 26, "bottom");
  return toTexture(c);
}

/** Wet mud ground for the picture: dark brown with puddles and ruts. */
function mudGroundTexture() {
  const [c, x] = canvas(512, 512);
  const rand = rng(11);
  x.fillStyle = "#4a321c";
  x.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 500; i++) {
    x.fillStyle = `rgba(${rand() < 0.5 ? "30,19,9" : "96,70,44"},${0.15 + rand() * 0.3})`;
    x.beginPath();
    x.ellipse(rand() * 512, rand() * 512, 4 + rand() * 30, 2 + rand() * 10, rand() * 3, 0, Math.PI * 2);
    x.fill();
  }
  for (let i = 0; i < 10; i++) {
    x.strokeStyle = "rgba(26,16,8,0.5)";
    x.lineWidth = 10 + rand() * 10;
    x.beginPath();
    const y0 = rand() * 512;
    x.moveTo(0, y0);
    x.bezierCurveTo(170, y0 + (rand() - 0.5) * 120, 340, y0 + (rand() - 0.5) * 120, 512, y0);
    x.stroke();
  }
  const t = toTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(6, 6);
  return t;
}

/** Sky for the picture: blue overhead, hazy at the tree line. */
function skyTexture() {
  const [c, x] = canvas(16, 256);
  const g = x.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, "#5f95d0");
  g.addColorStop(0.6, "#a9cbe6");
  g.addColorStop(1, "#dfe8e4");
  x.fillStyle = g;
  x.fillRect(0, 0, 16, 256);
  return toTexture(c);
}

// ---------------------------------------------------------------------------
// The picture: our monster truck in a mud pit, rendered once.
// ---------------------------------------------------------------------------

const ROOST = 420;

/** A lumpy clod shape for the flying mud. */
function clodGeometry() {
  const g = new THREE.IcosahedronGeometry(1, 1);
  const p = g.getAttribute("position");
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    v.multiplyScalar(0.8 + 0.25 * Math.sin(v.x * 4 + v.y * 3) * Math.cos(v.z * 5));
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

function PictureScene() {
  const tuning = useMemo(() => tuningFor("monster"), []);
  const groundTex = useMemo(() => mudGroundTexture(), []);
  const clod = useMemo(() => clodGeometry(), []);
  const roost = useRef<THREE.InstancedMesh>(null);
  const splash = useRef<THREE.InstancedMesh>(null);

  // Where the tires meet the ground, in the truck's own frame.
  const groundY =
    tuning.wheelPositions[0][1] - tuning.suspension.restLength - tuning.wheelRadius;
  // Sit the tires a third of the way into the slop.
  const sink = tuning.wheelRadius * 0.35;

  useEffect(() => {
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    const rand = rng(99);
    const rear = tuning.wheelPositions.slice(2);
    const r = roost.current;
    if (r) {
      // A rooster tail: clods leave the rear tread fast, up and back, and
      // arc over under gravity.
      for (let i = 0; i < ROOST; i++) {
        const w = rear[i % rear.length];
        const t = rand() * 0.75;
        const vx = (rand() - 0.5) * 3 + (w[0] > 0 ? 1.2 : -1.2);
        const vy = 6.5 + rand() * 4;
        const vz = -(7 + rand() * 6);
        dummy.position.set(
          w[0] + vx * t,
          groundY - sink + 0.4 + vy * t - 4.9 * t * t,
          w[2] - tuning.wheelRadius * 0.4 + vz * t,
        );
        dummy.rotation.set(rand() * 6, rand() * 6, rand() * 6);
        const s = 0.03 + rand() * rand() * 0.2;
        dummy.scale.set(s, s * (0.8 + rand() * 0.4), s * (1 + t * 2));
        dummy.updateMatrix();
        r.setMatrixAt(i, dummy.matrix);
        color.set(rand() < 0.5 ? "#2b1a0d" : "#4e341c");
        r.setColorAt(i, color);
      }
      r.instanceMatrix.needsUpdate = true;
      if (r.instanceColor) r.instanceColor.needsUpdate = true;
    }
    const sp = splash.current;
    if (sp) {
      // A bow wave of mud shoved up by the front tires.
      const front = tuning.wheelPositions.slice(0, 2);
      for (let i = 0; i < 160; i++) {
        const w = front[i % 2];
        const ang = (rand() - 0.5) * 2.4 + (w[0] > 0 ? 0.9 : -0.9);
        const out = 0.6 + rand() * 1.8;
        const up = rand() * rand() * 1.6;
        dummy.position.set(
          w[0] + Math.sin(ang) * out,
          groundY - sink + 0.1 + up,
          w[2] + tuning.wheelRadius * 0.6 + Math.cos(ang) * out * 0.7,
        );
        dummy.rotation.set(rand() * 6, rand() * 6, rand() * 6);
        const s = 0.05 + rand() * 0.16;
        dummy.scale.set(s * 1.4, s, s);
        dummy.updateMatrix();
        sp.setMatrixAt(i, dummy.matrix);
        color.set(rand() < 0.5 ? "#33200f" : "#5a3d22");
        sp.setColorAt(i, color);
      }
      sp.instanceMatrix.needsUpdate = true;
      if (sp.instanceColor) sp.instanceColor.needsUpdate = true;
    }
  }, [tuning, groundY, sink]);

  useEffect(
    () => () => {
      groundTex.dispose();
      clod.dispose();
    },
    [groundTex, clod],
  );

  return (
    <>
      <hemisphereLight args={["#cfe3f5", "#4a3620", 0.9]} />
      <directionalLight position={[-6, 10, 8]} intensity={2.4} color="#fff3dc" />
      <directionalLight position={[8, 4, -6]} intensity={0.6} color="#bcd4ff" />
      {/* The mud pit, with a gentle rise behind it for depth. */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, groundY - sink, 0]}>
        <planeGeometry args={[120, 120]} />
        <meshStandardMaterial map={groundTex} color="#8a6a4a" roughness={0.42} />
      </mesh>
      <mesh position={[0, groundY - sink - 2, -60]}>
        <sphereGeometry args={[40, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshStandardMaterial color="#3e5a2e" roughness={1} />
      </mesh>
      <mesh position={[-40, groundY - sink - 4, -70]}>
        <sphereGeometry args={[46, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshStandardMaterial color="#35502a" roughness={1} />
      </mesh>
      {/* Our monster truck, nose up as it charges through. */}
      <group rotation={[-0.06, 0.15, 0.03]}>
        <VehicleModel
          id="monster"
          tuning={tuning}
          paint="#cc2f1c"
          mud={0.85}
          detail="full"
          lightsEnabled
        />
        {tuning.wheelPositions.map((p, i) => (
          <group
            key={i}
            position={[p[0], p[1] - tuning.suspension.restLength, p[2]]}
            rotation={[i < 2 ? 0.4 : -0.6, i < 2 ? 0.18 : 0, 0]}
          >
            <WheelModel radius={wheelRadiusAt(tuning, i)} tread="mud" mud={0.9} />
          </group>
        ))}
        <instancedMesh ref={roost} args={[clod, undefined, ROOST]} frustumCulled={false}>
          <meshStandardMaterial roughness={0.35} />
        </instancedMesh>
        <instancedMesh ref={splash} args={[clod, undefined, 160]} frustumCulled={false}>
          <meshStandardMaterial roughness={0.3} />
        </instancedMesh>
      </group>
    </>
  );
}

/**
 * Renders PictureScene into a texture once, then lets the scene go. Returns
 * the texture the picture panel shows (blank until the first render lands).
 */
function usePictureTexture() {
  const gl = useThree((s) => s.gl);
  const target = useMemo(() => {
    const rt = new THREE.WebGLRenderTarget(1024, 512, {
      samples: 4,
      colorSpace: THREE.SRGBColorSpace,
    });
    rt.texture.generateMipmaps = false;
    rt.texture.minFilter = THREE.LinearFilter;
    return rt;
  }, []);
  const scene = useMemo(() => {
    const s = new THREE.Scene();
    s.background = skyTexture();
    s.fog = new THREE.Fog("#d9e3e0", 40, 110);
    return s;
  }, []);
  const camera = useMemo(() => {
    const c = new THREE.PerspectiveCamera(34, 2, 0.1, 300);
    // Low and to the front-left, so the rooster tail climbs into the sky.
    c.position.set(-9.5, 1.6, 9.5);
    c.lookAt(-0.5, 1.4, -1.2);
    return c;
  }, []);
  const frames = useRef(0);
  const [done, setDone] = useState(false);

  useFrame(() => {
    if (done) return;
    frames.current += 1;
    // Give the models a few frames to build their geometry and materials,
    // then take the picture (twice, so late shaders are in the second one).
    if (frames.current === 4 || frames.current === 12) {
      const previous = gl.getRenderTarget();
      gl.setRenderTarget(target);
      gl.clear();
      gl.render(scene, camera);
      gl.setRenderTarget(previous);
    }
    if (frames.current >= 12) setDone(true);
  });

  useEffect(
    () => () => {
      target.dispose();
      (scene.background as THREE.Texture | null)?.dispose();
    },
    [target, scene],
  );

  return {
    texture: target.texture,
    portal: done ? null : createPortal(<PictureScene />, scene),
  };
}

// ---------------------------------------------------------------------------
// The sign
// ---------------------------------------------------------------------------

/** A few lumps of mud piled at the foot of a post. */
function MudLumps({ x, seed }: { x: number; seed: number }) {
  const lumps = useMemo(() => {
    const rand = rng(seed);
    return Array.from({ length: 7 }, () => ({
      p: [x + (rand() - 0.5) * 1.1, 0.05 + rand() * 0.08, (rand() - 0.5) * 1.1] as const,
      s: [0.18 + rand() * 0.25, 0.08 + rand() * 0.1, 0.16 + rand() * 0.22] as const,
      r: rand() * 3,
    }));
  }, [x, seed]);
  return (
    <>
      {lumps.map((l, i) => (
        <mesh key={i} position={[...l.p]} scale={[...l.s]} rotation={[0, l.r, 0]} castShadow>
          <sphereGeometry args={[1, 10, 7]} />
          <meshStandardMaterial color={i % 2 ? "#3b2614" : "#523720"} roughness={0.45} />
        </mesh>
      ))}
    </>
  );
}

export function MudfestSign() {
  const ground = heightAt(MUDFEST_SIGN.x, MUDFEST_SIGN.z);
  const panel = useMemo(() => panelTexture(), []);
  const frameMud = useMemo(() => frameMudTexture(), []);
  const post = useMemo(() => postTexture(), []);
  const { texture: picture, portal } = usePictureTexture();

  useEffect(
    () => () => {
      panel.dispose();
      frameMud.dispose();
      post.dispose();
    },
    [panel, frameMud, post],
  );

  return (
    <group
      name="mudfest-sign"
      position={[MUDFEST_SIGN.x, ground - 0.15, MUDFEST_SIGN.z]}
      rotation={[0, MUDFEST_SIGN.heading, 0]}
    >
      {portal}
      <RigidBody type="fixed" colliders={false}>
        {[-POST_X, POST_X].map((px) => (
          <CuboidCollider
            key={px}
            args={[POST_SIZE / 2, POST_H / 2, POST_SIZE / 2]}
            position={[px, POST_H / 2, 0]}
          />
        ))}
      </RigidBody>

      {/* Two heavy timber posts and a short middle brace post. */}
      {[-POST_X, POST_X].map((px) => (
        <mesh key={px} position={[px, POST_H / 2, -0.05]} castShadow receiveShadow>
          <boxGeometry args={[POST_SIZE, POST_H, POST_SIZE]} />
          <meshStandardMaterial map={post} roughness={0.9} />
        </mesh>
      ))}
      <mesh position={[0, (PANEL_Y - PANEL_H / 2) / 2, -0.05]} castShadow>
        <boxGeometry args={[0.3, PANEL_Y - PANEL_H / 2, 0.3]} />
        <meshStandardMaterial map={post} roughness={0.9} />
      </mesh>
      {/* Timber cap across the top. */}
      <mesh position={[0, PANEL_Y + PANEL_H / 2 + 0.22, -0.05]} castShadow>
        <boxGeometry args={[PANEL_W + 0.9, 0.3, 0.5]} />
        <meshStandardMaterial map={post} roughness={0.9} />
      </mesh>

      {/* Steel panel: a dark frame, the painted face and a plain back. */}
      <mesh position={[0, PANEL_Y, 0]} castShadow receiveShadow>
        <boxGeometry args={[PANEL_W + 0.24, PANEL_H + 0.24, 0.12]} />
        <meshStandardMaterial color="#24282b" metalness={0.75} roughness={0.5} />
      </mesh>
      <mesh position={[0, PANEL_Y, 0.065]}>
        <planeGeometry args={[PANEL_W, PANEL_H]} />
        <meshStandardMaterial map={panel} metalness={0.35} roughness={0.62} />
      </mesh>

      {/* The picture in its own steel frame, with mud flung over the edges. */}
      <mesh position={[0, PICTURE_Y, 0.1]} castShadow>
        <boxGeometry args={[PICTURE_W + 0.28, PICTURE_H + 0.28, 0.08]} />
        <meshStandardMaterial color="#1b1d1f" metalness={0.7} roughness={0.45} />
      </mesh>
      <mesh position={[0, PICTURE_Y, 0.145]}>
        <planeGeometry args={[PICTURE_W, PICTURE_H]} />
        <meshBasicMaterial map={picture} toneMapped={false} />
      </mesh>
      <mesh position={[0, PICTURE_Y, 0.15]}>
        <planeGeometry args={[PICTURE_W + 0.28, PICTURE_H + 0.28]} />
        <meshStandardMaterial
          map={frameMud}
          transparent
          depthWrite={false}
          roughness={0.5}
        />
      </mesh>

      <MudLumps x={-POST_X} seed={5} />
      <MudLumps x={POST_X} seed={8} />
      <MudLumps x={0} seed={13} />
    </group>
  );
}

export default MudfestSign;
