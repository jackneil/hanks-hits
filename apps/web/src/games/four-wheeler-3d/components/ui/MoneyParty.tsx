"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import site from "@/config/site.json";

/**
 * The money-code party: confetti, a disco ball on a rope, a crowd of dancers,
 * LED lights around the screen, and an excited announcer voice. Everything
 * packs up the moment the announcer finishes (or after a safety timeout).
 */
/** The last bill lands about here: all the delays plus the slowest fall. */
export const RAIN_MS = 10500;
/** The party never ends before the rain is done. */
export const PARTY_MIN_MS = RAIN_MS;
/** Even a very chatty voice cannot keep the party going past this. */
export const SPEECH_CUTOFF_MS = 24000;
export const CONFETTI_COUNT = 140;
export const DANCER_COUNT = 12;
export const UNLIMITED_TOTAL = 999_999_999;
export const BILL_COUNT = 120;
/** Every bill Hank asked for, small to giant. Each falling bill picks one. */
export const BILL_VALUES = [
  1, 10, 50, 100, 1_000, 5_000, 10_000, 50_000, 100_000, 1_000_000, 5_000_000,
  10_000_000, 50_000_000, 100_000_000,
] as const;

const CONFETTI_COLORS = [
  "#ff3b3b",
  "#ffd400",
  "#31d158",
  "#3b8bff",
  "#ff5cf0",
  "#ff9a1f",
  "#ffffff",
];
const DANCERS = [
  "🕺",
  "💃",
  "🕺",
  "💃",
  "🧑‍🎤",
  "🕺",
  "💃",
  "🤸",
  "🕺",
  "💃",
  "🎉",
  "🕺",
];

/**
 * Every single dollar of the jackpot, as bills, largest first: exactly
 * $999,999,999 when you add them all up (a test checks), using every size.
 */
export function jackpotBills(total: number = UNLIMITED_TOTAL): number[] {
  const bills: number[] = [];
  let left = total;
  for (const value of [...BILL_VALUES].sort((a, b) => b - a)) {
    while (left >= value) {
      bills.push(value);
      left -= value;
    }
  }
  return bills;
}

/** "$10M", "$1M", "$1,000", "$1": short enough to fit on a falling bill. */
export function billLabel(value: number): string {
  if (value >= 1_000_000) return `$${value / 1_000_000}M`;
  if (value >= 1_000) return `$${value / 1_000}K`;
  return `$${value.toLocaleString("en-US")}`;
}

function dollars(n: number): string {
  return `$${Math.round(n).toLocaleString("en-US")}`;
}

/** What the announcer says. Kept in one place so a test can read it. */
export function partySpeech(name: string, amount: string): string {
  return [
    `Congratulations! You just got unlimited money!`,
    `Hey, ${name}'s got the money! ${name}'s got the money!`,
    `${name}'s got a million, a hundred trillion dollars!`,
    `${name} got ${amount}!`,
    `And I hope that makes sense to you, because ${name} is the richest person in the world!`,
  ].join(" ");
}

/** The nicest English voice this browser has; the defaults can sound robotic. */
function pickVoice(synth: SpeechSynthesis): SpeechSynthesisVoice | null {
  const voices = synth.getVoices();
  const wanted = [
    "Samantha",
    "Google US English",
    "Microsoft Aria",
    "Karen",
    "Daniel",
    "Alex",
  ];
  for (const name of wanted) {
    const v = voices.find((voice) => voice.name.includes(name));
    if (v) return v;
  }
  return (
    voices.find((v) => v.lang.startsWith("en") && v.localService) ??
    voices.find((v) => v.lang.startsWith("en")) ??
    null
  );
}

/** "$999,999,999" as words, so the voice does not read digits one by one. */
export function amountInWords(amount: number): string {
  const ones = [
    "",
    "one",
    "two",
    "three",
    "four",
    "five",
    "six",
    "seven",
    "eight",
    "nine",
    "ten",
    "eleven",
    "twelve",
    "thirteen",
    "fourteen",
    "fifteen",
    "sixteen",
    "seventeen",
    "eighteen",
    "nineteen",
  ];
  const tens = [
    "",
    "",
    "twenty",
    "thirty",
    "forty",
    "fifty",
    "sixty",
    "seventy",
    "eighty",
    "ninety",
  ];
  const chunk = (n: number): string => {
    const parts: string[] = [];
    if (n >= 100) parts.push(`${ones[Math.floor(n / 100)]} hundred`);
    const rest = n % 100;
    if (rest >= 20)
      parts.push(
        tens[Math.floor(rest / 10)] + (rest % 10 ? `-${ones[rest % 10]}` : ""),
      );
    else if (rest > 0) parts.push(ones[rest]);
    return parts.join(" ");
  };
  const groups = [
    [1_000_000_000, "billion"],
    [1_000_000, "million"],
    [1_000, "thousand"],
    [1, ""],
  ] as const;
  const words: string[] = [];
  let left = Math.floor(amount);
  for (const [size, label] of groups) {
    const n = Math.floor(left / size);
    if (n > 0) {
      words.push(`${chunk(n)}${label ? ` ${label}` : ""}`);
      left -= n * size;
    }
  }
  return `${words.join(", ") || "zero"} dollars`;
}

function speak(text: string, onDone: () => void): () => void {
  if (
    typeof window === "undefined" ||
    !window.speechSynthesis ||
    typeof window.SpeechSynthesisUtterance !== "function"
  ) {
    const t = window.setTimeout(onDone, 9000);
    return () => window.clearTimeout(t);
  }
  const synth = window.speechSynthesis;
  const line = new SpeechSynthesisUtterance(text);
  // Excited but human: normal pitch, a touch quick, full volume. A high pitch
  // made the browser voice stutter like a robot.
  line.rate = 1.05;
  line.pitch = 1.1;
  line.volume = 1;
  line.voice = pickVoice(synth);
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    onDone();
  };
  line.onend = finish;
  line.onerror = finish;
  // Some browsers have no voice installed and never fire onend. If the voice
  // has not started talking within a few seconds, the party still ends on time.
  let started = false;
  line.onstart = () => {
    started = true;
  };
  let queued = false;
  let watchdog = 0;
  // Start a moment later. In development React mounts the party twice in a
  // row, and Chrome often drops a line spoken right after cancel(), so the
  // song went silent. Waiting lets the first mount be cleaned up before any
  // speech starts, and only a line we really queued is ever cancelled.
  const begin = window.setTimeout(() => {
    if (finished) return;
    if (synth.speaking || synth.pending) synth.cancel();
    synth.resume();
    synth.speak(line);
    queued = true;
    watchdog = window.setTimeout(() => {
      if (!started) window.setTimeout(finish, 6000);
    }, 2500);
  }, 250);
  return () => {
    finished = true;
    window.clearTimeout(begin);
    window.clearTimeout(watchdog);
    if (queued) synth.cancel();
  };
}

export function MoneyParty({
  amount,
  onDone,
}: {
  amount: string;
  onDone: () => void;
}) {
  const name = site.ownerName || "You";
  const [gone, setGone] = useState(false);
  // The pile counts up as the bills land, all the way to the full amount.
  const [counted, setCounted] = useState(0);
  useEffect(() => {
    const start = performance.now();
    const length = 6000;
    let frame = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / length);
      const eased = 1 - Math.pow(1 - t, 3);
      setCounted(Math.round(UNLIMITED_TOTAL * eased));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);
  const bills = useMemo(
    () =>
      jackpotBills().map((value, i) => ({
        left: (i * 41) % 100,
        delay: ((i * 61) % 60) / 10,
        duration: 4 + ((i * 23) % 30) / 10,
        label: billLabel(value),
      })),
    [],
  );
  const confetti = useMemo(
    () =>
      Array.from({ length: CONFETTI_COUNT }, (_, i) => ({
        left: (i * 37) % 100,
        delay: ((i * 53) % 40) / 10,
        duration: 3 + ((i * 29) % 30) / 10,
        color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
        spin: (i * 71) % 360,
      })),
    [],
  );

  // Start the voice and the timers exactly once. The HUD re-renders many
  // times a second, and re-running this on each render restarted the voice
  // mid-word (a stutter) and reset the countdown so the party never ended.
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  useEffect(() => {
    let done = false;
    let voiceDone = false;
    let rainDone = false;
    const end = () => {
      if (done) return;
      done = true;
      setGone(true);
      onDoneRef.current();
    };
    // Everything leaves together: after the voice has finished AND the last
    // bill has landed, whichever comes later.
    const maybeEnd = () => {
      if (voiceDone && rainDone) end();
    };
    const stop = speak(
      partySpeech(name, amountInWords(UNLIMITED_TOTAL)),
      () => {
        voiceDone = true;
        maybeEnd();
      },
    );
    const rain = window.setTimeout(() => {
      rainDone = true;
      maybeEnd();
    }, PARTY_MIN_MS);
    const cutoff = window.setTimeout(() => {
      stop();
      end();
    }, SPEECH_CUTOFF_MS);
    return () => {
      window.clearTimeout(rain);
      window.clearTimeout(cutoff);
      stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (gone) return null;
  return (
    <div className="fw-party" role="status" aria-live="assertive">
      <div className="fw-party-leds" aria-hidden="true" />
      <div className="fw-party-rope" aria-hidden="true" />
      <div className="fw-party-ball" aria-hidden="true" />
      <div className="fw-party-confetti" aria-hidden="true">
        {confetti.map((c, i) => (
          <span
            key={i}
            style={{
              left: `${c.left}%`,
              animationDelay: `${c.delay}s`,
              animationDuration: `${c.duration}s`,
              background: c.color,
              transform: `rotate(${c.spin}deg)`,
            }}
          />
        ))}
      </div>
      <div className="fw-party-bills" aria-hidden="true">
        {bills.map((b, i) => (
          <div
            key={i}
            className="fw-bill"
            style={{
              left: `${b.left}%`,
              animationDelay: `${b.delay}s`,
              animationDuration: `${b.duration}s`,
            }}
          >
            <span className="fw-bill-face">
              <i />
            </span>
            <b>{b.label}</b>
            <small>{name.toUpperCase()} BUCKS</small>
          </div>
        ))}
      </div>
      <div className="fw-party-message">
        <strong>🎉 Congratulations! 🎉</strong>
        <span>You got the code right. Now you have unlimited money!</span>
        <em>{dollars(counted)}</em>
      </div>
      <div className="fw-party-dancers" aria-hidden="true">
        {DANCERS.slice(0, DANCER_COUNT).map((d, i) => (
          <span key={i} style={{ animationDelay: `${(i % 4) * 0.15}s` }}>
            {d}
          </span>
        ))}
      </div>
    </div>
  );
}

export default MoneyParty;
