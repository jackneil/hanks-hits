/**
 * Smooth remote players. Snapshots arrive about ten times a second; we draw
 * each remote player a little in the past (DELAY_MS) and blend between the
 * two snapshots around that moment, so motion looks smooth even when packets
 * arrive unevenly. Heading turns the short way round. A big jump (a teleport,
 * a respawn) snaps instead of sliding across the map.
 */
import { wrapAngle, type Anim } from "./protocol";

export const DELAY_MS = 150;
/** Farther than this between two snapshots is a teleport: no sliding. */
export const SNAP_DISTANCE = 60;
const KEEP = 12;

export type Sample = { at: number; x: number; y: number; z: number; h: number; v: number; a: Anim };
export type Pose = { x: number; y: number; z: number; h: number; v: number; a: Anim };

export class SnapshotBuffer {
  private samples: Sample[] = [];

  push(sample: Sample): void {
    const last = this.samples[this.samples.length - 1];
    if (last && sample.at <= last.at) return;
    if (last && Math.hypot(sample.x - last.x, sample.y - last.y, sample.z - last.z) > SNAP_DISTANCE)
      this.samples = [];
    this.samples.push(sample);
    if (this.samples.length > KEEP) this.samples.shift();
  }

  get size(): number {
    return this.samples.length;
  }

  latest(): Sample | null {
    return this.samples[this.samples.length - 1] ?? null;
  }

  /** Where to draw the player at `now` (ms, same clock as `at`). */
  sample(now: number, delay = DELAY_MS): Pose | null {
    const s = this.samples;
    if (!s.length) return null;
    const t = now - delay;
    if (t <= s[0].at) return pose(s[0]);
    for (let i = 1; i < s.length; i++) {
      if (s[i].at >= t) {
        const a = s[i - 1], b = s[i];
        const k = (t - a.at) / Math.max(1, b.at - a.at);
        return {
          x: a.x + (b.x - a.x) * k,
          y: a.y + (b.y - a.y) * k,
          z: a.z + (b.z - a.z) * k,
          h: wrapAngle(a.h + wrapAngle(b.h - a.h) * k),
          v: a.v + (b.v - a.v) * k,
          a: k < 0.5 ? a.a : b.a,
        };
      }
    }
    // Past the newest snapshot: hold still rather than guess.
    return pose(s[s.length - 1]);
  }
}

const pose = (s: Sample): Pose => ({ x: s.x, y: s.y, z: s.z, h: s.h, v: s.v, a: s.a });
