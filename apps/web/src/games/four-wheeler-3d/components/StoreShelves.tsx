"use client";

/**
 * The stocked shelves inside the hub shops.
 *
 * Hank wanted the stuff a shop sells to actually be ON shelves, so this draws
 * every shelf-sized item in the catalog: a package with its emoji and name on
 * the front, a price tag on the shelf edge, and a simple silhouette for the
 * bigger goods (rods, bows, saddles, buckets, targets).
 *
 * It is static scenery, and it is built for a crowd. Everything in one shop is
 * baked once into a handful of objects: one merged mesh for the shelving, one
 * instanced mesh for the boxy packages, one for the round ones, one merged
 * mesh for the silhouettes and one merged mesh for every label, all sharing a
 * single canvas atlas. That is five draw calls per shop, however many hundreds
 * of items are on the shelves. The layout, and the rule that a doorway and the
 * walk-in lane stay clear, lives in `lib/storeShelves.ts`.
 */

import { memo, useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import type { ThreeEvent } from "@react-three/fiber";
import { CuboidCollider, RigidBody } from "@react-three/rapier";

import {
  SHELF_STORES,
  SHELF_UNIT,
  layoutStore,
  resolveUnits,
  shelfGoodsFor,
  type PlacedGood,
  type ShelfShape,
} from "../lib/storeShelves";
import { useAdventureSession } from "../lib/adventureSession";
import { useFourWheeler3dStore } from "../lib/store";
import { bar, combine, rounded } from "./models/modelGeometry";

/** Flat size of every package: [width (x), height (y), depth (z)]. */
export const SHAPE_SIZE: Record<ShelfShape, [number, number, number]> = {
  box: [0.24, 0.26, 0.2],
  bag: [0.24, 0.21, 0.2],
  crate: [0.5, 0.3, 0.28],
  can: [0.19, 0.22, 0.19],
  bottle: [0.15, 0.32, 0.15],
  bucket: [0.28, 0.3, 0.28],
  rod: [1.04, 0.09, 0.09],
  bow: [0.75, 0.5, 0.08],
  saddle: [0.62, 0.34, 0.34],
  target: [0.34, 0.34, 0.06],
};

export const BOXY: ShelfShape[] = ["box", "bag", "crate"];
export const ROUND: ShelfShape[] = ["can", "bottle"];

/** Add a flat color to a geometry so many of them can merge into one mesh. */
function tint(geometry: THREE.BufferGeometry, color: THREE.Color) {
  const count = geometry.attributes.position.count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = color.r;
    colors[i * 3 + 1] = color.g;
    colors[i * 3 + 2] = color.b;
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return geometry;
}

/** The silhouette for one of the bigger goods, built at the origin. */
export function silhouette(shape: ShelfShape): THREE.BufferGeometry[] {
  if (shape === "rod")
    return [
      // A rod lying along the shelf, with a reel bump near one end.
      bar([-0.52, 0.035, 0], [0.52, 0.045, 0], 0.018, 0.008),
      rounded([0.1, 0.09, 0.09], [-0.3, 0.07, 0], 0.03),
      rounded([0.16, 0.03, 0.03], [-0.42, 0.05, 0], 0.01),
    ];
  if (shape === "bow") {
    const limb = new THREE.TorusGeometry(0.3, 0.018, 6, 20, Math.PI * 1.1)
      .rotateZ(Math.PI * 0.45)
      .translate(0, 0.3, 0);
    return [limb, bar([-0.24, 0.04, 0], [-0.24, 0.56, 0], 0.006)];
  }
  if (shape === "saddle")
    return [
      rounded([0.52, 0.16, 0.3], [0, 0.12, 0], 0.07),
      rounded([0.14, 0.16, 0.2], [-0.2, 0.22, 0], 0.05),
      rounded([0.1, 0.11, 0.24], [0.24, 0.2, 0], 0.04),
      rounded([0.34, 0.04, 0.36], [0, 0.05, 0.02], 0.02),
    ];
  if (shape === "bucket")
    return [
      bar([0, 0.01, 0], [0, 0.29, 0], 0.1, 0.14),
      new THREE.TorusGeometry(0.14, 0.012, 6, 16)
        .rotateX(Math.PI / 2)
        .translate(0, 0.29, 0),
    ];
  // target: a small round face on a little foot.
  return [
    new THREE.CylinderGeometry(0.16, 0.16, 0.04, 18)
      .rotateX(Math.PI / 2)
      .translate(0, 0.2, 0),
    rounded([0.2, 0.04, 0.14], [0, 0.02, 0], 0.01),
  ];
}

/**
 * One steel gondola unit, the kind every hardware and farm store uses:
 * slotted uprights, a pegboard back, a kick plate, and shelves with a
 * price-tag channel on the front lip.
 */
function unitFrame(heading: number, x: number, y: number, z: number) {
  const { width: w, depth: d, height: h, levels } = SHELF_UNIT;
  const parts: THREE.BufferGeometry[] = [
    rounded([0.05, h, 0.06], [-w / 2 + 0.025, h / 2, -d / 2 + 0.06], 0.01),
    rounded([0.05, h, 0.06], [w / 2 - 0.025, h / 2, -d / 2 + 0.06], 0.01),
    rounded([w - 0.06, h - 0.1, 0.02], [0, h / 2 + 0.05, -d / 2 + 0.04], 0.005),
    rounded([w, 0.12, d - 0.04], [0, 0.06, 0], 0.01),
    rounded([w, 0.04, d], [0, h - 0.02, 0], 0.01),
  ];
  for (const s of [-1, 1])
    parts.push(rounded([0.03, 0.05, d - 0.06], [s * (w / 2 - 0.03), 0.16, 0], 0.005));
  for (const level of levels) {
    parts.push(rounded([w - 0.06, 0.025, d - 0.06], [0, level, 0], 0.005));
    parts.push(rounded([w - 0.06, 0.05, 0.015], [0, level - 0.01, d / 2 - 0.03], 0.004));
    for (const s of [-1, 1])
      parts.push(rounded([0.02, 0.03, d - 0.08], [s * (w / 2 - 0.06), level - 0.025, 0], 0.004));
  }
  return parts.map((p) => p.rotateY(heading).translate(x, y, z));
}

/** Cell size in the label atlas. Eight across, however many rows it takes. */
const ATLAS_COLUMNS = 8;
const CELL_WIDTH = 256;
const CELL_HEIGHT = 128;
/** The bottom strip of a cell is the price tag; the rest is the item label. */
const PRICE_STRIP = 40;

type Atlas = {
  texture: THREE.CanvasTexture;
  /** Where each offer's cell sits, in uv space. */
  cells: Map<string, { u0: number; v0: number; u1: number; v1: number }>;
};

/** One canvas per shop, rasterized once with the device's own system font. */
function buildAtlas(storeId: string): Atlas {
  const goods = shelfGoodsFor(storeId);
  const rows = Math.max(1, Math.ceil(goods.length / ATLAS_COLUMNS));
  const canvas = document.createElement("canvas");
  canvas.width = ATLAS_COLUMNS * CELL_WIDTH;
  canvas.height = rows * CELL_HEIGHT;
  const c = canvas.getContext("2d")!;
  const cells: Atlas["cells"] = new Map();
  goods.forEach((good, i) => {
    const col = i % ATLAS_COLUMNS;
    const row = Math.floor(i / ATLAS_COLUMNS);
    const x = col * CELL_WIDTH;
    const y = row * CELL_HEIGHT;
    c.fillStyle = "#f7f1df";
    c.fillRect(x, y, CELL_WIDTH, CELL_HEIGHT);
    c.fillStyle = good.color;
    c.fillRect(x, y, CELL_WIDTH, 8);
    // Emoji on the left, the name beside it, the price on its own strip.
    c.textBaseline = "middle";
    c.textAlign = "center";
    c.font = "48px Arial, Helvetica, sans-serif";
    c.fillText(good.emoji, x + 42, y + 44);
    c.textAlign = "left";
    c.fillStyle = "#2b3a33";
    c.font = "700 27px Arial, Helvetica, sans-serif";
    const words = good.label.split(" ");
    const lines: string[] = [];
    let line = "";
    for (const word of words) {
      const next = line ? `${line} ${word}` : word;
      if (c.measureText(next).width > 168 && line) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    if (line) lines.push(line);
    const shown = lines.slice(0, 2);
    shown.forEach((text, j) =>
      c.fillText(text, x + 78, y + 44 + (j - (shown.length - 1) / 2) * 30, 172),
    );
    c.fillStyle = "#2f4a3c";
    c.fillRect(x, y + CELL_HEIGHT - PRICE_STRIP, CELL_WIDTH, PRICE_STRIP);
    c.fillStyle = "#fff4dc";
    c.textAlign = "center";
    c.font = "800 30px Arial, Helvetica, sans-serif";
    c.fillText(
      `$${good.price.toLocaleString("en-US")}`,
      x + CELL_WIDTH / 2,
      y + CELL_HEIGHT - PRICE_STRIP / 2,
      CELL_WIDTH - 16,
    );
    cells.set(good.offerId, {
      u0: x / canvas.width,
      u1: (x + CELL_WIDTH) / canvas.width,
      // Canvas y runs down, uv runs up.
      v0: 1 - (y + CELL_HEIGHT) / canvas.height,
      v1: 1 - y / canvas.height,
    });
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return { texture, cells };
}

/** A label quad that reads one window of an atlas cell. */
function labelQuad(
  width: number,
  height: number,
  cell: { u0: number; v0: number; u1: number; v1: number },
  /** Which slice of the cell to show, top of the cell being 1. */
  window: { from: number; to: number },
) {
  const plane = new THREE.PlaneGeometry(width, height);
  const uv = plane.attributes.uv as THREE.BufferAttribute;
  const spanV = cell.v1 - cell.v0;
  for (let i = 0; i < uv.count; i++) {
    const u = uv.getX(i);
    const v = uv.getY(i);
    uv.setXY(
      i,
      cell.u0 + u * (cell.u1 - cell.u0),
      cell.v0 + (window.from + v * (window.to - window.from)) * spanV,
    );
  }
  uv.needsUpdate = true;
  return plane;
}

type Instance = { matrix: THREE.Matrix4; color: THREE.Color };
type StoreBuild = {
  storeId: string;
  frames: THREE.BufferGeometry;
  shapes?: THREE.BufferGeometry;
  labels?: THREE.BufferGeometry;
  atlas: Atlas;
  boxes: Instance[];
  rounds: Instance[];
  units: ReturnType<typeof resolveUnits>;
  /** Every package in world space, so a tap can find what was tapped. */
  goods: PlacedGood[];
};

const buildCache = new Map<string, StoreBuild>();

function buildStore(storeId: string): StoreBuild {
  const units = resolveUnits(storeId);
  const goods = layoutStore(storeId);
  const atlas = buildAtlas(storeId);
  const frames: THREE.BufferGeometry[] = [];
  for (const unit of units)
    frames.push(...unitFrame(unit.heading, unit.x, unit.y, unit.z));
  const shapes: THREE.BufferGeometry[] = [];
  const labels: THREE.BufferGeometry[] = [];
  const boxes: Instance[] = [];
  const rounds: Instance[] = [];
  const color = new THREE.Color();
  for (const good of goods) {
    const [w, h, d] = SHAPE_SIZE[good.shape];
    color.set(good.color);
    if (BOXY.includes(good.shape) || ROUND.includes(good.shape)) {
      const matrix = new THREE.Matrix4()
        .makeRotationY(good.heading)
        .setPosition(good.x, good.y + h / 2, good.z);
      matrix.scale(new THREE.Vector3(w, h, d));
      (BOXY.includes(good.shape) ? boxes : rounds).push({
        matrix,
        color: color.clone(),
      });
    } else {
      for (const part of silhouette(good.shape))
        shapes.push(
          tint(
            part.rotateY(good.heading).translate(good.x, good.y, good.z),
            color,
          ),
        );
    }
    const cell = atlas.cells.get(good.offerId);
    if (!cell) continue;
    // Facing direction of the shelf front, so labels face the shopper.
    const fx = Math.sin(good.heading);
    const fz = Math.cos(good.heading);
    const labelW = Math.min(w * 0.92, 0.42);
    const label = labelQuad(labelW, labelW * 0.46, cell, {
      from: PRICE_STRIP / CELL_HEIGHT,
      to: 1,
    });
    label
      .rotateY(good.heading)
      .translate(
        good.x + fx * (d / 2 + 0.006),
        good.y + h * 0.62,
        good.z + fz * (d / 2 + 0.006),
      );
    labels.push(label);
    if (good.leading) {
      // One price tag per item, clipped onto the front edge of the shelf.
      const tag = labelQuad(0.3, 0.085, cell, {
        from: 0,
        to: PRICE_STRIP / CELL_HEIGHT,
      });
      const edge = SHELF_UNIT.depth / 2 - 0.02;
      tag
        .rotateY(good.heading)
        .translate(good.x + fx * edge, good.y - 0.06, good.z + fz * edge);
      labels.push(tag);
    }
  }
  return {
    storeId,
    units,
    atlas,
    boxes,
    rounds,
    goods,
    frames: combine(frames),
    shapes: shapes.length ? combine(shapes) : undefined,
    labels: labels.length ? combine(labels) : undefined,
  };
}

function storeBuild(storeId: string) {
  const cached = buildCache.get(storeId);
  if (cached) return cached;
  const built = buildStore(storeId);
  buildCache.set(storeId, built);
  return built;
}

/** One shared unit cube and cylinder, scaled per package by the instance matrix. */
const BOX_GEOMETRY = new THREE.BoxGeometry(1, 1, 1);
const ROUND_GEOMETRY = new THREE.CylinderGeometry(0.5, 0.5, 1, 12);

function Packages({
  instances,
  geometry,
}: {
  instances: Instance[];
  geometry: THREE.BufferGeometry;
}) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    instances.forEach((instance, i) => {
      mesh.setMatrixAt(i, instance.matrix);
      mesh.setColorAt(i, instance.color);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    // The packages are spread across a whole shop, so the bounds have to be
    // redone from the instances. Without this the shelves cull themselves away.
    mesh.computeBoundingSphere();
    mesh.computeBoundingBox();
  }, [instances]);
  if (!instances.length) return null;
  return (
    <instancedMesh
      ref={ref}
      args={[geometry, undefined, instances.length]}
      castShadow
      dispose={null}
    >
      <meshStandardMaterial roughness={0.75} />
    </instancedMesh>
  );
}

/** A tap counts for the package it lands on, not one two shelves over. */
const TAP_RADIUS = 0.45;
/** And only for a package the kid could reach out and touch. */
const TAP_RANGE = 4;

function StoreShelf({ storeId }: { storeId: string }) {
  const build = useMemo(() => storeBuild(storeId), [storeId]);
  // Tapping a package opens the same look-at window the E button opens, so a
  // finger on a phone works exactly like the key on a keyboard.
  const pick = (event: ThreeEvent<MouseEvent>) => {
    if (useFourWheeler3dStore.getState().mode !== "foot") return;
    const s = useAdventureSession.getState();
    const hit = event.point;
    let best: PlacedGood | null = null;
    let nearest = TAP_RADIUS;
    for (const good of build.goods) {
      const distance = Math.hypot(
        good.x - hit.x,
        good.y - hit.y,
        good.z - hit.z,
      );
      if (distance >= nearest) continue;
      best = good;
      nearest = distance;
    }
    if (
      !best ||
      Math.hypot(best.x - s.playerSnapshot.x, best.z - s.playerSnapshot.z) >
        TAP_RANGE
    )
      return;
    event.stopPropagation();
    s.setViewingItem(best.offerId);
  };
  return (
    <group onClick={pick}>
      <mesh geometry={build.frames} castShadow receiveShadow dispose={null}>
        <meshStandardMaterial
          color="#d9d9d3"
          roughness={0.45}
          metalness={0.35}
        />
      </mesh>
      {build.shapes && (
        <mesh geometry={build.shapes} castShadow dispose={null}>
          <meshStandardMaterial vertexColors roughness={0.7} />
        </mesh>
      )}
      <Packages instances={build.boxes} geometry={BOX_GEOMETRY} />
      <Packages instances={build.rounds} geometry={ROUND_GEOMETRY} />
      {build.labels && (
        <mesh geometry={build.labels} dispose={null}>
          <meshStandardMaterial
            map={build.atlas.texture}
            roughness={0.85}
            side={THREE.DoubleSide}
          />
        </mesh>
      )}
      {build.units.map((unit) => (
        <RigidBody
          key={unit.id}
          type="fixed"
          colliders={false}
          position={[unit.x, unit.y, unit.z]}
          rotation={[0, unit.heading, 0]}
          name={`shelf-${unit.id}`}
        >
          <CuboidCollider
            args={[
              SHELF_UNIT.width / 2,
              SHELF_UNIT.height / 2,
              SHELF_UNIT.depth / 2,
            ]}
            position={[0, SHELF_UNIT.height / 2, 0]}
          />
        </RigidBody>
      ))}
    </group>
  );
}

const MemoStoreShelf = memo(StoreShelf);

export function StoreShelves() {
  return (
    <group>
      {SHELF_STORES.map((storeId) => (
        <MemoStoreShelf key={storeId} storeId={storeId} />
      ))}
    </group>
  );
}

export default StoreShelves;
