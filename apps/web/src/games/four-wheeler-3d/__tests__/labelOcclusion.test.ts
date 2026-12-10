import * as THREE from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { hitWithin, labelOccluder } from "../lib/labelOcclusion";

/** drei's own test (Html.js isObjectVisible) against the whole scene. */
function dreiVisible(scene: THREE.Object3D, camera: THREE.Camera, label: THREE.Vector3) {
  const raycaster = new THREE.Raycaster();
  const ndc = label.clone().project(camera);
  raycaster.setFromCamera(new THREE.Vector2(ndc.x, ndc.y), camera);
  const hits = raycaster.intersectObjects([scene], true);
  return hits.length ? label.distanceTo(raycaster.ray.origin) < hits[0].distance : true;
}

/** The same test through the cheap occluder, the way drei calls it. */
function occluderVisible(scene: THREE.Object3D, camera: THREE.Camera, marker: THREE.Object3D) {
  const raycaster = new THREE.Raycaster();
  const label = new THREE.Vector3().setFromMatrixPosition(marker.matrixWorld);
  const ndc = label.clone().project(camera);
  raycaster.setFromCamera(new THREE.Vector2(ndc.x, ndc.y), camera);
  const hits = raycaster.intersectObjects([labelOccluder({ current: marker })], true);
  return hits.length ? label.distanceTo(raycaster.ray.origin) < hits[0].distance : true;
}

/** A seeded little world: boxes, spheres, an instanced field, a big ground. */
function world(seed: number) {
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const scene = new THREE.Scene();
  const mat = new THREE.MeshBasicMaterial();
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400, 40, 40).rotateX(-Math.PI / 2), mat);
  scene.add(ground);
  for (let i = 0; i < 40; i++) {
    const m = new THREE.Mesh(rnd() < 0.5 ? new THREE.BoxGeometry(1 + rnd() * 3, 1 + rnd() * 4, 1 + rnd() * 3) : new THREE.SphereGeometry(0.5 + rnd() * 2), mat);
    m.position.set((rnd() - 0.5) * 60, rnd() * 3, (rnd() - 0.5) * 60);
    const g = new THREE.Group();
    g.add(m);
    if (rnd() < 0.2) g.visible = false; // drei counts hidden meshes too
    scene.add(g);
  }
  const inst = new THREE.InstancedMesh(new THREE.ConeGeometry(0.3, 1.2), mat, 200);
  const m4 = new THREE.Matrix4();
  for (let i = 0; i < 200; i++) inst.setMatrixAt(i, m4.makeTranslation((rnd() - 0.5) * 80, 0.6, (rnd() - 0.5) * 80));
  scene.add(inst);
  const marker = new THREE.Group();
  marker.position.set((rnd() - 0.5) * 20, 1 + rnd() * 2, (rnd() - 0.5) * 20);
  scene.add(marker);
  const camera = new THREE.PerspectiveCamera(60, 1.6, 0.3, 1500);
  camera.position.set(marker.position.x + (rnd() - 0.5) * 30, 1.5 + rnd() * 6, marker.position.z + (rnd() - 0.5) * 30);
  camera.lookAt(marker.position);
  scene.updateMatrixWorld(true);
  camera.updateMatrixWorld(true);
  return { scene, camera, marker };
}

afterEach(() => vi.restoreAllMocks());

describe("label occlusion", () => {
  it("hides the label on exactly the frames drei's whole-scene raycast does", () => {
    let hidden = 0;
    for (let seed = 1; seed <= 150; seed++) {
      const { scene, camera, marker } = world(seed);
      const label = new THREE.Vector3().setFromMatrixPosition(marker.matrixWorld);
      const expected = dreiVisible(scene, camera, label);
      expect(occluderVisible(scene, camera, marker), `seed ${seed}`).toBe(expected);
      if (!expected) hidden++;
    }
    // The sample really covers both answers.
    expect(hidden).toBeGreaterThan(10);
    expect(hidden).toBeLessThan(140);
  });

  it("does no triangle work on the scenery past the label", () => {
    const scene = new THREE.Scene();
    const far = new THREE.Mesh(new THREE.PlaneGeometry(500, 500, 60, 60), new THREE.MeshBasicMaterial());
    far.position.set(0, 0, -200);
    scene.add(far);
    scene.updateMatrixWorld(true);
    const raycaster = new THREE.Raycaster(new THREE.Vector3(0, 0, 10), new THREE.Vector3(0, 0, -1));
    const triangles = vi.spyOn(THREE.Ray.prototype, "intersectTriangle");
    expect(hitWithin(scene, raycaster, 8)).toBe(false);
    expect(triangles).not.toHaveBeenCalled();
    // The old whole-scene raycast tested thousands of them.
    raycaster.intersectObject(scene, true);
    expect(triangles.mock.calls.length).toBeGreaterThan(1000);
    expect(raycaster.far).toBe(Infinity);
  });

  it("stops at the first hit", () => {
    const scene = new THREE.Scene();
    const mat = new THREE.MeshBasicMaterial();
    for (let i = 0; i < 50; i++) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(4, 4, 0.2), mat);
      wall.position.set(0, 0, -1 - i * 0.1);
      scene.add(wall);
    }
    scene.updateMatrixWorld(true);
    const raycaster = new THREE.Raycaster(new THREE.Vector3(0, 0, 10), new THREE.Vector3(0, 0, -1));
    const meshRaycast = vi.spyOn(THREE.Mesh.prototype, "raycast");
    expect(hitWithin(scene, raycaster, 20)).toBe(true);
    expect(meshRaycast.mock.calls.length).toBeLessThan(50);
  });

  it("matches three's raycast on big meshes, both sides, draw ranges, points and lines", () => {
    let s = 99;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    let checked = 0, hits = 0;
    for (let round = 0; round < 40; round++) {
      const scene = new THREE.Scene();
      const sides = [THREE.FrontSide, THREE.BackSide, THREE.DoubleSide];
      for (let i = 0; i < 6; i++) {
        let g: THREE.BufferGeometry =
          i % 3 === 0
            ? new THREE.SphereGeometry(2 + rnd() * 3, 48, 32)
            : i % 3 === 1
              ? new THREE.PlaneGeometry(30, 30, 40, 40)
              : new THREE.TorusKnotGeometry(2, 0.6, 128, 16);
        if (rnd() < 0.4) g = g.toNonIndexed();
        if (rnd() < 0.3) g.setDrawRange(0, Math.floor((g.index ? g.index.count : g.attributes.position.count) * rnd() / 3) * 3);
        const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: sides[Math.floor(rnd() * 3)] }));
        m.position.set((rnd() - 0.5) * 20, (rnd() - 0.5) * 6, (rnd() - 0.5) * 20);
        m.rotation.set(rnd() * 6, rnd() * 6, rnd() * 6);
        m.scale.set(0.5 + rnd(), 0.5 + rnd(), 0.5 + rnd());
        scene.add(m);
      }
      const stars = new THREE.Points(new THREE.SphereGeometry(30, 16, 12), new THREE.PointsMaterial());
      scene.add(stars);
      const wire = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(8, 8, 8)), new THREE.LineBasicMaterial());
      wire.position.set(rnd() * 4, 0, rnd() * 4);
      scene.add(wire);
      scene.updateMatrixWorld(true);
      for (let k = 0; k < 25; k++) {
        const origin = new THREE.Vector3((rnd() - 0.5) * 30, (rnd() - 0.5) * 10, (rnd() - 0.5) * 30);
        const dir = new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize();
        const d = 1 + rnd() * 25;
        const raycaster = new THREE.Raycaster(origin, dir);
        const expected = raycaster.intersectObject(scene, true).some((h) => h.distance <= d);
        expect(hitWithin(scene, raycaster, d), `round ${round} ray ${k}`).toBe(expected);
        checked++;
        if (expected) hits++;
      }
    }
    expect(checked).toBe(1000);
    expect(hits).toBeGreaterThan(100);
    expect(hits).toBeLessThan(900);
  });

  it("finds a hit when a big mesh changes shape (the grid is rebuilt)", () => {
    const g = new THREE.PlaneGeometry(10, 10, 30, 30);
    const scene = new THREE.Scene();
    scene.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })));
    scene.updateMatrixWorld(true);
    const raycaster = new THREE.Raycaster(new THREE.Vector3(0, 0, 5), new THREE.Vector3(0, 0, -1));
    expect(hitWithin(scene, raycaster, 6)).toBe(true);
    g.translate(0, 0, -3);
    g.attributes.position.needsUpdate = true;
    expect(hitWithin(scene, raycaster, 6)).toBe(false);
    expect(hitWithin(scene, raycaster, 9)).toBe(true);
  });

  it("asks an object with its own raycast, as drei did", () => {
    const scene = new THREE.Scene();
    const text = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 40, 40), new THREE.MeshBasicMaterial());
    const custom = vi.fn((_r: THREE.Raycaster, out: THREE.Intersection[]) => {
      out.push({ distance: 2, point: new THREE.Vector3(), object: text });
    });
    text.raycast = custom;
    text.position.set(100, 0, 0); // nowhere near the ray: only its own raycast can say so
    scene.add(text);
    scene.updateMatrixWorld(true);
    const raycaster = new THREE.Raycaster(new THREE.Vector3(0, 0, 5), new THREE.Vector3(0, 0, -1));
    expect(hitWithin(scene, raycaster, 6)).toBe(true);
    expect(custom).toHaveBeenCalled();
  });

  it("sees a hill in front of a camera that stands inside the ground's box", () => {
    // A 200 m terrain chunk with a 20 m hill: the camera, 3 m up, is inside its box.
    const g = new THREE.PlaneGeometry(200, 200, 50, 50).rotateX(-Math.PI / 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, Math.max(0, 20 - Math.hypot(p.getX(i) - 10, p.getZ(i))));
    g.computeBoundingBox();
    g.computeBoundingSphere();
    const scene = new THREE.Scene();
    scene.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial()));
    scene.updateMatrixWorld(true);
    const raycaster = new THREE.Raycaster(new THREE.Vector3(-20, 3, 0), new THREE.Vector3(1, 0, 0));
    const first = raycaster.intersectObject(scene, true)[0].distance;
    expect(first).toBeLessThan(15);
    expect(hitWithin(scene, raycaster, first + 0.5)).toBe(true);
    expect(hitWithin(scene, raycaster, first - 0.5)).toBe(false);
  });
});
