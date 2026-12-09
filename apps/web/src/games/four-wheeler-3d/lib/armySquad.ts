/**
 * Your squad for World War III: you plus 49 soldiers, 50 in all.
 *
 * Hank: "You will have 49 military people, soldiers fighting with you...
 * Name each one of them. Cannot be any more letters than six." and "Five of
 * your army soldiers: their names should be in different colors, glowing,
 * like blue, red, green, orange, and yellow... it takes two hits... You are
 * the blue-colored glowing soldier... it takes three hits."
 *
 * Plain data, so the war, the roster panel and the tests all agree.
 */

/** The 49 soldiers, specials first (red, green, orange, yellow). */
export const SQUAD_NAMES: readonly string[] = [
  // The four specials.
  "Mason",
  "Tyler",
  "Cole",
  "Jake",
  // Everyone else.
  "Luis",
  "Omar",
  "Ryan",
  "Dante",
  "Eli",
  "Noah",
  "Liam",
  "Ethan",
  "Caleb",
  "Owen",
  "Wyatt",
  "Gavin",
  "Isaac",
  "Jonah",
  "Kai",
  "Leo",
  "Miles",
  "Nate",
  "Oscar",
  "Paul",
  "Quinn",
  "Reid",
  "Sam",
  "Theo",
  "Victor",
  "Wade",
  "Xavier",
  "Zane",
  "Aaron",
  "Brady",
  "Carlos",
  "Derek",
  "Emmett",
  "Felix",
  "Grant",
  "Hector",
  "Ivan",
  "Jesse",
  "Kevin",
  "Lucas",
  "Marco",
  "Nico",
  "Pedro",
  "Rocco",
  "Silas",
];

/** The player's own name on the roster, and the five special colors. */
export const PLAYER_SQUAD_NAME = "Hank";
export type SpecialColor = "blue" | "red" | "green" | "orange" | "yellow";
export const SPECIAL_HEX: Record<SpecialColor, string> = {
  blue: "#3fa9ff",
  red: "#ff3b3b",
  green: "#3dff6e",
  orange: "#ff9a1f",
  yellow: "#ffe234",
};
/** The four special soldiers' colors, in SQUAD_NAMES order. The player is blue. */
const SOLDIER_SPECIALS: SpecialColor[] = ["red", "green", "orange", "yellow"];

export type SquadMember = {
  /** "player" or "soldier-<n>". */
  id: string;
  name: string;
  special: SpecialColor | null;
  /** How many robot hits knock this member out. */
  maxHits: number;
  player: boolean;
  /** Look: skin tone, build (width scale) and height scale. */
  skin: string;
  build: number;
  height: number;
};

/** Hits that knock each tier out: regular 1, special soldier 2, you 3. */
export const HITS = { regular: 1, special: 2, player: 3 } as const;

const SKINS = [
  "#f1c7a5",
  "#e0ac85",
  "#c68a62",
  "#a86f4b",
  "#8a5a3c",
  "#6b4430",
  "#f5d0b5",
  "#b67a55",
];

/** The whole team: the player first, then the 49 soldiers. */
export function squadRoster(playerName = PLAYER_SQUAD_NAME): SquadMember[] {
  const player: SquadMember = {
    id: "player",
    name: playerName,
    special: "blue",
    maxHits: HITS.player,
    player: true,
    skin: "#e0ac85",
    build: 1,
    height: 1,
  };
  return [
    player,
    ...SQUAD_NAMES.map((name, i) => {
      const special = SOLDIER_SPECIALS[i] ?? null;
      return {
        id: `soldier-${i + 1}`,
        name,
        special,
        maxHits: special ? HITS.special : HITS.regular,
        player: false,
        skin: SKINS[(i * 5 + 3) % SKINS.length],
        build: 0.92 + ((i * 7) % 5) * 0.04,
        height: 0.95 + ((i * 3) % 4) * 0.03,
      };
    }),
  ];
}

/** True when a name follows Hank's rule: letters only, 1 to 6 of them. */
export function validSquadName(name: string): boolean {
  return /^[A-Za-z]{1,6}$/.test(name);
}
