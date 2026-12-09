/**
 * Kid-safe text rules for multiplayer nicknames and chat.
 *
 * Used twice on purpose: in the browser (cuss words vanish while the kid
 * types, a nickname is checked before it is sent) and in the live gateway
 * (defense in depth: every nickname and every chat line is checked again,
 * whatever a modified client sends).
 *
 * Two different jobs:
 *  - Bad words: removed as you type, masked by the server if one gets
 *    through. Whole words, leetspeak and s-p-a-c-e-d splits; a small
 *    allowlist keeps innocent words ("class", "Scunthorpe") working.
 *  - Personal info: phone numbers, addresses, emails, links, social
 *    handles and "where do you live" style questions. Never relayed, in any
 *    room, whatever the chat setting (CLAUDE.md guardrail 2 and 7).
 *
 * Pure functions, no state, nothing is logged or stored.
 */
import { PHRASES, STEMS, WORDS } from "./blocklist";
import { LIMITS } from "./protocol";

const rot13 = (s: string) =>
  s.replace(/[a-z]/g, (c) => String.fromCharCode(((c.charCodeAt(0) - 97 + 13) % 26) + 97));
const BAD_STEMS = STEMS.map(rot13);
const BAD_WORDS = new Set(WORDS.map(rot13));
const BAD_PHRASES = PHRASES.map(rot13);

/** Innocent words that contain a blocked stem or start like a blocked word. */
export const ALLOWLIST: ReadonlySet<string> = new Set([
  "class", "classes", "classic", "classy", "pass", "passed", "passes", "passing", "passenger",
  "assist", "assistant", "assess", "assassin", "assume", "assemble", "assignment", "bass",
  "grass", "glass", "brass", "mass", "compass", "embarrass", "scunthorpe", "shiitake",
  "cocktail", "cocktails", "peacock", "cockpit", "cockroach", "hancock",
  "hitchcock", "woodcock", "therapist", "therapists", "snigger", "sniggers", "retardant",
  "swank", "swanky", "torpedo", "torpedoes", "pedometer", "pussycat", "pussywillow", "hello",
  "shell", "shells", "shellfish", "dickens", "cucumber", "document", "scrape", "grape",
  "grapes", "drape", "button", "butter", "titanic", "title", "titan", "hello", "shelter",
  "cumulus", "hassle", "lass", "sassy", "cassie", "bassist", "molester", "analysis",
]);

/** A few look-alike letters from other alphabets, folded to plain ones. */
const CONFUSABLE: Record<string, string> = {
  "а": "a", "е": "e", "о": "o", "р": "p", "с": "c", "у": "y", "х": "x", "і": "i",
  "ѕ": "s", "ԁ": "d", "ӏ": "l", "ı": "i", "к": "k", "м": "m", "т": "t", "н": "h",
};
/** Leetspeak, folded to letters. */
const LEET: Record<string, string> = {
  "0": "o", "1": "i", "!": "i", "|": "i", "3": "e", "4": "a", "@": "a", "5": "s",
  "$": "s", "7": "t", "+": "t", "8": "b", "9": "g",
};

/**
 * Invisible, joining and direction-flipping characters a trick could hide
 * in: every format and combining mark (Cf, Mn, Me, which covers tag
 * characters, zero-width joiners and variation selectors), controls,
 * private-use and unassigned code points, and the blank-looking letters
 * (Hangul fillers, the braille blank). Only the emoji presentation selector
 * U+FE0F stays, so emoji look right.
 */
const INVISIBLE = /[\p{Cf}\p{Mn}\p{Me}\p{Cc}\p{Co}\p{Cn}\u115F\u1160\u2800\u3164\uFFA0]/gu;

/** Digits from any script ("٥", "５") become plain 0-9. */
function asciiDigits(text: string): string {
  return text.replace(/\p{Nd}/gu, (ch) => {
    const cp = ch.codePointAt(0)!;
    // Unicode keeps every decimal digit set as 0-9 in a row: find its zero.
    let zero = cp;
    while (zero > cp - 9 && /\p{Nd}/u.test(String.fromCodePoint(zero - 1))) zero--;
    return String((cp - zero) % 10);
  });
}

/** Strip invisible characters and normalize Unicode. Every check starts here. */
export function sanitize(text: string): string {
  return asciiDigits(
    text.normalize("NFKC").replace(INVISIBLE, (ch) => (ch === "\uFE0F" ? ch : /\p{Cc}/u.test(ch) ? " " : "")),
  );
}

/** One word as the filter sees it: lowercase, no accents, no leetspeak. */
export function normalizeToken(token: string): string {
  let out = "";
  for (const ch of token.normalize("NFKD").toLowerCase()) {
    const c = CONFUSABLE[ch] ?? LEET[ch] ?? ch;
    if (c >= "a" && c <= "z") out += c;
  }
  return out;
}

const collapse = (s: string, min: number, keep: 1 | 2) =>
  s.replace(new RegExp(`(.)\\1{${min - 1},}`, "g"), keep === 1 ? "$1" : "$1$1");

function profaneWord(n: string): boolean {
  if (!n || ALLOWLIST.has(n)) return false;
  // "fuuuuck", "shiiiit" and "asssss" are the same words.
  for (const v of new Set([n, collapse(n, 3, 1), collapse(n, 3, 2)])) {
    if (ALLOWLIST.has(v)) continue;
    if (BAD_WORDS.has(v)) return true;
    for (const stem of BAD_STEMS) if (v.includes(stem)) return true;
  }
  // Every double letter squashed ("fuucck"), only for words that stay long
  // enough not to collide with short innocent ones.
  const squashed = collapse(n, 2, 1);
  if (squashed.length >= 4 && !ALLOWLIST.has(squashed))
    for (const stem of BAD_STEMS) if (stem.length >= 4 && collapse(stem, 2, 1).length >= 4 && squashed.includes(collapse(stem, 2, 1))) return true;
  return false;
}

/** Exact matches only, for joined-up pieces ("sh it" -> "shit"). */
const exactBad = (n: string) => !ALLOWLIST.has(n) && (BAD_WORDS.has(n) || BAD_STEMS.includes(n) || BAD_STEMS.includes(collapse(n, 3, 1)));

type Token = { start: number; end: number; norm: string };
function tokens(text: string): Token[] {
  const out: Token[] = [];
  // Letters, digits and the leetspeak symbols. "*" joins "f*ck" back up.
  for (const m of text.matchAll(/[\p{L}\p{N}@$!|*+]+/gu)) {
    let raw = m[0];
    let start = m.index;
    // Exclamation marks at the end are punctuation, not an "i".
    const trimmed = raw.replace(/[!|+]+$/, "");
    raw = trimmed;
    if (!raw) continue;
    // A leading "@" before a word is a handle, handled by the personal rules.
    if (raw.length > 1 && raw.startsWith("@") && /[a-z]/i.test(raw[1]) && !/^@[s$5]/i.test(raw)) {
      raw = raw.slice(1);
      start += 1;
    }
    out.push({ start, end: start + raw.length, norm: normalizeToken(raw) });
  }
  return out;
}

export type Span = { start: number; end: number; norm: string };

/** Where the bad words are, as spans of the original text. */
export function findProfanity(input: string): Span[] {
  const text = input;
  const list = tokens(text);
  const spans: Span[] = [];
  const taken = new Set<number>();
  list.forEach((t, i) => {
    if (profaneWord(t.norm)) {
      spans.push({ start: t.start, end: t.end, norm: t.norm });
      taken.add(i);
    }
  });
  // S p a c e d  o u t: runs of one-letter pieces, joined.
  for (let i = 0; i < list.length; ) {
    let j = i;
    while (j < list.length && list[j].norm.length === 1 && !taken.has(j)) j++;
    if (j - i >= 2) {
      const joined = list.slice(i, j).map((t) => t.norm).join("");
      // Any bad word inside the run, e.g. "s h i t" or "a f u c k".
      for (let a = 0; a < joined.length; a++)
        for (let b = joined.length; b - a >= 2; b--) {
          const piece = joined.slice(a, b);
          if (exactBad(piece) || (piece.length >= 4 && profaneWord(piece))) {
            spans.push({ start: list[i + a].start, end: list[i + b - 1].end, norm: piece });
            for (let k = i + a; k < i + b; k++) taken.add(k);
            a = b - 1;
            break;
          }
        }
      i = j;
    } else i = Math.max(j, i + 1);
  }
  // Two short halves: "sh it", "fu ck". Exact matches only, so "is hit" is fine.
  for (let i = 0; i + 1 < list.length; i++) {
    if (taken.has(i) || taken.has(i + 1)) continue;
    const a = list[i], b = list[i + 1];
    if (a.norm.length > 3 || b.norm.length > 3) continue;
    if (!/^[\s.\-_*]{1,3}$/.test(text.slice(a.end, b.start))) continue;
    if (exactBad(a.norm + b.norm)) {
      spans.push({ start: a.start, end: b.end, norm: a.norm + b.norm });
      taken.add(i); taken.add(i + 1);
    }
  }
  // Phrases ("kill yourself").
  const words = list.map((t) => t.norm);
  for (const phrase of BAD_PHRASES) {
    const parts = phrase.split(" ");
    for (let i = 0; i + parts.length <= words.length; i++)
      if (parts.every((p, k) => words[i + k] === p))
        spans.push({ start: list[i].start, end: list[i + parts.length - 1].end, norm: phrase });
  }
  return spans.sort((x, y) => x.start - y.start);
}

export const hasProfanity = (text: string) => findProfanity(sanitize(text)).length > 0;

const isTokenChar = (ch: string) => /[\p{L}\p{N}@$*]/u.test(ch);
const startsAllowed = (norm: string) => {
  for (const word of ALLOWLIST) if (word !== norm && word.startsWith(norm)) return true;
  return false;
};

/**
 * Live typing: remove any bad word the moment it is typed. A word still being
 * typed waits only if it could become an allowed one ("ass" -> "assist").
 */
export function scrubTyping(input: string): { text: string; removed: boolean } {
  const text = sanitize(input);
  const last = text.slice(-1);
  const finished = !last || !isTokenChar(last);
  const cut = findProfanity(text).filter(
    (s) => finished || s.end < text.length || !startsAllowed(s.norm),
  );
  if (!cut.length) return { text, removed: false };
  let out = text;
  for (const s of [...cut].sort((x, y) => y.start - x.start)) out = out.slice(0, s.start) + out.slice(s.end);
  out = out.replace(/ {2,}/g, " ").replace(/^\s+/, "");
  return { text: out, removed: true };
}

/** Mask bad words with stars (the server's second line of defense). */
export function maskProfanity(text: string): string {
  let out = text;
  for (const s of [...findProfanity(text)].sort((x, y) => y.start - x.start))
    out = out.slice(0, s.start) + "*".repeat(Math.min(6, Math.max(3, s.end - s.start))) + out.slice(s.end);
  return out;
}

// ---------------------------------------------------------------------------
// Personal info
// ---------------------------------------------------------------------------

/** Chat shorthand, spelled out so the phrase rules read plainly. */
const SHORTHAND: Record<string, string> = {
  u: "you", ya: "you", yu: "you", r: "are", ur: "your", yr: "your", youre: "you are",
  ure: "you are", whats: "what is", wats: "what is", wat: "what", wut: "what", wheres: "where is",
  wher: "where", im: "i am", ima: "i am", dont: "do not", pix: "pics", pic: "pic", plz: "please",
  pls: "please", whatsyour: "what is your", hw: "how", dm: "dm",
};
const NUMBER_WORDS = new Set(["zero", "oh", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"]);

/** Lowercase words with the shorthand spelled out. Apostrophes vanish. */
export function phraseText(text: string): string {
  const plain = sanitize(text).toLowerCase().replace(/['’`]/g, "");
  return plain
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map((w) => SHORTHAND[w] ?? w)
    .join(" ");
}

const SOCIAL = /\b(snap|snapchat|snapchats|insta|instagram|discord|tiktok|whatsapp|kik|telegram|facebook|fb|twitter|skype|facetime|gmail|hotmail|outlook|icloud|yahoo|aol|irl|dms|roblox|fortnite|minecraft|xbox|psn|playstation|steam|epic|youtube|twitch|gamertag|username)\b/;
const STREET_SUFFIX = "street|st|road|rd|avenue|ave|lane|ln|drive|dr|court|ct|boulevard|blvd|way|place|pl|circle|cir|highway|hwy|parkway|pkwy|terrace|trail";
const PERSONAL_PHRASES: RegExp[] = [
  /\bwhat is your (address|addy|number|phone|cell|email|school|age|last name|real name|full name|name|snap|insta|username|user name)\b/,
  /\b(real|last|full|first) name\b/,
  /\bmy name is\b/,
  /\bi am called\b/,
  /\bwhere (do|did|does) you (live|stay)\b/,
  /\bwhere you (live|stay)\b/,
  /\bwhere are you from\b/,
  /\bwhere is your (house|home|school)\b/,
  /\bwhere (do|does) you go to school\b/,
  /\bi live (in|on|at|near|by)\b/,
  /\blive near\b/,
  /\b(what|which) (state|city|town|country|street|neighborhood|county) (are you|do you|you)\b/,
  /\bwhere (are )?you at\b/,
  /\bwya\b/,
  /\bi am (one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen)\b/,
  /\bhow old\b/,
  /\byour age\b/,
  /\bwhat grade\b/,
  /\b(what|which) school\b/,
  /\bmy school\b/,
  /\byears old\b/,
  /\b\d{1,2} ?(yrs?|yo)\b/,
  /\bi am \d{1,2}\b/,
  /\bsend (me )?(a |an |your |some |ur )?(pic|pics|picture|pictures|photo|photos|selfie|selfies|image|images|nude|nudes|vid|video)\b/,
  /\b(pic|pics|picture|photo|selfie) of you\b/,
  /\b(my|your) (address|addy|number|phone|cell|email|username|user name)\b/,
  /\bphone (number|no)\b/,
  /\bzip ?code\b/,
  /\bpassword\b/,
  /\b(add|text|call|message|msg|email|dm) me\b/,
  /\bmeet (up|irl|in person|in real life)\b/,
  /\bin real life\b/,
  /\b(boyfriend|girlfriend)\b/,
  /\bare you a (boy|girl)\b/,
  /\b(keep|its|it is|our) (a )?secret\b/,
  /\bdo not tell (your|ur|anyone|any one|mom|dad|parents)\b/,
];

export type PersonalReason = "contact" | "digits" | "link" | "address" | "question" | "social";

/** Why this text looks like personal or contact info, or null if it does not. */
/** How many digits a line has, if it is mostly a number (for split-up phone numbers). */
export function numberDigits(input: string): number {
  const text = sanitize(input);
  const digits = (text.match(/\d/g) ?? []).length;
  const rest = text.replace(/[\d\s\-.()/_,+]/g, "");
  return digits >= 2 && rest.length <= 2 ? digits : 0;
}

export function personalInfo(input: string): PersonalReason | null {
  const raw = sanitize(input).toLowerCase();
  if (/@\s*[\p{L}\p{N}_]/u.test(raw) || /[([]\s*at\s*[)\]]/.test(raw)) return "contact";
  if (/(https?|ftp)\s*:|:\/\/|\bwww\b|www\.|\b[a-z0-9-]+\s*\.\s*(com|net|org|io|gg|co|me|ly|tv|app|xyz|us|uk|ca|info|biz|link|live)\b|\bdot\s*(com|net|org)\b/.test(raw))
    return "link";
  // Phone-number-like runs: 5 or more digits, even with spaces or dashes.
  if (/\d(?:[\s\-.()/_,]*\d){4,}/.test(raw)) return "digits";
  const words = phraseText(raw);
  const list = words.split(" ");
  let run = 0;
  for (const w of list) {
    run = NUMBER_WORDS.has(w) || /^\d+$/.test(w) ? run + 1 : 0;
    if (run >= 5) return "digits";
  }
  if (new RegExp(`\\b\\d{1,6} (?:[a-z]+ ){0,3}(${STREET_SUFFIX})\\b`).test(words)) return "address";
  // "s n a p": single letters joined back up for the app names.
  const plainWords = sanitize(raw).replace(/['’`]/g, "").split(/[^a-z0-9]+/).filter(Boolean).join(" ");
  const joined = plainWords.replace(/\b(?:[a-z] ){2,}[a-z]\b/g, (run) => run.replace(/ /g, ""));
  if (SOCIAL.test(words) || SOCIAL.test(joined)) return "social";
  for (const re of PERSONAL_PHRASES) if (re.test(words)) return "question";
  return null;
}

// ---------------------------------------------------------------------------
// Nicknames
// ---------------------------------------------------------------------------

/** The emoji a nickname may use: single code points, no joiners. */
export const NAME_EMOJI = ["⭐", "🔥", "🚜", "🦊", "🐻", "🦌", "🐟", "🏀", "⚽", "🎮", "🚀", "🌟", "💥", "🐶", "🐱", "🦖", "🐸", "🦅", "🐎", "🍕", "🏁", "⚡", "🌈", "🎯"] as const;
const EMOJI_SET: ReadonlySet<string> = new Set(NAME_EMOJI);
const STREET_WORDS = new Set(["street", "st", "road", "rd", "ave", "avenue", "blvd", "boulevard", "lane", "ln", "court", "hwy", "highway", "drive", "parkway", "apt", "apartment"]);

/** Keep only the characters a nickname may have (used while typing). */
export function nameCharsOnly(input: string): string {
  return Array.from(sanitize(input))
    .filter((ch) => /[A-Za-z0-9 ]/.test(ch) || EMOJI_SET.has(ch))
    .join("")
    .replace(/ {2,}/g, " ")
    .replace(/^ /, "");
}

export type NameCheck = { ok: true; name: string } | { ok: false; reason: "length" | "chars" | "bad" | "personal" };

/** Is this nickname allowed? The server runs this exact check too. */
export function checkName(input: string): NameCheck {
  const name = sanitize(input).replace(/\s+/g, " ").trim();
  const chars = Array.from(name);
  if (chars.length < 2 || chars.length > LIMITS.nameChars) return { ok: false, reason: "length" };
  if (!chars.every((ch) => /[A-Za-z0-9 ]/.test(ch) || EMOJI_SET.has(ch))) return { ok: false, reason: "chars" };
  if (!/[A-Za-z0-9]/.test(name)) return { ok: false, reason: "chars" };
  if (findProfanity(name).length) return { ok: false, reason: "bad" };
  if (/\d{5,}/.test(name.replace(/\s/g, ""))) return { ok: false, reason: "personal" };
  // A birth year ("Hank 2016") says how old you are.
  if (/(19[89]\d|20[0-3]\d)/.test(name.replace(/\s/g, ""))) return { ok: false, reason: "personal" };
  const words = phraseText(name).split(" ");
  if (words.some((w) => STREET_WORDS.has(w))) return { ok: false, reason: "personal" };
  if (/my ?name ?is/i.test(name.replace(/\s+/g, " "))) return { ok: false, reason: "personal" };
  if (personalInfo(name)) return { ok: false, reason: "personal" };
  return { ok: true, name };
}

// ---------------------------------------------------------------------------
// Chat
// ---------------------------------------------------------------------------

export type ChatCheck = { ok: true; text: string } | { ok: false; reason: "empty" | "personal" | "mean" };

/** The server's check on one chat line: block personal info, mask bad words. */
export function checkChat(input: string): ChatCheck {
  let text = sanitize(input).replace(/\s+/g, " ").trim();
  const chars = Array.from(text);
  if (chars.length > LIMITS.chatChars) text = chars.slice(0, LIMITS.chatChars).join("");
  if (!text) return { ok: false, reason: "empty" };
  if (personalInfo(text)) return { ok: false, reason: "personal" };
  const spans = findProfanity(text);
  if (spans.some((s) => s.norm.includes(" "))) return { ok: false, reason: "mean" };
  const masked = spans.length ? maskProfanity(text) : text;
  if (!/[\p{L}\p{N}\p{Extended_Pictographic}]/u.test(masked.replace(/\*/g, ""))) return { ok: false, reason: "mean" };
  return { ok: true, text: masked };
}
