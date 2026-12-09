"use client";

/**
 * The Marina: the long wooden dock out into the lake where every boat you
 * buy waits in its slip, the Mega Yacht at the very end (lib/marina.ts).
 * Built once (components/architecture/marina.ts), drawn in a few merged
 * meshes, with solid colliders for the deck, gangway and railings.
 */
import { useMemo } from "react";
import { KitMeshes } from "./architecture/KitMeshes";
import { SolidBoxes } from "./architecture/SolidBoxes";
import { MARINA_SIGN, marinaParts } from "./architecture/marina";
import { signTexture } from "./army/armyTextures";

export function Marina() {
  const { parts, solids } = useMemo(() => marinaParts(), []);
  return (
    <group name="marina">
      <KitMeshes parts={parts} name="marina-dock" />
      <SolidBoxes solids={solids} name="marina-dock-solid" />
      <MarinaSign />
    </group>
  );
}

/** The MARINA arch over the top of the gangway. */
function MarinaSign() {
  const tex = useMemo(
    () => signTexture("MARINA", { sub: "BOAT SLIPS · BIG BOATS AT THE END", bg: "#1f4f7a", fg: "#f7f3e8", star: false }),
    [],
  );
  const [x, y, z] = MARINA_SIGN;
  return (
    <group position={[x, y, z]} rotation={[0, -Math.PI / 2, 0]}>
      {[-1.7, 1.7].map((dx) => (
        <mesh key={dx} position={[dx, 1.8, 0]} castShadow>
          <boxGeometry args={[0.22, 3.6, 0.22]} />
          <meshStandardMaterial color="#6f5a46" roughness={0.9} />
        </mesh>
      ))}
      <mesh position={[0, 3.55, 0]} castShadow>
        <boxGeometry args={[3.9, 0.95, 0.12]} />
        <meshStandardMaterial color="#5d4a3a" roughness={0.9} />
      </mesh>
      {[0.07, -0.07].map((dz) => (
        <mesh key={dz} position={[0, 3.55, dz]} rotation={[0, dz < 0 ? Math.PI : 0, 0]}>
          <planeGeometry args={[3.7, 0.85]} />
          <meshStandardMaterial map={tex} roughness={0.8} />
        </mesh>
      ))}
    </group>
  );
}
