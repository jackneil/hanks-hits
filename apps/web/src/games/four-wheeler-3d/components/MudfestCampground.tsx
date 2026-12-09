"use client";
/**
 * The Mudfest campground: a gravel loop with eight numbered sites around a
 * log bathhouse, built to look like a real state-park loop.
 *
 * Each site has a tent pad, a numbered post, a picnic table and a stone fire
 * ring; the campers are dome tents with rain flies, guy lines and stakes,
 * canvas cabin tents, and two travel trailers with awnings. Three fires are
 * burning (flickering flames and a little smoke). String lights hang around
 * the bathhouse, a water spigot stands by its corner, and a camp host sign
 * greets you at the entrance spur. Trees ring the pad.
 *
 * Almost everything is baked into a handful of merged meshes that share
 * materials (colors live in the vertices), so the whole campground costs
 * about a dozen draw calls. Fixed colliders let rides bump into the tents,
 * trailers, tables and the bathhouse. Visual only otherwise.
 */
import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { CuboidCollider, RigidBody } from "@react-three/rapier";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { MUDFEST_PADS } from "../lib/mudfest";
import { heightAt } from "../lib/terrain";
import { BATHHOUSE, bathhouseArchitecture } from "./architecture/mudfest";
import { KitMeshes, SolidColliders } from "./architecture/KitMeshes";

const PAD = MUDFEST_PADS.campground;
/** The gravel loop, and how far out the sites sit. */
const LOOP_INNER = 13;
const LOOP_OUTER = 18.5;
const SITE_RADIUS = 21.8;
/** The entrance spur points toward the rest of the park (southeast). */
const SPUR_ANGLE = -Math.PI / 4;

// ---------------------------------------------------------------------------
// Baking: many small parts into one geometry, each with its own color.
// ---------------------------------------------------------------------------

type Part = { g: THREE.BufferGeometry; m: THREE.Matrix4; c: THREE.Color };
class Baker {
  parts: Part[] = [];
  add(g: THREE.BufferGeometry, m: THREE.Matrix4, color: string | THREE.Color) {
    this.parts.push({
      g,
      m: m.clone(),
      c: color instanceof THREE.Color ? color.clone() : new THREE.Color(color),
    });
  }
  build(): THREE.BufferGeometry {
    const ready: THREE.BufferGeometry[] = [];
    for (const { g, m, c } of this.parts) {
      const flat = g.index ? g.toNonIndexed() : g.clone();
      for (const name of Object.keys(flat.attributes))
        if (name !== "position" && name !== "normal" && name !== "uv")
          flat.deleteAttribute(name);
      const count = flat.getAttribute("position").count;
      if (!flat.getAttribute("uv"))
        flat.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(count * 2), 2));
      if (!flat.getAttribute("normal")) flat.computeVertexNormals();
      flat.applyMatrix4(m);
      const colors = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) c.toArray(colors, i * 3);
      flat.setAttribute("color", new THREE.BufferAttribute(colors, 3));
      ready.push(flat);
    }
    const merged = ready.length ? mergeGeometries(ready)! : new THREE.BufferGeometry();
    ready.forEach((r) => r.dispose());
    return merged;
  }
}

const tmpObj = new THREE.Object3D();
/** A transform: position, Euler rotation (XYZ), scale. */
function mat(
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
  sx = 1,
  sy = 1,
  sz = 1,
): THREE.Matrix4 {
  tmpObj.position.set(x, y, z);
  tmpObj.rotation.set(rx, ry, rz);
  tmpObj.scale.set(sx, sy, sz);
  tmpObj.updateMatrix();
  return tmpObj.matrix.clone();
}
/** Parent * child. */
const at = (parent: THREE.Matrix4, child: THREE.Matrix4) =>
  parent.clone().multiply(child);

const UP = new THREE.Vector3(0, 1, 0);
/** A thin rod between two points (a unit-height cylinder stretched along Y). */
function rod(a: THREE.Vector3, b: THREE.Vector3, radius: number): THREE.Matrix4 {
  const dir = b.clone().sub(a);
  const len = dir.length();
  const q = new THREE.Quaternion().setFromUnitVectors(UP, dir.normalize());
  return new THREE.Matrix4().compose(
    a.clone().add(b).multiplyScalar(0.5),
    q,
    new THREE.Vector3(radius, len, radius),
  );
}

/** Little seeded random so the layout is the same every time. */
function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

// Shared primitive shapes.
const BOX = new THREE.BoxGeometry(1, 1, 1);
const CYL = new THREE.CylinderGeometry(1, 1, 1, 10);
const CYL_HI = new THREE.CylinderGeometry(1, 1, 1, 16);
const STONE = new THREE.IcosahedronGeometry(1, 0);
const BLOB = new THREE.IcosahedronGeometry(1, 1);
const CONE = new THREE.ConeGeometry(1, 1, 10);
const TRIANGLE = (() => {
  const s = new THREE.Shape();
  s.moveTo(-0.5, 0);
  s.lineTo(0.5, 0);
  s.lineTo(0, 1);
  s.closePath();
  return new THREE.ShapeGeometry(s);
})();


// ---------------------------------------------------------------------------
// Dome tents: two flexible poles crossing over the top, the nylon pulled
// taut along each pole and sagging a little in the panels between them.
// ---------------------------------------------------------------------------

/** Pole planes sit on the diagonals; panels between them sag inward. */
const DOME_SAG = 0.07;
/**
 * A point on a unit dome (radius 1, height 1) at compass angle `phi`
 * (0 = +X) and elevation fraction `t` (0 at the ground, 1 at the top).
 */
function domePoint(phi: number, t: number, out = new THREE.Vector3(), lift = 0) {
  const theta = t * (Math.PI / 2);
  const sag = DOME_SAG * Math.cos(2 * phi - Math.PI / 2) ** 2 * Math.sin(Math.PI * t);
  const r = 1 - sag + lift;
  return out.set(
    Math.cos(phi) * Math.cos(theta) * r,
    Math.sin(theta) * r,
    Math.sin(phi) * Math.cos(theta) * r,
  );
}
/** The dome surface from `t0` to `t1`, scaled outward by `lift`. */
function domeShell(t0: number, t1: number, lift = 0, around = 40, up = 12) {
  const pos: number[] = [];
  const a = new THREE.Vector3(),
    b = new THREE.Vector3(),
    c = new THREE.Vector3(),
    d = new THREE.Vector3();
  for (let j = 0; j < up; j++) {
    const v0 = t0 + ((t1 - t0) * j) / up,
      v1 = t0 + ((t1 - t0) * (j + 1)) / up;
    for (let i = 0; i < around; i++) {
      const p0 = (i / around) * Math.PI * 2,
        p1 = ((i + 1) / around) * Math.PI * 2;
      domePoint(p0, v0, a, lift);
      domePoint(p1, v0, b, lift);
      domePoint(p0, v1, c, lift);
      domePoint(p1, v1, d, lift);
      pos.push(a.x, a.y, a.z, c.x, c.y, c.z, b.x, b.y, b.z);
      pos.push(b.x, b.y, b.z, c.x, c.y, c.z, d.x, d.y, d.z);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}
const DOME_BODY = domeShell(0, 1);
/** The rainfly: a lighter cap a hair above the body, down to 55% height. */
const DOME_FLY = domeShell(0.45, 1, 0.035);
/** A flat panel from triangles, faces on both sides. */
function sheet(points: THREE.Vector3[][]): THREE.BufferGeometry {
  const pos: number[] = [];
  for (const [a, b, c] of points) {
    pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    pos.push(a.x, a.y, a.z, c.x, c.y, c.z, b.x, b.y, b.z);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

// ---------------------------------------------------------------------------
// Canvas textures (local, no assets).
// ---------------------------------------------------------------------------

function canvasTexture(
  w: number,
  h: number,
  draw: (x: CanvasRenderingContext2D) => void,
  repeat = false,
): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function gravelTexture() {
  const r = rng(7);
  const t = canvasTexture(
    256,
    256,
    (x) => {
      x.fillStyle = "#8b8170";
      x.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 2600; i++) {
        const g = 90 + r() * 90;
        x.fillStyle = `rgb(${g + 10},${g + 2},${g - 12})`;
        const s = 1 + r() * 3;
        x.fillRect(r() * 256, r() * 256, s, s);
      }
      // Two worn wheel tracks.
      x.fillStyle = "rgba(70,62,52,0.25)";
      x.fillRect(60, 0, 30, 256);
      x.fillRect(166, 0, 30, 256);
    },
    true,
  );
  t.repeat.set(10, 10);
  return t;
}

function boardTexture(lines: { text: string; size: number; y: number }[], bg: string) {
  return canvasTexture(512, 256, (x) => {
    x.fillStyle = bg;
    x.fillRect(0, 0, 512, 256);
    // Routed wood-sign border.
    x.strokeStyle = "#e8dcc0";
    x.lineWidth = 8;
    x.strokeRect(14, 14, 484, 228);
    x.fillStyle = "#f3e9cf";
    x.textAlign = "center";
    x.textBaseline = "middle";
    for (const l of lines) {
      x.font = `700 ${l.size}px Georgia, 'Times New Roman', serif`;
      x.fillText(l.text, 256, l.y, 470);
    }
  });
}

function numberAtlas() {
  return canvasTexture(512, 64, (x) => {
    for (let i = 0; i < 8; i++) {
      x.fillStyle = "#2f4a35";
      x.fillRect(i * 64, 0, 64, 64);
      x.strokeStyle = "#e9e0c6";
      x.lineWidth = 3;
      x.strokeRect(i * 64 + 4, 4, 56, 56);
      x.fillStyle = "#f4ecd4";
      x.font = "700 40px Arial, Helvetica, sans-serif";
      x.textAlign = "center";
      x.textBaseline = "middle";
      x.fillText(String(i + 1), i * 64 + 32, 35);
    }
  });
}

// ---------------------------------------------------------------------------
// The layout.
// ---------------------------------------------------------------------------

type SiteKind = "dome" | "cabin" | "camper";
type Site = {
  n: number;
  x: number;
  z: number;
  heading: number;
  kind: SiteKind;
  fabric: string;
  fly: string;
  burning: boolean;
};

const SITE_PLAN: { kind: SiteKind; fabric: string; fly: string; burning: boolean }[] = [
  { kind: "dome", fabric: "#d8d2bd", fly: "#3d6b3f", burning: true },
  { kind: "cabin", fabric: "#c9b48a", fly: "#8a7652", burning: false },
  { kind: "camper", fabric: "#2a7d8c", fly: "#2a7d8c", burning: false },
  { kind: "dome", fabric: "#e4ddc8", fly: "#d8682a", burning: true },
  { kind: "dome", fabric: "#dcd6c4", fly: "#2f5d9c", burning: false },
  { kind: "cabin", fabric: "#7f8a5a", fly: "#5f6942", burning: true },
  { kind: "camper", fabric: "#b8452e", fly: "#b8452e", burning: false },
  { kind: "dome", fabric: "#e0dac6", fly: "#a8322d", burning: false },
];

function makeSites(): Site[] {
  return SITE_PLAN.map((p, i) => {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const x = Math.cos(a) * SITE_RADIUS,
      z = Math.sin(a) * SITE_RADIUS;
    // Local +Z faces in, toward the road.
    return { n: i + 1, x, z, heading: Math.atan2(-x, -z), ...p };
  });
}

/** Height of the ground at a local point, relative to the pad middle. */
function groundAt(lx: number, lz: number, y0: number) {
  return heightAt(PAD.x + lx, PAD.z + lz) - y0;
}

type Built = {
  matte: THREE.BufferGeometry;
  glossy: THREE.BufferGeometry;
  gravel: THREE.BufferGeometry;
  numbers: THREE.BufferGeometry;
  flame: THREE.BufferGeometry;
  fires: THREE.Vector3[];
  bulbs: THREE.Vector3[];
  colliders: { pos: [number, number, number]; half: [number, number, number]; ry: number }[];
  restroomSign: THREE.Matrix4;
  hostSign: THREE.Matrix4;
  /** Which way the bathhouse front faces (radians about +y). */
  bathYaw: number;
};

function buildCampground(y0: number): Built {
  const matte = new Baker(),
    glossy = new Baker(),
    numbers = new Baker(),
    gravel = new Baker();
  const r = rng(42);
  const colliders: Built["colliders"] = [];
  const fires: THREE.Vector3[] = [];
  const wood = (k = 0) =>
    new THREE.Color("#7a5a3a").offsetHSL(0, 0, (r() - 0.5) * 0.08 + k);

  // Gravel loop and entrance spur, a hair above the flattened pad.
  const ring = new THREE.RingGeometry(LOOP_INNER, LOOP_OUTER, 72, 1);
  gravel.add(ring, mat(0, 0.035, 0, -Math.PI / 2), "#ffffff");
  const spurLen = 12;
  const spur = new THREE.PlaneGeometry(5, spurLen);
  const uv = spur.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.14, uv.getY(i) * 0.32);
  const spurMid = LOOP_OUTER - 1 + spurLen / 2;
  gravel.add(
    spur,
    mat(
      Math.cos(SPUR_ANGLE) * spurMid,
      0.036,
      Math.sin(SPUR_ANGLE) * spurMid,
      -Math.PI / 2,
      0,
      -SPUR_ANGLE - Math.PI / 2,
    ),
    "#ffffff",
  );

  // --- The sites ---------------------------------------------------------
  const sites = makeSites();
  for (const s of sites) {
    const S = mat(s.x, 0, s.z, 0, s.heading, 0);
    const local = (x: number, z: number) =>
      new THREE.Vector3(x, 0, z).applyMatrix4(S);
    // Tent pad: crushed limestone with a timber edge.
    matte.add(BOX, at(S, mat(0, 0.04, -1.5, 0, 0, 0, 4.4, 0.08, 4.4)), "#b3a88f");
    for (const [x, z, w, d] of [
      [0, 0.7, 4.6, 0.14],
      [0, -3.7, 4.6, 0.14],
      [2.23, -1.5, 0.14, 4.4],
      [-2.23, -1.5, 0.14, 4.4],
    ])
      matte.add(BOX, at(S, mat(x, 0.07, z, 0, 0, 0, w, 0.14, d)), wood(-0.05));

    // Numbered site post by the road.
    matte.add(BOX, at(S, mat(2.7, 0.55, 2.5, 0, 0, 0, 0.12, 1.1, 0.12)), wood());
    matte.add(CONE, at(S, mat(2.7, 1.15, 2.5, 0, Math.PI / 4, 0, 0.1, 0.1, 0.1)), wood());
    const plate = new THREE.PlaneGeometry(0.22, 0.22);
    const puv = plate.getAttribute("uv");
    for (let i = 0; i < puv.count; i++)
      puv.setX(i, (s.n - 1) / 8 + puv.getX(i) / 8);
    numbers.add(plate, at(S, mat(2.7, 0.88, 2.565)), "#ffffff");

    // Picnic table, turned along the pad edge.
    const T = at(S, mat(-2.9, 0, 1.4, 0, Math.PI / 2, 0));
    for (let k = -2; k <= 2; k++)
      matte.add(BOX, at(T, mat(0, 0.76, k * 0.15, 0, 0, 0, 1.8, 0.045, 0.135)), wood(0.02));
    for (const side of [-1, 1]) {
      for (let k = 0; k < 2; k++)
        matte.add(
          BOX,
          at(T, mat(0, 0.45, side * (0.62 + k * 0.14), 0, 0, 0, 1.8, 0.045, 0.13)),
          wood(0.02),
        );
      for (const end of [-0.68, 0.68]) {
        // A-frame legs and the bench support.
        matte.add(BOX, at(T, mat(end, 0.38, side * 0.32, side * 0.52, 0, 0, 0.07, 0.86, 0.09)), wood(-0.04));
        matte.add(BOX, at(T, mat(end, 0.41, 0, 0, 0, 0, 0.07, 0.07, 1.55)), wood(-0.04));
      }
    }
    colliders.push({
      pos: [local(-2.9, 1.4).x, 0.45, local(-2.9, 1.4).z],
      half: [0.95, 0.45, 0.85],
      ry: s.heading + Math.PI / 2,
    });

    // Fire ring: irregular stones around ash and half-burnt logs.
    const F = at(S, mat(2.5, 0, 0.2));
    matte.add(new THREE.CircleGeometry(0.5, 16), at(F, mat(0, 0.03, 0, -Math.PI / 2)), "#2b2825");
    for (let k = 0; k < 13; k++) {
      const a = (k / 13) * Math.PI * 2;
      const g = 0.38 + r() * 0.18;
      matte.add(
        STONE,
        at(
          F,
          mat(
            Math.cos(a) * 0.62,
            0.08,
            Math.sin(a) * 0.62,
            r() * 3,
            r() * 3,
            r() * 3,
            0.17 + r() * 0.06,
            0.11 + r() * 0.04,
            0.15 + r() * 0.05,
          ),
        ),
        new THREE.Color(g, g * 0.98, g * 0.94),
      );
    }
    for (let k = 0; k < 3; k++)
      matte.add(
        CYL,
        at(F, mat(0, 0.09, 0, 0.25, (k * Math.PI) / 3, Math.PI / 2, 0.055, 0.62, 0.055)),
        s.burning ? "#2a1d14" : "#3a2c20",
      );
    if (s.burning) fires.push(local(2.5, 0.2));

    // The camper.
    const C = at(S, mat(0, 0, -1.5));
    if (s.kind === "dome") {
      // A 4-person dome: about 3.2 x 3.8 m on the ground, 1.3 m tall.
      const sx = 1.6,
        sy = 1.3,
        sz = 1.9;
      const D = at(C, mat(0, 0, 0, 0, 0, 0, sx, sy, sz));
      const onDome = (phi: number, t: number, lift = 0) =>
        domePoint(phi, t, new THREE.Vector3(), lift).applyMatrix4(D);
      const body = new THREE.Color(s.fly);
      const fly = new THREE.Color(s.fly).lerp(new THREE.Color("#f2efe6"), 0.45);
      matte.add(DOME_BODY, D, body);
      // Seams: dark taped lines down the middle of each panel.
      for (const phi of [0, Math.PI / 2, Math.PI, -Math.PI / 2])
        for (let k = 0; k < 8; k++)
          matte.add(
            CYL,
            rod(onDome(phi, k / 8, 0.006), onDome(phi, (k + 1) / 8, 0.006), 0.008),
            body.clone().offsetHSL(0, 0, -0.14),
          );
      // The lighter rainfly over the top, with a hem line at its edge.
      matte.add(DOME_FLY, D, fly);
      for (let k = 0; k < 40; k++)
        matte.add(
          CYL,
          rod(
            onDome((k / 40) * Math.PI * 2, 0.45, 0.036),
            onDome(((k + 1) / 40) * Math.PI * 2, 0.45, 0.036),
            0.012,
          ),
          fly.clone().offsetHSL(0, 0, -0.12),
        );
      // Two flexible poles crossing over the top, corner to corner, with
      // the feet in grommets at the ground.
      for (const phi of [Math.PI / 4, (3 * Math.PI) / 4]) {
        for (let k = -12; k < 12; k++) {
          const t0 = 1 - Math.abs(k) / 12,
            t1 = 1 - Math.abs(k + 1) / 12;
          const a0 = k < 0 ? phi + Math.PI : phi,
            a1 = k + 1 <= 0 ? phi + Math.PI : phi;
          matte.add(
            CYL,
            rod(onDome(a0, t0, 0.05), onDome(a1, t1, 0.05), 0.016),
            "#2c3136",
          );
        }
        for (const a of [phi, phi + Math.PI]) {
          const foot = onDome(a, 0, 0.05);
          matte.add(CYL, mat(foot.x, 0.04, foot.z, 0, 0, 0, 0.03, 0.08, 0.03), "#8c9296");
        }
      }
      // Front door: a D-shaped panel with a zipper, under a vestibule.
      const doorPhi = Math.PI / 2;
      const doorTop = onDome(doorPhi, 0.62, 0.012);
      const doorPts: THREE.Vector3[][] = [];
      for (let k = 0; k < 8; k++) {
        const u0 = k / 8,
          u1 = (k + 1) / 8;
        const e0 = onDome(doorPhi - 0.32 + 0.64 * u0, 0.02 + 0.55 * Math.sin(Math.PI * u0), 0.012);
        const e1 = onDome(doorPhi - 0.32 + 0.64 * u1, 0.02 + 0.55 * Math.sin(Math.PI * u1), 0.012);
        doorPts.push([onDome(doorPhi, 0.02, 0.012), e1, e0]);
      }
      matte.add(sheet(doorPts), new THREE.Matrix4(), body.clone().offsetHSL(0, -0.05, -0.08));
      matte.add(CYL, rod(onDome(doorPhi, 0.02, 0.02), doorTop, 0.01), "#1a1c1e");
      // Vestibule: the fly runs out over the door to two stakes, an A-frame
      // with its door rolled back.
      const apex = onDome(doorPhi, 0.72, 0.045);
      const sideL = onDome(doorPhi - 0.55, 0.45, 0.04),
        sideR = onDome(doorPhi + 0.55, 0.45, 0.04);
      const outL = new THREE.Vector3(-0.75, 0.02, sz + 0.95).applyMatrix4(C),
        outR = new THREE.Vector3(0.75, 0.02, sz + 0.95).applyMatrix4(C);
      const lowL = onDome(doorPhi - 0.55, 0.02, 0.04),
        lowR = onDome(doorPhi + 0.55, 0.02, 0.04);
      matte.add(
        sheet([
          [apex, sideL, outL],
          [sideL, lowL, outL],
          [apex, outR, sideR],
          [sideR, outR, lowR],
        ]),
        new THREE.Matrix4(),
        fly,
      );
      // Rolled-back vestibule door, tied at the apex.
      matte.add(CYL, rod(apex, outR.clone().lerp(apex, 0.25), 0.05), fly.clone().offsetHSL(0, 0, -0.06));
      // Guy lines: vestibule stakes, plus the four pole corners.
      for (const out of [outL, outR])
        matte.add(CYL, mat(out.x, 0.08, out.z, 0, 0, 0.3, 0.012, 0.18, 0.012), "#8c9296");
      for (const a of [Math.PI / 4, (3 * Math.PI) / 4, (5 * Math.PI) / 4, (7 * Math.PI) / 4]) {
        const top = onDome(a, 0.55, 0.05);
        const stake = new THREE.Vector3(
          Math.cos(a) * (sx + 0.9),
          0.02,
          Math.sin(a) * (sz + 0.9),
        ).applyMatrix4(C);
        matte.add(CYL, rod(top, stake, 0.006), "#e6e2d6");
        matte.add(CYL, mat(stake.x, 0.08, stake.z, 0, 0, 0.3, 0.012, 0.18, 0.012), "#8c9296");
      }
      const c0 = local(0, -1.5);
      colliders.push({ pos: [c0.x, 0.6, c0.z], half: [1.6, 0.6, 1.9], ry: s.heading });
    } else if (s.kind === "cabin") {
      const w = 3,
        d = 2.6,
        h = 1.55,
        rise = 0.85;
      matte.add(BOX, at(C, mat(0, h / 2, 0, 0, 0, 0, w, h, d)), s.fabric);
      // Sloped roof panels with a ridge running front to back.
      const slope = Math.atan2(rise, w / 2);
      const run = Math.hypot(rise, w / 2) + 0.12;
      for (const side of [-1, 1])
        matte.add(
          BOX,
          at(C, mat((side * w) / 4, h + rise / 2, 0, 0, 0, -side * slope, run, 0.03, d + 0.3)),
          s.fly,
        );
      for (const zf of [d / 2 + 0.001, -d / 2 - 0.001])
        matte.add(TRIANGLE, at(C, mat(0, h, zf, 0, zf > 0 ? 0 : Math.PI, 0, w, rise, 1)), s.fabric);
      const trim = new THREE.Color(s.fly).offsetHSL(0, 0, -0.08);
      const mesh = "#2f3533";
      // Front: a zippered door, its flap rolled up and tied above it, and a
      // mesh window on each side of the door.
      matte.add(BOX, at(C, mat(0, 0.86, d / 2 + 0.012, 0, 0, 0, 0.92, 1.66, 0.012)), new THREE.Color(s.fabric).offsetHSL(0, 0, -0.07));
      matte.add(BOX, at(C, mat(0, 0.86, d / 2 + 0.02, 0, 0, 0, 0.012, 1.6, 0.008)), "#1a1c1e");
      matte.add(CYL, at(C, mat(0, 1.72, d / 2 + 0.07, 0, 0, Math.PI / 2, 0.07, 0.96, 0.07)), trim);
      for (const tie of [-0.3, 0.3])
        matte.add(BOX, at(C, mat(tie, 1.66, d / 2 + 0.12, 0, 0, 0, 0.025, 0.2, 0.012)), "#1d1d1d");
      for (const side of [-1, 1]) {
        matte.add(BOX, at(C, mat(side * 0.98, 1.0, d / 2 + 0.012, 0, 0, 0, 0.62, 0.5, 0.012)), trim);
        matte.add(BOX, at(C, mat(side * 0.98, 1.0, d / 2 + 0.02, 0, 0, 0, 0.52, 0.4, 0.008)), mesh);
        // Side walls: two framed mesh windows each, flaps rolled above.
        for (const wz of [-0.6, 0.6]) {
          matte.add(BOX, at(C, mat(side * (w / 2 + 0.012), 1.0, wz, 0, 0, 0, 0.012, 0.56, 0.72)), trim);
          matte.add(BOX, at(C, mat(side * (w / 2 + 0.02), 1.0, wz, 0, 0, 0, 0.008, 0.46, 0.62)), mesh);
          matte.add(CYL, at(C, mat(side * (w / 2 + 0.06), 1.33, wz, Math.PI / 2, 0, 0, 0.05, 0.74, 0.05)), trim);
        }
      }
      // Steel frame: corner uprights, eave bars and the ridge pole.
      for (const [px, pz] of [
        [1, 1],
        [-1, 1],
        [1, -1],
        [-1, -1],
      ])
        matte.add(CYL, at(C, mat((px * w) / 2, h / 2, (pz * d) / 2, 0, 0, 0, 0.022, h, 0.022)), "#6f767b");
      matte.add(CYL, at(C, mat(0, h + rise + 0.03, 0, Math.PI / 2, 0, 0, 0.022, d + 0.3, 0.022)), "#6f767b");
      for (const side of [-1, 1])
        matte.add(CYL, at(C, mat((side * w) / 2, h, 0, Math.PI / 2, 0, 0, 0.02, d + 0.3, 0.02)), "#6f767b");
      // Bottom hem, darker where it touches the ground.
      matte.add(BOX, at(C, mat(0, 0.06, 0, 0, 0, 0, w + 0.02, 0.12, d + 0.02)), trim);
      for (const [px, pz] of [
        [1, 1],
        [-1, 1],
        [1, -1],
        [-1, -1],
      ]) {
        const top = new THREE.Vector3((px * w) / 2, h, (pz * d) / 2).applyMatrix4(C);
        const stake = new THREE.Vector3(px * (w / 2 + 0.8), 0.02, pz * (d / 2 + 0.5)).applyMatrix4(C);
        matte.add(CYL, rod(top, stake, 0.006), "#e6e2d6");
      }
      const c0 = local(0, -1.5);
      colliders.push({ pos: [c0.x, 0.9, c0.z], half: [1.6, 0.9, 1.45], ry: s.heading });
    } else {
      // Travel trailer: rounded aluminum body, stripe, windows, door,
      // wheels with fenders, A-frame hitch, propane tanks and an awning.
      const B = at(C, mat(0, 0, 0));
      glossy.add(
        new RoundedBoxGeometry(5.6, 2.2, 2.3, 4, 0.38),
        at(B, mat(0, 1.55, 0)),
        "#ecebe6",
      );
      glossy.add(BOX, at(B, mat(0, 1.15, 0, 0, 0, 0, 5.5, 0.16, 2.33)), s.fabric);
      glossy.add(BOX, at(B, mat(0, 1.38, 0, 0, 0, 0, 5.45, 0.05, 2.34)), s.fabric);
      // Windows (dark glass) on the road side and the front.
      for (const wx of [-1.8, -0.2])
        glossy.add(BOX, at(B, mat(wx, 1.95, 1.16, 0, 0, 0, 0.95, 0.55, 0.02)), "#1b2328");
      glossy.add(BOX, at(B, mat(2.81, 1.9, 0, 0, 0, 0, 0.02, 0.5, 1.5)), "#1b2328");
      glossy.add(BOX, at(B, mat(1.4, 1.35, 1.165, 0, 0, 0, 0.7, 1.75, 0.02)), "#d9d8d2");
      glossy.add(BOX, at(B, mat(1.4, 1.75, 1.18, 0, 0, 0, 0.35, 0.35, 0.01)), "#1b2328");
      matte.add(BOX, at(B, mat(1.4, 0.38, 1.35, 0, 0, 0, 0.6, 0.06, 0.3)), "#5b6064");
      for (const side of [-1, 1]) {
        matte.add(CYL_HI, at(B, mat(-0.3, 0.36, side * 1.02, Math.PI / 2, 0, 0, 0.36, 0.22, 0.36)), "#151617");
        matte.add(CYL_HI, at(B, mat(-0.3, 0.36, side * 1.14, Math.PI / 2, 0, 0, 0.2, 0.02, 0.2)), "#a7acb0");
        // Chunky mud-tire lugs all the way round (every rig at Mudfest is on mud tires).
        for (let k = 0; k < 14; k++) {
          const a = (k / 14) * Math.PI * 2;
          const lug = mat(-0.3 + Math.cos(a) * 0.365, 0.36 + Math.sin(a) * 0.365, side * (1.02 + (k % 2 ? 0.04 : -0.04)), 0, 0, a, 0.07, 0.09, 0.16);
          matte.add(BOX, at(B, lug), "#151617");
        }
        glossy.add(BOX, at(B, mat(-0.3, 0.78, side * 1.13, 0, 0, 0, 1.0, 0.06, 0.1)), "#2c2f33");
        // A-frame tongue to the coupler.
        const a = new THREE.Vector3(2.75, 0.55, side * 0.8).applyMatrix4(B);
        const b = new THREE.Vector3(4.0, 0.55, 0).applyMatrix4(B);
        matte.add(BOX, rod(a, b, 1).multiply(new THREE.Matrix4().makeScale(0.08, 1, 0.1)), "#2a2c2e");
      }
      const jack = new THREE.Vector3(3.7, 0.3, 0).applyMatrix4(B);
      matte.add(CYL, mat(jack.x, 0.3, jack.z, 0, 0, 0, 0.05, 0.6, 0.05), "#25272a");
      for (const pz of [-0.25, 0.25])
        glossy.add(CYL_HI, at(B, mat(3.25, 0.82, pz, 0, 0, 0, 0.16, 0.55, 0.16)), "#f2f2ee");
      glossy.add(BOX, at(B, mat(-0.6, 2.75, 0, 0, 0, 0, 0.8, 0.25, 0.7)), "#dcdcd6");
      // Striped awning on the road side, on two poles.
      for (let k = 0; k < 8; k++)
        matte.add(
          BOX,
          at(B, mat(-2.25 + k * 0.5, 2.38, 2.25, -0.17, 0, 0, 0.5, 0.025, 2.0)),
          k % 2 ? "#f1ede2" : s.fabric,
        );
      for (const px of [-2.3, 1.6])
        matte.add(CYL, at(B, mat(px, 1.12, 3.15, 0, 0, 0, 0.025, 2.24, 0.025)), "#9ca2a6");
      const c0 = local(0.4, -1.5);
      colliders.push({ pos: [c0.x, 1.3, c0.z], half: [3.3, 1.3, 1.25], ry: s.heading });
    }
  }

  // --- The log bathhouse in the middle of the loop ------------------------
  // Built like a real one in architecture/mudfest.ts (log walls, stone
  // footing, men's and women's sides you can walk into); placed below.
  const faceIn = Math.atan2(Math.cos(SPUR_ANGLE), Math.sin(SPUR_ANGLE));
  const H = mat(0, 0, 0, 0, faceIn, 0);
  const { w: W, d: D } = BATHHOUSE;
  const restroomSign = at(H, mat(0, 2.35, D / 2 + 0.025, 0, 0, 0, 1.7, 0.42, 1));

  // String lights on four poles around the bathhouse.
  const poles = [
    [-4.3, 3.4],
    [4.3, 3.4],
    [4.3, -3.4],
    [-4.3, -3.4],
  ].map(([x, z]) => new THREE.Vector3(x, 0, z).applyMatrix4(H));
  const bulbs: THREE.Vector3[] = [];
  for (const p of poles) matte.add(CYL, mat(p.x, 1.65, p.z, 0, 0, 0, 0.07, 3.3, 0.07), wood(-0.08));
  for (let i = 0; i < 4; i++) {
    const a = poles[i],
      b = poles[(i + 1) % 4];
    const pts: THREE.Vector3[] = [];
    for (let k = 0; k <= 12; k++) {
      const t = k / 12;
      pts.push(
        new THREE.Vector3(
          a.x + (b.x - a.x) * t,
          3.15 - 0.55 * (1 - (2 * t - 1) * (2 * t - 1)),
          a.z + (b.z - a.z) * t,
        ),
      );
    }
    for (let k = 0; k < 12; k++) matte.add(CYL, rod(pts[k], pts[k + 1], 0.008), "#1a1a1a");
    for (let k = 1; k < 12; k++) bulbs.push(pts[k].clone().setY(pts[k].y - 0.07));
  }

  // Water spigot by the bathhouse corner.
  const Sp = at(H, mat(W / 2 + 1.0, 0, D / 2 + 0.6));
  matte.add(new THREE.CircleGeometry(0.45, 14), at(Sp, mat(0, 0.04, 0, -Math.PI / 2)), "#8e8a80");
  matte.add(BOX, at(Sp, mat(0, 0.5, 0, 0, 0, 0, 0.1, 1.0, 0.1)), wood());
  matte.add(CYL, at(Sp, mat(0.07, 0.5, 0, 0, 0, 0, 0.022, 0.95, 0.022)), "#7d8287");
  matte.add(CYL, at(Sp, mat(0.07, 0.78, 0.07, Math.PI / 2, 0, 0, 0.022, 0.14, 0.022)), "#7d8287");
  matte.add(
    new THREE.TorusGeometry(0.045, 0.012, 6, 14),
    at(Sp, mat(0.07, 0.86, 0.02, Math.PI / 2, 0, 0)),
    "#b02a20",
  );

  // Camp host sign at the entrance spur.
  const hx = Math.cos(SPUR_ANGLE) * (LOOP_OUTER + 5.5) + Math.cos(SPUR_ANGLE + Math.PI / 2) * 3.6;
  const hz = Math.sin(SPUR_ANGLE) * (LOOP_OUTER + 5.5) + Math.sin(SPUR_ANGLE + Math.PI / 2) * 3.6;
  const signFace = Math.atan2(Math.cos(SPUR_ANGLE), Math.sin(SPUR_ANGLE));
  const HS = mat(hx, 0, hz, 0, signFace, 0);
  for (const px of [-0.85, 0.85])
    matte.add(BOX, at(HS, mat(px, 0.9, 0, 0, 0, 0, 0.14, 1.8, 0.14)), wood(-0.04));
  matte.add(BOX, at(HS, mat(0, 1.45, -0.04, 0, 0, 0, 2.0, 0.85, 0.06)), "#3a2a1c");
  const hostSign = at(HS, mat(0, 1.45, 0.0, 0, 0, 0, 1.9, 0.78, 1));

  // Trees around the pad edge, clear of the entrance spur.
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + r() * 0.2;
    const gapToSpur = Math.abs(Math.atan2(Math.sin(a - SPUR_ANGLE), Math.cos(a - SPUR_ANGLE)));
    if (gapToSpur < 0.32) continue;
    const rad = 30 + r() * 4;
    const x = Math.cos(a) * rad,
      z = Math.sin(a) * rad;
    const y = groundAt(x, z, y0);
    const size = 0.85 + r() * 0.45;
    if (i % 3 !== 1) {
      // Conifer: tapered trunk and layered boughs.
      matte.add(CYL, mat(x, y + 1.4 * size, z, 0, 0, 0, 0.18 * size, 2.8 * size, 0.18 * size), "#4f3a28");
      for (let k = 0; k < 4; k++) {
        const g = new THREE.Color("#2f4a2c").offsetHSL((r() - 0.5) * 0.02, 0, (r() - 0.5) * 0.06 - k * 0.01);
        const rr = (2.3 - k * 0.48) * size;
        matte.add(CONE, mat(x, y + (2.2 + k * 1.35) * size, z, 0, r() * 3, 0, rr, 2.4 * size, rr), g);
      }
    } else {
      // Broadleaf: trunk with a lumpy crown.
      matte.add(CYL, mat(x, y + 1.6 * size, z, 0, 0, 0, 0.22 * size, 3.2 * size, 0.22 * size), "#5a4632");
      for (let k = 0; k < 5; k++) {
        const g = new THREE.Color("#4d6b34").offsetHSL(0, 0, (r() - 0.5) * 0.08);
        matte.add(
          BLOB,
          mat(x + (r() - 0.5) * 2 * size, y + (4 + r() * 1.4) * size, z + (r() - 0.5) * 2 * size, 0, r() * 3, 0, 1.6 * size, 1.25 * size, 1.6 * size),
          g,
        );
      }
    }
  }

  // Flame: three tapered tongues, yellow core to orange tips.
  const flame = new Baker();
  flame.add(CONE, mat(0, 0.32, 0, 0, 0, 0, 0.16, 0.5, 0.16), "#ffb33c");
  flame.add(CONE, mat(0.09, 0.26, 0.04, 0, 0, 0.25, 0.11, 0.38, 0.11), "#ff7a1c");
  flame.add(CONE, mat(-0.08, 0.24, -0.05, 0, 0, -0.3, 0.1, 0.34, 0.1), "#ff8a26");
  flame.add(CONE, mat(0, 0.2, 0, 0, 0, 0, 0.09, 0.22, 0.09), "#fff1a8");

  return {
    matte: matte.build(),
    glossy: glossy.build(),
    gravel: gravel.build(),
    numbers: numbers.build(),
    flame: flame.build(),
    fires,
    bulbs,
    colliders,
    restroomSign,
    hostSign,
    bathYaw: faceIn,
  };
}

const SMOKE_PER_FIRE = 8;
const scratch = new THREE.Object3D();

export function MudfestCampground() {
  const y0 = useMemo(() => heightAt(PAD.x, PAD.z), []);
  const built = useMemo(() => buildCampground(y0), [y0]);
  const bath = useMemo(() => bathhouseArchitecture(), []);
  const mats = useMemo(() => {
    const gravelMap = gravelTexture();
    return {
      matte: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0 }),
      glossy: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.15 }),
      gravel: new THREE.MeshStandardMaterial({
        map: gravelMap,
        roughness: 1,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
      numbers: new THREE.MeshStandardMaterial({ map: numberAtlas(), roughness: 0.7 }),
      restroom: new THREE.MeshStandardMaterial({
        map: boardTexture([{ text: "RESTROOMS", size: 96, y: 132 }], "#3b2a1c"),
        roughness: 0.75,
      }),
      host: new THREE.MeshStandardMaterial({
        map: boardTexture(
          [
            { text: "MUDFEST CAMPGROUND", size: 46, y: 80 },
            { text: "CAMP HOST", size: 70, y: 160 },
            { text: "Check in here", size: 30, y: 215 },
          ],
          "#2f4a35",
        ),
        roughness: 0.75,
      }),
      flame: new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
      }),
      smoke: new THREE.MeshStandardMaterial({
        color: "#9a9893",
        transparent: true,
        opacity: 0.22,
        depthWrite: false,
        roughness: 1,
      }),
      bulb: new THREE.MeshStandardMaterial({
        color: "#fff2c4",
        emissive: "#ffd27a",
        emissiveIntensity: 1.6,
      }),
    };
  }, []);
  const planes = useMemo(() => {
    const p = new THREE.PlaneGeometry(1, 1);
    return { restroom: p.clone().applyMatrix4(built.restroomSign), host: p.clone().applyMatrix4(built.hostSign) };
  }, [built]);
  const flames = useRef<(THREE.Mesh | null)[]>([]);
  const smoke = useRef<THREE.InstancedMesh>(null);
  const bulbs = useRef<THREE.InstancedMesh>(null);
  const smokeGeo = useMemo(() => new THREE.SphereGeometry(1, 8, 6), []);
  const bulbGeo = useMemo(() => new THREE.SphereGeometry(0.045, 8, 6), []);

  useEffect(() => {
    const b = bulbs.current;
    if (b) {
      built.bulbs.forEach((p, i) => {
        scratch.position.copy(p);
        scratch.rotation.set(0, 0, 0);
        scratch.scale.setScalar(1);
        scratch.updateMatrix();
        b.setMatrixAt(i, scratch.matrix);
      });
      b.instanceMatrix.needsUpdate = true;
    }
    return () => {
      for (const g of [built.matte, built.glossy, built.gravel, built.numbers, built.flame, planes.restroom, planes.host, smokeGeo, bulbGeo])
        g.dispose();
      for (const m of Object.values(mats)) {
        const map = (m as THREE.MeshStandardMaterial).map;
        map?.dispose();
        m.dispose();
      }
    };
  }, [built, mats, planes, smokeGeo, bulbGeo]);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    for (let i = 0; i < flames.current.length; i++) {
      const f = flames.current[i];
      if (!f) continue;
      const k = 1 + 0.18 * Math.sin(t * 11 + i * 2.1) + 0.1 * Math.sin(t * 23 + i);
      f.scale.set(1 + 0.08 * Math.sin(t * 7 + i), k, 1 + 0.08 * Math.cos(t * 9 + i));
      f.rotation.y = t * 0.6 + i;
    }
    const s = smoke.current;
    if (s) {
      let n = 0;
      for (const fire of built.fires)
        for (let k = 0; k < SMOKE_PER_FIRE; k++) {
          const life = (t * 0.22 + k / SMOKE_PER_FIRE) % 1;
          scratch.position.set(
            fire.x + Math.sin(t * 0.7 + k) * 0.25 * life + life * 0.6,
            0.6 + life * 3.2,
            fire.z + Math.cos(t * 0.5 + k) * 0.25 * life,
          );
          scratch.scale.setScalar((0.18 + life * 0.55) * (life > 0.85 ? (1 - life) / 0.15 : 1));
          scratch.updateMatrix();
          s.setMatrixAt(n++, scratch.matrix);
        }
      s.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group name="mudfest-campground" position={[PAD.x, y0, PAD.z]}>
      <mesh geometry={built.gravel} material={mats.gravel} receiveShadow />
      <mesh geometry={built.matte} material={mats.matte} castShadow receiveShadow />
      <mesh geometry={built.glossy} material={mats.glossy} castShadow receiveShadow />
      <mesh geometry={built.numbers} material={mats.numbers} />
      <mesh geometry={planes.restroom} material={mats.restroom} />
      <mesh geometry={planes.host} material={mats.host} />
      {built.fires.map((p, i) => (
        <mesh
          key={i}
          ref={(m) => {
            flames.current[i] = m;
          }}
          geometry={built.flame}
          material={mats.flame}
          position={[p.x, 0.05, p.z]}
        />
      ))}
      <instancedMesh
        ref={smoke}
        args={[smokeGeo, mats.smoke, built.fires.length * SMOKE_PER_FIRE]}
        frustumCulled={false}
      />
      <instancedMesh ref={bulbs} args={[bulbGeo, mats.bulb, built.bulbs.length]} />
      <group name="mudfest-bathhouse" rotation={[0, built.bathYaw, 0]}>
        <KitMeshes parts={bath.shell} name="bathhouse-shell" />
        <KitMeshes parts={bath.inside} near={26} name="bathhouse-inside" />
      </group>
      <RigidBody type="fixed" colliders={false}>
        {built.colliders.map((c, i) => (
          <CuboidCollider key={i} args={c.half} position={c.pos} rotation={[0, c.ry, 0]} />
        ))}
        <group rotation={[0, built.bathYaw, 0]}>
          <SolidColliders solids={bath.solids} />
        </group>
      </RigidBody>
    </group>
  );
}

export default MudfestCampground;
