<div align="center">

# 🎮 Hank's Hits 🚚

### Make your OWN video games. No coding. No kidding.

**You dream it up. A robot helper builds it. You play it.** 🤖✨

🏎️ Trucks &nbsp;•&nbsp; 🐍 Snake &nbsp;•&nbsp; 🧱 Brick-breakers &nbsp;•&nbsp; 👾 Space shooters &nbsp;•&nbsp; 🐶 Pet games &nbsp;•&nbsp; 🎨 Whatever YOU want

</div>

---

## 👋 Hi! Want to make a game?

This is a place where **you** are the boss of the games. 🫵

You don't need to know how to code. You don't need to be good at computers. You just say what you want — like *"make a game where a monster truck jumps over school buses"* — and your robot helper builds the **whole thing** for you. Then you play it. 🎉

It's like having a video-game-maker for a best friend.

---

## 🚀 How it works (it's just 3 steps)

> ### 1️⃣ Tell the robot helper what you want
> Say it like you'd say it to a friend:
> *"I want a game where you catch falling donuts."* 🍩

> ### 2️⃣ The robot helper builds it
> It does ALL the hard computer stuff for you. It might ask you a couple of fun questions first, like *"Should the donuts fall fast or slow?"*

> ### 3️⃣ You play it! 🕹️
> When it's done, you get to play your brand-new game. Don't like something? Just say *"make it harder!"* or *"add a dog!"* and it'll change it.

---

## 🗣️ Cool things you can say

Just type these to your robot helper:

- 🆕 **"Make a new game about \_\_\_\_\_"** — and it builds you a whole new game
- 🎮 **"Let me play my game"** — and it shows your game on the screen
- 🔧 **"Make it harder"** or **"add more levels"** — and it changes your game
- 😂 **"My game is broken, help!"** — and it fixes it
- 💡 **"I'm bored, what should I make?"** — and it gives you awesome ideas
- 🌍 **"Put my game on the internet!"** — so your friends can play it too
- ❓ **"What can you do?"** — if you ever feel stuck

---

## 🕹️ Games already in here

There are already a TON of games ready to play. Here are some favorites:

<!-- Maintainers: this is a curated sample, not the full list. Keep it in sync with apps/web/src/games/ and apps/web/src/apps/ — verify a name still exists before adding it here so the page never promises a kid a game that isn't real. -->


| | | | |
|---|---|---|---|
| 🚚 Monster Truck | ⛰️ Hill Climb | 🐍 Snake | 🧱 Brick Breaker |
| 👾 Space Invaders | ☄️ Asteroids | 🐤 Flappy Bird | 🦖 Dino Runner |
| 🔢 2048 | 🧠 Memory Match | ♟️ Chess | 🔴 Checkers |
| 🍪 Cookie Clicker | 💣 Bomberman | 🏃 Endless Runner | 🟦 Hextris |
| 🐶 Virtual Pet | 🎨 Drawing | 🥁 Drum Machine | 😂 Joke Machine |

…and a bunch more — plus all the new ones **you** make! 🎉

---

## ⭐ The rules (don't worry, they're easy)

- 🟢 **Make as many games as you want.** Go wild!
- 🟢 **Every game is its own little world** — making a new one never breaks your other ones.
- 🟢 **Have fun and be silly.** The best games are the weird ones.
- 🔴 The robot helper keeps everything **safe and kid-friendly**, always.

---

<details>
<summary><h2>👨‍👩‍👧 For grown-ups (and curious big kids): how this actually works</h2></summary>

### What this is

**Hank's Hits** is a Next.js web platform where a child uses **Claude Code** (an AI coding assistant) to design and build their own browser games — no coding knowledge required. The child describes a game in plain words; Claude builds the complete, tested, kid-safe module and can deploy it live.

The "magic" is in two files of guardrails that travel with the repo:
- **`CLAUDE.md`** — tells Claude how to behave with a child (warm tone, no jargon, safety rules, the exact build patterns).
- **`.claude/skills/`** — step-by-step playbooks that auto-activate when the kid says things like "make a game" or "put it online."

### Tech stack

| Layer | Choice |
|---|---|
| Framework | Next.js 16 (App Router) + React 19 |
| Styling | Tailwind CSS 4 + DaisyUI |
| State / save | Zustand + Postgres (Drizzle ORM) via next-auth |
| 3D games | React Three Fiber + Rapier |
| 2D physics | matter-js |
| Tests | Vitest |
| Hosting | Railway (Docker) — auto-deploys on push to `master` |

### One-time setup on a new computer

A child can't do this part — a grown-up does it **once**:

```bash
# 1. Install Node 24+ (the version in .nvmrc) and pnpm (https://pnpm.io/installation)
# 2. Install the Claude Code CLI (https://claude.com/claude-code)
# 3. Clone and install:
git clone https://github.com/jackneil/hanks-hits.git
cd hanks-hits
pnpm install

# 4. Run it locally:
cd apps/web
pnpm dev          # open http://localhost:3000
```

To let the child **publish games to the internet**, connect this GitHub repo to a Railway project (Postgres + a web service using the included `Dockerfile`). After that, every push to `master` auto-deploys. If you clone this as a *different* person, point it at **your own** GitHub repo + Railway project.

In the Settings of the web service, set the healthcheck path to `/` and the healthcheck timeout to 100 seconds. Without a healthcheck, a broken build can go live. `.railway/railway.ts` holds the settings of Hank's own Railway project. Before you use it with `railway config apply` on your copy, change its `source` to your own repo and read `.railway/README.md`.

After setup, hand the keyboard to the kid: they just open Claude Code in this folder and start talking.

### Make it yours (rebrand the site name)

All the site branding lives in one file: **`apps/web/src/config/site.json`**. Change **both** `siteName` and `ownerName` (e.g. to `"Jimmie's Hits"` / `"Jimmie"`) and the whole site updates — browser title, home page, footer, link previews, and the installable (Add-to-Home-Screen) app name — and it ships to Railway on the next deploy. That one file is the only thing to edit. The kid can also just ask Claude: *"call it Jimmie's Hits."*

### Privacy notice configuration

The notice uses `apps/web/src/config/legal.json`. Its checked-in draft has `publicationEnabled: false`, so `/privacy` shows the not-found page. Keep publication disabled until the actual operator contact, request process, coverage assessment, video storage provider and retention details have been established and their verification flags are true. The `coppa_applies` assessment also requires a mailing address and phone; `other_reviewed` permits those fields to remain blank. Complete configuration and deliberate publication enable the notice at `/privacy`.

```bash
node apps/web/scripts/check-legal-config.mjs
```

Run this readiness check from the repository root, optionally passing another configuration file path. Exit code 1 is expected for the unpublished draft. Ordinary builds permit the disabled draft. The checker validates configuration, not legal coverage or a working contact process.

### Useful commands

```bash
pnpm --filter web dev      # local dev server
pnpm --filter web dev:live # local server with WebSocket notifications
pnpm --filter web test     # run the test suite (Vitest)
pnpm --filter web build    # production build (regenerates game metadata)
```

### Live updates

The bell opens `/notifications`. Signed-in players receive saved alerts when another public player passes their score on the visible top-100 leaderboard, when they enter the top ten, or when they reach first place. The inbox keeps the latest 100 alerts per player. Hidden profiles do not generate public score alerts, and hiding a profile removes its handle from older alerts.

New releases show a Refresh/Later prompt between rounds. Refresh first checks that local saves are durable. WebSockets reconnect automatically, and the inbox catches up from PostgreSQL after reconnecting or returning to the page. These are in-app updates; a closed browser does not receive push notifications.

The Docker entrypoint runs the WebSocket gateway and Next.js together. It uses the existing `DATABASE_URL`, `AUTH_SECRET`, and `AUTH_URL`, plus PostgreSQL `LISTEN/NOTIFY`; no additional service is required. Apply `packages/db/drizzle/0005_live_notifications.sql` in a transaction before deploying this version to an existing installation. For a new database, apply all migrations in journal order. For local live testing, provide these environment variables and use `dev:live`; ordinary `dev` and `start` run Next.js alone.

### Four-Wheeler multiplayer

Four-Wheeler Adventure 3D can be played by yourself, with friends (a six-digit PIN), or with everybody. The same gateway serves it on `/api/play`, with in-memory rooms in that one process, so it needs `dev:live` locally and the Docker entrypoint in production. `MULTIPLAYER=off` switches it off; `MULTIPLAYER_PUBLIC_FREE_CHAT=off` limits "Play with everybody" to quick chat. Its per-IP limits read `X-Real-IP` like the rest of the gateway, so Railway's edge must be the one setting it. Design, safety model and limits: [`design/games/four-wheeler-3d-multiplayer.md`](design/games/four-wheeler-3d-multiplayer.md).

### How a game is structured

Each game/app is a **self-contained module** under `apps/web/src/games/<name>/` (or `src/apps/<name>/`) with its own `metadata.ts`, Zustand store, `Game.tsx`, route, tests, and a Zod progress schema. The home page auto-discovers games by scanning their `metadata.ts`. Full architecture is in [`design/ARCHITECTURE.md`](design/ARCHITECTURE.md); the exact "add a new game" checklist is in [`CLAUDE.md`](CLAUDE.md).

</details>

---

<div align="center">

### 🎈 Now go make something awesome. 🎈

*Built with ❤️ by Hank — with a little help from a robot.*

</div>
