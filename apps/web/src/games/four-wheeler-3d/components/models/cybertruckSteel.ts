/**
 * Bare brushed stainless steel for the Cybertruck: a metal with fine streaks
 * running along the length (the UVs are meters along z), so the light slides
 * across the flat panels the way it does on the real truck.
 */
import * as THREE from "three";

let steel: THREE.MeshPhysicalMaterial | null = null;
export function brushedSteel(): THREE.Material {
  if (steel) return steel;
  let streaks: THREE.CanvasTexture | null = null;
  if (typeof document !== "undefined") {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 128;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#8a8a8a";
    ctx.fillRect(0, 0, c.width, c.height);
    // Thousands of fine horizontal scratches, lighter and darker.
    let seed = 7;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 2600; i++) {
      const v = 110 + Math.floor(rand() * 60);
      ctx.strokeStyle = `rgba(${v},${v},${v},0.5)`;
      ctx.lineWidth = rand() < 0.1 ? 1.5 : 0.6;
      const y = rand() * c.height,
        x = rand() * c.width;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 40 + rand() * 200, y + (rand() - 0.5) * 0.6);
      ctx.stroke();
    }
    streaks = new THREE.CanvasTexture(c);
    streaks.wrapS = streaks.wrapT = THREE.RepeatWrapping;
    // UVs are meters: about one texture every 1.5 m along, 0.4 m up.
    streaks.repeat.set(0.66, 2.5);
    streaks.anisotropy = 8;
  }
  steel = new THREE.MeshPhysicalMaterial({
    name: "Cybertruck brushed stainless",
    color: "#c9cdd1",
    metalness: 1,
    roughness: 0.38,
    roughnessMap: streaks,
    anisotropy: 0.7,
    anisotropyRotation: 0,
    clearcoat: 0,
  });
  return steel;
}
