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
  it.each(["Speedy Moose 42", "Turbo Fox", "Hank", "Moose 🦊", "Truck Kid 7"])("allows %s", (name) => {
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
