import { describe, expect, it } from "vitest";
import {
  ALLOWLIST,
  checkChat,
  checkName,
  hasProfanity,
  maskProfanity,
  nameCharsOnly,
  personalInfo,
  scrubTyping,
} from "../multiplayer/textFilter";
import { NICK_ADJECTIVES, NICK_ANIMALS, suggestNickname, suggestNicknames } from "../multiplayer/nicknames";

// The bad words are written ROT13 here too, so the test file does not show them.
const rot = (s: string) => s.replace(/[a-z]/g, (c) => String.fromCharCode(((c.charCodeAt(0) - 97 + 13) % 26) + 97));
const F = rot("shpx"); // the f-word
const S = rot("fuvg"); // the s-word
const A = rot("nff"); // a short one that hides in "class"
const B = rot("ovgpu");
const SLUR = rot("snttbg");

describe("bad words", () => {
  it.each([
    [F],
    [F.toUpperCase()],
    [`${F[0]}${F[1]}${F[1]}${F[1]}${F.slice(2)}`], // stretched
    [`${F[0]}*${F.slice(2)}`], // starred
    [S.replace("i", "1")], // leetspeak
    [S.replace("i", "!")],
    [`${A[0]}$$`],
    [`${F.split("").join(" ")}`], // s p a c e d
    [`${F.split("").join(".")}`],
    [`${S.slice(0, 2)} ${S.slice(2)}`], // split in two
    [B],
    [SLUR],
    [`${F}ing`],
    [`super${F}`],
  ])("catches %s", (text) => {
    expect(hasProfanity(text)).toBe(true);
  });

  it.each(["class", "pass", "assist", "Scunthorpe", "shiitake", "cocktail", "grass", "glass", "bass", "hello", "assassin", "therapist", "peacock", "cockpit", "is hit", "Hancock", "compass", "cucumber", "torpedo", "grapes", "titanic"])(
    "leaves the innocent word %s alone",
    (text) => {
      expect(hasProfanity(text)).toBe(false);
      expect(scrubTyping(`${text} `).removed).toBe(false);
      expect(checkChat(text)).toEqual({ ok: true, text });
    },
  );

  it("keeps the allowlist words the spec names", () => {
    for (const word of ["class", "pass", "assist", "scunthorpe", "shiitake", "cocktail"]) expect(ALLOWLIST.has(word)).toBe(true);
  });

  it("masks bad words for the server's second check", () => {
    expect(maskProfanity(`what the ${F} is that`)).toBe("what the **** is that");
  });
});

describe("live deletion while typing", () => {
  it("removes a bad word the moment it is typed", () => {
    expect(scrubTyping(`Cool ${S}`)).toEqual({ text: "Cool ", removed: true });
    expect(scrubTyping(F)).toEqual({ text: "", removed: true });
    expect(scrubTyping(`nice ${F}`)).toEqual({ text: "nice ", removed: true });
    expect(scrubTyping(`${S} wow`)).toEqual({ text: "wow", removed: true });
    expect(scrubTyping(`go ${F.split("").join(" ")}`)).toEqual({ text: "go ", removed: true });
  });

  it("waits while a word could still become an allowed one", () => {
    // "ass" might be the start of "assist": only removed once the word ends.
    expect(scrubTyping(A)).toEqual({ text: A, removed: false });
    expect(scrubTyping(`${A}ist`)).toEqual({ text: `${A}ist`, removed: false });
    expect(scrubTyping(`${A} `).removed).toBe(true);
  });

  it("keeps clean text exactly as typed", () => {
    expect(scrubTyping("Race me to the farm! 🚜")).toEqual({ text: "Race me to the farm! 🚜", removed: false });
  });
});

describe("personal and contact info", () => {
  it.each([
    "call me at 555-123-4567",
    "my number is 5 5 5 1 2 3 4",
    "five five five one two three",
    "12345",
    "email me kid@example.com",
    "add me @coolkid",
    "go to www.example.com",
    "example.com",
    "https://x.y",
    "I live on 42 Maple Street",
    "123 oak rd",
    "where do you live",
    "where do u live",
    "wher u live",
    "what's your address",
    "whats ur address",
    "how old are you",
    "how old r u",
    "send a pic",
    "send me ur pics",
    "my snap is",
    "add me on insta",
    "discord?",
    "what school do you go to",
    "my name is Sam",
    "what's your real name",
    "I'm 9 years old",
    "don't tell your parents",
    "my roblox is CoolKid",
    "add me on fortnite",
    "what state are you in",
    "what city do you live in",
    "where u at",
    "wya",
    "u live near me?",
    "s n a p",
    "d i s c o r d",
    "im nine",
    "\u0665\u0665\u0665\u0661\u0662\u0663\u0664",
    "\uFF15\uFF15\uFF15\uFF11\uFF12",
    "whats ur sn\u{E0020}ap",
    "where do you li\u{E0020}ve",
    "where do you li\u200Bve",
  ])("blocks %s", (text) => {
    expect(personalInfo(text)).not.toBeNull();
    expect(checkChat(text)).toMatchObject({ ok: false, reason: "personal" });
  });

  it.each(["Race me!", "Let's go to the farm", "nice jump lol", "follow me to the lake", "I have 3 trucks", "meet at town", "GG 🎉", "level 99"])(
    "lets %s through",
    (text) => {
      expect(personalInfo(text)).toBeNull();
      expect(checkChat(text).ok).toBe(true);
    },
  );

  it("caps a chat line at 120 characters and strips invisible characters", () => {
    const long = checkChat("a".repeat(400));
    expect(long.ok && Array.from(long.text).length).toBe(120);
    const hidden = `${F.slice(0, 2)}​${F.slice(2)}`;
    expect(hasProfanity(hidden)).toBe(true);
  });
});

describe("nicknames", () => {
  it.each(["Speedy Moose 42", "Turbo Fox", "Hank", "Moose 🦊", "Truck Kid 42", "Snappy Duck 5", "Instant Fox 42"])("allows %s", (name) => {
    expect(checkName(name)).toEqual({ ok: true, name });
  });

  it.each([
    ["a", "length"],
    ["Super Long Nickname Here", "length"],
    ["kid@mail", "chars"],
    ["www dot com", "personal"],
    ["Tiger 12345", "personal"],
    ["Maple Street", "personal"],
    ["Elm St", "personal"],
    ["Road Runner", "personal"],
    ["5th Ave", "personal"],
    ["my name is Bo", "personal"],
    ["Hank 2016", "personal"],
    ["Kid 1999", "personal"],
    [`Big ${F}`, "bad"],
    [`${A} man`, "bad"],
    ["Cool<script>", "chars"],
    ["🦊🦊", "chars"],
  ])("rejects %s (%s)", (name, reason) => {
    expect(checkName(name)).toEqual({ ok: false, reason });
  });

  it("drops characters a nickname may not have while typing", () => {
    expect(nameCharsOnly("Kid@#$%  Racer!! 🦊💩")).toBe("Kid Racer 🦊");
  });

  it("only ever suggests kind names from the curated lists, and they all pass", () => {
    for (const word of [...NICK_ADJECTIVES, ...NICK_ANIMALS]) expect(hasProfanity(word)).toBe(false);
    for (let i = 0; i < 300; i++) {
      const name = suggestNickname();
      const [adj, animal, number] = name.split(" ");
      expect(NICK_ADJECTIVES).toContain(adj);
      expect(NICK_ANIMALS).toContain(animal);
      if (number !== undefined) expect(Number(number)).toBeGreaterThanOrEqual(1);
      if (number !== undefined) expect(Number(number)).toBeLessThanOrEqual(99);
      expect(checkName(name)).toEqual({ ok: true, name });
    }
    expect(new Set(suggestNicknames(3)).size).toBe(3);
  });
});

// ---------------------------------------------------------------------------
// The independent review's bypasses (all of these got through before).
// ---------------------------------------------------------------------------

describe("review bypasses: chat", () => {
  it.each([
    // Social handles, short forms and leetspeak.
    "my sc is jake123", "ig jake123", "my ig is jakey", "my snp is jake123", "find me on rblx jakey",
    "d1sc0rd jakey", "disc jakey#1234", "add me on sc", "jakeATgmailDOTcom", "jake at gee mail",
    // Spelled-out numbers in one line.
    "fifty five fifty five twelve thirty four", "five hundred fifty five, twelve thirty four",
    "fyve fyve fyve too free for", "fivefivefive onetwothree fourfivesix seven", "my numbr starts w 555",
    // Where you live.
    "im from ohio", "i'm from dallas texas", "which state ru in", "whr do u live", "where do you reside",
    "my house is on maple", "one two three maple street", "im in texas",
    // Age, school.
    "asl", "a/s/l", "how oId are you", "age?", "wat skool u go 2",
    // Cameras.
    "show me ur face", "turn on ur cam", "lets video chat",
    // Getting a kid alone, and secrets.
    "are u alone", "is your mom home", "our little secret", "dnt tell ur mom",
  ])("blocks %s", (text) => {
    expect(checkChat(text)).toMatchObject({ ok: false });
  });

  it.each([
    rot("sipx"), rot("sphx"), rot("frttf"), rot("frpxf"), rot("avddn"), rot("avoon"), rot("gneq"),
  ].map((w) => w.toLowerCase()))("removes the variant %s", (word) => {
    expect(hasProfanity(word)).toBe(true);
    expect(checkChat(`you ${word}`)).not.toEqual({ ok: true, text: `you ${word}` });
  });

  it.each(["kill your self", "unalive yourself", "neck yourself", "g o d i e", "kys", "go die"])(
    "blocks the self-harm line %s",
    (text) => {
      expect(checkChat(text)).toEqual({ ok: false, reason: "mean" });
    },
  );

  it.each([
    "ig ill race you", "i guess ig", "disc golf is fun", "I have 3 trucks", "my team is the best",
    "lets go to the farm", "the steam train is cool", "epic jump", "we are going to win", "four wheeler time",
    "check out this secret cave", "my 4x4 is fast", "I love Ohio State football", "I love minecraft",
  ])("still lets %s through", (text) => {
    expect(checkChat(text).ok, text).toBe(true);
  });

  it.each(["my roblox is CoolKid99", "r o b l o x jakey", "add me on fortnite", "find me on rblx jakey", "my xbox name is jake"])(
    "blocks the game account line %s",
    (text) => {
      expect(checkChat(text)).toMatchObject({ ok: false });
    },
  );
});

describe("review bypasses: nicknames", () => {
  it.each([
    "SnapJake123", "Jake on IG", "IG jake123", "Jake Ohio", "Jake Dallas TX", "Jake 9", "Jake Age 9",
    "Grade 4 Jake", "Fifth Grader", "Mrs Smith class", "Lincoln Elem", "Jake Five Five", "Ni66a", "Truck Kid 7",
  ])("refuses %s", (name) => {
    expect(checkName(name).ok).toBe(false);
  });

  it.each(["Jake Smith", "Hank Neil"])("asks for a fun name instead of the real-looking %s", (name) => {
    expect(checkName(name)).toEqual({ ok: false, reason: "realname" });
  });

  it("never refuses a suggestion, including number ones", () => {
    let seed = 7;
    const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    for (let i = 0; i < 2000; i++) {
      const name = suggestNickname(rand);
      expect(checkName(name), name).toEqual({ ok: true, name });
    }
  });
});

describe("filter speed (the gateway also serves every page)", () => {
  /** The best of a few batches, so a busy test machine does not fail it. */
  const msPerCall = (fn: () => unknown) => {
    for (let i = 0; i < 20; i++) fn();
    let best = Infinity;
    for (let batch = 0; batch < 5; batch++) {
      const t0 = performance.now();
      for (let i = 0; i < 40; i++) fn();
      best = Math.min(best, (performance.now() - t0) / 40);
    }
    return best;
  };
  const L = "bcdghjklmnpqrvwxyz";
  const worst = {
    spacedConsonants: Array.from({ length: 60 }, (_, i) => L[(i * 7) % L.length]).join(" "),
    spacedA: "a ".repeat(60),
    spacedDots: Array.from({ length: 60 }, (_, i) => "abcdefghijklmnopqrstuvwxyz"[(i * 11) % 26]).join("."),
    spacedWithBadWord: (F + "abcdefghijklmnopqrstuvwxyzabcdefghijklmnopqrstuvwxyz").slice(0, 60).split("").join(" "),
    longWord: "a".repeat(120),
    numberWords: "five ".repeat(24),
    ligatures: "ﷺ".repeat(240),
  };

  it("checks a 60-letter spaced-out line in under 2 ms", () => {
    expect(msPerCall(() => checkChat(worst.spacedConsonants))).toBeLessThan(2);
  });

  it.each(Object.entries(worst))("keeps every filter function fast on %s", (_label, line) => {
    for (const fn of [checkChat, scrubTyping, hasProfanity, maskProfanity, personalInfo])
      expect(msPerCall(() => fn(line)), fn.name).toBeLessThan(5);
    expect(msPerCall(() => checkName(line.slice(0, 16)))).toBeLessThan(5);
  });
});

describe("review round 3: more phrases, slurs and numbers", () => {
  it.each([
    // Grooming.
    "lets talk on another app", "go somewhere private", "come to my house", "are you home alone",
    "where are your parents", "show me your feet", "what do you look like", "be my gf", "be my bf",
    "ur cute", "ur hot",
    // Location.
    "whats ur zip", "what town", "what city r u", "i go to lincoln elementary", "i go to maple middle",
    // Threats.
    "i will kill you", "kill you",
    // Numbers.
    "triple five one two three four", "f1ve fiv3 five one two",
  ])("blocks %s", (text) => {
    expect(checkChat(text)).toMatchObject({ ok: false });
  });

  it.each(["nlgga", "kneegrow", "hoe", "bish", "biotch", "mf", "segs"])("removes %s", (word) => {
    expect(hasProfanity(word)).toBe(true);
    expect(checkName(`Big ${word}`.slice(0, 16))).toMatchObject({ ok: false });
  });

  it.each([
    "show me your truck", "come on lets race", "my town has a farm", "the hot dog stand", "lets go to the lake",
    "that was a killer jump", "double jump", "a triple flip", "hello", "pilot", "glass", "classic", "skill",
  ])("still lets %s through", (text) => {
    expect(checkChat(text).ok, text).toBe(true);
  });
});
