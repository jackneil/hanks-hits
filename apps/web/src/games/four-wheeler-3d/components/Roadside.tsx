"use client";

/**
 * The roadside cool spots (lib/roadside.ts): the twelve landmarks, each built
 * once (components/architecture/roadside.ts), drawn only within 900 m, and
 * solid. Also runs their taps: "📸 Found it!", climbing the Lookout Tower and
 * the binoculars at the Lake Overlook.
 */
import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { KitMeshes } from "./architecture/KitMeshes";
import { SolidBoxes } from "./architecture/SolidBoxes";
import { ROADSIDE_SIGNS, roadsideParts, type RoadsideSign } from "./architecture/roadside";
import { signTexture } from "./army/armyTextures";
import { findLandmark, findRoadsideSpot, ROADSIDE_SPOTS, TOWER_DECK, type RoadsideSpot } from "../lib/roadside";
import { heightAt } from "../lib/terrain";
import { useAdventureSession } from "../lib/adventureSession";
import { useFourWheeler3dStore } from "../lib/store";
import { binoculars } from "../lib/scopeAim";

/** Beyond this the spot is not drawn (it stays solid). */
const DRAW_RANGE = 900;

let quilt: THREE.CanvasTexture | null = null;
/** A barn quilt: an eight-point star in bright patches, painted once. */
function quiltTexture() {
  if (quilt) return quilt;
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  const g = c.getContext("2d")!;
  const cell = 512 / 4;
  g.fillStyle = "#f4f1e8";
  g.fillRect(0, 0, 512, 512);
  const tri = (pts: [number, number][], color: string) => {
    g.fillStyle = color;
    g.beginPath();
    pts.forEach(([x, y], i) => (i ? g.lineTo(x * cell, y * cell) : g.moveTo(x * cell, y * cell)));
    g.closePath();
    g.fill();
  };
  // Centre square, then a point on each side and corner blocks (an Ohio star).
  g.fillStyle = "#c8372b";
  g.fillRect(cell * 1.5, cell * 1.5, cell, cell);
  for (const [x, y] of [[0, 0], [3, 0], [0, 3], [3, 3]]) {
    g.fillStyle = "#2f6fb3";
    g.fillRect(x * cell, y * cell, cell, cell);
    g.fillStyle = "#f6c445";
    g.fillRect(x * cell + cell * 0.3, y * cell + cell * 0.3, cell * 0.4, cell * 0.4);
  }
  const star = "#f6c445";
  tri([[1, 1], [2, 0.2], [3, 1]], star);
  tri([[1, 3], [2, 3.8], [3, 3]], star);
  tri([[1, 1], [0.2, 2], [1, 3]], star);
  tri([[3, 1], [3.8, 2], [3, 3]], star);
  tri([[1, 1], [2, 1.5], [1.5, 2]], "#4f9a3a");
  tri([[3, 1], [2, 1.5], [2.5, 2]], "#4f9a3a");
  tri([[1, 3], [2, 2.5], [1.5, 2]], "#4f9a3a");
  tri([[3, 3], [2, 2.5], [2.5, 2]], "#4f9a3a");
  g.strokeStyle = "#1d1f21";
  g.lineWidth = 10;
  g.strokeRect(5, 5, 502, 502);
  quilt = new THREE.CanvasTexture(c);
  quilt.colorSpace = THREE.SRGBColorSpace;
  return quilt;
}

function Sign({ sign }: { sign: RoadsideSign }) {
  const tex = useMemo(
    () => (sign.quilt ? quiltTexture() : signTexture(sign.text, { sub: sign.sub ?? "", bg: sign.bg, fg: sign.fg, star: false })),
    [sign],
  );
  if (sign.curve) {
    // Wrapped round a tank or a rocket: the arc is as wide as the sign.
    const arc = sign.size[0] / sign.curve;
    return (
      <mesh position={sign.pos}>
        <cylinderGeometry args={[sign.curve, sign.curve, sign.size[1], 32, 1, true, -arc / 2, arc]} />
        <meshStandardMaterial map={tex} roughness={0.6} />
      </mesh>
    );
  }
  return (
    <mesh position={sign.pos} rotation={sign.rot ?? [0, 0, 0]}>
      <planeGeometry args={sign.size} />
      <meshStandardMaterial map={tex} roughness={0.7} />
    </mesh>
  );
}

/** The windmill's fan, turning slowly in the breeze. */
function Rotor({ parts, hub }: { parts: Parameters<typeof KitMeshes>[0]["parts"]; hub: [number, number, number] }) {
  const ref = useRef<THREE.Group>(null);
  useFrame((_, dt) => {
    if (ref.current) ref.current.rotation.z -= Math.min(dt, 0.1) * 1.4;
  });
  return (
    <group position={hub} ref={ref}>
      <KitMeshes parts={parts} near={DRAW_RANGE} name="roadside-windmill-rotor" />
    </group>
  );
}

function Spot({ spot }: { spot: RoadsideSpot }) {
  const { parts, solids, rotor } = useMemo(() => roadsideParts(spot.kind), [spot.kind]);
  const y = useMemo(() => heightAt(spot.x, spot.z), [spot.x, spot.z]);
  const signs = ROADSIDE_SIGNS[spot.kind] ?? [];
  return (
    <group name={`roadside-${spot.id}`} position={[spot.x, y, spot.z]} rotation={[0, spot.heading, 0]}>
      <KitMeshes parts={parts} near={DRAW_RANGE} name={`roadside-${spot.id}-meshes`} />
      {rotor && <Rotor parts={rotor.parts} hub={rotor.hub} />}
      {signs.map((sign, i) => (
        <Sign key={i} sign={sign} />
      ))}
      <SolidBoxes solids={solids} name={`roadside-${spot.id}-solid`} />
    </group>
  );
}

/**
 * Dev only: `window.__fw3dRoadsidePhoto.frame(id)` points the camera at a
 * cool spot from a low, pulled-back angle for screenshots; `.clear()` gives
 * the camera back to the chase camera.
 */
function PhotoCamera() {
  const get = useThree((s) => s.get);
  useEffect(() => {
    if (process.env.NODE_ENV === "production") return;
    const scene = get().scene;
    let shot: { from: THREE.Vector3; at: THREE.Vector3 } | null = null;
    const before = scene.onBeforeRender;
    scene.onBeforeRender = (...args) => {
      const camera = args[2];
      if (shot) {
        camera.position.copy(shot.from);
        camera.lookAt(shot.at);
        camera.updateMatrixWorld();
      }
      before.apply(scene, args);
    };
    const target = window as Window & { __fw3dRoadsidePhoto?: unknown };
    target.__fw3dRoadsidePhoto = {
      frame: (id: string, distance: number, height: number, lookY: number, swing = 0) => {
        const spot = findRoadsideSpot(id);
        if (!spot) return null;
        const y = heightAt(spot.x, spot.z),
          a = spot.heading + swing;
        const from = new THREE.Vector3(spot.x + Math.sin(a) * distance, 0, spot.z + Math.cos(a) * distance);
        from.y = Math.max(heightAt(from.x, from.z) + 1.2, y + height);
        shot = { from, at: new THREE.Vector3(spot.x, y + lookY, spot.z) };
        // Somewhere out of shot for the player to stand: behind the camera.
        return { x: from.x + Math.sin(a) * 8, z: from.z + Math.cos(a) * 8 };
      },
      // Any shot: the camera at `from`, looking at `at` (world meters).
      look: (fx: number, fy: number, fz: number, ax: number, ay: number, az: number) => {
        shot = { from: new THREE.Vector3(fx, fy, fz), at: new THREE.Vector3(ax, ay, az) };
      },
      clear: () => {
        shot = null;
      },
    };
    return () => {
      scene.onBeforeRender = before;
      delete target.__fw3dRoadsidePhoto;
    };
  }, [get]);
  return null;
}

export function Roadside() {
  const seen = useRef(useAdventureSession.getState().action?.id ?? -1);
  useEffect(() => {
    const handle = () => {
      const session = useAdventureSession.getState(),
        action = session.action;
      if (!action || action.id === seen.current || !action.name.startsWith("roadside:")) return;
      seen.current = action.id;
      const store = useFourWheeler3dStore.getState();
      if (!store.hasStarted || store.isPaused) return;
      const spot = findRoadsideSpot(action.payload ?? "");
      if (!spot) return;
      const command = action.name.slice(9);
      const ground = heightAt(spot.x, spot.z);
      if (command === "find") {
        const found = findLandmark(store.progress, spot.id);
        if (!found) return store.setHint(`⭐ ${spot.name}. ${spot.fact}`);
        store.updateProgress(() => found.progress);
        store.setHint(`${found.message} ${spot.fact}`);
        return;
      }
      if (store.mode !== "foot") return store.setHint("Hop off first!");
      if (command === "climb" && spot.kind === "tower") {
        session.relocate({ x: spot.x, y: ground + TOWER_DECK + 0.3, z: spot.z }, spot.heading);
        store.setHint("\u{1F5FC} You climbed all the way up! Look how far you can see. Tap Climb down when you're done.");
        return;
      }
      if (command === "down" && spot.kind === "tower") {
        const out = 4.5;
        session.relocate(
          { x: spot.x + Math.sin(spot.heading) * out, y: ground + 0.2, z: spot.z + Math.cos(spot.heading) * out },
          spot.heading,
        );
        store.setHint("\u{1FA9C} Back on the ground.");
        return;
      }
      if (command === "look" && spot.kind === "overlook") {
        binoculars.on = true;
        useAdventureSession.setState({ scope: true, panel: null });
        store.setHint("\u{1F52D} Look around with the mouse, a finger, or the arrow keys. Tap Put down when you're done.");
      }
    };
    return useAdventureSession.subscribe(handle);
  }, []);
  return (
    <group name="roadside-cool-spots">
      <PhotoCamera />
      {ROADSIDE_SPOTS.map((spot) => (
        <Spot key={spot.id} spot={spot} />
      ))}
    </group>
  );
}
export default Roadside;
