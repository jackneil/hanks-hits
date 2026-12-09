"use client";
/**
 * Brand badges and nameplates on every ride (lib/brands.ts).
 *
 * Every badge is OUR OWN drawing on a small canvas: an oval with script
 * lettering, a gold bowtie, a stylized T, chrome block letters, a leaping
 * deer in a two-tone shield. No real logo artwork is used.
 *
 * Placement: instead of hand-tuning a spot on twenty different bodies, each
 * badge is fired at the body like a dart. A ray starts in front of the ride
 * at the badge's height and travels backward until it touches the paint;
 * the badge is stuck right there, turned to lie flat on that surface. The
 * same for the tail (from behind) and the nameplates (from each side). So a
 * badge always sits ON the grille, never floating or buried, and it follows
 * the body when a lift kit raises it or the Tesla's real body streams in.
 */
import { useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import {
  FARM_MODEL_BRANDS,
  LAND_BRANDS,
  type BadgeArt,
  type BadgeSpot,
  type SidePlate,
} from "../../lib/brands";

// ---------------------------------------------------------------------------
// DRAWING
// ---------------------------------------------------------------------------

/** Canvas size per shape: wide for lettering, square for emblems. */
function canvasSize(art: BadgeArt): [number, number] {
  switch (art.shape) {
    case "oval":
      return [512, 224];
    case "text":
      return [512, 112];
    case "box":
      return [512, 144];
    case "bowtie":
      return [512, 200];
    case "tesla":
    case "deer":
      return [256, 256];
    case "shield":
      return [224, 256];
  }
}

/** The height of a badge for a given width, from its canvas shape. */
export function badgeAspect(art: BadgeArt): number {
  const [w, h] = canvasSize(art);
  return h / w;
}

/** Fit one line of lettering into a box, biggest size that fits. */
function fitText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxW: number,
  maxH: number,
  style: string,
  family: string,
) {
  let size = maxH;
  ctx.font = `${style} ${size}px ${family}`;
  const w = ctx.measureText(text).width;
  if (w > maxW) size = Math.floor((size * maxW) / w);
  ctx.font = `${style} ${size}px ${family}`;
  return size;
}

const BLOCK = "'Arial Black', 'Helvetica Neue', Arial, sans-serif";
const SCRIPT = "'Snell Roundhand', 'Brush Script MT', 'Segoe Script', Georgia, serif";

function draw(ctx: CanvasRenderingContext2D, art: BadgeArt, w: number, h: number) {
  ctx.clearRect(0, 0, w, h);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  switch (art.shape) {
    case "oval": {
      ctx.beginPath();
      ctx.ellipse(w / 2, h / 2, w / 2 - 8, h / 2 - 8, 0, 0, Math.PI * 2);
      ctx.fillStyle = art.rim;
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(w / 2, h / 2, w / 2 - 22, h / 2 - 20, 0, 0, Math.PI * 2);
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, shade(art.fill, 1.35));
      g.addColorStop(1, shade(art.fill, 0.8));
      ctx.fillStyle = g;
      ctx.fill();
      ctx.fillStyle = art.ink;
      if (art.script) {
        fitText(ctx, art.text, w * 0.66, h * 0.62, "italic 700", SCRIPT);
        ctx.fillText(art.text, w / 2, h / 2 + 4);
      } else {
        fitText(ctx, art.text, w * 0.72, h * 0.34, "900", BLOCK);
        ctx.fillText(art.text, w / 2, h / 2 + 2);
      }
      return;
    }
    case "text": {
      const style = art.italic ? "italic 900" : "900";
      fitText(ctx, art.text, w * 0.94, h * 0.78, style, BLOCK);
      if (art.outline) {
        ctx.lineWidth = 10;
        ctx.strokeStyle = art.outline;
        ctx.strokeText(art.text, w / 2, h / 2 + 3);
      }
      const g = ctx.createLinearGradient(0, h * 0.2, 0, h * 0.8);
      g.addColorStop(0, shade(art.ink, 1.15));
      g.addColorStop(0.5, art.ink);
      g.addColorStop(1, shade(art.ink, 0.72));
      ctx.fillStyle = g;
      ctx.fillText(art.text, w / 2, h / 2 + 3);
      return;
    }
    case "box": {
      ctx.beginPath();
      ctx.roundRect(6, 6, w - 12, h - 12, 18);
      ctx.fillStyle = art.rim ?? art.fill;
      ctx.fill();
      ctx.beginPath();
      ctx.roundRect(16, 16, w - 32, h - 32, 12);
      ctx.fillStyle = art.fill;
      ctx.fill();
      ctx.fillStyle = art.ink;
      fitText(ctx, art.text, w * 0.84, h * 0.6, "900", BLOCK);
      ctx.fillText(art.text, w / 2, h / 2 + 3);
      return;
    }
    case "bowtie": {
      // Two slanted bars crossing: a long one across, a short one up.
      const across = [
        [0.03, 0.34],
        [0.99, 0.34],
        [0.95, 0.66],
        [0.01, 0.66],
      ];
      const up = [
        [0.37, 0.06],
        [0.66, 0.06],
        [0.63, 0.94],
        [0.34, 0.94],
      ];
      const path = (pts: number[][]) => {
        ctx.beginPath();
        pts.forEach(([x, y], i) =>
          i ? ctx.lineTo(x * w, y * h) : ctx.moveTo(x * w, y * h),
        );
        ctx.closePath();
      };
      ctx.lineWidth = 16;
      ctx.strokeStyle = art.rim;
      for (const p of [across, up]) {
        path(p);
        ctx.stroke();
      }
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, shade(art.fill, 1.3));
      g.addColorStop(1, shade(art.fill, 0.78));
      ctx.fillStyle = g;
      for (const p of [across, up]) {
        path(p);
        ctx.fill();
      }
      return;
    }
    case "tesla": {
      const g = ctx.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, shade(art.ink, 1.2));
      g.addColorStop(0.5, art.ink);
      g.addColorStop(1, shade(art.ink, 0.7));
      ctx.fillStyle = g;
      // The bowed cap of the T.
      ctx.beginPath();
      ctx.moveTo(w * 0.06, h * 0.2);
      ctx.quadraticCurveTo(w * 0.5, h * 0.04, w * 0.94, h * 0.2);
      ctx.lineTo(w * 0.9, h * 0.29);
      ctx.quadraticCurveTo(w * 0.5, h * 0.16, w * 0.1, h * 0.29);
      ctx.closePath();
      ctx.fill();
      // The stem, flared under the cap and narrowing to a point.
      ctx.beginPath();
      ctx.moveTo(w * 0.33, h * 0.27);
      ctx.quadraticCurveTo(w * 0.5, h * 0.23, w * 0.67, h * 0.27);
      ctx.lineTo(w * 0.57, h * 0.36);
      ctx.lineTo(w * 0.53, h * 0.96);
      ctx.lineTo(w * 0.47, h * 0.96);
      ctx.lineTo(w * 0.43, h * 0.36);
      ctx.closePath();
      ctx.fill();
      return;
    }
    case "shield": {
      const shieldPath = (inset: number) => {
        ctx.beginPath();
        ctx.moveTo(w * 0.08 + inset, h * 0.08 + inset);
        ctx.lineTo(w * 0.92 - inset, h * 0.08 + inset);
        ctx.quadraticCurveTo(w * 0.94 - inset, h * 0.7, w * 0.5, h * 0.96 - inset);
        ctx.quadraticCurveTo(w * 0.06 + inset, h * 0.7, w * 0.08 + inset, h * 0.08 + inset);
        ctx.closePath();
      };
      shieldPath(0);
      ctx.fillStyle = art.rim;
      ctx.fill();
      shieldPath(12);
      ctx.fillStyle = art.fill;
      ctx.fill();
      ctx.fillStyle = art.ink;
      fitText(ctx, art.text, w * 0.6, h * 0.5, "900", BLOCK);
      ctx.fillText(art.text, w / 2, h * 0.46);
      return;
    }
    case "deer": {
      // A two-tone shield with a leaping deer, drawn from simple strokes.
      ctx.beginPath();
      ctx.roundRect(10, 10, w - 20, h - 20, 28);
      ctx.fillStyle = art.ink;
      ctx.fill();
      ctx.beginPath();
      ctx.roundRect(22, 22, w - 44, h - 44, 20);
      ctx.fillStyle = art.fill;
      ctx.fill();
      ctx.save();
      ctx.translate(w / 2, h / 2 + 6);
      ctx.rotate(-0.35);
      ctx.fillStyle = art.ink;
      ctx.strokeStyle = art.ink;
      ctx.lineCap = "round";
      // Body and neck.
      ctx.beginPath();
      ctx.ellipse(-6, 0, 58, 22, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 16;
      ctx.beginPath();
      ctx.moveTo(40, -8);
      ctx.lineTo(62, -36);
      ctx.stroke();
      // Head.
      ctx.beginPath();
      ctx.ellipse(72, -40, 16, 9, -0.4, 0, Math.PI * 2);
      ctx.fill();
      // Antlers.
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(62, -48);
      ctx.lineTo(48, -80);
      ctx.moveTo(54, -64);
      ctx.lineTo(38, -70);
      ctx.moveTo(66, -50);
      ctx.lineTo(70, -84);
      ctx.moveTo(68, -68);
      ctx.lineTo(84, -78);
      ctx.stroke();
      // Legs: front pair reaching ahead, back pair pushing off.
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.moveTo(34, 10);
      ctx.lineTo(70, 26);
      ctx.lineTo(92, 20);
      ctx.moveTo(26, 14);
      ctx.lineTo(56, 38);
      ctx.moveTo(-46, 8);
      ctx.lineTo(-80, 34);
      ctx.lineTo(-100, 52);
      ctx.moveTo(-40, 14);
      ctx.lineTo(-66, 48);
      ctx.stroke();
      // Tail flick.
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(-60, -8);
      ctx.lineTo(-76, -22);
      ctx.stroke();
      ctx.restore();
      return;
    }
  }
}

/** A hex color made lighter (>1) or darker (<1). */
function shade(hex: string, k: number): string {
  const c = new THREE.Color(hex);
  c.multiplyScalar(k);
  return `#${c.getHexString()}`;
}

const materials = new Map<string, THREE.MeshStandardMaterial>();
/** One shared material per badge design. */
export function badgeMaterial(art: BadgeArt): THREE.MeshStandardMaterial | null {
  if (typeof document === "undefined") return null;
  const key = JSON.stringify(art);
  let m = materials.get(key);
  if (m) return m;
  const [w, h] = canvasSize(art);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  draw(ctx, art, w, h);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  m = new THREE.MeshStandardMaterial({
    name: `badge:${art.shape}`,
    map,
    transparent: true,
    alphaTest: 0.35,
    metalness: art.shape === "text" || art.shape === "tesla" ? 0.55 : 0.25,
    roughness: 0.32,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });
  materials.set(key, m);
  return m;
}

// ---------------------------------------------------------------------------
// PLACEMENT
// ---------------------------------------------------------------------------

export type PlacedBadge = {
  key: string;
  art: BadgeArt;
  width: number;
  position: [number, number, number];
  quaternion: [number, number, number, number];
};

const ray = new THREE.Raycaster();
const UP = new THREE.Vector3(0, 1, 0);

/** The body meshes under `root` a badge may stick to. */
function bodyMeshes(root: THREE.Object3D, skip: THREE.Object3D): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  root.traverse((child) => {
    if (child === skip) return;
    let hidden = false;
    for (let o: THREE.Object3D | null = child; o && o !== root; o = o.parent)
      // A rider is not the body: a badge aimed at a bike's tank would
      // otherwise land on the rider's chest and float there.
      if (!o.visible || o === skip || RIDER_GROUPS.has(o.name)) hidden = true;
    if (hidden || !(child instanceof THREE.Mesh)) return;
    // The showroom car's cabin is never a place for a badge.
    if (/^Interior/.test(child.name)) return;
    if (!child.geometry?.attributes?.position) return;
    out.push(child);
  });
  return out;
}

/** Groups that hold people, never body panels (RiderModel.tsx, People.tsx). */
const RIDER_GROUPS = new Set(["helmeted-trail-rider"]);

/**
 * Stick every badge of one ride onto its body. `root` holds the body meshes;
 * all positions come back in root-local meters.
 */
export function placeBadges(
  id: string,
  root: THREE.Object3D,
  skip: THREE.Object3D,
  /** A farm store model's own badges (lib/brands.ts FARM_MODEL_BRANDS). */
  model?: string,
): PlacedBadge[] {
  const brand = (model && FARM_MODEL_BRANDS[model]) || LAND_BRANDS[id];
  if (!brand) return [];
  root.updateWorldMatrix(true, true);
  const meshes = bodyMeshes(root, skip);
  if (!meshes.length) return [];
  const toLocal = root.matrixWorld.clone().invert();
  const box = new THREE.Box3();
  const part = new THREE.Box3();
  const m = new THREE.Matrix4();
  for (const mesh of meshes) {
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    m.multiplyMatrices(toLocal, mesh.matrixWorld);
    box.union(part.copy(mesh.geometry.boundingBox!).applyMatrix4(m));
  }
  if (box.isEmpty()) return [];
  const size = box.getSize(new THREE.Vector3());
  const out: PlacedBadge[] = [];

  /** Fire a ray in root-local space; the first body hit, as position + normal. */
  const fire = (from: THREE.Vector3, dir: THREE.Vector3) => {
    const o = from.clone().applyMatrix4(root.matrixWorld);
    const d = dir.clone().transformDirection(root.matrixWorld);
    ray.set(o, d);
    ray.far = 50;
    const hit = ray.intersectObjects(meshes, false)[0];
    if (!hit?.face) return null;
    const normal = hit.face.normal
      .clone()
      .applyMatrix3(new THREE.Matrix3().getNormalMatrix(hit.object.matrixWorld))
      .transformDirection(toLocal);
    // A badge faces back the way the ray came; flip a normal that points in.
    if (normal.dot(dir) > 0) normal.negate();
    return { point: hit.point.clone().applyMatrix4(toLocal), normal };
  };

  const stick = (
    key: string,
    spot: BadgeSpot,
    from: (dy: number, dz: number) => THREE.Vector3,
    dir: THREE.Vector3,
  ) => {
    // Try the asked-for spot first, then a few close by, so a thin bike
    // tube or a grille slot does not lose the badge.
    for (const [dy, dz] of [
      [0, 0],
      [0.04, 0],
      [-0.04, 0],
      [0, 0.05],
      [0, -0.05],
      [0.08, 0],
      [-0.08, 0],
      [0.04, 0.08],
      [-0.04, -0.08],
    ]) {
      const hit = fire(from(dy, dz), dir);
      if (!hit) continue;
      const n = hit.normal;
      // Lie flat on the surface, upright, a hair proud of the paint.
      const look = new THREE.Matrix4().lookAt(n, new THREE.Vector3(), UP);
      const q = new THREE.Quaternion().setFromRotationMatrix(look);
      const p = hit.point.addScaledVector(n, 0.006);
      out.push({
        key,
        art: spot.art,
        width: spot.width,
        position: [p.x, p.y, p.z],
        quaternion: [q.x, q.y, q.z, q.w],
      });
      return;
    }
  };

  const yAt = (at: number) => box.min.y + size.y * at;
  const zMid = (box.min.z + box.max.z) / 2;
  if (brand.front) {
    const f = brand.front;
    stick(
      "front",
      f,
      (dy) => new THREE.Vector3(f.x ?? 0, yAt(f.at) + dy * size.y, box.max.z + 1),
      new THREE.Vector3(0, 0, -1),
    );
  }
  if (brand.rear) {
    const r = brand.rear;
    stick(
      "rear",
      r,
      (dy) => new THREE.Vector3(r.x ?? 0, yAt(r.at) + dy * size.y, box.min.z - 1),
      new THREE.Vector3(0, 0, 1),
    );
  }
  (brand.sides ?? []).forEach((plate: SidePlate, i) => {
    for (const side of [1, -1]) {
      stick(
        `side${i}:${side}`,
        plate,
        (dy, dz) =>
          new THREE.Vector3(
            side * (box.max.x + 1),
            yAt(plate.at) + dy * size.y,
            zMid + plate.along * size.z * 0.45 + dz * size.z,
          ),
        new THREE.Vector3(-side, 0, 0),
      );
    }
  });
  return out;
}

/** How many body meshes there are and how big: changes when the body does. */
function signature(root: THREE.Object3D, skip: THREE.Object3D): string {
  let n = 0;
  root.traverse((c) => {
    if (c !== skip && c instanceof THREE.Mesh && c.visible) n++;
  });
  return String(n);
}

/**
 * The badges of one ride. Mount it as a sibling of the ride's body model:
 * it sticks itself onto whatever body its parent group holds.
 */
export function VehicleBadges({ id, model }: { id: string; model?: string }) {
  const group = useRef<THREE.Group>(null);
  const [placed, setPlaced] = useState<PlacedBadge[]>([]);
  const seen = useRef({ sig: "", wait: 0 });
  const brand = (model && FARM_MODEL_BRANDS[model]) || LAND_BRANDS[id];
  useFrame((_, dt) => {
    const g = group.current,
      root = g?.parent;
    if (!g || !root || !brand) return;
    const s = seen.current;
    s.wait -= dt;
    if (s.wait > 0) return;
    // Check again in a second: a streamed-in body or a lift kit moves things.
    s.wait = 1 + Math.random() * 0.5;
    const sig = signature(root, g);
    if (sig === s.sig) return;
    s.sig = sig;
    setPlaced(placeBadges(id, root, g, model));
  });
  return (
    <group ref={group} name={`badges-${id}`}>
      {placed.map((b) => (
        <Badge key={b.key} badge={b} />
      ))}
    </group>
  );
}

function Badge({ badge }: { badge: PlacedBadge }) {
  const material = useMemo(() => badgeMaterial(badge.art), [badge.art]);
  if (!material) return null;
  return (
    <mesh
      position={badge.position}
      quaternion={badge.quaternion}
      material={material}
      renderOrder={2}
    >
      <planeGeometry args={[badge.width, badge.width * badgeAspect(badge.art)]} />
    </mesh>
  );
}
