/**
 * Zod validation schemas for game progress data.
 *
 * SECURITY: Prevents users from POSTing arbitrary data like {"coins": 999999999}.
 * Each game has strict limits on numeric values to prevent exploitation.
 *
 * Max values are generous but finite - a dedicated player couldn't legitimately
 * exceed these even with years of play.
 */

import { z } from "zod";
import { adventureSaveSchema } from "@/games/four-wheeler-3d/lib/adventureSchema";
import {
  DIFFICULTY_SETTINGS as MATH_ATTACK_SETTINGS,
  type Difficulty as MathAttackDifficulty,
} from "@/games/math-attack/lib/constants";
import { MAX_PATTERN_STEPS } from "@/apps/drum-machine/lib/constants";
import type { ValidAppId } from "@hank-neil/db/schema";

// Common limits
const MAX_CURRENCY = 1_000_000_000_000; // 1 trillion - generous for any game
const MAX_COUNT = 1_000_000; // 1 million items/games/etc
const MAX_STRING_LENGTH = 255; // Max length for string fields
const MAX_RECORD_KEYS = 100; // Max keys in a record/object

// Every age that the Math Attack picker offers (games/math-attack/Game.tsx
// makes one button for each key of DIFFICULTY_SETTINGS).
const MATH_ATTACK_DIFFICULTIES = Object.keys(MATH_ATTACK_SETTINGS) as [
  MathAttackDifficulty,
  ...MathAttackDifficulty[],
];

// Bounded string helper - all strings have max length
const boundedString = z.string().max(MAX_STRING_LENGTH);

// Timestamp validation - computed at validation time, not module load
// This prevents the bug where MAX_TIMESTAMP becomes stale after 24h uptime
const timestampSchema = z.number().min(0).refine(
  (val) => val <= Date.now() + 86400000,
  { message: "Timestamp cannot be more than 1 day in the future" }
).optional();

// Helper to create a bounded record (limits number of keys)
const boundedRecord = <T extends z.ZodTypeAny>(valueSchema: T) =>
  z.record(boundedString, valueSchema).refine(
    (obj) => Object.keys(obj).length <= MAX_RECORD_KEYS,
    { message: `Too many entries (max ${MAX_RECORD_KEYS})` }
  );

// ============================================================================
// 2048
// ============================================================================
const game2048Schema = z.object({
  highScore: z.number().min(0).max(MAX_CURRENCY),
  highestTile: z.number().min(0).max(131072), // 2^17 is theoretical max
  gamesPlayed: z.number().min(0).max(MAX_COUNT),
  gamesWon: z.number().min(0).max(MAX_COUNT),
  lastModified: timestampSchema,
});

// ============================================================================
// Snake
// ============================================================================
const snakeSchema = z.object({
  highScore: z.number().min(0).max(MAX_COUNT),
  gamesPlayed: z.number().min(0).max(MAX_COUNT),
  totalFoodEaten: z.number().min(0).max(MAX_COUNT),
  longestSnake: z.number().min(0).max(1000),
  soundEnabled: z.boolean().optional(),
  wraparoundWalls: z.boolean().optional(),
  controlMode: boundedString.optional(),
  speed: z.enum(["slow", "medium", "fast"]).optional(),
  lastModified: timestampSchema,
});

// ============================================================================
// Flappy Bird
// ============================================================================
const flappyBirdSchema = z.object({
  highScore: z.number().min(0).max(MAX_COUNT),
  gamesPlayed: z.number().min(0).max(MAX_COUNT),
  totalPipes: z.number().min(0).max(MAX_COUNT),
  medals: z.object({
    bronze: z.number().min(0).max(MAX_COUNT),
    silver: z.number().min(0).max(MAX_COUNT),
    gold: z.number().min(0).max(MAX_COUNT),
    platinum: z.number().min(0).max(MAX_COUNT),
  }),
  lastModified: timestampSchema,
});

// ============================================================================
// Cookie Clicker
// ============================================================================
const cookieClickerSchema = z.object({
  cookies: z.number().min(0).max(MAX_CURRENCY),
  totalCookiesBaked: z.number().min(0).max(MAX_CURRENCY),
  totalClicks: z.number().min(0).max(MAX_CURRENCY),
  buildings: boundedRecord(z.number().min(0).max(10000)),
  purchasedUpgrades: z.array(boundedString).max(500),
  unlockedAchievements: z.array(boundedString).max(500),
  soundEnabled: z.boolean().optional(),
  lastTick: timestampSchema,
  lastModified: timestampSchema,
});

// ============================================================================
// Memory Match
// ============================================================================
const memoryMatchSchema = z.object({
  updatedAt: timestampSchema,
  bestTimes: z.object({
    easy: z.number().min(0).max(86400000).nullable(),
    medium: z.number().min(0).max(86400000).nullable(),
    hard: z.number().min(0).max(86400000).nullable(),
    expert: z.number().min(0).max(86400000).nullable(),
  }),
  totalMatches: z.number().min(0).max(MAX_COUNT),
  gamesPlayed: z.number().min(0).max(MAX_COUNT),
  gamesWon: z.number().min(0).max(MAX_COUNT),
  perfectGames: z.number().min(0).max(MAX_COUNT),
  favoriteTheme: boundedString,
  soundEnabled: z.boolean(),
  unlockedThemes: z.array(boundedString).max(100),
  difficulty: boundedString,
  theme: boundedString,
});

// ============================================================================
// Checkers
// ============================================================================
const checkersSchema = z.object({
  gamesPlayed: z.number().min(0).max(MAX_COUNT),
  gamesWon: z.number().min(0).max(MAX_COUNT),
  gamesLost: z.number().min(0).max(MAX_COUNT),
  totalPiecesCaptured: z.number().min(0).max(MAX_COUNT),
  totalKingsEarned: z.number().min(0).max(MAX_COUNT),
  longestJumpChain: z.number().min(0).max(MAX_COUNT),
  currentWinStreak: z.number().min(0).max(MAX_COUNT),
  bestWinStreak: z.number().min(0).max(MAX_COUNT),
  easyWins: z.number().min(0).max(MAX_COUNT),
  easyLosses: z.number().min(0).max(MAX_COUNT),
  mediumWins: z.number().min(0).max(MAX_COUNT),
  mediumLosses: z.number().min(0).max(MAX_COUNT),
  hardWins: z.number().min(0).max(MAX_COUNT),
  hardLosses: z.number().min(0).max(MAX_COUNT),
  twoPlayerGamesPlayed: z.number().min(0).max(MAX_COUNT),
  twoPlayerRedWins: z.number().min(0).max(MAX_COUNT),
  twoPlayerBlackWins: z.number().min(0).max(MAX_COUNT),
  variant: z.enum(["american", "casual", "brazilian", "suicide"]),
  gameMode: z.enum(["vs-ai", "vs-friend"]),
  difficulty: boundedString,
  lastModified: timestampSchema,
});

// ============================================================================
// Chess
// ============================================================================
const chessSchema = z.object({
  gamesPlayed: z.number().min(0).max(MAX_COUNT),
  gamesWon: z.number().min(0).max(MAX_COUNT),
  gamesLost: z.number().min(0).max(MAX_COUNT),
  gamesDrawn: z.number().min(0).max(MAX_COUNT),
  totalPiecesCaptured: z.number().min(0).max(MAX_COUNT),
  totalCheckmates: z.number().min(0).max(MAX_COUNT),
  currentWinStreak: z.number().min(0).max(MAX_COUNT),
  bestWinStreak: z.number().min(0).max(MAX_COUNT),
  easyWins: z.number().min(0).max(MAX_COUNT),
  easyLosses: z.number().min(0).max(MAX_COUNT),
  mediumWins: z.number().min(0).max(MAX_COUNT),
  mediumLosses: z.number().min(0).max(MAX_COUNT),
  hardWins: z.number().min(0).max(MAX_COUNT),
  hardLosses: z.number().min(0).max(MAX_COUNT),
  difficulty: boundedString,
  gameMode: boundedString,
  playerColor: z.enum(["white", "black"]),
  lastModified: timestampSchema,
});

// ============================================================================
// Quoridor
// ============================================================================
const quoridorSchema = z.object({
  gamesPlayed: z.number().min(0).max(MAX_COUNT),
  gamesWon: z.number().min(0).max(MAX_COUNT),
  gamesLost: z.number().min(0).max(MAX_COUNT),
  currentWinStreak: z.number().min(0).max(MAX_COUNT),
  bestWinStreak: z.number().min(0).max(MAX_COUNT),
  totalWallsPlaced: z.number().min(0).max(MAX_COUNT),
  totalMovesToWin: z.number().min(0).max(MAX_COUNT),
  fastestWin: z.number().min(0).max(MAX_COUNT).nullable(),
  difficulty: boundedString,
  gameMode: boundedString,
  lastModified: timestampSchema,
});

// ============================================================================
// Oregon Trail
// ============================================================================
// NOTE: Oregon Trail syncs FULL GAME STATE (not aggregate stats) to allow
// players to continue their journey across devices
const partyMemberSchema = z.object({
  // The game's own id for each member (gameLogic createInitialState). Without
  // it here, the server dropped it from every save.
  id: boundedString.optional(),
  name: boundedString,
  // The game's HealthStatus values (games/oregon-trail/types). "very poor"
  // with a space never matched, so the server refused every save after a
  // member was sick for 10 days (gameLogic updatePartyHealth).
  health: z.enum(["good", "fair", "poor", "very_poor"]),
  isSick: z.boolean(),
  sickDays: z.number().min(0).max(365),
  leftBehind: z.boolean(),
});

const suppliesSchema = z.object({
  food: z.number().min(0).max(MAX_COUNT),
  oxen: z.number().min(0).max(100),
  clothing: z.number().min(0).max(1000),
  ammunition: z.number().min(0).max(MAX_COUNT),
  // The store sells one part for $10 with no limit, so a banker ($1,600)
  // can buy 160 wheels. A limit of 100 refused every later save.
  spareParts: z.object({
    wheels: z.number().min(0).max(MAX_COUNT),
    axles: z.number().min(0).max(MAX_COUNT),
    tongues: z.number().min(0).max(MAX_COUNT),
  }),
  money: z.number().min(0).max(MAX_CURRENCY),
});

// GameEvent / EventEffect from Oregon Trail's types, including the result
// generated by crossRiver(). Every nested object is bounded and strict.
const eventDelta = z.number().min(-MAX_CURRENCY).max(MAX_CURRENCY);
const oregonEventEffectSchema = z.object({
  food: eventDelta.optional(),
  money: eventDelta.optional(),
  oxen: eventDelta.optional(),
  clothing: eventDelta.optional(),
  ammunition: eventDelta.optional(),
  wheels: eventDelta.optional(),
  axles: eventDelta.optional(),
  tongues: eventDelta.optional(),
  partyHealth: z.enum(["good", "fair", "poor", "very_poor"]).optional(),
  memberSick: z.boolean().optional(),
  memberLeftBehind: z.boolean().optional(),
  daysLost: z.number().min(0).max(MAX_COUNT).optional(),
}).strict();

const oregonEventSchema = z.object({
  id: boundedString,
  title: z.string().max(1024),
  message: z.string().max(4096),
  category: z.enum(["positive", "neutral", "negative", "severe"]),
  probability: z.number().min(0).max(1),
  effect: oregonEventEffectSchema,
  choices: z.array(z.object({
    id: boundedString,
    text: z.string().max(1024),
    effect: oregonEventEffectSchema,
    successChance: z.number().min(0).max(1).optional(),
  }).strict()).max(32).optional(),
}).strict();

const oregonTrailSchema = z.object({
  // Game phase and state
  gamePhase: boundedString, // "title" | "setup" | "store" | "travel" | etc
  gameStarted: z.boolean(),
  leaderName: boundedString,
  occupation: boundedString, // "banker" | "carpenter" | "farmer"
  party: z.array(partyMemberSchema).max(5),
  departureMonth: boundedString, // "march" | "april" | etc
  // Progress. The Rest button (store rest()) adds a day with no limit, and
  // the trail has no last day (gameLogic checkGameOver), so a limit of 365
  // refused every later save of a long journey.
  currentDay: z.number().min(0).max(MAX_COUNT),
  milesTraveled: z.number().min(0).max(MAX_COUNT),
  currentLandmarkIndex: z.number().min(0).max(100),
  pace: boundedString, // "steady" | "strenuous" | "grueling"
  // Resources
  supplies: suppliesSchema,
  weather: boundedString, // "clear" | "rain" | "snow" | "storm"
  // Event state (nullable for when no event is active)
  currentEvent: oregonEventSchema.nullable(),
  currentRiver: z.object({
    name: boundedString,
    depth: z.number().min(0).max(20),
  }).nullable(),
  // Session stats
  huntingFood: z.number().min(0).max(MAX_COUNT),
  huntingAmmoUsed: z.number().min(0).max(MAX_COUNT),
  daysRested: z.number().min(0).max(MAX_COUNT),
  foodHunted: z.number().min(0).max(MAX_COUNT),
  riversCrossed: z.number().min(0).max(100),
  eventsEncountered: z.number().min(0).max(MAX_COUNT),
  lastModified: timestampSchema,
});

// ============================================================================
// Monster Truck
// ============================================================================
const truckUpgradeSchema = z.object({
  level: z.number().min(0).max(100),
  maxLevel: z.number().min(0).max(100),
  costs: z.array(z.number().min(0).max(MAX_CURRENCY)).max(20),
});

const monsterTruckSchema = z.object({
  coins: z.number().min(0).max(MAX_CURRENCY),
  totalCoinsEarned: z.number().min(0).max(MAX_CURRENCY),
  currentTruckId: boundedString,
  trucks: z.array(z.object({
    id: boundedString,
    name: boundedString,
    cost: z.number().min(0).max(MAX_CURRENCY),
    description: boundedString,
    baseStats: z.object({
      engine: z.number().min(0).max(10),
      suspension: z.number().min(0).max(10),
      tires: z.number().min(0).max(10),
      nos: z.number().min(0).max(10),
    }),
    color: boundedString,
    unlocked: z.boolean(),
  })).max(100),
  upgrades: boundedRecord(z.object({
    engine: truckUpgradeSchema,
    suspension: truckUpgradeSchema,
    tires: truckUpgradeSchema,
    nos: truckUpgradeSchema,
  })),
  customization: boundedRecord(z.object({
    paintColor: boundedString,
    decal: boundedString.nullable(),
  })),
  starsCollected: z.number().min(0).max(MAX_COUNT),
  challenges: z.array(z.object({
    id: boundedString,
    name: boundedString,
    description: boundedString,
    type: z.enum(["time", "collection", "stunt", "destruction"]),
    target: z.number().min(0).max(MAX_COUNT),
    reward: z.number().min(0).max(MAX_CURRENCY),
    completed: z.boolean(),
  })).max(500),
  soundEnabled: z.boolean(),
  musicEnabled: z.boolean(),
  lastModified: timestampSchema,
}).strict();

// ============================================================================
// Hill Climb
// ============================================================================
const hillClimbSchema = z.object({
  coins: z.number().min(0).max(MAX_CURRENCY),
  totalCoinsEarned: z.number().min(0).max(MAX_CURRENCY),
  bestDistance: z.number().min(0).max(MAX_CURRENCY),
  currentVehicleId: boundedString.optional(),
  currentStageId: boundedString.optional(),
  unlockedVehicles: z.array(boundedString).max(100),
  unlockedStages: z.array(boundedString).max(100),
  vehicleUpgrades: boundedRecord(z.object({
    engine: z.number().min(0).max(100),
    suspension: z.number().min(0).max(100),
    tires: z.number().min(0).max(100),
    fuelTank: z.number().min(0).max(100),
    nitro: z.number().min(0).max(100),
  })).optional(),
  bestDistancePerStage: boundedRecord(z.number().min(0).max(MAX_CURRENCY)).optional(),
  soundEnabled: z.boolean().optional(),
  musicEnabled: z.boolean().optional(),
  leanSensitivity: z.number().min(0.1).max(5).optional(),
  lastModified: timestampSchema,
});

// ============================================================================
// Endless Runner
// ============================================================================
const endlessRunnerSchema = z.object({
  highScore: z.number().min(0).max(MAX_CURRENCY),
  totalDistance: z.number().min(0).max(MAX_CURRENCY),
  totalCoins: z.number().min(0).max(MAX_CURRENCY),
  coinsCollected: z.number().min(0).max(MAX_CURRENCY),
  gamesPlayed: z.number().min(0).max(MAX_COUNT),
  unlockedCharacters: z.array(boundedString).max(100),
  selectedCharacter: boundedString,
  lastModified: timestampSchema,
});

// ============================================================================
// Platformer
// ============================================================================
const platformerSchema = z.object({
  levels: boundedRecord(z.object({
    completed: z.boolean(),
    starsCollected: z.number().min(0).max(3),
    bestTime: z.number().min(0).max(86400000).nullable(),
    coinsCollected: z.number().min(0).max(MAX_COUNT),
  })),
  totalStars: z.number().min(0).max(MAX_COUNT),
  totalCoins: z.number().min(0).max(MAX_CURRENCY),
  gamesPlayed: z.number().min(0).max(MAX_COUNT),
  totalDeaths: z.number().min(0).max(MAX_COUNT),
  totalJumps: z.number().min(0).max(MAX_CURRENCY),
  lastPlayedLevel: boundedString.nullable(),
  lastModified: timestampSchema,
});

// ============================================================================
// Retro Arcade
// ============================================================================
// Save states are not progress. They stay on the device in IndexedDB
// (games/retro-arcade/lib/saveStates.ts). Clients from before that change
// still send a "saveStates" field, and rows saved by them still hold one: the
// preprocess step drops it, so those saves pass and the field is never stored
// again. Every other unknown field is an error (.strict()).
function dropLegacyRetroSaveStates(data: unknown): unknown {
  if (!data || typeof data !== "object" || Array.isArray(data)) return data;
  if (!Object.prototype.hasOwnProperty.call(data, "saveStates")) return data;
  const { saveStates: _legacy, ...rest } = data as Record<string, unknown>;
  void _legacy;
  return rest;
}

const retroArcadeSchema = z.preprocess(dropLegacyRetroSaveStates, z.object({
  favorites: z.array(boundedString).max(500),
  recentlyPlayed: z.array(z.object({
    gameId: boundedString,
    name: boundedString,
    system: boundedString,
    lastPlayed: z.number(),
  })).max(100),
  customRoms: z.array(z.object({
    id: boundedString,
    name: boundedString,
    system: boundedString,
    addedAt: z.number(),
  })).max(500),
  stats: z.object({
    totalPlayTime: z.number().min(0).max(MAX_CURRENCY),
    gamesPlayed: z.number().min(0).max(MAX_COUNT),
    favoriteSystem: boundedString,
    lastPlayedAt: z.number(),
  }),
  settings: z.object({
    volume: z.number().min(0).max(1),
    autoSaveOnExit: z.boolean(),
    showTouchControls: z.boolean(),
  }),
  lastModified: timestampSchema,
}).strict());

// ============================================================================
// Apps (non-games)
// ============================================================================
// Matches WeatherProgress in apps/weather/lib/store.ts (savedLocations of
// GeoLocation objects, nullable lastLocation) — the old schema described
// fields the store never synced, 400ing every signed-in save.
const geoLocationSchema = z.object({
  name: boundedString,
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  country: boundedString.optional(),
  admin1: boundedString.optional(),
}).strict();

const weatherSchema = z.object({
  savedLocations: z.array(geoLocationSchema).max(50),
  units: z.enum(["celsius", "fahrenheit"]),
  lastLocation: geoLocationSchema.nullable(),
  lastModified: timestampSchema,
}).strict();

// Matches JokeGeneratorProgress in apps/joke-generator/lib/store.ts. The old
// schema here described a shape the store never synced (favoriteJokes), so
// EVERY signed-in save 400'd since validation landed — keep these in lockstep.
const jokeGeneratorSchema = z.object({
  favorites: z.array(z.object({
    id: boundedString,
    setup: z.string().max(2000),
    punchline: z.string().max(2000),
    category: boundedString,
    savedAt: z.number().min(0),
  }).strict()).max(500),
  ratings: z.array(z.object({
    jokeId: boundedString,
    rating: z.enum(["funny", "not-funny"]),
    ratedAt: z.number().min(0),
  }).strict()).max(2000),
  seenJokeIds: z.array(boundedString).max(5000),
  lastCategory: boundedString,
  jokesViewed: z.number().min(0).max(MAX_COUNT),
  jokesCopied: z.number().min(0).max(MAX_COUNT),
  jokesShared: z.number().min(0).max(MAX_COUNT),
  lastModified: timestampSchema,
}).strict();

// Matches ToyFinderProgress in apps/toy-finder/lib/store.ts — the old
// wishlist/viewedToys shape was never what the store synced (same drift
// class as joke-generator and weather; caught by the contract test).
const toyFinderSchema = z.object({
  wishlistItems: z.array(z.object({
    toyId: boundedString,
    priority: boundedString,
    addedAt: z.number().min(0),
    notes: z.string().max(500).optional(),
  }).strict()).max(500),
  recentlyViewed: z.array(boundedString).max(1000),
  lastModified: timestampSchema,
}).strict();

// ============================================================================
// Space Invaders
// ============================================================================
const spaceInvadersSchema = z.object({
  highScore: z.number().min(0).max(MAX_CURRENCY),
  wavesCompleted: z.number().min(0).max(MAX_COUNT),
  highestWave: z.number().min(0).max(MAX_COUNT),
  totalAliensKilled: z.number().min(0).max(MAX_COUNT),
  mysteryShipsHit: z.number().min(0).max(MAX_COUNT),
  gamesPlayed: z.number().min(0).max(MAX_COUNT),
  settings: z.object({
    soundEnabled: z.boolean(),
    difficulty: z.enum(["4yo", "8yo", "12yo", "24yo", "99yo"]),
  }),
  lastModified: timestampSchema,
});

// ============================================================================
// Trivia Quiz
// ============================================================================
const triviaSchema = z.object({
  highScore: z.number().min(0).max(MAX_CURRENCY),
  totalCorrect: z.number().min(0).max(MAX_COUNT),
  totalAnswered: z.number().min(0).max(MAX_COUNT),
  longestStreak: z.number().min(0).max(MAX_COUNT),
  gamesPlayed: z.number().min(0).max(MAX_COUNT),
  settings: z.object({
    soundEnabled: z.boolean(),
    difficulty: z.enum(["4yo", "8yo", "12yo", "24yo", "99yo"]),
  }),
  lastModified: timestampSchema,
});

// ============================================================================
// Wordle
// ============================================================================
const wordleSchema = z.object({
  gamesPlayed: z.number().min(0).max(MAX_COUNT),
  gamesWon: z.number().min(0).max(MAX_COUNT),
  currentStreak: z.number().min(0).max(MAX_COUNT),
  maxStreak: z.number().min(0).max(MAX_COUNT),
  guessDistribution: z.array(z.number().min(0).max(MAX_COUNT)).max(10),
  settings: z.object({
    soundEnabled: z.boolean(),
    difficulty: z.enum(["4yo", "8yo", "12yo", "24yo", "99yo"]),
  }),
  lastModified: timestampSchema,
});

// ============================================================================
// Math Attack
// ============================================================================
const mathAttackSchema = z.object({
  highScore: z.number().min(0).max(MAX_CURRENCY),
  totalCorrect: z.number().min(0).max(MAX_COUNT),
  totalAnswered: z.number().min(0).max(MAX_COUNT),
  longestCombo: z.number().min(0).max(MAX_COUNT),
  problemsSolved: z.object({
    "+": z.number().min(0).max(MAX_COUNT),
    "-": z.number().min(0).max(MAX_COUNT),
    "×": z.number().min(0).max(MAX_COUNT),
    "÷": z.number().min(0).max(MAX_COUNT),
  }),
  gamesPlayed: z.number().min(0).max(MAX_COUNT),
  settings: z.object({
    soundEnabled: z.boolean(),
    // Every age that the picker offers. The list once missed 6yo and 10yo,
    // and the server refused every save of a kid who picked either one.
    difficulty: z.enum(MATH_ATTACK_DIFFICULTIES),
  }),
  lastModified: timestampSchema,
});

// ============================================================================
// Breakout
// ============================================================================
const breakoutSchema = z.object({
  highScore: z.number().min(0).max(MAX_CURRENCY),
  levelsCompleted: z.number().min(0).max(MAX_COUNT),
  highestLevel: z.number().min(0).max(MAX_COUNT),
  totalBricksDestroyed: z.number().min(0).max(MAX_COUNT),
  gamesPlayed: z.number().min(0).max(MAX_COUNT),
  powerUpsCollected: z.number().min(0).max(MAX_COUNT),
  soundEnabled: z.boolean(),
  lastModified: timestampSchema,
});

// ============================================================================
// Hextris
// ============================================================================
const hextrisSchema = z.object({
  highScore: z.number().min(0).max(MAX_CURRENCY),
  gamesPlayed: z.number().min(0).max(MAX_COUNT),
  totalBlocksMatched: z.number().min(0).max(MAX_COUNT),
  longestChain: z.number().min(0).max(MAX_COUNT),
  soundEnabled: z.boolean(),
  lastModified: timestampSchema,
});

// ============================================================================
// Asteroids
// ============================================================================
const asteroidsSchema = z.object({
  highScore: z.number().min(0).max(MAX_CURRENCY),
  highestWave: z.number().min(0).max(MAX_COUNT),
  totalAsteroidsDestroyed: z.number().min(0).max(MAX_COUNT),
  totalUfosDestroyed: z.number().min(0).max(MAX_COUNT),
  gamesPlayed: z.number().min(0).max(MAX_COUNT),
  soundEnabled: z.boolean(),
  difficulty: z.enum(["easy", "normal", "hard"]),
  lastModified: timestampSchema,
});

// ============================================================================
// Bomberman
// ============================================================================
const bombermanSchema = z.object({
  highScore: z.number().min(0).max(MAX_CURRENCY),
  highestLevel: z.number().min(0).max(MAX_COUNT),
  levelsCompleted: z.number().min(0).max(MAX_COUNT),
  totalEnemiesDefeated: z.number().min(0).max(MAX_COUNT),
  totalBlocksDestroyed: z.number().min(0).max(MAX_COUNT),
  powerUpsCollected: z.number().min(0).max(MAX_COUNT),
  gamesPlayed: z.number().min(0).max(MAX_COUNT),
  settings: z.object({
    soundEnabled: z.boolean(),
    difficulty: z.enum(["easy", "normal", "hard"]),
  }),
  lastModified: timestampSchema,
});

// ============================================================================
// Dino Runner
// ============================================================================
const dinoRunnerSchema = z.object({
  highScore: z.number().min(0).max(MAX_CURRENCY),
  gamesPlayed: z.number().min(0).max(MAX_COUNT),
  totalDistance: z.number().min(0).max(MAX_CURRENCY),
  longestRun: z.number().min(0).max(MAX_CURRENCY),
  milestonesReached: z.number().min(0).max(MAX_COUNT),
  soundEnabled: z.boolean(),
  lastModified: timestampSchema,
});

// ============================================================================
// Blitz Bomber
// ============================================================================
const blitzBomberSchema = z.object({
  highScore: z.number().min(0).max(MAX_CURRENCY),
  highestLevel: z.number().min(0).max(MAX_COUNT),
  levelsCompleted: z.number().min(0).max(MAX_COUNT),
  totalBuildingsDestroyed: z.number().min(0).max(MAX_COUNT),
  totalBombsDropped: z.number().min(0).max(MAX_COUNT),
  successfulLandings: z.number().min(0).max(MAX_COUNT),
  crashes: z.number().min(0).max(MAX_COUNT),
  gamesPlayed: z.number().min(0).max(MAX_COUNT),
  settings: z.object({
    soundEnabled: z.boolean(),
    difficulty: z.enum(["easy", "normal", "hard"]),
  }),
  lastModified: timestampSchema,
});

// ============================================================================
// Drawing App
// ============================================================================
const drawingAppSchema = z.object({
  settings: z.object({
    defaultColor: boundedString,
    defaultSize: z.number().min(1).max(100),
    defaultTool: z.enum(["brush", "pencil", "eraser", "fill", "line", "rectangle", "circle"]),
    soundEnabled: z.boolean(),
    showGrid: z.boolean(),
  }),
  stats: z.object({
    artworksCreated: z.number().min(0).max(MAX_COUNT),
    totalDrawTime: z.number().min(0).max(MAX_CURRENCY),
  }),
  savedArtworks: z.array(z.object({
    id: boundedString,
    name: boundedString,
    thumbnail: z.string().max(1_500_000),
    dataUrl: z.string().max(1_500_000),
    createdAt: boundedString,
    editedAt: boundedString,
  })).max(20).optional(),
  lastModified: timestampSchema,
});

// ============================================================================
// Drum Machine
// ============================================================================
const savedBeatSchema = z.object({
  id: boundedString,
  name: boundedString,
  kitId: boundedString,
  bpm: z.number().min(40).max(300),
  // MAX_PATTERN_STEPS of the drum machine (apps/drum-machine/lib/constants.ts).
  pattern: boundedRecord(z.array(z.boolean()).max(MAX_PATTERN_STEPS)),
  // The beat's length in steps (store saveBeat). Without it here, the server
  // dropped it from every save.
  patternLength: z.number().int().min(1).max(MAX_PATTERN_STEPS).optional(),
  createdAt: boundedString,
});

const drumMachineSchema = z.object({
  savedBeats: z.array(savedBeatSchema).max(100),
  favoriteKitId: boundedString,
  settings: z.object({
    defaultBpm: z.number().min(40).max(300),
    defaultKitId: boundedString,
    soundEnabled: z.boolean(),
    volume: z.number().min(0).max(1),
  }),
  stats: z.object({
    beatsCreated: z.number().min(0).max(MAX_COUNT),
    totalPlayTime: z.number().min(0).max(MAX_CURRENCY),
    padsHit: z.number().min(0).max(MAX_CURRENCY),
  }),
  lastModified: timestampSchema,
});

// ============================================================================
// Virtual Pet
// ============================================================================
const virtualPetSchema = z.object({
  pet: z.object({
    name: boundedString,
    speciesId: boundedString,
    hunger: z.number().min(0).max(100),
    happiness: z.number().min(0).max(100),
    energy: z.number().min(0).max(100),
    cleanliness: z.number().min(0).max(100),
    sleeping: z.boolean(),
    bornAt: boundedString,
    lastChecked: boundedString,
  }),
  coins: z.number().min(0).max(MAX_CURRENCY),
  inventory: z.array(z.object({
    itemId: boundedString,
    quantity: z.number().min(0).max(MAX_COUNT),
  })).max(500),
  unlockedSpecies: z.array(boundedString).max(100),
  equippedCosmetics: z.array(boundedString).max(100),
  stats: z.object({
    daysCaredFor: z.number().min(0).max(MAX_COUNT),
    totalFeedings: z.number().min(0).max(MAX_COUNT),
    totalPlaySessions: z.number().min(0).max(MAX_COUNT),
    longestStreak: z.number().min(0).max(MAX_COUNT),
    currentStreak: z.number().min(0).max(MAX_COUNT),
    lastPlayDate: boundedString,
  }),
  settings: z.object({
    soundEnabled: z.boolean(),
    petName: boundedString,
  }),
  lastModified: timestampSchema,
});

// ============================================================================
// Arkanoid
// ============================================================================
const arkanoidSchema = z.object({
  highScore: z.number().min(0).max(MAX_CURRENCY),
  totalGamesPlayed: z.number().min(0).max(MAX_COUNT),
  totalBallsSpawned: z.number().min(0).max(MAX_COUNT),
  highestMultiplier: z.number().min(0).max(100),
  lastModified: timestampSchema,
}).strict();

// ============================================================================
// Achievements (Trophy Case — platform-level, not a game)
// ============================================================================
// The full derivable catalog is ~220 ids (6 per app x 34 apps + globals), so
// the generic MAX_RECORD_KEYS (100) is too small; 500 leaves generous room
// for new games while still bounding a hostile payload.
const MAX_ACHIEVEMENT_KEYS = 500;
const achievementsSchema = z.object({
  unlocked: z.record(boundedString.min(1), z.number().min(0).refine(
    (val) => val <= Date.now() + 86400000,
    { message: "Timestamp cannot be more than 1 day in the future" }
  )).refine(
    (obj) => Object.keys(obj).length <= MAX_ACHIEVEMENT_KEYS,
    { message: `Too many entries (max ${MAX_ACHIEVEMENT_KEYS})` }
  ),
  lastModified: timestampSchema,
}).strict();

// ============================================================================
// Four-Wheeler Adventure 3D
// ============================================================================
// bestRaceTimeMs is a lap time in milliseconds. MAX_COUNT * 1000 is one
// million seconds (about 11 days), which no real lap can reach and still
// bounds a hostile payload.
const fourWheeler3dSchema = z.object({
  adventure: adventureSaveSchema.optional(),
  money: z.number().min(0).max(MAX_CURRENCY),
  totalEarned: z.number().min(0).max(MAX_CURRENCY),
  ownedVehicles: z.array(boundedString).max(100),
  currentVehicle: boundedString,
  paint: boundedString,
  trophies: z.number().min(0).max(MAX_COUNT),
  fishCaught: boundedRecord(z.number().min(0).max(MAX_COUNT)),
  biggestFish: boundedString,
  bestRaceTimeMs: z.number().min(0).max(MAX_COUNT * 1000),
  racesWon: z.number().min(0).max(MAX_COUNT),
  airPoints: z.number().min(0).max(MAX_COUNT),
  land: boundedRecord(
    z.object({
      size: z.number().int().min(0).max(4),
      slots: z.array(boundedString).max(2),
    }).strict()
  ),
  hunger: z.number().min(0).max(100),
  day: z.number().min(1).max(MAX_COUNT),
  timeOfDay: z.number().min(0).max(24),
  weather: boundedString,
  settings: z.object({
    soundEnabled: z.boolean(),
    tiltEnabled: z.boolean(),
    helmetCam: z.boolean(),
  }).strict(),
  unlimitedMoney: z.boolean().optional(),
  // Kept for the save's shape: it marked a welcome-back top-up that Hank turned off (games/four-wheeler-3d/lib/store.ts).
  starterTopUp: z.boolean().optional(),
  lastModified: timestampSchema,
}).strict();

// ============================================================================
// Schema Registry
// ============================================================================

// `satisfies` keeps the type of each schema, so a type test can compare it
// with the store that syncs it (__tests__/progress-schema-types.test.ts).
const SCHEMAS_BY_APP = {
  "2048": game2048Schema,
  snake: snakeSchema,
  "flappy-bird": flappyBirdSchema,
  "cookie-clicker": cookieClickerSchema,
  "memory-match": memoryMatchSchema,
  checkers: checkersSchema,
  chess: chessSchema,
  quoridor: quoridorSchema,
  "oregon-trail": oregonTrailSchema,
  "monster-truck": monsterTruckSchema,
  "four-wheeler-3d": fourWheeler3dSchema,
  "hill-climb": hillClimbSchema,
  "endless-runner": endlessRunnerSchema,
  platformer: platformerSchema,
  "retro-arcade": retroArcadeSchema,
  weather: weatherSchema,
  "joke-generator": jokeGeneratorSchema,
  "toy-finder": toyFinderSchema,
  "space-invaders": spaceInvadersSchema,
  breakout: breakoutSchema,
  hextris: hextrisSchema,
  asteroids: asteroidsSchema,
  bomberman: bombermanSchema,
  "dino-runner": dinoRunnerSchema,
  "blitz-bomber": blitzBomberSchema,
  "drawing-app": drawingAppSchema,
  "drum-machine": drumMachineSchema,
  "virtual-pet": virtualPetSchema,
  trivia: triviaSchema,
  wordle: wordleSchema,
  "math-attack": mathAttackSchema,
  arkanoid: arkanoidSchema,
  achievements: achievementsSchema,
} satisfies Partial<Record<ValidAppId, z.ZodType>>;

/** The schema of each app, with its own type (for type tests). */
export type ProgressSchemasByApp = typeof SCHEMAS_BY_APP;

export const PROGRESS_SCHEMAS: Partial<Record<ValidAppId, z.ZodSchema>> =
  SCHEMAS_BY_APP;

/**
 * Validate progress data for a specific app.
 *
 * Returns validated data or throws ZodError.
 */
export function validateProgress(
  appId: ValidAppId,
  data: unknown
): { success: true; data: unknown } | { success: false; error: string } {
  const schema = PROGRESS_SCHEMAS[appId];

  // If no schema defined, reject unknown apps
  if (!schema) {
    return { success: false, error: `No validation schema for app: ${appId}` };
  }

  const result = schema.safeParse(data);

  if (!result.success) {
    const errors = result.error.issues
      .map((e) => `${e.path.join(".")}: ${e.code === "unrecognized_keys" ? "Unrecognized field" : e.message}`)
      .join(", ");
    return { success: false, error: `Invalid progress data: ${errors}` };
  }

  return { success: true, data: result.data };
}
