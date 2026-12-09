import * as THREE from "three";
import { atlasData } from "./paintAtlas";

/**
 * One shared cache of real, locally vendored CC0 PBR surfaces for every
 * man-made thing in the world: houses, stores, barns, fences, props.
 *
 * Geometry carries UVs measured in tiles (see `projectUV`), so every texture
 * is used with repeat = 1 and one texture object serves every building.
 * Nothing here runs at import time: tests import the building modules in
 * Node, where there is no Image or document.
 */
const ROOT = "/games/four-wheeler-3d/assets";

export type Surface =
  | "lapSiding"
  | "boardSiding"
  | "shingles"
  | "asphaltShingles"
  | "steel"
  | "ribSteel"
  | "brick"
  | "cmu"
  | "fieldstone"
  | "logs"
  | "barnBoard"
  | "concrete"
  | "woodFloor"
  | "lumber"
  | "straw"
  | "bark";

type SurfaceSpec = {
  slug: string;
  /**
   * Pixel size of the vendored files. Hero surfaces keep 1K color; detail
   * (normal) maps and small-scale surfaces are 512 px to keep GPU memory low
   * on phones.
   */
  diff?: "1k" | "512";
  normal?: "1k" | "512" | null;
  /** Packed AO (R), roughness (G), metal (B) map, Poly Haven "arm". */
  arm?: "512";
  /** A plain roughness map (ambientCG sets ship roughness on its own). */
  rough?: "512";
  /** Real-world size of one texture tile, in meters. */
  tile: number;
  roughness: number;
  metalness?: number;
  normalScale?: number;
  /**
   * The scan is one fixed paint color (red steel, dark block): use its
   * light and shade only, so a tint can paint it any real color.
   */
  gray?: boolean;
  /** Turn the texture a quarter turn (log walls: logs run level). */
  turn?: boolean;
};

export const SURFACES: Record<Surface, SurfaceSpec> = {
  // ambientCG WoodSiding009: eight painted lap boards per tile, 15 cm reveal.
  lapSiding: { slug: "wood_siding_009", tile: 1.2, roughness: 0.78, gray: true },
  // Poly Haven white_planks_clean: vertical painted boards (barns, sheds).
  boardSiding: { slug: "white_planks_clean", tile: 3.2, roughness: 0.82 },
  // Poly Haven grey_roof_01: weathered shake courses.
  shingles: { slug: "grey_roof_01", tile: 6, roughness: 0.92 },
  // ambientCG RoofingTiles003: three-tab asphalt shingles, 13 cm exposure.
  asphaltShingles: {
    slug: "roofing_tiles_003",
    rough: "512",
    tile: 1.5,
    roughness: 1,
    normalScale: 1.2,
  },
  // ambientCG CorrugatedSteel005: galvanized ribbed panel.
  steel: {
    slug: "corrugated_steel_005",
    tile: 2,
    roughness: 0.42,
    metalness: 0.65,
    normalScale: 1.4,
  },
  // Poly Haven box_profile_metal_sheet: the trapezoid-rib "R panel" on every
  // American pole barn, machine shed and farm store, 30 cm rib spacing.
  ribSteel: {
    slug: "box_profile_metal_sheet",
    arm: "512",
    tile: 2,
    roughness: 0.75,
    metalness: 0.55,
    normalScale: 1.3,
    gray: true,
  },
  brick: { slug: "red_brick_03", tile: 1, roughness: 0.9 },
  // Poly Haven concrete_block_wall: 40 x 20 cm concrete block, painted.
  cmu: { slug: "concrete_block_wall", arm: "512", tile: 2, roughness: 1, gray: true },
  // Poly Haven stone_wall: laid fieldstone for foundations and chimneys.
  fieldstone: { slug: "stone_wall", arm: "512", tile: 2, roughness: 1 },
  // Poly Haven wood_trunk_wall: round logs about 20 cm thick, laid level.
  logs: { slug: "wood_trunk_wall", arm: "512", tile: 1.25, roughness: 1, turn: true },
  // Poly Haven weathered_planks: rough-sawn barn boards, painted barn red.
  barnBoard: {
    slug: "weathered_planks",
    arm: "512",
    tile: 2,
    roughness: 1,
    gray: true,
  },
  concrete: {
    slug: "concrete_floor_02",
    diff: "512",
    tile: 2.5,
    roughness: 0.88,
  },
  woodFloor: { slug: "wood_floor", diff: "512", tile: 1.7, roughness: 0.55 },
  // The same real wood grain, used larger and rougher for posts and boards.
  lumber: { slug: "wood_floor", diff: "512", tile: 2.4, roughness: 0.86 },
  straw: { slug: "thatched_roof_001a", diff: "512", tile: 1.2, roughness: 1 },
  // The forest's bark color map; no second normal map for a few logs.
  bark: { slug: "bark_brown_02", tile: 1.6, roughness: 1, normal: null },
};

/** Average linear luminance of a gray-mapped scan, measured once it loads. */
const grayLevel = new Map<string, { value: number }>();
function grayUniform(slug: string) {
  let u = grayLevel.get(slug);
  if (!u) {
    u = { value: 0.25 };
    grayLevel.set(slug, u);
  }
  return u;
}

function measureGray(slug: string, image: CanvasImageSource & { width: number; height: number }) {
  try {
    const c = document.createElement("canvas");
    c.width = c.height = 16;
    const x = c.getContext("2d");
    if (!x) return;
    x.drawImage(image, 0, 0, 16, 16);
    const d = x.getImageData(0, 0, 16, 16).data;
    let sum = 0;
    const lin = (v: number) => {
      const s = v / 255;
      return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    };
    for (let i = 0; i < d.length; i += 4)
      sum += 0.2126 * lin(d[i]) + 0.7152 * lin(d[i + 1]) + 0.0722 * lin(d[i + 2]);
    grayUniform(slug).value = Math.max(0.02, sum / (d.length / 4));
  } catch {
    // A tainted or missing canvas keeps the default level.
  }
}

const textures = new Map<string, THREE.Texture>();
function texture(slug: string, channel: "diff" | "nor_gl" | "arm" | "rough", res: string) {
  const key = `${slug}/${channel}/${res}`;
  let t = textures.get(key);
  if (!t) {
    const spec = Object.values(SURFACES).find((s) => s.slug === slug);
    t = new THREE.TextureLoader().load(
      `${ROOT}/${slug}/${slug}_${channel}_${res}.jpg`,
      spec?.gray && channel === "diff"
        ? (loaded) => measureGray(slug, loaded.image as HTMLImageElement)
        : undefined,
    );
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = channel === "diff" ? 8 : 4;
    if (spec?.turn) {
      t.center.set(0.5, 0.5);
      t.rotation = Math.PI / 2;
    }
    if (channel === "diff") t.colorSpace = THREE.SRGBColorSpace;
    textures.set(key, t);
  }
  return t;
}

const materials = new Map<string, THREE.MeshStandardMaterial>();

/**
 * Real-world wear for static buildings, added to the stock PBR shader:
 * - a broad, slow color drift in world space, so no two walls or roof
 *   slopes share one perfect flat tint and texture repeats stop reading;
 * - splash-back grime along the foot of every wall, where rain kicks dirt
 *   up, ragged in height. Height is measured in the mesh's own space from
 *   the `aGround` attribute the kit writes (the building's ground line).
 * Geometry without `aGround` reads it as far below, so it gets no grime.
 */
const WEAR_COMMON = /* glsl */ `
varying vec3 vFwWorld;
varying float vFwUp;
varying float vFwH;
uniform float uFwMacro;
uniform float uFwGrime;
float fwHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float fwNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(fwHash(i), fwHash(i + vec2(1.0, 0.0)), u.x),
             mix(fwHash(i + vec2(0.0, 1.0)), fwHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
`;

type WearOptions = { gray: boolean; slug?: string; wear: boolean; macro: number; grime: number };

function addWear(m: THREE.MeshStandardMaterial, o: WearOptions) {
  if (!o.gray && !o.wear) return;
  // Meshes without the attribute read this constant: far below, no grime.
  if (o.wear)
    (m as THREE.MeshStandardMaterial & { defaultAttributeValues: Record<string, number[]> })
      .defaultAttributeValues = { aGround: [-1000] };
  const gray = o.gray && o.slug ? grayUniform(o.slug) : null;
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uFwMacro = { value: o.macro };
    shader.uniforms.uFwGrime = { value: o.grime };
    if (gray) shader.uniforms.uFwGray = gray;
    if (o.wear) {
      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          `#include <common>\nattribute float aGround;\nvarying vec3 vFwWorld;\nvarying float vFwUp;\nvarying float vFwH;`,
        )
        .replace(
          "#include <project_vertex>",
          `#include <project_vertex>
#ifdef USE_INSTANCING
  vFwWorld = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
#else
  vFwWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
#endif
  vFwUp = normalize(mat3(modelMatrix) * objectNormal).y;
  vFwH = transformed.y - aGround;`,
        );
    }
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>\n${o.wear ? WEAR_COMMON : ""}${gray ? "uniform float uFwGray;" : ""}`,
      )
      .replace(
        "#include <map_fragment>",
        `#ifdef USE_MAP
  vec4 sampledDiffuseColor = texture2D(map, vMapUv);
  ${
    gray
      ? "sampledDiffuseColor.rgb = vec3(dot(sampledDiffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)) * (0.78 / uFwGray));"
      : ""
  }
  diffuseColor *= sampledDiffuseColor;
#endif
${
  o.wear
    ? `{
  float fwN = fwNoise(vFwWorld.xz * 0.09 + vFwWorld.y * 0.04) * 0.65
            + fwNoise(vFwWorld.xz * 0.37 + vec2(vFwWorld.y * 0.31)) * 0.35;
  diffuseColor.rgb *= 1.0 + uFwMacro * (fwN * 2.0 - 1.0);
  float fwSide = 1.0 - smoothstep(0.5, 0.85, abs(vFwUp));
  float fwStreak = fwNoise(vec2((vFwWorld.x + vFwWorld.z) * 3.1, 0.5));
  float fwBand = 1.0 - smoothstep(0.0, 0.25 + 0.55 * fwN * fwStreak, vFwH);
  diffuseColor.rgb *= 1.0 - uFwGrime * fwBand * fwSide;
}`
    : ""
}`,
      );
  };
  m.customProgramCacheKey = () => `fw3d-wear|${o.gray ? 1 : 0}|${o.wear ? 1 : 0}`;
}

/**
 * A textured real-world surface, tinted. Cached per surface and tint.
 * `wear` adds world-space color drift and grime at the foot of walls; use it
 * for static buildings and props built with the kit, never on moving things.
 */
export function surfaceMaterial(surface: Surface, tint = "#ffffff", wear = false) {
  const key = `${surface}|${tint}${wear ? "|wear" : ""}`;
  let m = materials.get(key);
  if (!m) {
    const spec = SURFACES[surface];
    const ns = spec.normalScale ?? 1;
    const arm = spec.arm ? texture(spec.slug, "arm", spec.arm) : null;
    m = new THREE.MeshStandardMaterial({
      color: tint,
      map: texture(spec.slug, "diff", spec.diff ?? "1k"),
      normalMap:
        spec.normal === null
          ? null
          : texture(spec.slug, "nor_gl", spec.normal ?? "512"),
      normalScale: new THREE.Vector2(ns, ns),
      roughness: spec.roughness,
      roughnessMap: arm ?? (spec.rough ? texture(spec.slug, "rough", spec.rough) : null),
      aoMap: arm,
      aoMapIntensity: 0.85,
      metalness: spec.metalness ?? 0,
    });
    // The straw scan is a dark, shaded thatch; sun-dried hay is golden, so
    // lift it above 1 in linear space (a tint can otherwise only darken).
    if (surface === "straw") m.color.multiplyScalar(2.3);
    addWear(m, {
      gray: !!spec.gray,
      slug: spec.slug,
      wear,
      macro: surface === "concrete" ? 0.16 : 0.11,
      grime: surface === "fieldstone" || surface === "concrete" ? 0.22 : 0.34,
    });
    m.name = key;
    materials.set(key, m);
  }
  return m;
}

/** Plain painted or coated finishes: trim, gutters, frames, fabric. */
export function paintMaterial(color: string, roughness = 0.6, metalness = 0, wear = false) {
  const key = `paint|${color}|${roughness}|${metalness}${wear ? "|wear" : ""}`;
  let m = materials.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness, metalness });
    addWear(m, { gray: false, wear, macro: 0.05, grime: 0.3 });
    m.name = key;
    materials.set(key, m);
  }
  return m;
}

let houseGlass: THREE.MeshStandardMaterial | null = null;
let shopGlass: THREE.MeshStandardMaterial | null = null;
let windowGlass: THREE.MeshStandardMaterial | null = null;

/**
 * Window glass reflects the scene environment map (the sky probe), the way
 * real windows read as dark mirrors from outside. Night lights them warmly.
 */
export function glassMaterial(kind: "house" | "shop" | "window") {
  if (kind === "window") {
    // Home windows: a sky reflection over the room and curtains behind.
    windowGlass ??= new THREE.MeshStandardMaterial({
      color: "#8fa3ad",
      roughness: 0.02,
      metalness: 0.95,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      emissive: "#f6c879",
      emissiveIntensity: 0,
      name: "glass|window",
    });
    return windowGlass;
  }
  if (kind === "house") {
    houseGlass ??= new THREE.MeshStandardMaterial({
      color: "#1c272d",
      roughness: 0.03,
      metalness: 0.9,
      emissive: "#f3c47a",
      emissiveIntensity: 0,
      name: "glass|house",
    });
    return houseGlass;
  }
  shopGlass ??= new THREE.MeshStandardMaterial({
    color: "#6f8b90",
    roughness: 0.05,
    metalness: 0.7,
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
    emissive: "#e8b56a",
    emissiveIntensity: 0,
    name: "glass|shop",
  });
  return shopGlass;
}

/** A matte finish that gives off a little light (lit ceilings, indoors). */
export function glowMaterial(color: string, amount: number) {
  const key = `glow|${color}|${amount}`;
  let m = materials.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness: 0.95, emissive: color, emissiveIntensity: amount });
    m.name = key;
    materials.set(key, m);
  }
  return m;
}

let roomLamp: THREE.MeshStandardMaterial | null = null;
/** Indoor light fixtures: always on, day and night. */
export function roomLampMaterial() {
  roomLamp ??= new THREE.MeshStandardMaterial({
    color: "#fbf7ee",
    roughness: 0.4,
    emissive: "#fff3dc",
    emissiveIntensity: 1.6,
    name: "lamp|in",
  });
  return roomLamp;
}

let lampGlow: THREE.MeshStandardMaterial | null = null;
/** Porch lights, wall packs and lamp lenses: dark by day, warm at night. */
export function lampMaterial() {
  lampGlow ??= new THREE.MeshStandardMaterial({
    color: "#efe6cf",
    roughness: 0.35,
    emissive: "#ffd28a",
    emissiveIntensity: 0,
    name: "lamp",
  });
  return lampGlow;
}

/** Windows glow after dark; called by whoever owns the clock. */
export function setWindowGlow(night: number) {
  if (houseGlass) houseGlass.emissiveIntensity = night * 0.55;
  if (windowGlass) windowGlass.emissiveIntensity = night * 0.9;
  if (shopGlass) shopGlass.emissiveIntensity = night * 0.35;
  if (lampGlow) lampGlow.emissiveIntensity = night * 2.2;
}

let atlasMaps: { color: THREE.DataTexture; surface: THREE.DataTexture; version: number } | null = null;
/** The two atlas images as textures, refreshed when kits add new colors. */
function atlasTextures() {
  const data = atlasData();
  if (!atlasMaps) {
    const make = (img: Uint8Array, srgb: boolean) => {
      const t = new THREE.DataTexture(img, 32, 32, THREE.RGBAFormat);
      t.magFilter = t.minFilter = THREE.NearestFilter;
      t.generateMipmaps = false;
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      t.needsUpdate = true;
      return t;
    };
    atlasMaps = { color: make(data.color, true), surface: make(data.surface, false), version: data.version };
  } else if (atlasMaps.version !== data.version) {
    atlasMaps.color.needsUpdate = atlasMaps.surface.needsUpdate = true;
    atlasMaps.version = data.version;
  }
  return atlasMaps;
}

/** Every flat paint of an atlas kit, in one material (see paintAtlas.ts). */
export function atlasMaterial(wear = false) {
  const maps = atlasTextures();
  const key = `atlas|paint${wear ? "|wear" : ""}`;
  let m = materials.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({
      map: maps.color,
      roughness: 1,
      metalness: 1,
      roughnessMap: maps.surface,
      metalnessMap: maps.surface,
    });
    addWear(m, { gray: false, wear, macro: 0.05, grime: 0.3 });
    m.name = key;
    materials.set(key, m);
  }
  return m;
}

/**
 * Resolve a material key used by the geometry kit. `wear` asks for the
 * weathered variant (static architecture only; see `surfaceMaterial`).
 */
export function materialFor(key: string, wear = false): THREE.Material {
  const [kind, a, b, c] = key.split("|");
  if (kind === "glass") return glassMaterial(a as "house" | "shop" | "window");
  if (kind === "lamp") return a === "in" ? roomLampMaterial() : lampMaterial();
  if (kind === "atlas") return atlasMaterial(wear);
  if (kind === "glow") return glowMaterial(a, b ? Number(b) : 0.3);
  if (kind === "paint")
    return paintMaterial(a, b ? Number(b) : 0.6, c ? Number(c) : 0, wear);
  return surfaceMaterial(kind as Surface, a || "#ffffff", wear);
}
