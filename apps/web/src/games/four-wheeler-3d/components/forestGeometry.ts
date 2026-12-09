import * as THREE from "three";
import { seasonUniforms } from "./seasonUniforms";
import { terrainSnowUniform } from "./terrainMaterial";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

type Species = 0 | 1 | 2;
type Limb = {
  start: THREE.Vector3;
  end: THREE.Vector3;
  radius: number;
  endRadius?: number;
  level: number;
};
type Spray = {
  position: THREE.Vector3;
  direction: THREE.Vector3;
  size: number;
  roll: number;
  shade: number;
};

/** Tree silhouettes follow connected limbs. Near and far meshes share the same skeleton. */
export function forestGeometry(species: Species, distant = false) {
  let seed = [173, 941, 367][species];
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
    return (seed >>> 0) / 4294967296;
  };
  const limbs: Limb[] = [];
  const sprays: Spray[] = [];
  const height = species === 0 ? 10.5 : species === 1 ? 8.4 : 9.2;
  const trunkRadius = species === 2 ? 0.18 : 0.3;
  let previous = new THREE.Vector3();
  for (let i = 1; i <= 8; i++) {
    const end = new THREE.Vector3(
      Math.sin(i * 0.6) * 0.12,
      (i / 8) * height,
      Math.cos(i * 0.7) * 0.12,
    );
    limbs.push({
      start: previous,
      end,
      radius: trunkRadius * (1 - (i - 1) / 8) + 0.02,
      endRadius: trunkRadius * (1 - i / 8) + 0.02,
      level: 0,
    });
    previous = end;
  }
  const trunkPoint = (y: number) => {
    const segment = Math.min(7, Math.floor((y / height) * 8));
    const limb = limbs[segment];
    return limb.start
      .clone()
      .lerp(limb.end, (y - limb.start.y) / (limb.end.y - limb.start.y));
  };
  const addSpray = (
    position: THREE.Vector3,
    direction: THREE.Vector3,
    size: number,
  ) => {
    sprays.push({
      position,
      direction,
      size,
      roll: random() * Math.PI * 2,
      shade: 0.73 + random() * 0.27,
    });
  };
  if (species === 0) {
    // Drooping, irregular whorls with needle sprays extending along each branch.
    // Ten layered whorls of seven arms: a dense, full spruce silhouette.
    for (let tier = 0; tier < 10; tier++) {
      const y = 1.7 + tier * 0.86;
      const length = 2.9 * (1 - tier / 11);
      for (let arm = 0; arm < 7; arm++) {
        const angle = (arm * Math.PI * 2) / 7 + tier * 1.8 + random() * 0.35;
        const start = trunkPoint(y);
        const end = start
          .clone()
          .add(
            new THREE.Vector3(
              Math.cos(angle) * length,
              -0.35 + random() * 0.7,
              Math.sin(angle) * length,
            ),
          );
        limbs.push({ start, end, radius: 0.065 * (1 - tier / 10), level: 1 });
        for (let twig = 0; twig < 8; twig++) {
          const t = 0.2 + twig * 0.1;
          const point = start.clone().lerp(end, t);
          const side = twig % 2 ? 1 : -1;
          const direction = new THREE.Vector3(
            Math.cos(angle + side * 0.5),
            0.25 + random() * 0.5,
            Math.sin(angle + side * 0.5),
          ).normalize();
          addSpray(point, direction, 0.85 + (1 - tier / 10) * 0.6);
        }
      }
    }
    addSpray(trunkPoint(height - 0.4), new THREE.Vector3(0, 1, 0), 1);
  } else {
    // Broad oak crowns and slender birches use secondary boughs and terminal twigs.
    for (let branch = 0; branch < 10; branch++) {
      const angle = branch * 2.399 + random() * 0.3;
      const level = branch / 10;
      const start = trunkPoint(2.8 + level * 4.2);
      const spread =
        (species === 2 ? 1.55 : 2.8) * (0.75 + Math.sin(level * Math.PI) * 0.3);
      const end = start
        .clone()
        .add(
          new THREE.Vector3(
            Math.cos(angle) * spread,
            1.1 + random() * 0.6,
            Math.sin(angle) * spread,
          ),
        );
      limbs.push({ start, end, radius: species === 2 ? 0.055 : 0.1, level: 1 });
      for (let fork = 0; fork < 3; fork++) {
        const joint = start.clone().lerp(end, 0.45 + fork * 0.22);
        const a = angle + (fork - 1) * 0.75;
        const tip = joint
          .clone()
          .add(
            new THREE.Vector3(
              Math.cos(a) * 0.9,
              0.55 + random() * 0.5,
              Math.sin(a) * 0.9,
            ),
          );
        limbs.push({ start: joint, end: tip, radius: 0.035, level: 2 });
        for (let leaf = 0; leaf < 11; leaf++) {
          const position = joint.clone().lerp(tip, 0.2 + leaf * 0.075);
          position.x += (random() - 0.5) * 0.65;
          position.z += (random() - 0.5) * 0.65;
          const direction = new THREE.Vector3(
            Math.cos(a + leaf),
            0.35 + random() * 0.7,
            Math.sin(a + leaf),
          ).normalize();
          addSpray(position, direction, species === 2 ? 0.95 : 1.25);
        }
      }
    }
  }
  const wood: THREE.BufferGeometry[] = [];
  const up = new THREE.Vector3(0, 1, 0);
  for (const [index, limb] of limbs.entries()) {
    if (distant && limb.level === 2) continue;
    if (distant && species === 0 && limb.level === 1 && index % 3 !== 0)
      continue;
    const delta = limb.end.clone().sub(limb.start);
    const cylinder = new THREE.CylinderGeometry(
      limb.endRadius ?? limb.radius * 0.18,
      limb.radius,
      delta.length(),
      distant ? 4 : 7,
      1,
      true,
    );
    cylinder.applyQuaternion(
      new THREE.Quaternion().setFromUnitVectors(up, delta.normalize()),
    );
    cylinder.translate(
      ...limb.start.clone().add(limb.end).multiplyScalar(0.5).toArray(),
    );
    wood.push(cylinder);
  }
  const bark = mergeGeometries(wood)!;
  wood.forEach((part) => part.dispose());
  const positions: number[] = [],
    normals: number[] = [],
    uvs: number[] = [],
    colors: number[] = [];
  const local = new THREE.Vector3();
  const outward = new THREE.Vector3();
  // How far the crown reaches, for the fake inner shadow below.
  let crownReach = 0.001;
  for (const spray of sprays)
    crownReach = Math.max(
      crownReach,
      Math.hypot(spray.position.x, spray.position.z),
    );
  sprays.forEach((spray, index) => {
    if (distant && index % 4 !== 0) return;
    const size = spray.size * (distant ? 1.65 : 1);
    const rotation = new THREE.Quaternion().setFromUnitVectors(
      up,
      spray.direction,
    );
    rotation.multiply(new THREE.Quaternion().setFromAxisAngle(up, spray.roll));
    // Light the crown as one soft volume: normals point out from the trunk
    // (and a little up) instead of along each flat card, which is what makes
    // real tree renders look full rather than like a pile of paper.
    outward.set(spray.position.x, 0, spray.position.z);
    const reach = outward.length() / crownReach;
    outward.normalize().multiplyScalar(0.8).add(new THREE.Vector3(0, 0.55, 0));
    const normal = new THREE.Vector3(0, 0, 1)
      .applyQuaternion(rotation)
      .multiplyScalar(0.35)
      .add(outward)
      .normalize();
    // Fake ambient occlusion: needles deep inside the crown and low down get
    // far less sky than the tips on the outside and the top.
    const lift = Math.min(1, Math.max(0, spray.position.y / height));
    const occlusion = (0.45 + 0.55 * Math.pow(lift, 0.6)) * (0.55 + 0.45 * reach);
    // Texture stem starts at the branch attachment, instead of floating at a card center.
    for (const [x, y, u, v] of [
      [-0.5, 0, 0, 0],
      [0.5, 0, 1, 0],
      [0.5, 1, 1, 1],
      [-0.5, 0, 0, 0],
      [0.5, 1, 1, 1],
      [-0.5, 1, 0, 1],
    ]) {
      local
        .set(x * size, y * size, 0)
        .applyQuaternion(rotation)
        .add(spray.position);
      positions.push(local.x, local.y, local.z);
      normals.push(normal.x, normal.y, normal.z);
      uvs.push(u, v);
      // Tips catch more light than the base of each card.
      const tip = 0.85 + y * 0.25;
      const shade = spray.shade * occlusion * tip;
      colors.push(shade, shade * 1.02, shade * 0.95);
    }
  });
  const leaves = new THREE.BufferGeometry();
  leaves.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(positions, 3),
  );
  leaves.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  leaves.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  leaves.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  bark.computeBoundingSphere();
  leaves.computeBoundingSphere();
  return { bark, leaves };
}

let sharedMaterials:
  | { bark: THREE.MeshStandardMaterial; leaves: THREE.MeshStandardMaterial }[]
  | undefined;

/** One shared set of local textures for all chunks; no loader or material per tree. */
/**
 * The seasons on the trees (components/seasonUniforms.ts). Broadleaf trees
 * turn rust and gold in fall and drop every leaf for winter, leaving bare
 * branches; pines keep their needles and catch snow on top.
 */
function seasonalLeaves(
  material: THREE.MeshStandardMaterial,
  deciduous: boolean,
): THREE.MeshStandardMaterial {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uDormant = seasonUniforms.uDormant;
    shader.uniforms.uSnowCover = terrainSnowUniform;
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nvarying vec3 vLeafSpot;\nvarying float vLeafUp;",
      )
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvLeafSpot = position;\nvLeafUp = normalize(objectNormal).y;",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
uniform float uDormant;
uniform float uSnowCover;
varying vec3 vLeafSpot;
varying float vLeafUp;
float leafHash(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}`,
      )
      .replace(
        "#include <alphatest_fragment>",
        deciduous
          ? `#include <alphatest_fragment>
  // Each little bunch of leaves falls on its own day: the tree thins out,
  // then stands bare. Fall colours come first.
  float leafSeed = leafHash(floor(vLeafSpot * 3.0) + 0.5);
  if (leafSeed < uDormant * 1.08 - 0.08) discard;
  vec3 fallColor = mix(vec3(0.75, 0.28, 0.05), vec3(0.85, 0.6, 0.12), leafHash(floor(vLeafSpot * 1.3)));
  diffuseColor.rgb = mix(diffuseColor.rgb, fallColor * 0.85, smoothstep(0.1, 0.45, uDormant));`
          : `#include <alphatest_fragment>
  // Snow settles on the tops of the pine boughs.
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92, 0.94, 0.97), uSnowCover * smoothstep(0.1, 0.6, vLeafUp) * 0.85);`,
      );
  };
  material.customProgramCacheKey = () =>
    deciduous ? "hanks-leaves-seasonal-v1" : "hanks-needles-snow-v1";
  return material;
}

export function forestMaterials() {
  if (sharedMaterials) return sharedMaterials;
  const loader = new THREE.TextureLoader();
  const base = "/games/four-wheeler-3d/assets";
  const barkMap = loader.load(
    `${base}/bark_brown_02/bark_brown_02_diff_1k.jpg`,
  );
  const barkNormal = loader.load(
    `${base}/bark_brown_02/bark_brown_02_nor_gl_1k.jpg`,
  );
  barkMap.colorSpace = THREE.SRGBColorSpace;
  for (const texture of [barkMap, barkNormal]) {
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(1, 2);
    texture.anisotropy = 4;
  }
  sharedMaterials = ["pine", "oak", "aspen"].map((leaf, i) => {
    const map = loader.load(`${base}/forest_leaves/${leaf}.png`);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    return {
      bark: new THREE.MeshStandardMaterial({
        map: barkMap,
        normalMap: barkNormal,
        normalScale: new THREE.Vector2(0.65, 0.65),
        color: i === 2 ? "#d7d0bb" : "#b2a28b",
        roughness: 1,
      }),
      leaves: seasonalLeaves(
        new THREE.MeshStandardMaterial({
          map,
          color: i === 0 ? "#71884f" : "#a0a980",
          alphaTest: 0.45,
          side: THREE.DoubleSide,
          vertexColors: true,
          roughness: 0.9,
        }),
        i !== 0,
      ),
    };
  });
  return sharedMaterials;
}
