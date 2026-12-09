/**
 * Painted-on textures for the army base, drawn once on a canvas: signs,
 * the camo net, the base flag, and the soft round sprites for fire, smoke
 * and sparks. Nothing is downloaded. Every function caches its result.
 */
import * as THREE from "three";
import { CAMO_COLORS } from "../../lib/armyCamo";

const cache = new Map<string, THREE.Texture>();

function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return { c, g: c.getContext("2d")! };
}

/** A sign board: big stenciled letters on olive (or any) paint. */
export function signTexture(
  text: string,
  {
    sub = "",
    bg = "#3f4a2a",
    fg = "#f3efe0",
    width = 1024,
    height = 256,
    star = true,
  }: { sub?: string; bg?: string; fg?: string; width?: number; height?: number; star?: boolean } = {},
): THREE.Texture {
  const key = `sign|${text}|${sub}|${bg}|${fg}|${width}|${height}|${star}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const { c, g } = canvas(width, height);
  g.fillStyle = bg;
  g.fillRect(0, 0, width, height);
  // Weathering: faint streaks and a border.
  g.globalAlpha = 0.08;
  for (let i = 0; i < 60; i++) {
    g.fillStyle = i % 2 ? "#000" : "#fff";
    g.fillRect(Math.random() * width, 0, 1 + Math.random() * 3, height);
  }
  g.globalAlpha = 1;
  g.strokeStyle = fg;
  g.lineWidth = height * 0.04;
  g.strokeRect(height * 0.06, height * 0.06, width - height * 0.12, height - height * 0.12);
  g.fillStyle = fg;
  g.textAlign = "center";
  g.textBaseline = "middle";
  const big = sub ? height * 0.42 : height * 0.55;
  g.font = `900 ${big}px "Arial Black", Impact, sans-serif`;
  const y = sub ? height * 0.42 : height * 0.52;
  let max = width * (star ? 0.72 : 0.88);
  while (g.measureText(text).width > max && big > 10) {
    g.font = `900 ${(max / g.measureText(text).width) * big}px "Arial Black", Impact, sans-serif`;
    max = width * (star ? 0.72 : 0.88);
    break;
  }
  g.fillText(text, width / 2, y);
  if (sub) {
    g.font = `700 ${height * 0.16}px Arial, sans-serif`;
    g.fillText(sub, width / 2, height * 0.78);
  }
  if (star)
    for (const x of [height * 0.55, width - height * 0.55]) drawStar(g, x, height / 2, height * 0.26, "#e2c044");
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  cache.set(key, t);
  return t;
}

function drawStar(g: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string) {
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5,
      rr = i % 2 ? r * 0.42 : r;
    g.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
  }
  g.closePath();
  g.fillStyle = color;
  g.fill();
}

/** The base flag: olive drab with a gold star and border. No real country's. */
export function flagTexture(): THREE.Texture {
  const hit = cache.get("flag");
  if (hit) return hit;
  const { c, g } = canvas(512, 320);
  g.fillStyle = "#4b5530";
  g.fillRect(0, 0, 512, 320);
  g.fillStyle = "#2f361d";
  g.fillRect(0, 0, 512, 34);
  g.fillRect(0, 286, 512, 34);
  g.strokeStyle = "#d9b441";
  g.lineWidth = 8;
  g.strokeRect(14, 14, 484, 292);
  drawStar(g, 256, 160, 92, "#d9b441");
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  cache.set("flag", t);
  return t;
}

/** Camo netting: leafy cut-outs in the four woodland colors, with holes. */
export function camoNetTexture(): THREE.Texture {
  const hit = cache.get("net");
  if (hit) return hit;
  const { c, g } = canvas(512, 512);
  g.clearRect(0, 0, 512, 512);
  for (let i = 0; i < 1400; i++) {
    g.fillStyle = CAMO_COLORS[(i * 7) % 4];
    g.save();
    g.translate(Math.random() * 512, Math.random() * 512);
    g.rotate(Math.random() * Math.PI);
    g.beginPath();
    g.ellipse(0, 0, 6 + Math.random() * 12, 3 + Math.random() * 6, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
  // The net cords.
  g.strokeStyle = "rgba(40,40,30,0.8)";
  g.lineWidth = 1.5;
  for (let i = 0; i < 512; i += 24) {
    g.beginPath();
    g.moveTo(i, 0);
    g.lineTo(i + 512, 512);
    g.moveTo(i, 0);
    g.lineTo(i - 512, 512);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  cache.set("net", t);
  return t;
}

/** A soft round puff for fire, smoke and dust sprites. */
export function puffTexture(): THREE.Texture {
  const hit = cache.get("puff");
  if (hit) return hit;
  const { c, g } = canvas(128, 128);
  const grad = g.createRadialGradient(64, 64, 4, 64, 64, 62);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.45, "rgba(255,255,255,0.55)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  // Lumpy edges so smoke does not look like perfect balls.
  g.globalCompositeOperation = "destination-out";
  for (let i = 0; i < 40; i++) {
    g.fillStyle = `rgba(0,0,0,${Math.random() * 0.25})`;
    g.beginPath();
    g.arc(Math.random() * 128, Math.random() * 128, 6 + Math.random() * 14, 0, Math.PI * 2);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  cache.set("puff", t);
  return t;
}

/** A burn mark: a charred center fading out with ragged soot streaks. */
export function scorchTexture(): THREE.Texture {
  const hit = cache.get("scorch");
  if (hit) return hit;
  const { c, g } = canvas(256, 256);
  const grad = g.createRadialGradient(128, 128, 8, 128, 128, 124);
  grad.addColorStop(0, "rgba(8,6,4,0.95)");
  grad.addColorStop(0.35, "rgba(20,16,12,0.85)");
  grad.addColorStop(0.7, "rgba(40,32,24,0.35)");
  grad.addColorStop(1, "rgba(40,32,24,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 26; i++) {
    const a = Math.random() * Math.PI * 2,
      len = 60 + Math.random() * 60;
    g.strokeStyle = `rgba(10,8,6,${0.2 + Math.random() * 0.3})`;
    g.lineWidth = 2 + Math.random() * 6;
    g.beginPath();
    g.moveTo(128, 128);
    g.lineTo(128 + Math.cos(a) * len, 128 + Math.sin(a) * len);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  cache.set("scorch", t);
  return t;
}

/** A name tag: the soldier's name, white, or glowing in a special color. */
export function nameTagTexture(name: string, color: string | null): THREE.Texture {
  const key = `tag|${name}|${color}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const { c, g } = canvas(256, 64);
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.font = `800 40px Arial, sans-serif`;
  if (color) {
    g.shadowColor = color;
    g.shadowBlur = 16;
    g.fillStyle = color;
    g.fillText(name, 128, 34);
    g.shadowBlur = 6;
    g.fillStyle = "#ffffff";
    g.globalAlpha = 0.6;
    g.fillText(name, 128, 34);
  } else {
    g.lineWidth = 6;
    g.strokeStyle = "rgba(0,0,0,0.7)";
    g.strokeText(name, 128, 34);
    g.fillStyle = "#ffffff";
    g.fillText(name, 128, 34);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  cache.set(key, t);
  return t;
}
