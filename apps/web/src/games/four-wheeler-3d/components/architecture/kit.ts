import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { SURFACES, type Surface } from "./materials";
import { ATLAS_KEY, atlasable, paintCell } from "./paintAtlas";

export type V3 = [number, number, number];

/** A static collider box: center, half extents, and its turn about Y. */
export type Solid = { center: V3; half: V3; yaw: number };

/** Tile size in meters for a material key (`surface|tint`, `paint|...`). */
function tileFor(key: string) {
  const surface = key.split("|")[0] as Surface;
  return SURFACES[surface]?.tile ?? 1;
}

/**
 * Box-project UVs from vertex position, in tiles of `tile` meters, picking the
 * projection plane from each vertex normal. Walls get horizontal u and vertical
 * v, so lap siding runs level and bricks keep their real size on any building.
 * `swap` turns the top-face mapping 90 degrees (shingle courses along a ridge).
 */
export function projectUV(g: THREE.BufferGeometry, tile: number, swap = false) {
  const p = g.attributes.position,
    n = g.attributes.normal,
    uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i);
    const ax = Math.abs(n.getX(i)),
      ay = Math.abs(n.getY(i)),
      az = Math.abs(n.getZ(i));
    let u: number, v: number;
    if (ay >= ax && ay >= az) [u, v] = swap ? [z, x] : [x, z];
    else if (ax >= az) [u, v] = [z, y];
    else [u, v] = [x, y];
    uv[i * 2] = u / tile;
    uv[i * 2 + 1] = v / tile;
  }
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  return g;
}

/** Scale a geometry's own UVs to meters (cylinders: around and along). */
function scaleUV(g: THREE.BufferGeometry, su: number, sv: number) {
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++)
    uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
  return g;
}

type BoxOptions = {
  rot?: V3;
  /** Project UVs in the piece's own frame before rotation (roof slabs). */
  localUV?: boolean;
  swap?: boolean;
};

/**
 * Collects static architectural pieces per material and merges them, so a
 * whole town costs one draw call per material rather than one per board.
 */
export class Kit {
  private parts = new Map<string, THREE.BufferGeometry[]>();
  private frame = new THREE.Matrix4();
  private solidList: Solid[] = [];
  private depth = 0;
  private ground = 0;

  /**
   * Record a solid box (a collider) in the current frame: `size` is the full
   * size, `pos` its center. Frames only ever turn about Y, so the box keeps
   * its yaw. Read them back with `solids()`.
   */
  solid(size: V3, pos: V3) {
    const p = new THREE.Vector3(...pos).applyMatrix4(this.frame);
    const e = this.frame.elements;
    this.solidList.push({
      center: [p.x, p.y, p.z],
      half: [size[0] / 2, size[1] / 2, size[2] / 2],
      yaw: Math.atan2(e[8], e[0]),
    });
  }

  /** Every solid recorded so far (kept after `build`). */
  solids(): Solid[] {
    return this.solidList;
  }

  add(key: string, g: THREE.BufferGeometry) {
    const list = this.parts.get(key) ?? [];
    const flat = g.index ? g.toNonIndexed() : g;
    if (g.index) g.dispose();
    // The ground line under this piece (the current frame's height), read by
    // the weathered materials to put grime at the foot of every wall.
    if (!flat.attributes.aGround) {
      const ground = new Float32Array(flat.attributes.position.count).fill(this.ground);
      flat.setAttribute("aGround", new THREE.BufferAttribute(ground, 1));
    }
    list.push(flat);
    this.parts.set(key, list);
  }

  /** Run `fn` with pieces placed relative to `origin`, turned by `yaw`. */
  at(origin: V3, yaw: number, fn: () => void) {
    const saved = this.frame.clone(),
      savedGround = this.ground;
    this.frame.multiply(
      new THREE.Matrix4()
        .makeTranslation(...origin)
        .multiply(new THREE.Matrix4().makeRotationY(yaw)),
    );
    // The outermost frame is the building's footing: nested frames (a sign
    // up on a wall) keep measuring grime from that ground line.
    if (this.depth === 0) this.ground = this.frame.elements[13];
    this.depth++;
    fn();
    this.depth--;
    this.ground = savedGround;
    this.frame.copy(saved);
  }

  place(key: string, g: THREE.BufferGeometry, opts: BoxOptions = {}) {
    g.applyMatrix4(this.frame);
    if (!opts.localUV) projectUV(g, tileFor(key), opts.swap);
    this.add(key, g);
  }

  box(key: string, size: V3, pos: V3, opts: BoxOptions = {}) {
    const g = new THREE.BoxGeometry(...size);
    if (opts.localUV) projectUV(g, tileFor(key), opts.swap);
    if (opts.rot)
      g.applyMatrix4(
        new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...opts.rot)),
      );
    g.translate(...pos);
    this.place(key, g, opts);
  }

  /** A straight member between two points (posts, braces, pipes). */
  beam(key: string, from: V3, to: V3, thick: number, deep = thick) {
    const a = new THREE.Vector3(...from),
      b = new THREE.Vector3(...to),
      d = b.clone().sub(a);
    const g = new THREE.BoxGeometry(thick, d.length(), deep);
    projectUV(g, tileFor(key));
    g.applyQuaternion(
      new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        d.clone().normalize(),
      ),
    );
    g.translate(...a.add(b).multiplyScalar(0.5).toArray());
    this.place(key, g, { localUV: true });
  }

  pipe(key: string, from: V3, to: V3, radius: number, segments = 8) {
    const a = new THREE.Vector3(...from),
      b = new THREE.Vector3(...to),
      d = b.clone().sub(a);
    const g = new THREE.CylinderGeometry(radius, radius, d.length(), segments);
    g.applyQuaternion(
      new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        d.clone().normalize(),
      ),
    );
    g.translate(...a.add(b).multiplyScalar(0.5).toArray());
    this.place(key, g, { localUV: true });
  }

  /** Upright cylinder with its own UVs scaled to real meters. */
  cylinder(
    key: string,
    radiusTop: number,
    radiusBottom: number,
    height: number,
    pos: V3,
    segments = 24,
    openEnded = false,
  ) {
    const tile = tileFor(key);
    const g = new THREE.CylinderGeometry(
      radiusTop,
      radiusBottom,
      height,
      segments,
      1,
      openEnded,
    );
    scaleUV(
      g,
      (Math.PI * (radiusTop + radiusBottom)) / tile,
      height / tile,
    ).translate(...pos);
    this.place(key, g, { localUV: true });
  }

  /**
   * A grain-bin wall: a cylinder whose texture is turned so corrugations run
   * around the bin, the way real bin sheets are rolled.
   */
  ring(
    key: string,
    radius: number,
    height: number,
    pos: V3,
    segments = 32,
    openEnded = true,
  ) {
    const tile = tileFor(key);
    const g = new THREE.CylinderGeometry(
      radius,
      radius,
      height,
      segments,
      1,
      openEnded,
    );
    const uv = g.attributes.uv,
      around = (Math.PI * 2 * radius) / tile;
    for (let i = 0; i < uv.count; i++)
      uv.setXY(i, (uv.getY(i) * height) / tile, uv.getX(i) * around);
    g.translate(...pos);
    this.place(key, g, { localUV: true });
  }

  /** A cone roof with real-size panels running down the slope. */
  cone(key: string, radius: number, height: number, pos: V3, segments = 32) {
    const tile = tileFor(key);
    const g = new THREE.ConeGeometry(radius, height, segments, 1, true);
    const uv = g.attributes.uv,
      slant = Math.hypot(radius, height);
    for (let i = 0; i < uv.count; i++)
      uv.setXY(
        i,
        (uv.getX(i) * Math.PI * 2 * radius) / tile,
        (uv.getY(i) * slant) / tile,
      );
    g.translate(...pos);
    this.place(key, g, { localUV: true });
  }

  /** Any prepared geometry (cones, tori, lathes) with UVs left as they are. */
  raw(key: string, g: THREE.BufferGeometry, pos: V3 = [0, 0, 0]) {
    g.translate(...pos);
    this.place(key, g, { localUV: true });
  }

  /**
   * A flat polygon in the XY plane, extruded `depth` along +z from `z`.
   * Gable ends, gambrel ends and porch pediments.
   */
  prism(key: string, points: [number, number][], depth: number, z: number) {
    const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
    const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
    g.translate(0, 0, z);
    this.place(key, g);
  }

  /**
   * Merged geometry per material key; the kit is empty afterwards. With
   * `atlas`, every flat paint color merges into one mesh (`atlas|paint`)
   * whose UVs pick its color, roughness and metalness from the paint atlas.
   */
  build(opts: { atlas?: boolean } = {}) {
    const out: { key: string; geometry: THREE.BufferGeometry }[] = [];
    if (opts.atlas) {
      const painted: THREE.BufferGeometry[] = [];
      for (const [key, list] of [...this.parts]) {
        if (!atlasable(key)) continue;
        const [u, v] = paintCell(key);
        for (const g of list) {
          const uv = g.attributes.uv;
          for (let i = 0; i < uv.count; i++) uv.setXY(i, u, v);
          painted.push(g);
        }
        this.parts.delete(key);
      }
      if (painted.length) this.parts.set(ATLAS_KEY, painted);
    }
    for (const [key, list] of this.parts) {
      const merged = mergeGeometries(list);
      list.forEach((g) => g.dispose());
      if (merged) {
        merged.computeBoundingSphere();
        out.push({ key, geometry: merged });
      }
    }
    this.parts.clear();
    return out;
  }
}
