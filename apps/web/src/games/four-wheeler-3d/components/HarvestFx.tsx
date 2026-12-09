"use client";
/**
 * FS25-style leftovers (lib/harvestFx.ts): straw windrows behind a combine,
 * grass windrows behind the mower (one instanced draw call for all of
 * them), and the dust and chaff cloud around a working header.
 */
import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { harvestFx, MAX_SWATH } from "../lib/harvestFx";
import { heightAt } from "../lib/terrain";

const DUST = 48;
const STRAW = new THREE.Color("#a9843c"),
  HAY = new THREE.Color("#7d9b43");

export function HarvestFx() {
  const swaths = useRef<THREE.InstancedMesh>(null);
  const dust = useRef<THREE.InstancedMesh>(null);
  const built = useRef(-1);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const tint = useMemo(() => new THREE.Color(), []);
  // A low rounded mound of cut stalks, 1 m wide and 1.3 m long before scaling.
  const mound = useMemo(() => {
    const g = new THREE.SphereGeometry(0.5, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2);
    g.scale(1, 0.55, 1.35);
    return g;
  }, []);
  const strawMat = useMemo(() => new THREE.MeshStandardMaterial({ roughness: 1, color: "#ffffff" }), []);
  const dustMat = useMemo(
    () => new THREE.MeshBasicMaterial({ color: "#d9c58f", transparent: true, opacity: 0.45, depthWrite: false }),
    [],
  );
  const puff = useMemo(() => new THREE.IcosahedronGeometry(0.45, 0), []);
  useFrame(({ clock }) => {
    const m = swaths.current;
    if (m && built.current !== harvestFx.version) {
      built.current = harvestFx.version;
      const list = harvestFx.pieces;
      for (let i = 0; i < list.length; i++) {
        const p = list[i];
        // A little wobble so the windrow is not a ruler-straight line.
        const wob = Math.sin(i * 12.9898) * 0.12;
        dummy.position.set(p.x + Math.cos(p.heading) * wob, heightAt(p.x, p.z) + 0.02, p.z - Math.sin(p.heading) * wob);
        dummy.rotation.set(0, p.heading + Math.sin(i * 7.7) * 0.15, 0);
        dummy.scale.set(p.width, 0.8 + (Math.sin(i * 3.3) + 1) * 0.15, 1);
        dummy.updateMatrix();
        m.setMatrixAt(i, dummy.matrix);
        tint.copy(p.kind === "straw" ? STRAW : HAY).multiplyScalar(0.88 + (Math.sin(i * 5.1) + 1) * 0.08);
        m.setColorAt(i, tint);
      }
      m.count = list.length;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
    const d = dust.current;
    if (!d) return;
    const cloud = harvestFx.dust;
    d.visible = !!cloud && cloud.kind === "straw" && performance.now() - cloud.at < 450;
    if (!d.visible || !cloud) return;
    const t = clock.elapsedTime,
      ground = heightAt(cloud.x, cloud.z);
    for (let i = 0; i < DUST; i++) {
      const k = (t * 0.7 + i / DUST) % 1,
        across = (((i * 37) % DUST) / DUST - 0.5) * cloud.width;
      const back = -1 - k * 5,
        x = cloud.x + Math.cos(cloud.heading) * across + Math.sin(cloud.heading) * back,
        z = cloud.z - Math.sin(cloud.heading) * across + Math.cos(cloud.heading) * back;
      dummy.position.set(x, ground + 0.5 + k * 2.4, z);
      dummy.rotation.set(i, i * 2, 0);
      const size = 0.6 + k * 2;
      dummy.scale.set(size, size, size);
      dummy.updateMatrix();
      d.setMatrixAt(i, dummy.matrix);
    }
    d.instanceMatrix.needsUpdate = true;
  });
  return (
    <>
      <instancedMesh ref={swaths} args={[mound, strawMat, MAX_SWATH]} frustumCulled={false} receiveShadow />
      <instancedMesh ref={dust} args={[puff, dustMat, DUST]} frustumCulled={false} visible={false} />
    </>
  );
}
export default HarvestFx;
