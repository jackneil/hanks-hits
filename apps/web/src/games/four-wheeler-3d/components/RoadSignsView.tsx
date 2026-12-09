"use client";

/**
 * The fork signs (lib/roadSigns.ts): guide boards on posts on the driver's
 * right before every fork, one panel per road with a big arrow, listing every
 * place down that road with its miles. Green rows for stores and towns, brown
 * for fun places, blue for services.
 *
 * Cheap to draw: every label is painted once into one shared atlas texture,
 * and all the signs within SHOW meters of the rider are merged into a single
 * mesh (one draw call). It is rebuilt only when the rider has moved REBUILD
 * meters.
 */

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { DESTINATIONS } from "../lib/destinations";
import {
  SIGN_LAYOUT,
  signHeight,
  signLabel,
  signWidth,
  signsNear,
  type RoadSign,
} from "../lib/roadSigns";
import { useGameContext } from "../lib/gameContext";

const SHOW = 400;
const REBUILD = 60;
const BOTTOM = SIGN_LAYOUT.bottom;

// --- The atlas: white art on clear, coloured per vertex. --------------------
/** Every label on the atlas: one per GPS place. */
const LABELS: { id: string; text: string }[] = DESTINATIONS.map((d) => ({ id: d.id, text: signLabel(d) }));
const ATLAS_W = 2048;
const LABEL = { w: 384, h: 56, perRow: 5 };
// Sized to fit every label, so a new GPS place never runs off the atlas.
const MILES = { w: 96, h: 56, perRow: 21, top: Math.ceil(LABELS.length / LABEL.perRow) * LABEL.h };
const ARROW = { x: 0, y: MILES.top + Math.ceil(99 / MILES.perRow) * MILES.h, s: 128 };
const WHITE = { x: 160, y: ARROW.y + 28, s: 64 };
const ATLAS_H = ARROW.y + ARROW.s;
const LABEL_INDEX = new Map(LABELS.map((l, i) => [l.id, i]));

const COLORS = {
  green: new THREE.Color("#0f6b3a"),
  brown: new THREE.Color("#6b3f1d"),
  blue: new THREE.Color("#1d4f9c"),
  gutter: new THREE.Color("#0b5a30"),
  board: new THREE.Color("#8e9497"),
  post: new THREE.Color("#9aa0a3"),
  text: new THREE.Color("#f7f7f2"),
};

function fitFont(g: CanvasRenderingContext2D, text: string, max: number, start: number) {
  let size = start;
  for (; size > 18; size -= 2) {
    g.font = `bold ${size}px Arial, Helvetica, sans-serif`;
    if (g.measureText(text).width <= max) break;
  }
}

function buildAtlas(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = ATLAS_W;
  c.height = ATLAS_H;
  const g = c.getContext("2d");
  if (!g) return null;
  g.fillStyle = "#ffffff";
  g.textBaseline = "middle";
  LABELS.forEach(({ text }, i) => {
    const x = (i % LABEL.perRow) * LABEL.w,
      y = Math.floor(i / LABEL.perRow) * LABEL.h;
    fitFont(g, text, LABEL.w - 12, 44);
    g.textAlign = "left";
    g.fillText(text, x + 6, y + LABEL.h / 2 + 2);
  });
  for (let k = 1; k <= 99; k++) {
    const i = k - 1;
    const x = (i % MILES.perRow) * MILES.w,
      y = MILES.top + Math.floor(i / MILES.perRow) * MILES.h;
    const text = `${(k / 10).toFixed(1)} mi`;
    fitFont(g, text, MILES.w - 6, 34);
    g.textAlign = "right";
    g.fillText(text, x + MILES.w - 3, y + MILES.h / 2 + 2);
  }
  // One arrow pointing up; quads turn it to the road's real direction.
  {
    const { x, y, s } = ARROW;
    const cx = x + s / 2,
      cy = y + s / 2,
      r = s * 0.44;
    g.beginPath();
    g.moveTo(cx, cy - r);
    g.lineTo(cx + r * 0.78, cy - r * 0.12);
    g.lineTo(cx + r * 0.3, cy - r * 0.12);
    g.lineTo(cx + r * 0.3, cy + r);
    g.lineTo(cx - r * 0.3, cy + r);
    g.lineTo(cx - r * 0.3, cy - r * 0.12);
    g.lineTo(cx - r * 0.78, cy - r * 0.12);
    g.closePath();
    g.fill();
  }
  g.fillRect(WHITE.x, WHITE.y, WHITE.s, WHITE.s);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

type UV = [number, number, number, number];
const uvRect = (x: number, y: number, w: number, h: number): UV => [
  x / ATLAS_W,
  1 - (y + h) / ATLAS_H,
  (x + w) / ATLAS_W,
  1 - y / ATLAS_H,
];
const WHITE_UV: UV = (() => {
  const u = (WHITE.x + WHITE.s / 2) / ATLAS_W,
    v = 1 - (WHITE.y + WHITE.s / 2) / ATLAS_H;
  return [u, v, u, v];
})();
const ARROW_UV = uvRect(ARROW.x, ARROW.y, ARROW.s, ARROW.s);
function labelUV(id: string): UV {
  const i = LABEL_INDEX.get(id) ?? 0;
  return uvRect((i % LABEL.perRow) * LABEL.w, Math.floor(i / LABEL.perRow) * LABEL.h, LABEL.w, LABEL.h);
}
function milesUV(miles: number): UV {
  const i = Math.min(99, Math.max(1, Math.round(miles * 10))) - 1;
  return uvRect((i % MILES.perRow) * MILES.w, MILES.top + Math.floor(i / MILES.perRow) * MILES.h, MILES.w, MILES.h);
}

// --- Geometry -------------------------------------------------------------

class Builder {
  pos: number[] = [];
  nor: number[] = [];
  uv: number[] = [];
  col: number[] = [];
  idx: number[] = [];
  // The current sign's frame.
  private ox = 0;
  private oy = 0;
  private oz = 0;
  private c = 1;
  private s = 0;

  frame(x: number, y: number, z: number, facing: number) {
    this.ox = x;
    this.oy = y;
    this.oz = z;
    this.c = Math.cos(facing);
    this.s = Math.sin(facing);
  }

  /** Local (x right, y up, z toward the reader) to world. */
  private put(lx: number, ly: number, lz: number) {
    this.pos.push(this.ox + lx * this.c + lz * this.s, this.oy + ly, this.oz - lx * this.s + lz * this.c);
  }

  /**
   * A quad in local space from its centre, half sizes, the plane it faces
   * (+z, -z, +x, -x), and an optional turn in its own plane.
   */
  quad(
    cx: number,
    cy: number,
    cz: number,
    hw: number,
    hh: number,
    face: "+z" | "-z" | "+x" | "-x",
    uv: UV,
    color: THREE.Color,
    turn = 0,
  ) {
    const base = this.pos.length / 3;
    const corners: [number, number][] = [
      [-hw, -hh],
      [hw, -hh],
      [hw, hh],
      [-hw, hh],
    ];
    const ct = Math.cos(turn),
      st = Math.sin(turn);
    const uvs: [number, number][] = [
      [uv[0], uv[1]],
      [uv[2], uv[1]],
      [uv[2], uv[3]],
      [uv[0], uv[3]],
    ];
    let n: [number, number, number];
    corners.forEach(([a, b], k) => {
      const ra = a * ct - b * st,
        rb = a * st + b * ct;
      if (face === "+z") this.put(cx + ra, cy + rb, cz);
      else if (face === "-z") this.put(cx - ra, cy + rb, cz);
      else if (face === "+x") this.put(cx, cy + rb, cz - ra);
      else this.put(cx, cy + rb, cz + ra);
      this.uv.push(uvs[k][0], uvs[k][1]);
      this.col.push(color.r, color.g, color.b);
    });
    if (face === "+z") n = [this.s, 0, this.c];
    else if (face === "-z") n = [-this.s, 0, -this.c];
    else if (face === "+x") n = [this.c, 0, -this.s];
    else n = [-this.c, 0, this.s];
    for (let k = 0; k < 4; k++) this.nor.push(...n);
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  /** An upright box (a post). */
  post(cx: number, cz: number, half: number, h: number) {
    this.quad(cx, h / 2, cz + half, half, h / 2, "+z", WHITE_UV, COLORS.post);
    this.quad(cx, h / 2, cz - half, half, h / 2, "-z", WHITE_UV, COLORS.post);
    this.quad(cx + half, h / 2, cz, half, h / 2, "+x", WHITE_UV, COLORS.post);
    this.quad(cx - half, h / 2, cz, half, h / 2, "-x", WHITE_UV, COLORS.post);
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

const L = SIGN_LAYOUT;

function panelHeight(p: RoadSign["panels"][number]): number {
  let h = L.pad * 2;
  for (const r of p.rows) h += r.big ? L.bigRow : L.row;
  return h;
}

function addSign(b: Builder, sign: RoadSign) {
  const W = signWidth();
  const H = signHeight(sign);
  b.frame(sign.x, sign.y, sign.z, sign.facing);
  const top = BOTTOM + H;
  // Two posts and the board behind the panels.
  for (const px of [-W * 0.33, W * 0.33]) b.post(px, -0.1, 0.06, top);
  b.quad(0, BOTTOM + H / 2, 0, W / 2, H / 2, "+z", WHITE_UV, COLORS.board);
  b.quad(0, BOTTOM + H / 2, -0.03, W / 2, H / 2, "-z", WHITE_UV, COLORS.board);

  let y = top;
  for (const p of sign.panels) {
    const ph = panelHeight(p);
    const left = -W / 2;
    // The arrow gutter, arrow at the top.
    b.quad(left + L.gutter / 2, y - ph / 2, 0.01, L.gutter / 2 - 0.02, ph / 2 - 0.02, "+z", WHITE_UV, COLORS.gutter);
    const as = Math.min(L.gutter - 0.12, 0.6) / 2;
    b.quad(left + L.gutter / 2, y - L.pad - as - 0.02, 0.02, as, as, "+z", ARROW_UV, COLORS.text, p.turn);
    const x0 = left + L.gutter + L.pad;
    const rowW = W - L.gutter - L.pad * 2;
    let ry = y - L.pad;
    for (const r of p.rows) {
      const rh = r.big ? L.bigRow : L.row;
      const cy = ry - rh / 2;
      b.quad(x0 + rowW / 2, cy, 0.01, rowW / 2 - 0.02, rh / 2 - 0.02, "+z", WHITE_UV, COLORS[r.color]);
      // Letters about 0.3 m tall (big places a little bigger).
      const th = (r.big ? 0.4 : 0.33) / 2;
      const mw = th * (MILES.w / MILES.h);
      const tw = Math.min(th * (LABEL.w / LABEL.h), (rowW - 0.2 - mw * 2) / 2);
      const lh = tw / (LABEL.w / LABEL.h);
      b.quad(x0 + 0.06 + tw, cy, 0.02, tw, lh, "+z", labelUV(r.id), COLORS.text);
      b.quad(x0 + rowW - 0.06 - mw, cy, 0.02, mw, th, "+z", milesUV(r.miles), COLORS.text);
      ry -= rh;
    }
    y -= ph + L.gap;
  }
}

export function RoadSignsView() {
  const { playerPos } = useGameContext();
  const atlas = useMemo(() => buildAtlas(), []);
  const material = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        map: atlas,
        vertexColors: true,
        alphaTest: 0.5,
        roughness: 0.5,
        metalness: 0.15,
      }),
    [atlas],
  );
  const mesh = useRef<THREE.Mesh>(null);
  const built = useRef<{ x: number; z: number } | null>(null);
  // The signs geometry this view built last. Kept apart from the mesh ref:
  // React clears `mesh.current` before unmount cleanups run, so freeing it
  // through the ref never happened and every mount left one behind.
  const signs = useRef<THREE.BufferGeometry | null>(null);

  useEffect(
    () => () => {
      atlas?.dispose();
      material.dispose();
      signs.current?.dispose();
      signs.current = null;
    },
    [atlas, material],
  );

  useFrame(() => {
    const m = mesh.current;
    if (!m || !atlas) return;
    const p = playerPos.current;
    if (built.current && Math.hypot(p.x - built.current.x, p.z - built.current.z) < REBUILD) return;
    built.current = { x: p.x, z: p.z };
    const b = new Builder();
    for (const sign of signsNear(p.x, p.z, SHOW)) addSign(b, sign);
    const old = m.geometry;
    m.geometry = signs.current = b.geometry();
    old.dispose();
  });

  return (
    <mesh ref={mesh} name="road-signs" material={material} castShadow raycast={() => null}>
      <bufferGeometry />
    </mesh>
  );
}

export default RoadSignsView;
