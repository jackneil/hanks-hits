"use client";
/**
 * RV Town rentals running out (lib/rvTown.ts).
 *
 * Once a second it checks the game clock. The evening before a rental ends
 * it says so; when the morning comes the rented RV (or tent) "goes back to
 * RV Town": a sparkly poof where it stood and a friendly message. If you are
 * sitting in it you are set down on foot beside it first, and if you are
 * inside its room you are put back outside. Always mounted, so a rental
 * driven far from Mudfest still goes back.
 */
import { useEffect, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { useFourWheeler3dStore } from "../lib/store";
import { useAdventureSession } from "../lib/adventureSession";
import { trailerTransforms } from "../lib/activitiesSession";
import { heightAt } from "../lib/terrain";
import { dueRentals, planRentalReturn, rentalsEndingSoon, returnRental, RENTAL_HINTS } from "../lib/rvTown";
import { RV_TOWN_ITEMS } from "../lib/rvTownData";
import { leaveInterior } from "./HomeLife";
import { devHandleEnabled } from "../lib/devParams";

type Poof = { id: number; x: number; y: number; z: number };

const SPARKS = 36;
const sparkGeo = new THREE.OctahedronGeometry(0.16, 0);
const puffGeo = new THREE.SphereGeometry(1, 14, 10);
/** Which way each sparkle flies, and how fast. */
const DIRS = Array.from({ length: SPARKS }, (_, i) => {
  const a = (i / SPARKS) * Math.PI * 2,
    up = 0.4 + ((i * 37) % 10) / 10;
  return new THREE.Vector3(Math.cos(a), up, Math.sin(a)).normalize().multiplyScalar(4 + ((i * 13) % 5));
});

function PoofEffect({ poof, onDone }: { poof: Poof; onDone: (id: number) => void }) {
  const group = useRef<THREE.Group>(null);
  const age = useRef(0);
  const puffMat = useRef<THREE.MeshBasicMaterial>(null);
  useFrame((_, raw) => {
    age.current += Math.min(raw, 0.1);
    const t = age.current;
    if (t > 1.8) {
      onDone(poof.id);
      return;
    }
    const g = group.current;
    if (!g) return;
    g.children.forEach((child, i) => {
      if (i === 0) {
        const s = 1 + t * 5;
        child.scale.set(s, s * 0.8, s);
        if (puffMat.current) puffMat.current.opacity = Math.max(0, 0.7 * (1 - t / 1.2));
        return;
      }
      const d = DIRS[i - 1];
      child.position.set(d.x * t, d.y * t - 2 * t * t + 1.2, d.z * t);
      child.rotation.set(t * 6 + i, t * 4, 0);
      const s = Math.max(0, 1 - t / 1.6);
      child.scale.setScalar(s);
    });
  });
  return (
    <group ref={group} position={[poof.x, poof.y, poof.z]}>
      <mesh geometry={puffGeo} position={[0, 1.2, 0]}>
        <meshBasicMaterial ref={puffMat} color="#fffbea" transparent opacity={0.7} depthWrite={false} />
      </mesh>
      {DIRS.map((_, i) => (
        <mesh key={i} geometry={sparkGeo}>
          <meshBasicMaterial color={["#ffd84a", "#ffffff", "#7fd3ff", "#ff9ad5"][i % 4]} />
        </mesh>
      ))}
    </group>
  );
}

export function RvRentals() {
  const [poofs, setPoofs] = useState<Poof[]>([]);
  const done = (id: number) => setPoofs((list) => list.filter((p) => p.id !== id));
  const live = useRef({ wait: 0, warned: new Set<string>(), leaving: null as string | null, nextPoof: 1, force: false });
  // Development builds only: end every rental now, for browser checks.
  useEffect(() => {
    if (!devHandleEnabled()) return;
    const w = window as Window & { __fw3dEndRentals?: () => void };
    w.__fw3dEndRentals = () => {
      live.current.force = true;
      live.current.wait = 0;
    };
    return () => {
      delete w.__fw3dEndRentals;
    };
  }, []);
  useFrame((_, raw) => {
    const dt = Math.min(raw, 0.1);
    const L = live.current;
    L.wait -= dt;
    if (L.wait > 0) return;
    L.wait = 1;
    const store = useFourWheeler3dStore.getState();
    const s = useAdventureSession.getState();
    const a = store.progress.adventure;
    const day = store.progress.day,
      clock = store.clock;
    for (const v of rentalsEndingSoon(a, day, clock)) {
      const key = `${v.id}@${v.rentalUntilDay}`;
      if (L.warned.has(key)) continue;
      L.warned.add(key);
      store.setHint(RENTAL_HINTS.soon);
    }
    const due = L.force ? Object.values(a.fleet).filter((v) => v.rentalUntilDay !== undefined) : dueRentals(a, day, clock);
    if (!due.length) L.force = false;
    for (const v of due) {
      const plan = planRentalReturn(v.id, {
        drivingId: store.mode === "vehicle" ? a.activeVehicleId : null,
        interiorId: s.interior?.id ?? null,
      });
      if (plan === "exit-first") {
        // Set the rider down on foot beside it first; it goes next second.
        // Asked again every check: one ask can be refused (the live speed
        // lands back on the snapshot first, or another action takes the slot).
        L.leaving = v.id;
        useAdventureSession.setState({ playerSnapshot: { ...s.playerSnapshot, speed: 0 } });
        s.requestAction("world:exit");
        continue;
      }
      L.leaving = null;
      const inside = plan === "leave-room";
      // Where it stood: the live spot while you drove it, else its parking spot.
      const at = trailerTransforms.get(v.id)?.position ?? v.position;
      store.updateProgress((p) => ({ ...p, adventure: returnRental(p.adventure, v.id) }));
      trailerTransforms.delete(v.id);
      // Inside its room: with the RV gone, leaving puts you on foot outside.
      if (inside) leaveInterior();
      const label = RV_TOWN_ITEMS.find((i) => i.key === v.type)?.label ?? "RV";
      store.setHint(
        label.includes("Tent") ? `⏰ Your rental ${label} went back to RV Town!` : RENTAL_HINTS.gone,
      );
      const id = L.nextPoof++;
      setPoofs((list) => [...list, { id, x: at.x, y: heightAt(at.x, at.z), z: at.z }]);
    }
  });
  return (
    <>
      {poofs.map((p) => (
        <PoofEffect key={p.id} poof={p} onDone={done} />
      ))}
    </>
  );
}

export default RvRentals;
