"use client";
/**
 * The moving parts of a combine (lib/harvester.ts), drawn over its body
 * (FarmMachineModel.tsx draws the rest): the reel that drops and spins when
 * you Start Harvesting, the unloading pipe that swings out to the left, the
 * grain heaped in the tank as it fills, and the golden stream pouring out of
 * the spout. Built once; the frame loop only moves things.
 */
import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { PIPE, tankSize, useHarvestSession } from "../../lib/harvester";
import { useFourWheeler3dStore } from "../../lib/store";
import { parkedPose, tuningFor } from "../../lib/vehicles";
import { liveGrainLoad } from "../Fields";
import { solidFinish } from "./materials";

const STREAM = 28;

export function HarvesterRig({ type, lift, driven, accent }: { type: string; lift: number; driven: boolean; accent: string }) {
  const big = type === "bigcombine";
  const t = tuningFor(type);
  const W = t.chassis.width,
    H = t.chassis.height,
    L = t.chassis.length;
  const ground = -parkedPose(t).chassisY;
  const hw = (big ? 0.95 : 0.78) * W;
  const tankTop = (big ? 0.44 : 0.4) * H;
  const reel = useRef<THREE.Group>(null);
  const spin = useRef<THREE.Group>(null);
  const arm = useRef<THREE.Group>(null);
  const grain = useRef<THREE.Mesh>(null);
  const stream = useRef<THREE.InstancedMesh>(null);
  const live = useRef({ drop: 0, swing: 0, speed: 0 });
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const shapes = useMemo(
    () => ({
      bat: new THREE.CylinderGeometry(0.035, 0.035, hw * 2 - 0.3, 6).rotateZ(Math.PI / 2),
      shaft: new THREE.CylinderGeometry(0.06, 0.06, hw * 2 - 0.2, 8).rotateZ(Math.PI / 2),
      spokes: new THREE.BoxGeometry(0.05, 1.1, 0.05),
      tube: new THREE.CylinderGeometry(0.2, 0.2, PIPE.length * L, 10).rotateX(Math.PI / 2).translate(0, 0, (PIPE.length * L) / 2),
      riser: new THREE.CylinderGeometry(0.22, 0.22, 1, 10),
      spout: new THREE.CylinderGeometry(0.17, 0.22, 0.7, 10),
      heap: new THREE.BoxGeometry(0.5 * W, 1, 0.4 * L),
      kernel: new THREE.BoxGeometry(0.09, 0.09, 0.09),
    }),
    [hw, L, W],
  );
  const mats = useMemo(
    () => ({ accent: solidFinish(accent), dark: solidFinish("#2a2c2e"), grain: solidFinish("#d9b247") }),
    [accent],
  );
  const pivot: [number, number, number] = [PIPE.pivotX * W, tankTop + 0.04 * H, PIPE.pivotZ * L];
  const riserBottom = -0.1 * H;
  useFrame(({ clock }, delta) => {
    const dt = Math.min(delta, 0.1);
    const h = useHarvestSession.getState();
    const store = useFourWheeler3dStore.getState();
    const id = driven ? store.progress.adventure.activeVehicleId : null;
    const on = !!id && h.on === id && !store.isPaused;
    const pouring = !!id && h.pouring === id;
    const s = live.current;
    // About half a second to drop the reel or swing the pipe, FS25 style.
    s.drop += ((on ? 1 : 0) - s.drop) * Math.min(1, dt * 5);
    s.swing += ((pouring ? 1 : 0) - s.swing) * Math.min(1, dt * 3);
    s.speed += ((on ? 5 : 0) - s.speed) * Math.min(1, dt * 2);
    if (reel.current) reel.current.position.y = ground + 0.3 * H - s.drop * 0.35;
    if (spin.current) spin.current.rotation.x -= s.speed * dt;
    if (arm.current) arm.current.rotation.y = s.swing * (Math.PI / 2);
    if (grain.current) {
      const fill = id ? Math.min(1, liveGrainLoad(id) / Math.max(1, tankSize(type))) : 0;
      grain.current.visible = fill > 0.01;
      grain.current.scale.y = Math.max(0.01, fill * 0.85);
      grain.current.position.y = tankTop - 0.85 + (fill * 0.85) / 2;
    }
    const m = stream.current;
    if (!m) return;
    m.visible = pouring && !!h.into && s.swing > 0.9;
    if (!m.visible) return;
    // Kernels fall from the spout in a short arc.
    const x0 = pivot[0] + PIPE.length * L,
      y0 = pivot[1] - 0.4,
      z0 = pivot[2];
    for (let i = 0; i < STREAM; i++) {
      const k = (clock.elapsedTime * 1.8 + i / STREAM) % 1;
      dummy.position.set(x0 + k * 0.6 + Math.sin(i * 7.1) * 0.12, y0 - k * k * 3.2, z0 + Math.cos(i * 3.7) * 0.12);
      dummy.rotation.set(i, k * 6, i * 2);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
  });
  const reelZ = 0.65 * L;
  return (
    <group position={[0, lift, 0]} name="harvester-rig">
      {/* The reel: bats on a spinning shaft above the cutter bar. */}
      <group ref={reel} position={[0, ground + 0.3 * H, reelZ]}>
        <group ref={spin}>
          <mesh geometry={shapes.shaft} material={mats.dark} />
          {[0, 1, 2, 3, 4, 5].map((i) => {
            const a = (i / 6) * Math.PI * 2;
            return <mesh key={i} geometry={shapes.bat} material={mats.accent} position={[0, Math.cos(a) * 0.5, Math.sin(a) * 0.5]} />;
          })}
          {[-hw + 0.3, 0, hw - 0.3].map((x) =>
            [0, Math.PI / 3, (2 * Math.PI) / 3].map((r) => (
              <mesh key={`${x}-${r}`} geometry={shapes.spokes} material={mats.accent} position={[x, 0, 0]} rotation={[r, 0, 0]} />
            )),
          )}
        </group>
      </group>
      {/* The riser up the back of the tank, then the arm that swings out. */}
      <mesh geometry={shapes.riser} material={mats.accent} position={[pivot[0], (riserBottom + pivot[1]) / 2, pivot[2]]} scale={[1, pivot[1] - riserBottom, 1]} />
      <group ref={arm} position={pivot}>
        <mesh geometry={shapes.tube} material={mats.accent} />
        <mesh geometry={shapes.spout} material={mats.dark} position={[0, -0.3, PIPE.length * L]} />
      </group>
      {/* Grain heaped in the tank. */}
      <mesh ref={grain} geometry={shapes.heap} material={mats.grain} position={[0, tankTop - 0.5, -0.06 * L]} visible={false} />
      <instancedMesh ref={stream} args={[shapes.kernel, mats.grain, STREAM]} frustumCulled={false} visible={false} />
    </group>
  );
}
export default HarvesterRig;
