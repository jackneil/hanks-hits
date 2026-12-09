/**
 * Suggested nicknames: a friendly word, an animal and a number, like
 * "Speedy Moose 42". Every word comes from these hand-picked lists, so a
 * suggestion can never spell anything unkind. The kid may type their own
 * name instead; textFilter.checkName decides whether it is allowed.
 */
export const NICK_ADJECTIVES = [
  "Speedy", "Muddy", "Happy", "Brave", "Zippy", "Lucky", "Sunny", "Turbo", "Jolly", "Mighty",
  "Rusty", "Fuzzy", "Bouncy", "Clever", "Dusty", "Swift", "Rocket", "Thunder", "Silly", "Wild",
  "Chill", "Super", "Cosmic", "Snappy", "Breezy", "Sparky", "Frosty", "Golden", "Rapid", "Bold",
] as const;

export const NICK_ANIMALS = [
  "Moose", "Otter", "Falcon", "Badger", "Beaver", "Bison", "Coyote", "Eagle", "Fox", "Hawk",
  "Heron", "Owl", "Panda", "Raccoon", "Turtle", "Puppy", "Bear", "Deer", "Bass", "Trout",
  "Goose", "Duck", "Llama", "Pony", "Tiger", "Wolf", "Gecko", "Bunny", "Lynx", "Mustang",
] as const;

/** A suggestion from the curated lists. `rand` is injectable for tests. */
export function suggestNickname(rand: () => number = Math.random): string {
  const pick = <T,>(list: readonly T[]) => list[Math.floor(rand() * list.length) % list.length];
  // Nicknames are at most 16 characters: drop the number if it would not fit.
  const words = `${pick(NICK_ADJECTIVES)} ${pick(NICK_ANIMALS)}`;
  const withNumber = `${words} ${1 + (Math.floor(rand() * 99) % 99)}`;
  return withNumber.length <= 16 ? withNumber : words;
}

/** A few different suggestions, for the chips under the nickname box. */
export function suggestNicknames(count: number, rand: () => number = Math.random): string[] {
  const out = new Set<string>();
  for (let tries = 0; out.size < count && tries < count * 20; tries++) out.add(suggestNickname(rand));
  return [...out];
}
