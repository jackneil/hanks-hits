/**
 * Army sounds, all made live with Web Audio (no downloaded recordings):
 * the tank cannon boom, explosions, machine guns, rockets, flak, the robots'
 * laser zaps, the war siren, and the running loops for a tank's diesel and
 * tracks, a jet's roar and a helicopter's rotor thump.
 *
 * Built like a real sound: a boom is a sharp noise crack plus a low sine
 * thump with a long tail through a low-pass filter; a diesel is filtered
 * pulse exhaust, its pitch riding the throttle; tracks are a rattling noise
 * band whose rate follows the speed. Everything respects the game's sound
 * switch (lib/sounds.ts).
 */

import { getGameAudio, type GameAudioChannel } from "@/shared/lib/audio";
import { sounds } from "./sounds";

let channel: GameAudioChannel | null = null;
let ctx: BaseAudioContext | null = null;
let master: GainNode | null = null;
let noise: AudioBuffer | null = null;

/** The army's own sub-mix on the shared game audio bus, so clips hear it too. */
function audio(): { ctx: BaseAudioContext; out: GainNode; noise: AudioBuffer } | null {
  if (typeof window === "undefined" || !sounds.isEnabled()) return null;
  try {
    if (!channel || channel.disposed || !ctx || !master || !noise) {
      const bus = getGameAudio();
      if (!bus) return null;
      channel = bus.channel("four-wheeler-3d:army");
      ctx = channel.context;
      master = ctx.createGain();
      master.gain.value = 0.55;
      // A gentle limiter so a big battle never clips.
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.ratio.value = 6;
      master.connect(comp);
      comp.connect(channel.input);
      noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    return { ctx, out: master, noise };
  } catch {
    return null;
  }
}

/** Quieter with distance, silent past `reach` meters. */
export function distanceGain(distance: number, reach = 600): number {
  if (!Number.isFinite(distance) || distance >= reach) return 0;
  return Math.max(0, 1 / (1 + distance / 40)) * (1 - distance / reach);
}

function noiseBurst(
  a: NonNullable<ReturnType<typeof audio>>,
  { gain, decay, freq, q = 0.7, type = "lowpass" as BiquadFilterType, delay = 0 }: {
    gain: number;
    decay: number;
    freq: number;
    q?: number;
    type?: BiquadFilterType;
    delay?: number;
  },
) {
  const t = a.ctx.currentTime + delay;
  const src = a.ctx.createBufferSource();
  src.buffer = a.noise;
  src.playbackRate.value = 0.7 + Math.random() * 0.6;
  const f = a.ctx.createBiquadFilter();
  f.type = type;
  f.frequency.setValueAtTime(freq, t);
  f.frequency.exponentialRampToValueAtTime(Math.max(40, freq * 0.25), t + decay);
  f.Q.value = q;
  const g = a.ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
  src.connect(f);
  f.connect(g);
  g.connect(a.out);
  src.start(t, Math.random() * 1.5);
  src.stop(t + decay + 0.05);
}

function thump(
  a: NonNullable<ReturnType<typeof audio>>,
  from: number,
  to: number,
  gain: number,
  decay: number,
  delay = 0,
) {
  const t = a.ctx.currentTime + delay;
  const o = a.ctx.createOscillator();
  o.type = "sine";
  o.frequency.setValueAtTime(from, t);
  o.frequency.exponentialRampToValueAtTime(to, t + decay * 0.8);
  const g = a.ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
  o.connect(g);
  g.connect(a.out);
  o.start(t);
  o.stop(t + decay + 0.05);
}

export type ArmySound =
  | "cannon"
  | "explosion"
  | "bigExplosion"
  | "mg"
  | "rocket"
  | "flak"
  | "mortar"
  | "laser"
  | "rifle"
  | "spark"
  | "clank"
  | "siren"
  | "victory"
  | "ko";

/** Play one shot or bang. `distance` in meters from the listener. */
export function playArmy(kind: ArmySound, distance = 0): void {
  const a = audio();
  if (!a) return;
  const d = kind === "siren" || kind === "victory" || kind === "ko" ? 1 : distanceGain(distance, kind === "laser" || kind === "rifle" ? 260 : 900);
  if (d <= 0.002) return;
  // Far bangs lose their crack (air soaks up the highs) and arrive late.
  const far = Math.min(1, distance / 500);
  const delay = Math.min(1.2, distance / 343);
  switch (kind) {
    case "cannon":
      noiseBurst(a, { gain: 0.9 * d, decay: 0.25, freq: 5000 * (1 - far * 0.8), delay });
      thump(a, 120, 32, 1.0 * d, 1.3, delay);
      noiseBurst(a, { gain: 0.5 * d, decay: 1.8, freq: 400, delay: delay + 0.03 });
      break;
    case "explosion":
    case "bigExplosion": {
      const big = kind === "bigExplosion" ? 1.4 : 1;
      noiseBurst(a, { gain: 0.8 * d * big, decay: 0.5, freq: 2600 * (1 - far * 0.7), delay });
      thump(a, 90, 25, 0.9 * d * big, 1.6 * big, delay);
      noiseBurst(a, { gain: 0.45 * d * big, decay: 2.4 * big, freq: 300, delay: delay + 0.05 });
      // Debris rattling down.
      for (let i = 0; i < 4; i++)
        noiseBurst(a, { gain: 0.08 * d, decay: 0.08, freq: 3000, type: "bandpass", q: 3, delay: delay + 0.5 + Math.random() * 0.9 });
      break;
    }
    case "mg":
      noiseBurst(a, { gain: 0.35 * d, decay: 0.07, freq: 3500 * (1 - far * 0.7), delay });
      thump(a, 180, 60, 0.25 * d, 0.09, delay);
      break;
    case "rifle":
      noiseBurst(a, { gain: 0.22 * d, decay: 0.09, freq: 4200, delay });
      break;
    case "rocket":
      noiseBurst(a, { gain: 0.5 * d, decay: 1.1, freq: 1800, type: "bandpass", q: 0.8, delay });
      thump(a, 70, 40, 0.4 * d, 0.4, delay);
      break;
    case "flak":
      noiseBurst(a, { gain: 0.45 * d, decay: 0.12, freq: 3000, delay });
      thump(a, 150, 50, 0.4 * d, 0.2, delay);
      break;
    case "mortar":
      thump(a, 220, 70, 0.6 * d, 0.35, delay);
      noiseBurst(a, { gain: 0.3 * d, decay: 0.4, freq: 900, delay });
      break;
    case "laser": {
      const t = a.ctx.currentTime;
      const o = a.ctx.createOscillator();
      o.type = "sawtooth";
      o.frequency.setValueAtTime(1600, t);
      o.frequency.exponentialRampToValueAtTime(220, t + 0.18);
      const f = a.ctx.createBiquadFilter();
      f.type = "lowpass";
      f.frequency.value = 2400;
      const g = a.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.12 * d, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
      o.connect(f);
      f.connect(g);
      g.connect(a.out);
      o.start(t);
      o.stop(t + 0.22);
      break;
    }
    case "spark":
      for (let i = 0; i < 3; i++)
        noiseBurst(a, { gain: 0.15 * d, decay: 0.05, freq: 6000, type: "highpass", delay: delay + i * 0.05 });
      break;
    case "clank":
      noiseBurst(a, { gain: 0.25 * d, decay: 0.3, freq: 1800, type: "bandpass", q: 8, delay });
      noiseBurst(a, { gain: 0.2 * d, decay: 0.4, freq: 900, type: "bandpass", q: 10, delay: delay + 0.12 });
      break;
    case "siren": {
      // The base air-raid siren: a slow rise and fall, three times.
      const t = a.ctx.currentTime;
      const o = a.ctx.createOscillator();
      o.type = "triangle";
      for (let i = 0; i < 3; i++) {
        o.frequency.setValueAtTime(220, t + i * 2.2);
        o.frequency.linearRampToValueAtTime(620, t + i * 2.2 + 1.2);
        o.frequency.linearRampToValueAtTime(260, t + i * 2.2 + 2.2);
      }
      const g = a.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.16, t + 0.4);
      g.gain.setValueAtTime(0.16, t + 6.2);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 6.6);
      o.connect(g);
      g.connect(a.out);
      o.start(t);
      o.stop(t + 6.7);
      break;
    }
    case "victory": {
      const t = a.ctx.currentTime;
      [523, 659, 784, 1047].forEach((f, i) => {
        const o = a.ctx.createOscillator();
        o.type = "triangle";
        o.frequency.value = f;
        const g = a.ctx.createGain();
        g.gain.setValueAtTime(0.0001, t + i * 0.16);
        g.gain.exponentialRampToValueAtTime(0.14, t + i * 0.16 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.16 + (i === 3 ? 1.2 : 0.3));
        o.connect(g);
        g.connect(a.out);
        o.start(t + i * 0.16);
        o.stop(t + i * 0.16 + 1.3);
      });
      break;
    }
    case "ko":
      thump(a, 300, 90, 0.18, 0.5);
      break;
  }
}

/** A running engine loop: tank diesel and tracks, jet roar, rotor thump. */
export type LoopKind = "tank" | "truck" | "jet" | "rotor" | "boat";
type Loop = {
  kind: LoopKind;
  nodes: AudioScheduledSourceNode[];
  gain: GainNode;
  main: AudioParam[];
  filter: BiquadFilterNode;
  tracks: GainNode | null;
  trackRate: AudioParam | null;
};
let loop: Loop | null = null;

function pulseBuffer(a: NonNullable<ReturnType<typeof audio>>, sharp: number) {
  // One exhaust pulse: a quick bang that rings down, looped at the firing rate.
  const len = Math.round(a.ctx.sampleRate * 0.05);
  const b = a.ctx.createBuffer(1, len, a.ctx.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < len; i++) {
    const t = i / len;
    d[i] = (Math.random() * 0.6 + 0.4) * Math.exp(-t * sharp) * (i % 7 < 4 ? 1 : -0.7);
  }
  return b;
}

/** Start (or switch) the engine loop for the ride you are in. */
export function startArmyLoop(kind: LoopKind): void {
  if (loop?.kind === kind) return;
  stopArmyLoop();
  const a = audio();
  if (!a) return;
  const gain = a.ctx.createGain();
  gain.gain.value = 0.0001;
  const filter = a.ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = 500;
  filter.connect(gain);
  gain.connect(a.out);
  const nodes: AudioScheduledSourceNode[] = [];
  const main: AudioParam[] = [];
  let tracks: GainNode | null = null,
    trackRate: AudioParam | null = null;
  if (kind === "tank" || kind === "truck" || kind === "boat") {
    const src = a.ctx.createBufferSource();
    src.buffer = pulseBuffer(a, kind === "tank" ? 6 : 9);
    src.loop = true;
    src.playbackRate.value = 0.5;
    src.connect(filter);
    nodes.push(src);
    main.push(src.playbackRate);
    if (kind === "tank") {
      // The clatter of steel track links over the sprockets.
      const t = a.ctx.createBufferSource();
      t.buffer = pulseBuffer(a, 30);
      t.loop = true;
      t.playbackRate.value = 0.1;
      const tf = a.ctx.createBiquadFilter();
      tf.type = "bandpass";
      tf.frequency.value = 1400;
      tf.Q.value = 1.4;
      tracks = a.ctx.createGain();
      tracks.gain.value = 0;
      t.connect(tf);
      tf.connect(tracks);
      tracks.connect(gain);
      nodes.push(t);
      trackRate = t.playbackRate;
    }
  } else if (kind === "jet") {
    const src = a.ctx.createBufferSource();
    src.buffer = a.noise;
    src.loop = true;
    filter.type = "bandpass";
    filter.Q.value = 0.5;
    src.connect(filter);
    const whine = a.ctx.createOscillator();
    whine.type = "sawtooth";
    whine.frequency.value = 900;
    const wg = a.ctx.createGain();
    wg.gain.value = 0.03;
    whine.connect(wg);
    wg.connect(gain);
    nodes.push(src, whine);
    main.push(whine.frequency);
  } else {
    // Rotor: a noise "whump" chopped by a slow square wave.
    const src = a.ctx.createBufferSource();
    src.buffer = a.noise;
    src.loop = true;
    const chop = a.ctx.createGain();
    chop.gain.value = 0.4;
    const lfo = a.ctx.createOscillator();
    lfo.type = "square";
    lfo.frequency.value = 6;
    const depth = a.ctx.createGain();
    depth.gain.value = 0.4;
    lfo.connect(depth);
    depth.connect(chop.gain);
    src.connect(chop);
    chop.connect(filter);
    filter.frequency.value = 320;
    nodes.push(src, lfo);
    main.push(lfo.frequency);
  }
  nodes.forEach((n) => n.start());
  loop = { kind, nodes, gain, main, filter, tracks, trackRate };
}

/** Feed the loop the ride's speed (0..1) and throttle (0..1). */
export function setArmyLoop(level: number, throttle: number): void {
  const a = audio();
  if (!loop || !a) return;
  const t = a.ctx.currentTime;
  const l = Math.max(0, Math.min(1, level)),
    th = Math.max(0, Math.min(1, throttle));
  const k = loop.kind;
  const vol =
    k === "jet" ? 0.12 + l * 0.35 : k === "rotor" ? 0.35 : k === "tank" ? 0.3 + th * 0.25 : 0.22 + th * 0.2;
  loop.gain.gain.setTargetAtTime(vol, t, 0.15);
  for (const p of loop.main) {
    const value =
      k === "jet"
        ? 500 + l * 1400 + th * 300
        : k === "rotor"
          ? 5.5 + l * 2.5
          : (k === "tank" ? 0.42 : 0.55) + l * 0.6 + th * 0.35;
    p.setTargetAtTime(value, t, 0.2);
  }
  loop.filter.frequency.setTargetAtTime(
    k === "jet" ? 600 + l * 2200 : k === "rotor" ? 300 + l * 200 : 380 + th * 900,
    t,
    0.2,
  );
  if (loop.tracks && loop.trackRate) {
    loop.tracks.gain.setTargetAtTime(Math.min(0.5, l * 1.4), t, 0.1);
    loop.trackRate.setTargetAtTime(0.08 + l * 1.1, t, 0.1);
  }
}

export function stopArmyLoop(): void {
  if (!loop) return;
  const old = loop;
  loop = null;
  try {
    const t = ctx?.currentTime ?? 0;
    old.gain.gain.setTargetAtTime(0.0001, t, 0.05);
    old.nodes.forEach((n) => n.stop(t + 0.3));
  } catch {
    // Already stopped.
  }
}
