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
import { NICK_ADJECTIVES, NICK_ANIMALS } from "./nicknames";
import { LIMITS } from "./protocol";

const rot13 = (s: string) =>
  s.replace(/[a-z]/g, (c) => String.fromCharCode(((c.charCodeAt(0) - 97 + 13) % 26) + 97));
const BAD_STEMS = STEMS.map(rot13);
const BAD_STEM_SET: ReadonlySet<string> = new Set(BAD_STEMS);
const BAD_WORDS = new Set(WORDS.map(rot13));
const BAD_PHRASES = PHRASES.map(rot13);
/** The longest blocked word or stem: a spaced-out run never needs a longer window. */
const MAX_BAD_LEN = Math.max(...BAD_STEMS.map((w) => w.length), ...[...BAD_WORDS].map((w) => w.length));
/** A chat line is at most 120 characters, so never more than ~60 pieces; this is a guard. */
const MAX_TOKENS = 200;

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
  "$": "s", "7": "t", "+": "t", "8": "b", "9": "g", "6": "g",
};
/** Sound-alike swaps ("fvck", "niqqa"), tried as one more spelling of each word. */
const foldSounds = (s: string) => s.replace(/v/g, "u").replace(/q/g, "g").replace(/l/g, "i");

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

/** Squash a letter repeated `min` or more times down to one (or two) of it. */
const REPEATS: Record<number, RegExp> = { 2: /(.)\1+/g, 3: /(.)\1{2,}/g };
const collapse = (s: string, min: 2 | 3, keep: 1 | 2) => s.replace(REPEATS[min], keep === 1 ? "$1" : "$1$1");

/** Long stems with every double letter squashed ("fuucck" still finds them). */
const SQUASHED_STEMS = BAD_STEMS.map((stem) => collapse(stem, 2, 1)).filter((stem) => stem.length >= 4);

/** The spellings of one word the filter compares: as typed, stretched letters cut, sound-alikes. */
function spellings(n: string): Set<string> {
  const out = new Set([n, collapse(n, 3, 1), collapse(n, 3, 2)]);
  for (const v of [...out]) out.add(foldSounds(v));
  return out;
}

/** Does any blocked stem appear in this string, in any spelling (allowlist not applied)? */
function stemInside(n: string): boolean {
  for (const v of spellings(n)) for (const stem of BAD_STEMS) if (v.includes(stem)) return true;
  const squashed = collapse(foldSounds(n), 2, 1);
  return squashed.length >= 4 && SQUASHED_STEMS.some((stem) => squashed.includes(stem));
}

function profaneWord(n: string): boolean {
  if (!n || ALLOWLIST.has(n)) return false;
  // "fuuuuck", "shiiiit", "fvck" and "asssss" are the same words.
  for (const v of spellings(n)) {
    if (ALLOWLIST.has(v)) continue;
    if (BAD_WORDS.has(v)) return true;
    for (const stem of BAD_STEMS) if (v.includes(stem)) return true;
  }
  // Every double letter squashed ("fuucck"), only for words that stay long
  // enough not to collide with short innocent ones.
  const squashed = collapse(foldSounds(n), 2, 1);
  if (squashed.length >= 4 && !ALLOWLIST.has(squashed)) return SQUASHED_STEMS.some((stem) => squashed.includes(stem));
  return false;
}

/** Exact matches only, for joined-up pieces ("sh it" -> "shit"). */
const exactBad = (n: string) => {
  if (ALLOWLIST.has(n)) return false;
  for (const v of [n, collapse(n, 3, 1), foldSounds(n)]) if (BAD_WORDS.has(v) || BAD_STEM_SET.has(v)) return true;
  return false;
};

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
  const list = tokens(text).slice(0, MAX_TOKENS);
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
      // Any bad word inside the run, e.g. "s h i t" or "a f u c k". A window
      // never needs to be longer than the longest blocked word, so this is
      // linear in the line (a 60-letter spaced line costs well under 1 ms).
      const folded = foldSounds(joined); // same length, so positions line up
      const runHasStem = stemInside(joined);
      for (let a = 0; a < joined.length; a++) {
        const top = Math.min(joined.length, a + MAX_BAD_LEN + 2);
        // Cheap first look: is any stem in reach at all from here?
        const stemNear = runHasStem && stemInside(joined.slice(a, top));
        for (let b = top; b - a >= 2; b--) {
          const piece = joined.slice(a, b);
          const sound = folded.slice(a, b);
          const exact = !ALLOWLIST.has(piece) && (BAD_WORDS.has(piece) || BAD_STEM_SET.has(piece) || BAD_WORDS.has(sound) || BAD_STEM_SET.has(sound));
          if (exact || (stemNear && piece.length >= 4 && profaneWord(piece))) {
            spans.push({ start: list[i + a].start, end: list[i + b - 1].end, norm: piece });
            for (let k = i + a; k < i + b; k++) taken.add(k);
            a = b - 1;
            break;
          }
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

/** Chat shorthand and txt-speak, spelled out so the phrase rules read plainly. */
const SHORTHAND: Record<string, string> = {
  u: "you", ya: "you", yu: "you", yoo: "you", r: "are", ru: "are you", ur: "your", yr: "your", ure: "you are",
  youre: "you are", urself: "yourself", yourslef: "yourself", whats: "what is", wats: "what is", wat: "what",
  wut: "what", wot: "what", wheres: "where is", wher: "where", whr: "where", wer: "where", wre: "where",
  im: "i am", ima: "i am", iam: "i am", dont: "do not", dnt: "do not", dun: "do not", pix: "pics", plz: "please",
  pls: "please", whatsyour: "what is your", hw: "how", skool: "school", skul: "school", scool: "school",
  skewl: "school", 2: "to", mum: "mom", mommy: "mom", ma: "mom", da: "dad", ppl: "people", rn: "right now",
  numbr: "number", nmbr: "number", num: "number", digits: "number", oid: "old", "0ld": "old", ol: "old",
  vid: "video", vids: "videos", cam: "camera", webcam: "camera", ft: "facetime", alon: "alone",
  gf: "girlfriend", bf: "boyfriend", hm: "home", rents: "parents", prnts: "parents",
};

/**
 * Number words and what they are worth in digits, for phone numbers spelled
 * out ("five five five", "fifty five twelve thirty four") or sound-alikes.
 */
const UNIT_WORDS = new Set([
  "zero", "oh", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine",
  "won", "too", "tu", "free", "tree", "fore", "fiv", "fyve", "sicks", "sevn", "ate", "nein", "niner",
]);
const TEEN_WORDS = new Set(["ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"]);
const TENS_WORDS = new Set(["twenty", "thirty", "forty", "fourty", "fifty", "sixty", "seventy", "eighty", "ninety"]);
const BIG_WORDS: Record<string, number> = { hundred: 2, thousand: 3 };

/** One word's worth in digits, or null if it is not a number. */
const GLUED_UNITS = /^(?:zero|one|two|three|four|five|six|seven|eight|nine)+$/;
const ONE_UNIT = /zero|one|two|three|four|five|six|seven|eight|nine/g;

const REPEAT_WORDS: Record<string, number> = { double: 2, triple: 3 };

function numberWorth(raw: string, previous: string | undefined): number | null {
  if (/^\d+$/.test(raw)) return raw.length;
  // "f1ve", "fiv3": digits standing in for letters.
  const word = /\d/.test(raw) && /[a-z]/.test(raw) ? normalizeToken(raw) : raw;
  // "double five", "triple five": the word itself is part of the number.
  if (word in REPEAT_WORDS) return 0;
  if (previous && previous in REPEAT_WORDS && UNIT_WORDS.has(word)) return REPEAT_WORDS[previous];
  // Glued together: "fivefivefive" is three digits.
  if (word.length > 5 && GLUED_UNITS.test(word)) return (word.match(ONE_UNIT) ?? []).length;
  if (UNIT_WORDS.has(word)) return previous && TENS_WORDS.has(previous) ? 0 : 1;
  if (TEEN_WORDS.has(word) || TENS_WORDS.has(word)) return 2;
  if (word in BIG_WORDS) return BIG_WORDS[word];
  return null;
}

/** Plain lowercase words, before shorthand (digits stay digits). */
function plainWords(text: string): string[] {
  return sanitize(text).toLowerCase().replace(/['’`]/g, "").split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}

/**
 * How many digits this line carries, written as digits or as number words.
 * The server adds this up per player for a few minutes, so a phone number
 * sent a few digits at a time ("555", then "123", then "4567") is caught.
 */
export function numberDigits(input: string): number {
  let total = 0;
  const words = plainWords(input);
  words.forEach((w, i) => {
    if (/^\d+$/.test(w)) total += w.length;
    else if (/\d/.test(w)) total += (w.match(/\d/g) ?? []).length;
    else total += numberWorth(w, words[i - 1]) ?? 0;
  });
  return total;
}

/** Lowercase words with the shorthand spelled out. Apostrophes vanish. */
export function phraseText(text: string): string {
  return plainWords(text)
    .map((w) => SHORTHAND[w] ?? w)
    .join(" ");
}

/** Joined runs of single letters: "s n a p" -> "snap", "a/s/l" -> "asl". */
const joinLetters = (words: string) => words.replace(/\b(?:[a-z] ){2,}[a-z]\b/g, (run) => run.replace(/ /g, ""));

/** Messaging apps and email: always personal info in chat. */
const SOCIAL_WORDS = [
  "snap", "snapchat", "snapchats", "snp", "snapch", "insta", "instagram", "instagr", "discord", "dscrd",
  "discrd", "tiktok", "whatsapp", "kik", "telegram", "facebook", "fb", "twitter", "skype", "facetime", "gmail",
  "hotmail", "outlook", "icloud", "yahoo", "aol", "irl", "dms", "gamertag", "username", "usernames",
];
const SOCIAL = new RegExp(`\\b(${SOCIAL_WORDS.join("|")})\\b`);
/**
 * Games and short forms kids also just talk about ("I love minecraft", "ig" =
 * I guess, disc golf, the steam train): personal only next to an account name
 * or in "my roblox", "add me on xbox", "ig is ...".
 */
const SOCIAL_SHORT = /\b(ig|sc|dc|disc|yt|tt|epic|roblox|rblx|rbx|rblox|fortnite|minecraft|xbox|psn|playstation|steam|youtube|twitch|ttv)\b/;
/** Looks like an account name: letters and digits mixed, or a # / _ tag. */
const HANDLE = /\b(?=[a-z_]*\d)(?=\d*[a-z_])[a-z0-9_]{3,}\b|[a-z0-9]+[#_][a-z0-9]+/;
const STREET_SUFFIX = "street|st|road|rd|avenue|ave|lane|ln|drive|dr|court|ct|boulevard|blvd|way|place|pl|circle|cir|highway|hwy|parkway|pkwy|terrace|trail";

/** US states, for "Jake Ohio" nicknames and "I'm in Texas". */
export const US_STATES = [
  "alabama", "alaska", "arizona", "arkansas", "california", "colorado", "connecticut", "delaware", "florida",
  "georgia", "hawaii", "idaho", "illinois", "indiana", "iowa", "kansas", "kentucky", "louisiana", "maine",
  "maryland", "massachusetts", "michigan", "minnesota", "mississippi", "missouri", "montana", "nebraska",
  "nevada", "new hampshire", "new jersey", "new mexico", "new york", "north carolina", "north dakota", "ohio",
  "oklahoma", "oregon", "pennsylvania", "rhode island", "south carolina", "south dakota", "tennessee", "texas",
  "utah", "vermont", "virginia", "washington", "west virginia", "wisconsin", "wyoming",
];
const STATE_CODES = new Set("AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC".split(" "));
const STATE_RE = new RegExp(`\\b(${US_STATES.join("|")})\\b`);

const PERSONAL_PHRASES: RegExp[] = [
  /\bwhat is your (address|addy|number|phone|cell|email|school|age|last name|real name|full name|name|snap|insta|username|user name)\b/,
  /\b(real|last|full|first) name\b/,
  /\bmy name is\b/,
  /\bi am called\b/,
  // Where you live.
  /\bwhere (do|did|does) you (live|stay|reside)\b/,
  /\bwhere you (live|stay|reside|from)\b/,
  /\bwhere are you (from|located|at)\b/,
  /\bwhere (is|r|are) your (house|home|school)\b/,
  /\bwhere (do|does) you go to school\b/,
  /\b(i|we) (live|stay|reside) (in|on|at|near|by)\b/,
  /\blive near\b/,
  /\bi am from\b/,
  /\bmy (house|home|apartment|apt|street) is\b/,
  /\b(what|which) (state|city|town|country|street|neighborhood|county|area|zip)\b/,
  /\byour zip\b/,
  /\bi go to \w+ (elementary|elem|middle|high|school|academy)\b/,
  /\b\w+ (elementary|elem)\b/,
  /\bwhere (are )?you at\b/,
  /\bwya\b/,
  new RegExp(`\\b(i am|we are|we live) (in|at|from) (${US_STATES.join("|")})\\b`),
  // How old you are.
  /\bi am (one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen)\b/,
  /\bhow old\b/,
  /\byour age\b/,
  /\b(what|which) age\b/,
  /^age$/,
  /\basl\b/,
  /\bwhat grade\b/,
  /\b(what|which) school\b/,
  /\bmy school\b/,
  /\byears old\b/,
  /\b\d{1,2} ?(yrs?|yo)\b/,
  /\bi am \d{1,2}\b/,
  // Pictures and cameras.
  /\bsend (me )?(a |an |your |some |ur )?(pic|pics|picture|pictures|photo|photos|selfie|selfies|image|images|nude|nudes|vid|video|videos)\b/,
  /\b(pic|pics|picture|photo|selfie) of you\b/,
  /\b(show|let) me (see )?(your|you) (face|body|room|self)\b/,
  /\b(turn|switch|put) on (your |the )?(camera|video|mic)\b/,
  /\b(video|cam|camera) (chat|call)\b/,
  /\bfacetime\b/,
  // Contact.
  /\b(my|your) (address|addy|number|phone|cell|email|username|user name)\b/,
  /\bphone (number|no)\b/,
  /\bzip ?code\b/,
  /\bpassword\b/,
  /\b(add|text|call|message|msg|email|dm) me\b/,
  /\bmeet (up|irl|in person|in real life|me)\b/,
  /\bin real life\b/,
  /\b(boyfriend|girlfriend)\b/,
  /\bare you a (boy|girl)\b/,
  // Getting a kid alone, and secrets.
  /\b(talk|chat|text|message|msg|play) (on|in) (another|a different|other|a other) (app|game|site|chat)\b/,
  /\b(another|different|other) app\b/,
  /\b(somewhere|someplace|some place) (private|else|alone|secret)\b/,
  /\bin private\b/,
  /\bcome (to|over to) (my|your) (house|home|place|room)\b/,
  /\bcome over\b/,
  /\bhome alone\b/,
  /\bwhere (are|is|r) your (mom|dad|parents|mother|father|family)\b/,
  /\bshow me your (feet|foot|face|body|legs|chest|belly|butt|room|bed|pic|pics|picture|pictures|self)\b/,
  /\bwhat do you look like\b/,
  /\bbe my (girlfriend|boyfriend|valentine|bae|babe|baby)\b/,
  /\b(you are|your) (cute|hot|sexy|pretty|beautiful|handsome|fine)\b/,
  /\bare you (alone|by yourself|home alone|on your own)\b/,
  /\b(is|are) your (mom|dad|parents|mother|father|family|brother|sister) (home|there|around|watching|asleep|awake|out|away)\b/,
  /\b(our|little|keep it a|keep this a|its a|it is a) secret\b/,
  /\b(keep|its|it is|our) (a )?secret\b/,
  /\bbetween (you and me|us)\b/,
  /\bdo not tell (your|anyone|any one|mom|dad|parents|nobody)\b/,
];

/** Hurting yourself, said to someone, or a threat. Always blocked, whole line. */
const SELF_HARM: RegExp[] = [
  // Threats too ("i will kill you").
  /\bkill (you|ya|yall)\b/,
  /\bkill (your|you|my) ?self\b/,
  /\bkill (yourself|yourselves)\b/,
  /\bunalive\b/,
  /\bneck (your|you) ?self\b/,
  /\bneck yourself\b/,
  /\bhang (your|you) ?self\b/,
  /\bgo die\b/,
  /\b(you|you should|just) (die|go die)\b/,
  /\bkys\b/,
  /\bkms\b/,
  /\bgodie\b/,
];

/** Is this line telling someone to hurt themselves? */
export function selfHarm(input: string): boolean {
  const words = phraseText(input);
  const joined = joinLetters(words);
  return SELF_HARM.some((re) => re.test(words) || re.test(joined));
}

/**
 * "ig", "sc", "disc" also mean "I guess", Santa Clara and disc golf, so they
 * only count next to an account-looking name ("ig jake123", "disc jakey#1234")
 * or in "my ig", "add me on sc", "ig is ...".
 */
function shortSocial(words: string, raw: string): boolean {
  const m = SOCIAL_SHORT.exec(words);
  if (!m) return false;
  if (HANDLE.test(raw)) return true;
  const before = words.slice(0, m.index).trim().split(" ").slice(-3).join(" ");
  const after = words.slice(m.index + m[0].length).trim().split(" ")[0] ?? "";
  return /\b(my|your|on|add me|follow me)$/.test(before) || after === "is" || after === "me" || after === "name";
}

export type PersonalReason = "contact" | "digits" | "link" | "address" | "question" | "social";

/** Why this text looks like personal or contact info, or null if it does not. */
export function personalInfo(input: string): PersonalReason | null {
  const raw = sanitize(input).toLowerCase();
  if (/@\s*[\p{L}\p{N}_]/u.test(raw) || /[([]\s*at\s*[)\]]/.test(raw)) return "contact";
  // Email providers anywhere, even glued on ("jakeATgmailDOTcom").
  if (/(gmail|hotmail|yahoo|outlook|icloud|protonmail)|\bat (g|gee|g-) ?mail\b|dotcom|\bdot (com|net|org)\b/.test(raw)) return "contact";
  if (/(https?|ftp)\s*:|:\/\/|\bwww\b|www\.|\b[a-z0-9-]+\s*\.\s*(com|net|org|io|gg|co|me|ly|tv|app|xyz|us|uk|ca|info|biz|link|live)\b/.test(raw))
    return "link";
  // Phone-number-like runs: 5 or more digits, even with spaces or dashes.
  if (/\d(?:[\s\-.()/_,]*\d){4,}/.test(raw)) return "digits";
  // Spelled out or mixed: a run of number words worth 5 or more digits.
  const plain = plainWords(raw);
  for (let i = 0, sum = 0; i < plain.length; i++) {
    const worth = numberWorth(plain[i], plain[i - 1]);
    sum = worth === null ? 0 : sum + worth;
    if (sum >= 5) return "digits";
  }
  const words = phraseText(raw);
  // "one two three maple street": number words count as a house number too.
  const numbered = plain.map((w, i) => (numberWorth(w, plain[i - 1]) !== null ? "1" : w)).join(" ");
  const address = new RegExp(`\\b\\d{1,6} (?:[a-z]+ ){0,3}(${STREET_SUFFIX})\\b`);
  if (address.test(words) || address.test(numbered)) return "address";
  // App names: as typed, with single letters joined ("s n a p"), and with
  // leetspeak folded ("d1sc0rd").
  const joined = joinLetters(plain.join(" "));
  const leet = plain.map((w) => normalizeToken(w) || w).join(" ");
  if (SOCIAL.test(words) || SOCIAL.test(joined) || SOCIAL.test(leet)) return "social";
  // Short forms only next to something that looks like an account name...
  if (shortSocial(words, raw) || shortSocial(leet, raw)) return "social";
  // ...unless spelled out to sneak past ("r o b l o x"): that alone is enough.
  if (SOCIAL_SHORT.test(joined) && !SOCIAL_SHORT.test(plain.join(" "))) return "social";
  for (const re of PERSONAL_PHRASES) if (re.test(words) || re.test(joined)) return "question";
  return null;
}

// ---------------------------------------------------------------------------
// Nicknames
// ---------------------------------------------------------------------------

/** The emoji a nickname may use: single code points, no joiners. */
export const NAME_EMOJI = ["⭐", "🔥", "🚜", "🦊", "🐻", "🦌", "🐟", "🏀", "⚽", "🎮", "🚀", "🌟", "💥", "🐶", "🐱", "🦖", "🐸", "🦅", "🐎", "🍕", "🏁", "⚡", "🌈", "🎯"] as const;
const EMOJI_SET: ReadonlySet<string> = new Set(NAME_EMOJI);
const STREET_WORDS = new Set(["street", "st", "road", "rd", "ave", "avenue", "blvd", "boulevard", "lane", "ln", "court", "hwy", "highway", "drive", "parkway", "apt", "apartment"]);
/** School and age words: "Grade 4 Jake", "Mrs Smith class", "Jake Age 9". */
const SCHOOL_WORDS = new Set(["age", "aged", "grade", "grader", "graders", "class", "elem", "elementary", "school", "middle", "teacher", "mrs", "mr", "ms", "miss", "yo", "yrs", "years", "kindergarten", "first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "1st", "2nd", "3rd", "4th", "5th", "6th", "7th", "8th"]);
/** Words the nickname suggestions use: names built from these are never "real names". */
const NICK_WORDS: ReadonlySet<string> = new Set([...NICK_ADJECTIVES, ...NICK_ANIMALS].map((w) => w.toLowerCase()));
const SOCIAL_IN_NAME = /(snap|snp|insta|discord|dscrd|tiktok|whatsapp|roblox|rblx|youtube|twitch|ttv|gmail|facebook|telegram|fortnite|gamertag)/;
/** Ordinary words that happen to contain an app name. */
const NAME_WORDS_OK: ReadonlySet<string> = new Set(["snappy", "snapper", "snapdragon", "snapping", "instant", "instinct", "install", "instance", "instead", "steamy", "steamroller"]);
const SOCIAL_SHORT_IN_NAME = /\b(ig|sc|dc|yt|tt|fb|kik|xbox|psn|steam|epic|disc)\b/;

/** Keep only the characters a nickname may have (used while typing). */
export function nameCharsOnly(input: string): string {
  return Array.from(sanitize(input))
    .filter((ch) => /[A-Za-z0-9 ]/.test(ch) || EMOJI_SET.has(ch))
    .join("")
    .replace(/ {2,}/g, " ")
    .replace(/^ /, "");
}

export type NameCheck =
  | { ok: true; name: string }
  | { ok: false; reason: "length" | "chars" | "bad" | "personal" | "realname" };

/** Is this nickname allowed? The server runs this exact check too. */
export function checkName(input: string): NameCheck {
  const name = sanitize(input).replace(/\s+/g, " ").trim();
  const chars = Array.from(name);
  if (chars.length < 2 || chars.length > LIMITS.nameChars) return { ok: false, reason: "length" };
  if (!chars.every((ch) => /[A-Za-z0-9 ]/.test(ch) || EMOJI_SET.has(ch))) return { ok: false, reason: "chars" };
  if (!/[A-Za-z0-9]/.test(name)) return { ok: false, reason: "chars" };
  if (findProfanity(name).length || selfHarm(name)) return { ok: false, reason: "bad" };
  const compact = name.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (/\d{5,}/.test(compact)) return { ok: false, reason: "personal" };
  // A birth year ("Hank 2016") says how old you are.
  if (/(19[89]\d|20[0-3]\d)/.test(compact)) return { ok: false, reason: "personal" };
  const plain = plainWords(name);
  const words = phraseText(name).split(" ");
  if (words.some((w) => STREET_WORDS.has(w) || SCHOOL_WORDS.has(w))) return { ok: false, reason: "personal" };
  if (/my ?name ?is/i.test(name.replace(/\s+/g, " "))) return { ok: false, reason: "personal" };
  // Handle ads: "SnapJake123", "Jake on IG", "IG jake123". Matched inside
  // words too, except ordinary words like "Snappy" or "Instant".
  const ad = plain.filter((w) => !NICK_WORDS.has(w) && !NAME_WORDS_OK.has(w));
  const adLeet = ad.map((w) => normalizeToken(w) || w).join("");
  if (SOCIAL_IN_NAME.test(ad.join("")) || SOCIAL_IN_NAME.test(adLeet) || SOCIAL_SHORT_IN_NAME.test(plain.join(" ")))
    return { ok: false, reason: "personal" };
  // Number words ("Jake Five Five") or a number word next to digits.
  const numberish = plain.filter((w, i) => /^\d+$/.test(w) || numberWorth(w, plain[i - 1]) !== null);
  const spelled = plain.filter((w, i) => !/\d/.test(w) && numberWorth(w, plain[i - 1]) !== null);
  if (spelled.length >= 2 || (spelled.length >= 1 && numberish.length >= 2)) return { ok: false, reason: "personal" };
  // Where you live: a US state ("Jake Ohio") or its code in capitals ("Jake TX").
  if (STATE_RE.test(plain.join(" ")) || name.split(" ").some((w) => STATE_CODES.has(w) && plain.length > 1))
    return { ok: false, reason: "personal" };
  // "Jake 9": a name of your own plus a small number reads as your age.
  const own = plain.filter((w) => /^[a-z]+$/.test(w) && !NICK_WORDS.has(w));
  if (own.length && plain.some((w) => /^\d{1,2}$/.test(w) && Number(w) >= 4 && Number(w) <= 17)) return { ok: false, reason: "personal" };
  if (personalInfo(name)) return { ok: false, reason: "personal" };
  // Looks like a first and last name ("Jake Smith"): pick a fun one instead.
  if (/^[A-Z][a-z]+ [A-Z][a-z]+$/.test(name) && own.length === 2) return { ok: false, reason: "realname" };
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
  if (selfHarm(text)) return { ok: false, reason: "mean" };
  const spans = findProfanity(text);
  if (spans.some((s) => s.norm.includes(" "))) return { ok: false, reason: "mean" };
  const masked = spans.length ? maskProfanity(text) : text;
  if (!/[\p{L}\p{N}\p{Extended_Pictographic}]/u.test(masked.replace(/\*/g, ""))) return { ok: false, reason: "mean" };
  return { ok: true, text: masked };
}
