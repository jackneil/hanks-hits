/**
 * Help book pages for the Army Base (lib/helpTopics.ts lists them in "fun").
 * Kid words, the on-screen button first and the key second.
 */
import type { HelpTopic } from "./helpTopics";

export const ARMY_HELP_TOPICS: HelpTopic[] = [
  {
    id: "army-base",
    section: "fun",
    emoji: "🪖",
    title: "The Army Base",
    keywords: ["army", "army base", "base", "military", "soldier", "army house", "army garage", "army sportsmanship", "camo", "buy army base", "buy the army", "gate", "army gate", "gate won't open", "gate will not open", "open the gate", "50,000", "50000", "whole army", "garage rooms", "guards"],
    steps: [
      "Open the Map and tap Army Base to get there. It is way out east, past the lake.",
      "The gate stays shut until you buy the base. Drive up to it and tap Pay $50,000 for the whole entire army.",
      "Then you own one of everything: it waits in the rooms of the Army Garage, and every ride parked on the base is yours. Walk up to any of them and hop in.",
      "The Army House is right inside the gate. Walk in and sleep there.",
      "Army Sportsmanship sells tanks, jets, turrets and a camo copy of every ride in the game.",
      "What you buy waits in the Army Garage. Walk to the kiosk under the camo net, search, and tap Call it out.",
      "The shooting range is at the far end. Blow up the target houses! They come back after a minute.",
    ],
    picture: { scene: "🪖", buttons: ["🗺️ Map", "Army Base", "E"] },
  },
  {
    id: "army-tanks",
    section: "fun",
    emoji: "🪖",
    title: "Driving a tank and firing",
    keywords: ["tank", "tanks", "fire", "shoot", "turret", "cannon", "gun", "missile", "jet guns", "how do i shoot", "aim", "how do i aim", "scope", "aim the tank", "crosshair", "tank won't shoot", "space", "fire button"],
    steps: [
      "Call a tank out of the Army Garage. You hop right in.",
      "Gas and steering work like any ride. A tank can spin in place!",
      "Drag the screen (or the mouse) to look around. The turret follows where you look.",
      "To aim like the rifle, tap 🎯 Aim or press G. Move the mouse (or drag) to put the + on your target. The shell lands on the yellow ring.",
      "Tap the big red FIRE button, click, or press Space. The bar on FIRE shows when it is loaded again.",
      "Shells leave a burn mark on buildings. Only the target houses blow up.",
      "Army helicopters and jets: Climb, Level and Descend buttons, or Q and Z.",
    ],
    picture: { scene: "🪖", buttons: ["FIRE", "🎯 Aim", "⬆ Climb"] },
  },
  {
    id: "army-war",
    section: "fun",
    emoji: "⚔️",
    title: "World War III",
    keywords: ["war", "world war", "world war 3", "world war iii", "robot", "robots", "robot army", "start war", "start the war", "how do i start the war", "squad", "roster", "knocked out", "win the war", "losing", "blue dots", "where are the robots", "briefing hut"],
    steps: [
      "Walk into the Briefing Hut in the middle of the base and tap Talk to your soldiers.",
      "Tap Start World War III. The Robot Army attacks from across the valley with 100 robots.",
      "You lead 49 soldiers. You glow blue and can take 3 hits. Red, green, orange and yellow take 2.",
      "A knocked out soldier gets back up at the base. Robots never come back.",
      "Destroy all 100 robots to win $100,000,000! If all 50 of your team get knocked out once, the robots win.",
      "Tap Roster to see every soldier's name.",
      "The robots come from the north. Losing? Hop in a tank or a helicopter, they're much stronger.",
    ],
    picture: { scene: "⚔️", buttons: ["📻 Talk to your soldiers", "⚔️ Start World War III", "📋 Roster"] },
  },
  {
    id: "army-end-war",
    section: "fun",
    emoji: "🏳️",
    title: "End War",
    keywords: ["end war", "stop war", "stop the war", "quit war", "make it stop", "end the war"],
    steps: [
      "Tap End War at the top of the screen any time, or in the Briefing Hut.",
      "Every robot goes away, all the war burn marks are cleaned up, and your hits are full again.",
    ],
    picture: { scene: "🏳️", buttons: ["🏳️ End War"] },
  },
];
