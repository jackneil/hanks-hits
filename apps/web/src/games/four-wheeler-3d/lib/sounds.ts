/** Locally hosted engine texture and original Web Audio exhaust, horn and impacts. */
import { getGameAudio, setGameSpeakerEnabled, type GameAudioChannel } from "@/shared/lib/audio";
import { electricTargets, engineTargets, exhaustSamples } from "./engineAudio";
interface SoundOutput {
  context: BaseAudioContext;
  input: AudioNode;
  readonly disposed?: boolean;
  dispose?(): void;
  resume(): void;
}
type ContextFactory = () => SoundOutput | null;
type RecordingLoader = (context: BaseAudioContext) => Promise<AudioBuffer | null>;
function defaultFactory(): SoundOutput | null {
  const audio = getGameAudio();
  if (!audio) return null;
  const channel: GameAudioChannel = audio.channel("four-wheeler-3d:vehicle");
  return { context: channel.context, input: channel.input,
    get disposed() { return channel.disposed; },
    dispose: () => channel.dispose(), resume: () => audio.unlock() };
}
const recording: RecordingLoader = async (ctx) => {
  const response = await fetch(
    "/games/four-wheeler-3d/audio/engine-rumble.wav",
  );
  if (!response.ok) throw new Error("Local engine recording unavailable");
  return ctx.decodeAudioData(await response.arrayBuffer());
};
type Engine = {
  exhaust: AudioBufferSourceNode;
  recorded: AudioBufferSourceNode | null;
  gain: GainNode;
  filter: BiquadFilterNode;
  nodes: AudioNode[];
};
/** What the ride you are in sounds like (lib/fuel.ts decides). */
export type EngineProfile = "gas" | "electric";
type Whine = { oscillators: OscillatorNode[]; gain: GainNode; nodes: AudioNode[] };
export class FourWheelerSounds {
  private context: BaseAudioContext | null = null;
  private output: SoundOutput | null = null;
  private engine: Engine | null = null;
  private whine: Whine | null = null;
  private profile: EngineProfile = "gas";
  private enabled = true;
  private volume = 0.5;
  private engineLevel = 0;
  private throttle = 0;
  private recordingPromise: Promise<AudioBuffer | null> | null = null;
  constructor(
    private makeContext: ContextFactory = defaultFactory,
    private loadRecording: RecordingLoader = recording,
  ) {}
  private ctx(): BaseAudioContext | null {
    if (!this.output || this.output.disposed) {
      this.output = this.makeContext();
      this.context = this.output?.context ?? null;
    }
    this.output?.resume();
    return this.context;
  }
  dispose() {
    this.stopEngine();
    for (const key of [...this.hums.keys()]) this.setHum(key, false, 0, 0, 0);
    this.output?.dispose?.();
    this.output = null;
    this.context = null;
  }
  setEnabled(enabled: boolean) {
    this.enabled = enabled;
    setGameSpeakerEnabled("four-wheeler-3d", enabled);
    if (!enabled) this.stopEngine();
    if (!enabled) for (const key of [...this.hums.keys()]) this.setHum(key, false, 0, 0, 0);
  }
  private hums = new Map<string, { nodes: AudioNode[]; sources: AudioScheduledSourceNode[]; gain: GainNode }>();
  /** The pull-behind mower's blades whirring (lib/mowerSwitch.ts). */
  setMowerHum(on: boolean) {
    this.setHum("mower", on, 96, 900, 0.06);
  }
  /** A combine threshing: a deep drum rumble and the rush of straw (lib/harvester.ts). */
  setThreshHum(on: boolean) {
    this.setHum("thresh", on, 58, 600, 0.08);
  }
  /** A looping machine hum: a low buzz plus air noise, faded in and out. */
  private setHum(key: string, on: boolean, pitch: number, cutoff: number, level: number) {
    const running = this.hums.get(key);
    if (!on || !this.enabled) {
      this.hums.delete(key);
      if (!running || !this.context) return;
      const now = this.context.currentTime;
      running.gain.gain.cancelScheduledValues(now);
      running.gain.gain.setValueAtTime(running.gain.gain.value, now);
      running.gain.gain.linearRampToValueAtTime(0, now + 0.3);
      for (const src of running.sources) src.stop(now + 0.35);
      setTimeout(() => running.nodes.forEach((n) => n.disconnect()), 500);
      return;
    }
    if (running) return;
    const ctx = this.ctx();
    if (!ctx) return;
    const now = ctx.currentTime,
      gain = ctx.createGain(),
      filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = cutoff;
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(level * this.volume, now + 0.4);
    const buzz = ctx.createOscillator();
    buzz.type = "sawtooth";
    buzz.frequency.value = pitch;
    const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate),
      data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const air = ctx.createBufferSource(),
      airGain = ctx.createGain();
    air.buffer = buffer;
    air.loop = true;
    airGain.gain.value = 0.5;
    buzz.connect(filter);
    air.connect(airGain);
    airGain.connect(filter);
    filter.connect(gain);
    gain.connect(this.output!.input);
    buzz.start(now);
    air.start(now);
    this.hums.set(key, { nodes: [buzz, air, airGain, filter, gain], sources: [buzz, air], gain });
  }
  isEnabled() {
    return this.enabled;
  }
  setVolume(volume: number) {
    this.volume = Number.isFinite(volume)
      ? Math.max(0, Math.min(1, volume))
      : 0;
    this.setEngine(this.engineLevel, this.throttle);
  }
  resume() {
    this.output?.resume();
  }
  getEngineLevel() {
    return this.engineLevel;
  }
  isEngineRunning() {
    return this.engine !== null || this.whine !== null;
  }
  getProfile() {
    return this.profile;
  }
  /** Gas rumble or electric hum. A running motor swaps over right away. */
  setProfile(profile: EngineProfile) {
    if (profile === this.profile) return;
    const running = this.isEngineRunning();
    if (running) this.stopEngine();
    this.profile = profile;
    if (running) this.startEngine();
  }
  private startWhine() {
    const ctx = this.ctx();
    if (!ctx) return;
    const gain = ctx.createGain(),
      filter = ctx.createBiquadFilter();
    gain.gain.value = 0;
    filter.type = "lowpass";
    filter.frequency.value = 3200;
    const oscillators = ["sine", "triangle"].map((type) => {
      const o = ctx.createOscillator();
      o.type = type as OscillatorType;
      o.connect(filter);
      o.start();
      return o;
    });
    filter.connect(gain);
    gain.connect(this.output!.input);
    this.whine = { oscillators, gain, nodes: [...oscillators, filter, gain] };
    this.setEngine(this.engineLevel, this.throttle);
  }
  startEngine() {
    if (!this.enabled || this.engine || this.whine) return;
    if (this.profile === "electric") {
      this.startWhine();
      return;
    }
    const ctx = this.ctx();
    if (!ctx) return;
    const samples = exhaustSamples(ctx.sampleRate),
      buffer = ctx.createBuffer(1, samples.length, ctx.sampleRate);
    buffer.getChannelData(0).set(samples);
    const exhaust = ctx.createBufferSource();
    exhaust.buffer = buffer;
    exhaust.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.Q.value = 0.55;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    exhaust.connect(filter);
    filter.connect(gain);
    gain.connect(this.output!.input);
    const engine: Engine = {
      exhaust,
      recorded: null,
      gain,
      filter,
      nodes: [exhaust, filter, gain],
    };
    this.engine = engine;
    exhaust.start();
    this.setEngine(this.engineLevel, this.throttle);
    // Exhaust is ready immediately. A delayed decode may never revive a stopped engine.
    this.recordingPromise ??= this.loadRecording(ctx).catch(() => null);
    void this.recordingPromise.then((buffer) => {
      if (!buffer || this.engine !== engine) return;
      const source = ctx.createBufferSource(),
        textureGain = ctx.createGain();
      source.buffer = buffer;
      source.loop = true;
      textureGain.gain.value = 0.4;
      source.connect(textureGain);
      textureGain.connect(filter);
      engine.recorded = source;
      engine.nodes.push(source, textureGain);
      source.start();
      this.setEngine(this.engineLevel, this.throttle);
    });
  }
  stopEngine() {
    const whine = this.whine;
    if (whine && this.context) {
      const now = this.context.currentTime;
      this.whine = null;
      whine.gain.gain.cancelScheduledValues(now);
      whine.gain.gain.setTargetAtTime(0, now, 0.012);
      whine.oscillators[0].onended = () =>
        whine.nodes.forEach((node) => node.disconnect());
      for (const o of whine.oscillators) o.stop(now + 0.06);
    }
    const engine = this.engine,
      ctx = this.context;
    if (!engine || !ctx) return;
    this.engine = null;
    engine.gain.gain.cancelScheduledValues(ctx.currentTime);
    engine.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.012);
    engine.exhaust.onended = () =>
      engine.nodes.forEach((node) => node.disconnect());
    engine.exhaust.stop(ctx.currentTime + 0.06);
    engine.recorded?.stop(ctx.currentTime + 0.06);
  }
  setEngine(level: number, throttle = level) {
    this.engineLevel = Number.isFinite(level)
      ? Math.max(0, Math.min(1, level))
      : 0;
    this.throttle = Number.isFinite(throttle)
      ? Math.min(1, Math.abs(throttle))
      : 0;
    const whine = this.whine;
    if (whine && this.context) {
      const e = electricTargets(this.engineLevel, this.throttle),
        t = this.context.currentTime;
      whine.oscillators[0].frequency.setTargetAtTime(e.frequency, t, 0.12);
      whine.oscillators[1].frequency.setTargetAtTime(e.harmonic, t, 0.12);
      whine.gain.gain.setTargetAtTime(e.volume * this.volume, t, 0.08);
    }
    const engine = this.engine,
      ctx = this.context;
    if (!engine || !ctx) return;
    const target = engineTargets(this.engineLevel, this.throttle),
      now = ctx.currentTime;
    engine.exhaust.playbackRate.setTargetAtTime(target.rate, now, 0.16);
    engine.recorded?.playbackRate.setTargetAtTime(
      0.72 + this.engineLevel * 0.78 + this.throttle * 0.22,
      now,
      0.2,
    );
    engine.filter.frequency.setTargetAtTime(target.cutoff, now, 0.12);
    engine.gain.gain.setTargetAtTime(target.volume * this.volume, now, 0.07);
  }

  /** A gentle two-note chime: the low-gas warning. */
  playChime() {
    if (!this.enabled) return;
    const ctx = this.ctx();
    if (!ctx) return;
    const now = ctx.currentTime;
    [880, 659].forEach((freq, i) => {
      const o = ctx.createOscillator(),
        g = ctx.createGain(),
        t = now + i * 0.22;
      o.type = "sine";
      o.frequency.value = freq;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.16 * this.volume, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0005, t + 0.6);
      o.connect(g);
      g.connect(this.output!.input);
      o.start(t);
      o.stop(t + 0.65);
      o.onended = () => (o.disconnect(), g.disconnect());
    });
  }

  /** A rocket-thruster whoosh: a noise burst sweeping up, then fading. */
  playWhoosh(seconds = 0.9) {
    if (!this.enabled) return;
    const ctx = this.ctx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * seconds), ctx.sampleRate),
      data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource(),
      filter = ctx.createBiquadFilter(),
      g = ctx.createGain();
    noise.buffer = buffer;
    filter.type = "bandpass";
    filter.Q.value = 1.2;
    filter.frequency.setValueAtTime(300, now);
    filter.frequency.exponentialRampToValueAtTime(2400, now + seconds * 0.6);
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(0.22 * this.volume, now + 0.05);
    g.gain.exponentialRampToValueAtTime(0.0005, now + seconds);
    noise.connect(filter);
    filter.connect(g);
    g.connect(this.output!.input);
    noise.start(now);
    noise.stop(now + seconds);
    noise.onended = () => (noise.disconnect(), filter.disconnect(), g.disconnect());
  }

  /** The pump running (a soft whoosh) or a charger humming, for `seconds`. */
  playFilling(seconds: number, electric: boolean) {
    if (!this.enabled) return;
    const ctx = this.ctx();
    if (!ctx) return;
    const now = ctx.currentTime,
      g = ctx.createGain();
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(0.07 * this.volume, now + 0.15);
    g.gain.setValueAtTime(0.07 * this.volume, now + seconds - 0.2);
    g.gain.linearRampToValueAtTime(0, now + seconds);
    let source: AudioScheduledSourceNode;
    if (electric) {
      const o = ctx.createOscillator();
      o.type = "sine";
      o.frequency.setValueAtTime(220, now);
      o.frequency.linearRampToValueAtTime(440, now + seconds);
      source = o;
      o.connect(g);
    } else {
      const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate),
        data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      const noise = ctx.createBufferSource(),
        filter = ctx.createBiquadFilter();
      noise.buffer = buffer;
      noise.loop = true;
      filter.type = "bandpass";
      filter.frequency.value = 700;
      filter.Q.value = 0.8;
      noise.connect(filter);
      filter.connect(g);
      source = noise;
    }
    g.connect(this.output!.input);
    source.start(now);
    source.stop(now + seconds);
    source.onended = () => g.disconnect();
  }

  /** An RV's slide or awning motor running for `seconds`: a low electric hum. */
  playMotorHum(seconds: number) {
    if (!this.enabled) return;
    const ctx = this.ctx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const o = ctx.createOscillator(),
      filter = ctx.createBiquadFilter(),
      g = ctx.createGain();
    o.type = "sawtooth";
    o.frequency.setValueAtTime(92, now);
    o.frequency.linearRampToValueAtTime(104, now + seconds * 0.5);
    o.frequency.linearRampToValueAtTime(96, now + seconds);
    filter.type = "lowpass";
    filter.frequency.value = 520;
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(0.06 * this.volume, now + 0.12);
    g.gain.setValueAtTime(0.06 * this.volume, now + seconds - 0.15);
    g.gain.linearRampToValueAtTime(0, now + seconds);
    o.connect(filter);
    filter.connect(g);
    g.connect(this.output!.input);
    o.start(now);
    o.stop(now + seconds);
    o.onended = () => (o.disconnect(), filter.disconnect(), g.disconnect());
  }

  /** HONK. */
  /** Who wants to know when you honk (multiplayer shows other players). */
  private hornListeners = new Set<() => void>();
  onHorn(listener: () => void): () => void {
    this.hornListeners.add(listener);
    return () => this.hornListeners.delete(listener);
  }

  /** Honk. `remote` is another player's horn: it plays, nobody is told. */
  playHorn(remote = false) {
    if (!remote) for (const listener of this.hornListeners) listener();
    if (!this.enabled) return;
    const ctx = this.ctx();
    if (!ctx) return;
    const now = ctx.currentTime;

    const low = ctx.createOscillator();
    const high = ctx.createOscillator();
    const gain = ctx.createGain();

    low.type = "sawtooth";
    high.type = "sawtooth";
    low.frequency.value = 196;
    high.frequency.value = 262;

    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(0.35 * this.volume, now + 0.02);
    gain.gain.setValueAtTime(0.35 * this.volume, now + 0.3);
    gain.gain.exponentialRampToValueAtTime(0.01, now + 0.45);

    low.connect(gain);
    high.connect(gain);
    gain.connect(this.output!.input);

    low.start(now);
    high.start(now);
    low.stop(now + 0.45);
    high.stop(now + 0.45);
  }

  /**
   * The thump of a landing.
   *
   * @param strength 0 for a gentle touch down and 1 for a big drop.
   */
  playThud(strength: number) {
    if (!this.enabled) return;
    const level = Math.max(0, Math.min(1, strength));
    const ctx = this.ctx();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = "sine";
    osc.frequency.setValueAtTime(120 + 60 * level, now);
    osc.frequency.exponentialRampToValueAtTime(40, now + 0.18);

    gain.gain.setValueAtTime((0.12 + 0.28 * level) * this.volume, now);
    gain.gain.exponentialRampToValueAtTime(0.01, now + 0.25);

    osc.connect(gain);
    gain.connect(this.output!.input);
    osc.start(now);
    osc.stop(now + 0.25);
  }
}

/** The one manager the game uses. */
export const sounds = new FourWheelerSounds();
