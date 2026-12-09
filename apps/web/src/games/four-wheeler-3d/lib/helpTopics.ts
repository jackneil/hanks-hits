/**
 * The Help book: everything a kid can do in the county, and a small, forgiving
 * question matcher so they can just type "how do i get money" and get the
 * right page. All local. No network, no AI service, no accounts.
 *
 * Every answer names the on-screen button first and the keyboard key second,
 * because Hank plays on an iPad. Never put the secret cash codes in here.
 *
 * Each topic id is also its picture file name:
 * public/games/four-wheeler-3d/help/<id>.jpg (a game screenshot). When that
 * file is missing, the Help window draws the `picture` buttons instead.
 */

import { ARMY_HELP_TOPICS } from "./armyHelp";

export type HelpSection =
  | "start"
  | "driving"
  | "flying"
  | "money"
  | "rides"
  | "water"
  | "hunting"
  | "farming"
  | "life"
  | "fun";

export type HelpTopic = {
  id: string;
  section: HelpSection;
  emoji: string;
  title: string;
  /** Words and phrases a kid might type. Phrases count more than words. */
  keywords: string[];
  steps: string[];
  /** The fallback drawing: a scene emoji and the buttons to tap, in order. */
  picture: { scene: string; buttons: string[] };
};

export const HELP_SECTIONS: { id: HelpSection; title: string }[] = [
  { id: "start", title: "🌟 Getting started" },
  { id: "driving", title: "🚙 Driving" },
  { id: "flying", title: "✈️ Flying" },
  { id: "money", title: "💰 Cash and stores" },
  { id: "rides", title: "🔧 Your rides" },
  { id: "water", title: "🎣 Boats and fishing" },
  { id: "hunting", title: "🦌 Hunting" },
  { id: "farming", title: "🚜 Farming" },
  { id: "life", title: "🏠 Home, dog and animals" },
  { id: "fun", title: "🏁 Races, train and space" },
];

export const HELP_TOPICS: HelpTopic[] = [
  // ---- Getting started ----
  {
    id: "buttons",
    section: "start",
    emoji: "👆",
    title: "Using buttons",
    keywords: [
      "button",
      "buttons",
      "what do the buttons do",
      "use something",
      "press e",
      "interact",
      "how do i play",
      "how to play",
      "controls",
      "start",
      "new",
      "help",
    ],
    steps: [
      "Walk or drive up to something. A big button pops up at the bottom that says what it does.",
      "Tap that button to use it (or press E).",
      "The buttons at the top are your tools: Phone, Map, Gear, Ride, Activities, ❓ Help, ⚙ Settings, 🔄 Flip and ⏸ Pause.",
      "Tap the ✕ in a window's corner to close it.",
    ],
    picture: { scene: "👆", buttons: ["E  Use it", "❓ Help", "✕"] },
  },
  {
    id: "get-in-out",
    section: "start",
    emoji: "🚪",
    title: "Get in and out of a ride",
    keywords: [
      "get in",
      "get on",
      "get out",
      "get off",
      "hop on",
      "hop off",
      "board",
      "exit",
      "leave",
      "climb in",
      "out of the truck",
      "stop driving",
      "walk",
    ],
    steps: [
      "Walk up to a ride. Tap 🚗 Get in at the bottom (or press E) to hop on.",
      "Tap Hop off to climb out (or press E). Slow down first!",
      "In a plane, jet or helicopter: land and stop, then tap Hop off. High in the sky, Hop off (or Parachute) opens your parachute and the aircraft lands itself.",
    ],
    picture: { scene: "🚙", buttons: ["E  Ride atv", "Hop off"] },
  },
  {
    id: "map",
    section: "start",
    emoji: "🗺️",
    title: "Find places with the map",
    keywords: [
      "map",
      "where is",
      "where do i go",
      "find",
      "lost",
      "gps",
      "route",
      "directions",
      "how do i get to",
      "go to",
    ],
    steps: [
      "Tap Map at the top (or press M).",
      "Tap a place. A gold route shows the way on your little map.",
      "Follow the gold line. It tells you how far is left.",
    ],
    picture: { scene: "🗺️", buttons: ["⌖ Map", "Tap a place", "Follow gold"] },
  },
  {
    id: "phone",
    section: "start",
    emoji: "📱",
    title: "Your phone",
    keywords: ["phone", "apps", "amazon", "youtube", "music", "weather", "games app", "call"],
    steps: [
      "Tap Phone at the top (or press P).",
      "Amazon orders stuff from anywhere. A plane drops it off!",
      "Your helper app fetches a ride or fills your feeders.",
      "There are fun apps too: games, music, TV, weather and photos.",
    ],
    picture: { scene: "📱", buttons: ["▯ Phone", "📦 Amazon", "Your helper"] },
  },
  {
    id: "pause",
    section: "start",
    emoji: "⏸",
    title: "Pause the game",
    keywords: ["pause", "stop the game", "break", "freeze", "menu"],
    steps: [
      "Tap ⏸ at the top to pause.",
      "On a keyboard, Escape closes a window or pauses.",
      "Your game saves all by itself.",
    ],
    picture: { scene: "⏸", buttons: ["⏸ Pause"] },
  },
  {
    id: "settings",
    section: "start",
    emoji: "⚙️",
    title: "Settings, sound and camera",
    keywords: [
      "settings",
      "sound",
      "volume",
      "mute",
      "quiet",
      "camera",
      "view",
      "first person",
      "rider camera",
      "save",
    ],
    steps: [
      "Tap ⚙ at the top for Settings.",
      "Turn the sound on or off, or try the Rider camera to see through your eyes.",
      "Tap Camera view at the top (or press C) to switch how you see your ride.",
      "Your game saves on its own.",
    ],
    picture: { scene: "⚙️", buttons: ["⚙ Settings", "Camera view"] },
  },

  // ---- Driving ----
  {
    id: "drive",
    section: "driving",
    emoji: "🚙",
    title: "Drive and steer",
    keywords: [
      "drive",
      "driving",
      "move",
      "gas",
      "brake",
      "steer",
      "turn",
      "tilt",
      "faster",
      "wont move",
      "cant move",
    ],
    steps: [
      "Hold 🦶 GAS to go and 🛑 BRAKE to stop.",
      "Tap ← and → to steer, or tap TILT and tip your screen.",
      "On a keyboard: W or ↑ to go, S or ↓ to brake, A and D to steer.",
      "The red BRAKE lever on the right is the hand brake.",
    ],
    picture: { scene: "🚙", buttons: ["←", "→", "🛑 BRAKE", "🦶 GAS"] },
  },
  {
    id: "gears",
    section: "driving",
    emoji: "⚙️",
    title: "Gears",
    keywords: ["gear", "gears", "reverse", "back up", "backwards", "high", "low", "neutral", "shifter"],
    steps: [
      "The gear stick on the left has HIGH, LOW, DRIVE, NEUTRAL and REVERSE.",
      "HIGH is fastest. LOW is strongest for hills and mud. DRIVE is normal.",
      "Tap REVERSE to back up, then hold GAS.",
    ],
    picture: { scene: "⚙️", buttons: ["HIGH", "LOW", "DRIVE", "NEUTRAL", "REVERSE"] },
  },
  {
    id: "flip",
    section: "driving",
    emoji: "🔄",
    title: "Flipped over or stuck",
    keywords: [
      "flip",
      "flipped",
      "upside down",
      "stuck",
      "tipped",
      "rolled over",
      "on my side",
      "reset",
      "cant get out",
      "wont move",
      "trapped",
    ],
    steps: [
      "Tap 🔄 at the top to flip your ride back onto its wheels (or press R).",
      "Stuck in mud? Tap LOW gear and hold GAS.",
      "Stuck deep in the mud? Use a winch (look up Winch in Help).",
    ],
    picture: { scene: "🙃", buttons: ["🔄 Flip", "LOW", "🦶 GAS"] },
  },
  {
    id: "winch",
    section: "driving",
    emoji: "🪝",
    title: "Winch",
    keywords: [
      "winch",
      "hook",
      "too heavy",
      "cant lift",
      "can't lift",
      "lift a car",
      "lift the truck",
      "cable",
      "pull out",
      "pull me out",
      "tow",
      "stuck in the mud",
      "stuck in mud",
      "attach",
    ],
    steps: [
      "Every ride has a winch on the front bumper.",
      "Hop off, walk to the FRONT of a ride and face it. Tap W Open Winch (or give the W key a quick tap).",
      "Now the hook is in your hand. Walk it to a stuck ride, a tree, a log or a rock (the cable is 30 m long).",
      "Tap 🪝 Attach (or press K).",
      "Get in either ride and hold 🪢 Winch in (or hold K). Watch the pull meter fill up!",
      "A stuck ride pops out of the mud. Hooked to a tree or a rock, it pulls YOUR ride out to it!",
      "Tap Unhook (or press U) to put the cable away.",
    ],
    picture: { scene: "🪝", buttons: ["W Open Winch", "🪝 Attach", "🪢 Winch in"] },
  },
  {
    id: "nos",
    section: "driving",
    emoji: "🔥",
    title: "NOS boost",
    keywords: ["nos", "boost", "turbo", "nitro", "super fast", "speed"],
    steps: [
      "Tap NOS at the bottom while you ride (or press N).",
      "You zoom twice as fast for a little while!",
    ],
    picture: { scene: "🔥", buttons: ["NOS"] },
  },
  {
    id: "horn",
    section: "driving",
    emoji: "📣",
    title: "Honk and jump",
    keywords: ["horn", "honk", "beep", "jump", "hop"],
    steps: [
      "Tap 📣 to honk the horn (or press H).",
      "Tap 🤸 to jump (or press Space).",
    ],
    picture: { scene: "📣", buttons: ["📣", "🤸"] },
  },

  // ---- Flying ----
  {
    id: "fly",
    section: "flying",
    emoji: "🛫",
    title: "Fly a plane",
    keywords: [
      "fly",
      "flying",
      "how do you fly",
      "take off",
      "takeoff",
      "plane",
      "airplane",
      "plane wont go up",
      "wont take off",
      "runway",
      "airport",
      "pilot",
    ],
    steps: [
      "Walk up to your plane at the runway and tap 🚗 Get in (or press E).",
      "Hold 🦶 GAS and zoom straight down the runway. When you're fast, the plane lifts off!",
      "Tap Climb to go up, Level to fly flat, Descend to come down (or Q and Z).",
      "Steer with ← and → or TILT.",
    ],
    picture: { scene: "🛫", buttons: ["🦶 GAS", "Climb", "Level", "Descend"] },
  },
  {
    id: "aircraft-package",
    section: "flying",
    emoji: "✈️",
    title: "Get every plane (Aircraft Package)",
    keywords: [
      "aircraft package",
      "package",
      "buy a plane",
      "buy plane",
      "get a plane",
      "unlock plane",
      "unlock",
      "locked",
      "plane locked",
      "plane doesnt work",
      "cant fly",
      "helicopter locked",
      "jet",
      "all planes",
      "every plane",
      "all the planes",
      "every aircraft",
      "every helicopter",
    ],
    steps: [
      "Go to the Anything Store and tap the Aircraft Package. It costs $1,000,000.",
      "You get every plane, jet and helicopter: Plane, Biplane, Jet, Helicopter and Chopper.",
      "Planes wait at the airport runway. Helicopters wait at the helipad.",
      "You can also order it on your phone with Amazon.",
    ],
    picture: { scene: "✈️", buttons: ["Anything Store", "Aircraft Package", "Buy"] },
  },
  {
    id: "climb",
    section: "flying",
    emoji: "⬆️",
    title: "Climb, level and descend",
    keywords: [
      "climb",
      "go up",
      "higher",
      "go down",
      "lower",
      "descend",
      "level",
      "fly flat",
      "stop going up",
      "too high",
      "land",
      "landing",
    ],
    steps: [
      "Tap Climb to go up. Tap Level to stop climbing and fly flat.",
      "Tap Descend to come down. Let go of GAS and tap BRAKE on the ground to land.",
      "On a keyboard, hold Q to climb and Z to come down. Let go to fly flat.",
    ],
    picture: { scene: "☁️", buttons: ["Climb", "Level", "Descend"] },
  },
  {
    id: "helicopter",
    section: "flying",
    emoji: "🚁",
    title: "Fly a helicopter",
    keywords: ["helicopter", "heli", "chopper", "helipad", "hover"],
    steps: [
      "Your helicopters wait at the helipad by the Flying Stuff store.",
      "Hop in, then tap Climb. Helicopters go straight up, no runway needed!",
      "Hold GAS to fly forward and steer with the arrows.",
    ],
    picture: { scene: "🚁", buttons: ["Climb", "🦶 GAS", "Level"] },
  },
  {
    id: "parachute",
    section: "flying",
    emoji: "🪂",
    title: "Parachute",
    keywords: ["parachute", "jump out", "skydive", "bail out", "eject"],
    steps: [
      "Fly up high first.",
      "Tap Parachute (or press F) and float down!",
      "Your quad has a parachute too, in the Ride menu.",
    ],
    picture: { scene: "🪂", buttons: ["Parachute"] },
  },

  // ---- Money and stores ----
  {
    id: "money",
    section: "money",
    emoji: "💰",
    title: "Make money",
    keywords: [
      "money",
      "make money",
      "get money",
      "how do i get money",
      "cash",
      "make cash",
      "earn",
      "rich",
      "dollars",
      "coins",
      "broke",
      "not enough money",
      "need more money",
      "cant afford",
      "pay",
      "job",
      "work",
    ],
    steps: [
      "🎣 Catch fish from a boat, then tap 💵 Sell at the top.",
      "🏁 Win a race at the County Raceway for $10,000.",
      "🌾 Grow crops and sell the grain at the grain elevator.",
      "🪵 Cut trees with a chainsaw and sell logs ($100 each). 🦌 Sell hunting tags. 🥛 Sell milk. Bring it all to the Sell Box.",
    ],
    picture: { scene: "💰", buttons: ["🎣 Fish", "🏁 Race", "🌾 Farm", "Sell Box"] },
  },
  {
    id: "buy",
    section: "money",
    emoji: "🛒",
    title: "Buy things at stores",
    keywords: ["buy", "store", "shop", "purchase", "dealership", "how do i buy", "shopping", "get a truck", "new car"],
    steps: [
      "Drive to a store. Use the Map to find one.",
      "Tap the store's button, then tap Buy on what you want.",
      "Inside a store, walk up to something and tap Look at to see it.",
      "Rides park right out front.",
    ],
    picture: { scene: "🛒", buttons: ["E  Store", "Buy", "Yes, buy it!"] },
  },
  {
    id: "buckys",
    section: "money",
    emoji: "\u26FD",
    title: "Bucky's: gas, charging and snacks",
    keywords: ["buckys", "bucky's", "bucky", "hunty's", "huntys", "hunty", "mini", "gas", "get gas", "where do i get gas", "need gas", "gas station", "fuel", "fill up", "refuel", "empty", "out of gas", "charge", "charger", "electric", "battery", "ev", "tesla", "diesel", "jerky", "beaver", "fuel button", "how do i fuel", "wont fuel", "won't fuel", "wrong pump", "where do i charge"],
    steps: [
      "You can only get gas or a charge at a Bucky's (the big one on the road northwest of town, or a little Bucky's (Mini) on the long roads out to Mudfest, the Mountain and the Army Base), at Hunty's inside the army base, or at Muddy's at Mudfest. Find them on the Map.",
      "\u26FD Gas rides: park by a pump under the big canopy, hop out, and tap Fuel. A fill-up is $200.",
      "\u26A1 Electric rides like the Tesla: park in a green charging spot on the other side, hop out, and tap Charge. A charge is $300, and batteries last longer than gas.",
      "Watch the gauge at the top of the screen. Going fast uses more! At 10% tap Go to Bucky's. Empty? You can still drive slowly.",
      "\u2708\uFE0F Planes, helicopters and army rides have gas too. Land at the airport or the army base (the army boat: the Marina), hop out, and tap \u26FD Fuel ($200). Out of gas in the sky? It glides down and lands by itself.",
      "Walk inside to shop for brisket, jerky, Bucky Nuggets, fudge, slushies and more. Tap 🛍️ Snacks to eat them anywhere, even while you drive. You can order Bucky's goods on the phone too (but not gas!).",
    ],
    picture: { scene: "\u26FD", buttons: ["Go to Bucky's", "Hop out", "Fuel", "Charge"] },
  },
  {
    id: "muddys",
    section: "money",
    emoji: "\u{1F7EB}",
    title: "Muddy's: gas at Mudfest",
    keywords: ["muddys", "muddy's", "muddy", "mud monster", "mudfest gas", "gas at mudfest", "mud station", "mud plush", "dirt cup"],
    steps: [
      "Muddy's is the mud-monster gas station right by the Mudfest gate. Look for Muddy, the big brown mud monster with googly eyes!",
      "\u26FD It works just like Bucky's: park at a pump, hop out, and tap Fuel ($200). Electric rides charge in the green spots ($300).",
      "Go to Bucky's on the fuel gauge takes you to whichever station is closest: Bucky's, a Bucky's (Mini), Hunty's or Muddy's.",
      "Walk inside for snacks, a Muddy plush, mud boots, mud pie and dirt cups with gummy worms.",
    ],
    picture: { scene: "\u{1F7EB}", buttons: ["Go to Bucky's", "Hop out", "Fuel"] },
  },
  {
    id: "mud-shop",
    section: "rides",
    emoji: "\u{1F6DE}",
    title: "Mudfest Mud Shop: build a mud machine",
    keywords: ["mud shop", "mudfest mud shop", "big tires", "bigger tires", "lift", "lift kit", "snorkel", "monster truck tires", "66", "44s", "lockers", "portal axles", "skid plate", "mud flaps", "customize for mud", "make it a monster truck"],
    steps: [
      "Drive to the Mudfest Mud Shop next to Muddy's (it is on the Map) and press E at the door.",
      "Pick a ride, then buy parts. Every part is $1,000, and you see your ride change in the 3D picture right away.",
      "Big Tires go from 33 inches all the way up to 66-inch monster truck tires. Lifts go from 2 to 12 inches, or Monster Long-Travel shocks.",
      "Add lockers, portal axles, low gears, a snorkel, a winch, skid plates and mud flaps. Each one raises your Mud Rating.",
      "Big tires and lifts help a lot in mud but make you a little slower on the road. With the biggest tires and monster shocks, your truck is almost a monster truck!",
    ],
    picture: { scene: "\u{1F6DE}", buttons: ["E  Mud Shop", "Pick a ride", "Buy"] },
  },
  {
    id: "mud-trucks",
    section: "money",
    emoji: "\u{1F6FB}",
    title: "Mudfest Mud Trucks: the best mud rides",
    keywords: ["mud trucks", "mud dealer", "mud dealership", "mudfest mud trucks", "buy monster truck", "mud bogger", "swamp buggy", "mega mud truck", "best mud truck", "climb the hill"],
    steps: [
      "Mudfest Mud Trucks is the dirt lot next to the Mud Shop, with every mud ride parked out front.",
      "Walk up to the sales office and press E to see the rides and prices.",
      "The Monster Truck is the best mudder of all. It is the only ride that can drive right up the Mudfest hill without the winch!",
      "The other rides come already built with big tires, lifts and snorkels, ready for the bog.",
    ],
    picture: { scene: "\u{1F6FB}", buttons: ["E  Mud Trucks", "Buy"] },
  },
  {
    id: "swamp",
    section: "driving",
    emoji: "\u{1F438}",
    title: "The Mudfest Swamp",
    keywords: ["swamp", "mudfest swamp", "swamp water", "stuck in the swamp", "too deep", "lily pads", "cypress", "glug", "snorkel swamp", "drive through the swamp"],
    steps: [
      "The Mudfest Swamp is the big dark pond in the middle of Mudfest (it is on the Map).",
      "Only monster trucks and rides on giant mud tires (paddle tires, or 54 or 66 inch tires from the Mud Shop) can drive all the way through.",
      "Anything else sinks to its axles and gets stuck. Hop off, take the winch hook to a cypress tree and winch out!",
      "Out in the deep middle, a ride without a snorkel gulps swamp water and stalls. Monster trucks are tall enough to skip the snorkel.",
    ],
    picture: { scene: "\u{1F438}", buttons: ["W  Open Winch", "Attach"] },
  },
  {
    id: "gator",
    section: "driving",
    emoji: "\u{1F40A}",
    title: "The Swamp Gator",
    keywords: ["alligator", "gator", "snap", "crocodile", "gator snap", "swamp gator"],
    steps: [
      "One big alligator lives in the Mudfest Swamp. Look for two yellow eyes and a bumpy back poking out of the water.",
      "Get closer than about 6 steps and it turns, lunges and goes SNAP! It gives you a little push back, that's all. It never hurts you.",
      "After a snap it swims away for a few seconds. Monster trucks make it dive out of the way.",
      "It's a wild swamp friend, not a hunting animal, so you can't hunt it.",
    ],
    picture: { scene: "\u{1F40A}", buttons: [] },
  },
  {
    id: "super-winch",
    section: "money",
    emoji: "\u{1F4AA}",
    title: "Super Winch",
    keywords: ["super winch", "pull a tree", "pull a tree down", "winch upgrade", "heavy duty winch", "stronger winch", "strong winch", "upgrade winch"],
    steps: [
      "Drive your ride into the Custom Garage (or the Mud Shop at Mudfest) and look on the Gear shelf.",
      "Heavy-Duty Winch ($5,000): twice the pull and a longer cable, for deeper mud.",
      "\u{1F4AA} SUPER WINCH ($25,000): pulls you out of anything, flips your ride back over, drags any car out of the mud, and pulls trees and rocks right down!",
      "Hook a tree, get in and hold Winch in: CRACK, down it goes. Some things are too important to pull down, like buildings and the swamp's big trees.",
      "Each ride has its own winch, so upgrade the one you drive the most.",
    ],
    picture: { scene: "\u{1F4AA}", buttons: ["W  Open Winch", "Attach", "Winch in"] },
  },
  {
    id: "rv-town",
    section: "money",
    emoji: "\u{1F690}",
    title: "RV Town: buy or rent an RV",
    keywords: ["rv", "rvs", "rv town", "rent rv", "rent an rv", "rent", "rental", "motorhome", "camper", "camper van", "fifth wheel", "toy hauler", "pop-up camper", "teardrop", "tent", "tents", "campsite", "extend rental"],
    steps: [
      "RV Town is next to the Mudfest campground (it is on the Map). Walk up to the sales office and press E.",
      "Tap Buy to keep it forever, or tap Rent, pick how many days, and rent it for a lot less.",
      "Your RV or tent waits for you in a numbered campsite. Hop in and drive it anywhere!",
      "Campers and tent trailers need a truck to tow them. Tents stay pitched at your campsite.",
      "A rental goes back to RV Town on the morning it is due (poof!). Want it longer? Tap Extend at RV Town.",
      "Rentals can't be sold, because they belong to RV Town.",
    ],
    picture: { scene: "\u{1F690}", buttons: ["E  RV Town", "Rent"] },
  },
  {
    id: "brands",
    section: "rides",
    emoji: "\u{1F697}",
    title: "What brand is my ride?",
    keywords: ["brand", "brands", "make", "model", "what car", "logo", "badge", "ford", "tesla", "lamborghini", "john deere", "peterbilt", "polaris", "can-am", "chevy", "dodge", "ram", "case ih", "claas", "ktm"],
    steps: [
      "\u{1F697} Cars: Ford F-250 Super Duty, Tesla Roadster (electric!), Lamborghini Huracan, Dodge Challenger SRT Hellcat, Chevrolet Camaro ZL1 Race Car.",
      "\u{1F69A} Big trucks: Peterbilt 389, Pierce Enforcer Fire Truck, Ram 2500 Monster Truck, Winnebago Minnie Winnie camper.",
      "\u{1F3CD} Off-road: Polaris Sportsman 570 quad, Can-Am Maverick X3, KTM 500 EXC-F dirt bike.",
      "\u{1F69C} Farm: John Deere 5075E and 6R 185, Case IH Steiger 620, John Deere S790 and Claas Lexion 8900 combines.",
      "\u{1F6B2} Bikes: Trek, Mongoose, Electra, Specialized and the electric Sur-Ron. Look for the badge on the front and back of every ride!",
    ],
    picture: { scene: "\u{1F697}", buttons: ["Ford", "Tesla", "John Deere"] },
  },
  {
    id: "tesla-roadster",
    section: "rides",
    emoji: "\u{1F680}",
    title: "Tesla Roadster: how fast, and can it fly?",
    keywords: ["tesla", "roadster", "tesla roadster", "how fast", "fast", "speed", "top speed", "fly", "flying", "can it fly", "flying car", "thruster", "thrusters", "spacex", "rocket", "0 to 60", "zero to sixty", "range", "hover", "jump", "barrel roll", "flip", "fans", "suction", "stunt", "stunt ramp", "upside down", "loop", "speed strip", "drag strip", "drag race", "250", "250 mph", "half circle", "tesla buttons"],
    steps: [
      "\u{1F3AC} Tesla showed the real Roadster on October 15, 2026, near Waco, Texas. It drove up an upside-down ramp with suction fans, blasted into the air on SpaceX thrusters, did a barrel roll, jumped over other Teslas and landed softly in a white cloud!",
      "\u{1F3C1} With the thrusters it goes 0 to 60 mph in under 1 second (about 1.9 seconds without them). Tesla says over 230 mph; in your game it tops out at 250 mph.",
      "\u{1F680} Thrusters (or press O): a rocket launch. \u{1F998} Jump: a thruster hop about 9 m high, right over a row of cars. \u{1F300} Barrel roll: tap it while you're in the air.",
      "\u{1F32C}\uFE0F Fans: suction fans stick you to the ground, so you can climb the steepest hills (even the Mudfest hill) and drive upside down. They use lots of battery.",
      "\u2708\uFE0F Fly: the thrusters lift you up. Climb, Level and Descend like a plane. \u{1F6EC} Land: down softly onto your wheels in a white cloud. \u{1F50B} Flying eats your battery fast (about 3 minutes from full), and every jump uses a big chunk!",
      "\u{1F6A9} Try the Tesla Stunt Ramp on the GPS: Fans ON, floor it up the big half circle, and the thrusters land you past the parked Teslas.",
      "\u{1F3CE}\uFE0F Want to see 250 mph? The Tesla Speed Strip starts at Hank's Stunt Park (it's on the GPS): wait for the GREEN light, floor it, and watch the quarter-mile markers fly by. After the 1 mile board the gravel catch zone slows you down!",
      "In your game, it can really fly!",
    ],
    picture: { scene: "\u{1F680}", buttons: ["Thrusters", "Jump", "Fans", "Fly", "Land"] },
  },
  {
    id: "stunt-park",
    section: "fun",
    emoji: "\u{1F938}",
    title: "Hank's Stunt Park: where can I do stunts?",
    keywords: ["stunt park", "stunts", "stunt", "where can i do stunts", "tricks", "flip", "backflip", "front flip", "spin", "360", "air", "big air", "mega ramp", "bus", "buses", "jump the buses", "loop", "loop the loop", "loop-the-loop", "half pipe", "halfpipe", "half-pipe", "bowl", "skate", "dirt bike track", "motocross", "dirt track", "lap", "lap time", "whoops", "berm", "monster truck zone", "crush", "crush cars", "junk cars", "long launch", "launch", "boost", "boost pad", "wall ride", "spine", "long jump", "challenges", "stunt challenges", "stars", "kicker", "ramps"],
    steps: [
      "\u{1F938} Hank's Stunt Park is on the GPS, a little smaller than the town and packed with ramps. Every ride can play: cars, trucks, bikes, four-wheelers, the monster truck!",
      "\u{1F680} Mega Ramp: drop in from the tall tower and fly over the row of school buses. \u{1F504} Loop-the-loop: go fast (about 35 mph) or it lets you down gently.",
      "\u{1F6F9} Half-pipe and two bowls for big air. \u{1F3CD}\uFE0F Dirt bike track with whoops, berms and jumps, and a lap timer.",
      "\u{1F699} Monster Truck Zone: squash the junk cars flat, climb the big dirt hill and the steep wall.",
      "\u{1F3AF} The Long Launch: race down the run-up over the glowing boost pads and fly off the big ramp. Markers show how far you went!",
      "\u2B50 Flips, spins, airtime and big jumps pay cash. Tap \u2B50 Stunts to see your Stunt Challenges and earn stars.",
    ],
    picture: { scene: "\u{1F938}", buttons: ["\u2B50 Stunts"] },
  },
  {
    id: "tesla-models",
    section: "money",
    emoji: "\u26A1",
    title: "Tesla Model S, Model X and Model Y",
    keywords: ["model s", "model x", "model y", "plaid", "falcon", "falcon wing", "falcon doors", "tesla suv", "tesla sedan", "tesla crossover", "7 seats", "which tesla"],
    steps: [
      "\u{1F3EA} Buy them at the car dealership, out on the lot: Model S $90,000, Model X $100,000, Model Y $50,000.",
      "\u{1F3A8} Every Tesla looks like the Roadster, but each one drives its own way.",
      "\u{1F3C1} Model S Plaid: 0 to 60 in about 2 seconds, 200 mph. Model X Plaid: 2.5 seconds, 7 seats, and it tows the most. Model Y: 4.6 seconds, the cheapest.",
      "\u{1F680} Only the Roadster has thrusters, fans and flying.",
      "\u{1F50C} They're electric: charge them at the green chargers at any Bucky's.",
    ],
    picture: { scene: "\u26A1", buttons: ["Ride", "View"] },
  },
  {
    id: "cybertruck",
    section: "money",
    emoji: "\u{1F6FB}",
    title: "Tesla Cybertruck",
    keywords: ["cybertruck", "cyber truck", "cyberbeast", "steel truck", "vault", "tonneau", "bed cover", "tesla truck", "electric truck", "stainless"],
    steps: [
      "\u{1F3EA} Buy it at the car dealership, out on the lot, for $100,000.",
      "\u{1F6E1}\uFE0F Its body is bare stainless steel: it is never painted, and it shines.",
      "\u{1F3C1} 0 to 60 mph in 2.6 seconds, top speed 130 mph, and it tows 11,000 pounds.",
      "\u{1F4E6} Walk up to the tailgate and the vault cover slides open over the bed.",
      "\u{1F4F1} Inside: a giant 18.5-inch screen, a screen for the back seats, and a squircle steering wheel.",
      "\u{1F50C} It's electric: charge it at the green chargers at any Bucky's.",
    ],
    picture: { scene: "\u{1F6FB}", buttons: ["Ride", "View"] },
  },
  {
    id: "king-of-the-sea",
    section: "money",
    emoji: "\u{1F30A}",
    title: "King of the Sea and the sea Roadsters",
    keywords: ["king of the sea", "king", "sea car", "fly king", "wave car", "boat car", "submarine", "sub", "underwater", "coral", "shipwreck", "turn into boat", "amphibious", "roadster boat", "dive"],
    steps: [
      "\u{1F3EA} Buy King of the Sea at the car dealership: $430,000, or $480,000 with the long-lasting battery. It flies like the Roadster and is a boat AND a submarine.",
      "\u26A1 The Tesla Roadster comes in 3 versions: Normal $150,000, Boat $340,000, Boat/Submarine $450,000 (plus $50,000 for the long-lasting battery).",
      "\u{1F30A} Drive into the lake: it floats. Tap \u{1F6A4} Turn into boat: wheels up, propeller out!",
      "\u{1FAE7} In deep water, tap Turn into submarine. Hold \u2B07\uFE0F Down (Z) to dive and \u2B06\uFE0F Up (Q) to rise.",
      "\u{1F420} Look for coral, fish, a sea turtle, dolphins, a whale, a sunken ship and a treasure chest in the middle of the lake!",
      "\u{1F697} Drive up the beach and it turns back into a car by itself (or tap Turn into car in the shallows).",
    ],
    picture: { scene: "\u{1F30A}", buttons: ["Turn into boat", "Turn into submarine"] },
  },
  {
    id: "delivery",
    section: "money",
    emoji: "📦",
    title: "Order a delivery",
    keywords: ["delivery", "deliver", "order", "amazon", "ship", "mail"],
    steps: [
      "Tap Phone, then Amazon.",
      "Pick a department and tap Order delivery.",
      "A plane drops it off near you. One order at a time.",
    ],
    picture: { scene: "📦", buttons: ["▯ Phone", "📦 Amazon", "Order delivery"] },
  },
  {
    id: "sell",
    section: "money",
    emoji: "💵",
    title: "Sell stuff",
    keywords: ["sell", "selling", "sell box", "sell my", "trade in", "get rid of"],
    steps: [
      "Bring things to the Sell Box near the Trophy Room and tap it.",
      "Sell hunting tags, milk, logs, and even rides there.",
      "Fish sell with the 💵 Sell button at the top. Grain sells at the grain elevator.",
    ],
    picture: { scene: "💵", buttons: ["E  Sell Box", "Sell"] },
  },

  // ---- Rides ----
  {
    id: "garage",
    section: "rides",
    emoji: "🏠",
    title: "Your garage and switching rides",
    keywords: ["garage", "my rides", "my cars", "switch", "change ride", "other truck", "fleet", "where is my"],
    steps: [
      "Drive to Your Garage and tap it to see all your rides.",
      "Tap Ride at the top, then Switch to another ride when you're stopped.",
      "Lost a ride? Tap Ride, then Find your ride, and follow the gold route.",
    ],
    picture: { scene: "🏠", buttons: ["Ride", "Switch", "Find your ride"] },
  },
  {
    id: "paint",
    section: "rides",
    emoji: "🎨",
    title: "Paint and upgrade",
    keywords: ["paint", "color", "colour", "upgrade", "parts", "tires", "wheels", "engine", "customize", "lift kit", "make it faster"],
    steps: [
      "Drive to the Customization Shop and tap it.",
      "Pick a paint color, new tires, an engine and cool looks.",
      "Speed upgrades make your ride faster.",
    ],
    picture: { scene: "🎨", buttons: ["Customization Shop", "Paint", "Buy"] },
  },
  {
    id: "repair",
    section: "rides",
    emoji: "🔧",
    title: "Fix a broken ride",
    keywords: ["repair", "fix", "broken", "damage", "damaged", "wrench", "smoke", "beat up", "workshop"],
    steps: [
      "A 🔧 number means your ride is beat up.",
      "Drive to the Customization Shop and open the Workshop.",
      "Tap Repair to make it like new.",
    ],
    picture: { scene: "🔧", buttons: ["Customization Shop", "Workshop", "Repair"] },
  },
  {
    id: "wash",
    section: "rides",
    emoji: "🫧",
    title: "Wash off the mud",
    keywords: ["wash", "car wash", "mud", "muddy", "dirty", "clean"],
    steps: ["Drive into the Car Wash.", "Tap its button and your ride sparkles!"],
    picture: { scene: "🫧", buttons: ["E  Car Wash"] },
  },
  {
    id: "trailer",
    section: "rides",
    emoji: "🔗",
    title: "Hitch a trailer",
    keywords: ["trailer", "hitch", "tow", "haul", "attach", "load", "unhitch"],
    steps: [
      "Back your ride up to a trailer or farm tool.",
      "Tap Hitch to trailer (or press T).",
      "Tap Activities, then Load vehicle onto trailer to carry a ride.",
    ],
    picture: { scene: "🔗", buttons: ["E  Hitch to trailer", "Activities"] },
  },

  // ---- Water ----
  {
    id: "boat",
    section: "water",
    emoji: "🚤",
    title: "Drive a boat",
    keywords: ["boat", "boats", "lake", "water", "jet ski", "jetski", "swim", "sail"],
    steps: [
      "Your speedboat waits by the lake, near the Marina dock.",
      "Hop in and hold GAS. Steer with the arrows.",
      "Buy more boats at the Boat and Trailer store.",
    ],
    picture: { scene: "🚤", buttons: ["E  Ride boat", "🦶 GAS"] },
  },
  {
    id: "marina",
    section: "water",
    emoji: "⚓",
    title: "The Marina dock and your boats",
    keywords: ["marina", "dock", "where is my boat", "where's my boat", "find my boat", "yacht", "mega yacht", "slip", "pier"],
    steps: [
      "The Marina is the long wooden dock on the lake, by the stores. Open the Map and tap Marina.",
      "Boats you buy wait tied up at the dock. Little boats near the shore, big boats further out.",
      "The Mega Yacht waits at the very end of the dock. Walk all the way out to it!",
      "Walk up to your boat and tap 🚗 Get in.",
    ],
    picture: { scene: "⚓", buttons: ["Map", "🚗 Get in"] },
  },
  {
    id: "fishing",
    section: "water",
    emoji: "🎣",
    title: "Go fishing",
    keywords: ["fish", "fishing", "catch", "rod", "reel", "cast", "bait", "lure", "worm"],
    steps: [
      "Buy a fishing rod and bait at the Anything Store.",
      "Get in a boat and tap Fishing. Tap 🧭 Find nearby fish and drive there.",
      "Stop, tap 🎣 Cast, then hold Reel in short bursts. Let go when the line gets tight!",
      "Tap 💵 Sell at the top to sell your fish.",
    ],
    picture: { scene: "🎣", buttons: ["Fishing", "🧭 Find fish", "🎣 Cast", "Reel"] },
  },

  // ---- Hunting ----
  {
    id: "hunting",
    section: "hunting",
    emoji: "🦌",
    title: "Go hunting",
    keywords: ["hunt", "hunting", "deer", "shoot", "rifle", "bow", "arrow", "bullets", "ammo", "scope", "aim", "animal", "tag"],
    steps: [
      "Buy a rifle and bullets, or a bow and arrows, at the Hunting Store.",
      "Walk into the woods past the fence.",
      "Tap Gear, then 🎯 Raise scope (or press G). Tap an animal to tag it.",
      "Tap 🐕 Retrieve and your dog brings it back. Sell your tags at the Sell Box.",
    ],
    picture: { scene: "🦌", buttons: ["▣ Gear", "🎯 Raise scope", "🐕 Retrieve"] },
  },
  {
    id: "hunting-gear",
    section: "hunting",
    emoji: "🌽",
    title: "Stands, feeders and calls",
    keywords: ["stand", "tree stand", "blind", "feeder", "corn", "call", "grunt", "scent", "camo", "decoy", "target", "practice"],
    steps: [
      "Buy stands, feeders, corn and calls at the Hunting Store or the Anything Store.",
      "Tap Gear to place a feeder, put out corn, use a call or set up a target.",
      "Walk to a stand and tap Climb to hunt from up high.",
    ],
    picture: { scene: "🌲", buttons: ["▣ Gear", "🌽 Feeder", "Climb"] },
  },

  // ---- Farming ----
  {
    id: "farm-start",
    section: "farming",
    emoji: "🌾",
    title: "Start a farm",
    keywords: ["farm", "farming", "field", "buy a field", "crops", "grow", "plant", "tractor", "how do i farm"],
    steps: [
      "Drive to a field's corner sign and tap Buy Field.",
      "Buy a tractor and tools at the Farm Equipment store.",
      "Then: cultivate, sow seed, fertilize, harvest, and sell your grain!",
    ],
    picture: { scene: "🌾", buttons: ["E  Buy Field", "🚜 Tractor"] },
  },
  {
    id: "cultivate",
    section: "farming",
    emoji: "⛏️",
    title: "Cultivate or plow",
    keywords: ["cultivate", "cultivator", "plow", "plough", "dirt", "soil", "till"],
    steps: [
      "Hitch a cultivator or plow to your tractor (tap Hitch to trailer, or press T).",
      "Drive slowly back and forth across your field.",
      "Plowed fields grow a bigger harvest.",
    ],
    picture: { scene: "🚜", buttons: ["E  Hitch to trailer", "🦶 GAS"] },
  },
  {
    id: "sow",
    section: "farming",
    emoji: "🌱",
    title: "Sow seeds",
    keywords: ["sow", "seed", "seeds", "seeder", "plant", "planting", "wheat", "corn seed"],
    steps: [
      "Buy seed at the Anything Store or the Farm Equipment store.",
      "Hitch a seeder and drive across your cultivated field.",
      "The tag on the field sign says which crop is growing.",
    ],
    picture: { scene: "🌱", buttons: ["Seeder", "🦶 GAS"] },
  },
  {
    id: "grass-seed",
    section: "farming",
    emoji: "🌱",
    title: "Plant grass seed",
    keywords: ["grass seed", "plant grass", "grow grass", "lawn", "spreader", "seed spreader", "broadcast spreader", "bag of grass", "grass bag", "new grass", "fill spreader", "fill the spreader", "grass not growing", "grass wont grow", "grass won't grow", "when does grass grow"],
    steps: [
      "Buy a Bag of Grass Seed at the Anything Store.",
      "Buy a Broadcast Seed Spreader at the Farm Equipment store and hitch it to a tractor or a truck.",
      "Stand by the spreader (or sit in your ride) and press E to pour the seed in.",
      "Drive! Seed flies out behind you. In 2 days it grows into real grass.",
    ],
    picture: { scene: "🌱", buttons: ["E  Fill spreader with grass seed", "🦶 GAS"] },
  },
  {
    id: "pull-grass",
    section: "farming",
    emoji: "🌿",
    title: "Pull grass",
    keywords: ["pull grass", "rip grass", "pick grass", "grass out", "pull out", "weeds", "dig grass"],
    steps: [
      "Get off your ride and walk onto the grass.",
      "Point the middle of your screen at the ground.",
      "Tap Rip grass out ground at the bottom of the screen.",
      "The grass pops out, roots and dirt and all!",
    ],
    picture: { scene: "🌿", buttons: ["Rip grass out ground"] },
  },
  {
    id: "fertilize",
    section: "farming",
    emoji: "💧",
    title: "Fertilize and roll",
    keywords: ["fertilize", "fertilizer", "sprayer", "spray", "roller", "lime", "grow faster", "bigger crop"],
    steps: [
      "Hitch the Fertilizer Sprayer and drive over your crop for a bigger harvest.",
      "The Field Roller packs the dirt flat after sowing.",
    ],
    picture: { scene: "💧", buttons: ["Sprayer", "🦶 GAS"] },
  },
  {
    id: "harvest",
    section: "farming",
    emoji: "🌽",
    title: "Harvest",
    keywords: ["harvest", "combine", "cut crops", "ripe", "gold", "grain tank", "unload"],
    steps: [
      "Wait until your field turns gold. A hint tells you when it's ripe!",
      "Drive a combine over the field to fill its grain tank.",
      "Park beside a grain trailer and tap Unload into trailer.",
    ],
    picture: { scene: "🌾", buttons: ["Combine", "Unload into trailer"] },
  },
  {
    id: "sell-grain",
    section: "farming",
    emoji: "🏭",
    title: "Sell or store grain",
    keywords: ["sell grain", "grain", "elevator", "silo", "crop prices", "store grain", "price"],
    steps: [
      "Drive your full combine or grain trailer to the grain elevator.",
      "Tap Sell to get paid. Tap See today's crop prices to find a good day.",
      "Or tap Store in the silo and sell later for more.",
    ],
    picture: { scene: "🏭", buttons: ["E  Sell grain", "Store in the silo"] },
  },

  // ---- Life ----
  {
    id: "eat",
    section: "life",
    emoji: "🍔",
    title: "Eat and sleep",
    keywords: ["eat", "food", "hungry", "hunger", "starve", "starving", "sleep", "rest", "bed", "home", "house"],
    steps: [
      "When you get hungry, a card pops up. Tap 🍔 Eat ($100). You can eat anywhere!",
      "Go Home to use the kitchen or get some rest.",
      "Don't let your fullness bar hit zero!",
    ],
    picture: { scene: "🍔", buttons: ["🍔 Eat · $100"] },
  },
  {
    id: "dog",
    section: "life",
    emoji: "🐕",
    title: "Your dog",
    keywords: ["dog", "puppy", "pet", "feed dog", "whistle", "fetch", "dog died", "my dog died", "new dog", "new puppy", "where is my dog", "dog is gone"],
    steps: [
      "Tap 🐕 Feed dog when your dog is hungry ($10).",
      "Feed your dog every day. If its food runs out, your dog dies (only the dog, not you).",
      "Then tap 🐶 Get a new puppy by the dog meter ($500).",
      "Tap Activities, then Whistle to call your dog.",
      "Your dog fetches what you tag while hunting.",
    ],
    picture: { scene: "🐕", buttons: ["🐕 Feed dog", "Whistle"] },
  },
  {
    id: "animals",
    section: "life",
    emoji: "🐄",
    title: "Horses and cows",
    keywords: ["horse", "ride horse", "saddle", "cow", "milk", "bucket", "milking"],
    steps: [
      "Buy a saddle at the Saddle Shop. Walk up to a horse and tap Saddle up, then ride!",
      "Buy a bucket at the Bucket Shop. Walk up to a cow and tap to milk it.",
      "Sell milk at the Sell Box.",
    ],
    picture: { scene: "🐎", buttons: ["Saddle up", "Milk", "Sell milk"] },
  },
  {
    id: "lumber",
    section: "life",
    emoji: "🪵",
    title: "Cut trees for logs",
    keywords: ["chainsaw", "tree", "trees", "log", "logs", "wood", "lumber", "cut"],
    steps: [
      "Buy a chainsaw at the Anything Store or Hunting Store.",
      "Walk up to a tree and tap Cut tree. Then tap Pick up log.",
      "Sell logs at the Sell Box for $100 each.",
    ],
    picture: { scene: "🌲", buttons: ["Cut tree", "Pick up log", "Sell Box"] },
  },
  {
    id: "land",
    section: "life",
    emoji: "🏡",
    title: "Buy land and build",
    keywords: ["land", "plot", "build", "house", "property", "my own place", "cabin"],
    steps: [
      "Drive to a Land Plot and tap it.",
      "Buy the land, then build a garage, a trophy room or a house.",
      "Upgrade it to make it bigger.",
    ],
    picture: { scene: "🏡", buttons: ["E  Land Plot", "Build"] },
  },
  {
    id: "trophies",
    section: "life",
    emoji: "🏆",
    title: "Trophies",
    keywords: ["trophy", "trophies", "records", "stats", "score", "achievements"],
    steps: [
      "Drive to the Trophy Room and tap it.",
      "See your races won, buck skulls, fish caught and air points.",
    ],
    picture: { scene: "🏆", buttons: ["E  Trophy Room"] },
  },

  // ---- Fun ----
  {
    id: "race",
    section: "fun",
    emoji: "🏁",
    title: "Race",
    keywords: ["race", "racing", "raceway", "track", "win", "lap"],
    steps: [
      "Drive to the County Raceway and tap it.",
      "Drive through every gate to the finish.",
      "Win and you get $10,000!",
    ],
    picture: { scene: "🏁", buttons: ["E  County Raceway", "🦶 GAS"] },
  },
  {
    id: "train",
    section: "fun",
    emoji: "🚂",
    title: "The train",
    keywords: ["train", "railway", "railroad", "station", "choo choo"],
    steps: [
      "Buy the Train at the Anything Store.",
      "Go to the Home Station and tap it, or walk up and tap Climb aboard train.",
    ],
    picture: { scene: "🚂", buttons: ["E  Home Station", "Climb aboard"] },
  },
  {
    id: "space",
    section: "fun",
    emoji: "🚀",
    title: "Rocket to space",
    keywords: ["rocket", "space", "planet", "moon", "launch", "astronaut", "stars", "gems"],
    steps: [
      "Buy the Rocket Ship at the Flying Stuff store.",
      "Go to the Space Launch pad and tap it to blast off.",
      "Hold Thrust and use the turn buttons. Land on planets and find space gems!",
    ],
    picture: { scene: "🚀", buttons: ["E  Space Launch", "Thrust"] },
  },
  {
    id: "activities",
    section: "fun",
    emoji: "🛝",
    title: "Playground and yard fun",
    keywords: ["playground", "slide", "swing", "trampoline", "hoop", "basketball", "soccer", "goal", "fun", "bored", "mow", "lawn", "snow plow", "fire truck"],
    steps: [
      "Drive to the Adventure Yard. Walk up to a toy and tap its button.",
      "Shoot hoops and kick goals for $10 each!",
      "Tap Activities at the top for mowing, snow plowing and the fire truck hose.",
    ],
    picture: { scene: "🛝", buttons: ["Activities", "🏀 Shoot a hoop"] },
  },
  // ---- The Army Base (lib/armyHelp.ts) ----
  ...ARMY_HELP_TOPICS,
];

/** The questions shown as chips before a kid types anything. */
export const POPULAR_QUESTIONS = [
  "How do I make money?",
  "How do I fly a plane?",
  "How do I get every plane?",
  "I'm flipped over",
  "How do I go fishing?",
  "How do I farm?",
];

const STOP_WORDS = new Set([
  "a",
  "an",
  "the",
  "i",
  "you",
  "me",
  "my",
  "do",
  "does",
  "how",
  "what",
  "where",
  "why",
  "can",
  "is",
  "it",
  "to",
  "in",
  "on",
  "of",
  "and",
  "or",
  "for",
  "with",
  "please",
  "pls",
  "plz",
  "get",
  "make",
  "u",
  "im",
  "am",
  "are",
  "this",
  "that",
  "there",
  "some",
  "be",
  "go",
]);

/** Lowercase, apostrophes dropped (don't -> dont), punctuation to spaces. */
export function normalizeQuestion(text: string): string {
  return text
    .toLowerCase()
    .replace(/[’'`]/g, "")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** A tiny stemmer: flying -> fly, planes -> plane, cultivated -> cultivat. */
export function stem(word: string): string {
  for (const end of ["ing", "ed", "es", "s"])
    if (word.length > end.length + 2 && word.endsWith(end))
      return word.slice(0, -end.length);
  return word;
}

/** Edit distance, capped so a long word never costs much. */
function distance(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return 3;
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = row[j];
      row[j] = Math.min(
        row[j] + 1,
        row[j - 1] + 1,
        prev + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      prev = tmp;
    }
  }
  return row[b.length];
}

/** Every word stemmed, stop words kept, for matching whole phrases. */
const stemAll = (text: string) =>
  normalizeQuestion(text).split(" ").map(stem).join(" ");
const wordsOf = (text: string) =>
  normalizeQuestion(text)
    .split(" ")
    .filter((w) => w && !STOP_WORDS.has(w))
    .map(stem);

type Indexed = { topic: HelpTopic; phrases: string[]; words: Set<string> };
const INDEX: Indexed[] = HELP_TOPICS.map((topic) => ({
  topic,
  phrases: topic.keywords.map(stemAll).filter(Boolean),
  words: new Set([
    ...topic.keywords.flatMap(wordsOf),
    ...wordsOf(topic.title),
  ]),
}));

/** How well one question fits one topic. 0 means not at all. */
function scoreTopic(entry: Indexed, question: string, words: string[]): number {
  let score = 0;
  const padded = ` ${stemAll(question)} `;
  for (const phrase of entry.phrases)
    if (padded.includes(` ${phrase} `))
      score +=
        2 + phrase.split(" ").filter((w) => !STOP_WORDS.has(w)).length * 1.5;
  for (const word of words) {
    if (entry.words.has(word)) score += 1;
    else if (word.length >= 4)
      for (const known of entry.words)
        if (
          known.length >= 3 &&
          distance(word, known) <= (word.length >= 5 ? 2 : 1)
        ) {
          score += 0.7;
          break;
        }
  }
  return score;
}

export type HelpAnswer = {
  best: HelpTopic | null;
  /** Other close topics, for "Did you mean" chips. */
  others: HelpTopic[];
};

/**
 * Find the Help page for whatever a kid typed. Forgiving on purpose: spelling
 * slips, voice-typing ("how do you fly"), and extra words all still land.
 */
export function askHelp(text: string): HelpAnswer {
  const question = normalizeQuestion(text);
  if (!question) return { best: null, others: [] };
  const words = wordsOf(question);
  const ranked = INDEX.map((entry) => ({
    topic: entry.topic,
    score: scoreTopic(entry, question, words),
  }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score);
  const top = ranked[0];
  if (!top || top.score < 1) return { best: null, others: [] };
  return {
    best: top.topic,
    others: ranked
      .slice(1)
      .filter((r) => r.score >= Math.max(1, top.score * 0.3))
      .slice(0, 3)
      .map((r) => r.topic),
  };
}

export function findHelpTopic(id: string): HelpTopic | undefined {
  return HELP_TOPICS.find((t) => t.id === id);
}

/** Where a topic's real game screenshot lives, if one has been captured. */
export function helpPictureUrl(id: string): string {
  return `/games/four-wheeler-3d/help/${id}.jpg`;
}
