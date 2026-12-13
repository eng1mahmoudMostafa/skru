# سكرو — Skru multiplayer

لعبة سكرو أونلاين: طاولة عربية RTL، سيرفر هو اللي بيوزّع وبيحسب، شات صوتي بميك مفتوح،
من ٢ لـ ٦ لاعبين فردي أو فرق.

Monorepo: Next.js 14 (App Router) + Socket.IO + Redis + LiveKit, with one shared,
fully tested TypeScript rules engine.

---

## Run it in 3 minutes (no accounts, no keys)

```bash
npm install
npm run dev:server          # http://localhost:4000  (Socket.IO + API)
npm run dev:web             # http://localhost:3000
```

Open http://localhost:3000 in four tabs (or on your phone over the LAN), create a room
with 4 seats, join with the code, tick **جاهز** in each tab, then press **بدء اللعبة**.

Redis is optional locally: with `REDIS_URL` empty the server keeps room state in memory,
which is enough for one process. Set `REDIS_URL` (or use `docker compose up`) for durable
rooms and reconnects across restarts. Voice is optional too — with no LiveKit keys the UI
shows a "من غير صوت (شات بس)" pill and the game plays exactly the same over chat.

### Whole stack with Docker

```bash
cp .env.example .env
docker compose up --build
# web      http://localhost:3000
# server   http://localhost:4000/health
# redis    localhost:6379
# livekit  ws://localhost:7880  (dev key: devkey / secret)
```

The LiveKit container runs in `--dev` mode, which is fine for a LAN test and **not** for
production: swap in a real LiveKit Cloud project or your own server with real keys.

## What runs today

| Piece | State |
|---|---|
| Landing page (two actions, rules modal, language badge) | ✅ |
| Create-room wizard (identity → mode → seats → settings) | ✅ |
| Join by 6-char code, spectators, reconnect to the same seat | ✅ |
| Lobby: seats, ready, host start/kick, team assignment, copy code | ✅ |
| Table: opponents, draw/discard piles, your 4 cards, peeks, turn glow, 30s clock | ✅ |
| All three turn options, all five special cards, Skru with the one-more-turn rule | ✅ |
| Server-authoritative scoring: per deal, per round, per game, solo and teams | ✅ |
| Deal summary, round summary (4 deals), game end with ranking | ✅ |
| Event log, in-game chat, silent-round chat penalty | ✅ |
| Voice: LiveKit token endpoint + client, open mics, mute, speaking rings | ✅ with keys, text-only without |
| Docker Compose (web + server + redis + livekit) | ✅ |
| Rules engine unit tests + a headless 4-client round over real sockets | ✅ |

## What is stubbed (and why)

1. **Voice needs keys you supply.** Nothing is broken without them, but real audio needs a
   LiveKit project: `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`. LiveKit Cloud
   gives a free project; self-hosting is `docker compose up livekit` with real keys.
2. **Silent-round voice penalty is not enforced.** The rules say talking costs +10, but a
   server cannot prove who spoke without recording or analysing audio, which the brief
   forbids. Chat during a silent deal is penalised; voice is left alone rather than faked.
3. **Postgres match history is not wired.** Redis holds live rooms with a 6-hour TTL and the
   score history of the current game. A `matches` table is a small add-on when you want it.
4. **Deployment is documented, not done.** Vercel + Railway/Fly need your accounts. See
   "Deploy" below for exactly what to click and which env vars to paste.
5. **No bots.** A seat needs a human (or the demo script). Bots would need their own strategy
   layer on top of the engine; the engine is already shaped for it (`getLegalActions`).

## Environment variables

| Name | Used by | Default | Notes |
|---|---|---|---|
| `PORT` | server | `4000` | |
| `WEB_ORIGIN` | server | `http://localhost:3000` | Comma separated CORS allow-list |
| `REDIS_URL` | server | empty | Empty = in-memory store |
| `ROOM_TTL_SEC` | server | `21600` | How long an idle room survives |
| `LIVEKIT_URL` / `LIVEKIT_API_KEY` / `LIVEKIT_API_SECRET` | server | empty | Empty = text-only |
| `DEAL_SUMMARY_MS` / `ROUND_SUMMARY_MS` | server | `9000` / `25000` | Auto-advance delays |
| `DISCONNECT_GRACE_MS` | server | `5000` | Auto-play delay for a dropped player |
| `NEXT_PUBLIC_SERVER_URL` | web | `http://localhost:4000` | Where the browser reaches Socket.IO |

## Tests

```bash
npm test                                  # 41 rules-engine tests
npm run typecheck                         # rules engine + server
cd apps/web && npx tsc --noEmit           # web types
node scripts/demo-round.mjs               # headless 4-client round against a running server
node scripts/screenshot.mjs               # visual check: landing + live table (needs google-chrome)
node scripts/capture-screens.mjs          # every screen, one PNG each (needs ALLOW_DEV_TOOLS=1)
node scripts/voice-smoke.mjs              # two-browser voice test against a local LiveKit
```

The demo script in `scripts/` is the end-to-end proof: four Socket.IO clients create a room,
ready up, and play legal moves until the fourth deal is scored. It prints the deal table and
the round summary, and exits non-zero if the round does not record four deals.

## Project layout

```
packages/rules-engine/     # pure TypeScript: deck, cards, turn state machine, scoring, protocol types
  src/__tests__/           # scoring, turn validation, information hiding, full round + full game
apps/server/               # Socket.IO server, Redis/memory store, per-room lock, turn clock, LiveKit tokens
apps/web/                  # Next.js 14 App Router, Arabic RTL UI, Tailwind + shadcn-style primitives
scripts/demo-round.mjs     # headless end-to-end round
data/seed.json             # demo players + demo room settings
docs/                      # how to test a full round by hand
RULES_RESEARCH.md          # sources, per-rule verification, deviations
```

The rules engine has no runtime dependencies and is imported as TypeScript source by both
apps (`transpilePackages` in Next), so there is one definition of the rules, not two.

## Design notes

- **Hidden information is enforced by the server.** `serializeFor(state, viewerId)` sends a
  player only the cards they are allowed to know: `mySlots` is `null | 'hidden' | Card`, and
  `revealedHands` only exists once the deal is being scored. A test asserts another player's
  card ids never appear in your snapshot.
- **One lock per room.** Every mutation goes through `withLock`, so two players acting in the
  same millisecond cannot interleave.
- **One clock per room.** `armTimer` runs the turn clock while playing and the summary clock
  between deals, so a table never stalls on an absent player.
- **Accessibility.** `dir="rtl"` + `lang="ar"` at the document root, visible focus rings on
  every control, `aria-label` on each card ("بطاقة مقلوبة عند أحمد رقم ٢"), `aria-live` on
  the log and chat, `aria-pressed` on toggles, `prefers-reduced-motion` honoured, and every
  action reachable by keyboard.
- **Arabic formatting.** Cairo font, Arabic-Indic digits for scores and counters, RTL icons.
- **Every action card explains itself.** The face of 7, 8, 9, 10, Eye Master, Swap and Replica
  carries a one-line Arabic effect ("بص على ورقة عند خصم"), sized to stay legible on a 390px
  phone; the full sentence is the card's tooltip and screen-reader label, and the rules modal
  lists all five in full. Text lives in `apps/web/lib/card-effects.ts`.

## Voice without an account

`docker compose up` starts a LiveKit server in `--dev` mode with the well-known
`devkey` / `secret` pair, and `.env.example` already points the game server at it. No cloud
account is involved: the server mints a real room token (`POST /api/voice/token`, verified
against livekit-server 1.14.0: `roomJoin`, `canPublish`, `canSubscribe`, 6h TTL, room
`skru-<code>`), the browser joins that room with `livekit-client`, and the microphone is
published open. `scripts/voice-smoke.mjs` drives two browsers through it and checks the
remote participant, the remote audio track, mute/unmute and disconnect. Run it on a machine
with a working Chrome; headless Chrome with fake audio devices crashes inside some CI
sandboxes, which is why the script is not part of `npm test`.

A cloud LiveKit project is only needed for a public deployment, where the `--dev` keys and a
`ws://localhost` URL obviously cannot be used.

## Deploy (needs your accounts)

1. **Server** → Railway or Fly.io from this repo, root `apps/server`, start
   `npx tsx apps/server/src/index.ts`, plus a Redis add-on. Set `WEB_ORIGIN` to the Vercel URL,
   `REDIS_URL` to the add-on, and the three `LIVEKIT_*` values.
2. **Web** → Vercel, root `apps/web`, env `NEXT_PUBLIC_SERVER_URL=https://<your-server>`.
3. **Voice** → LiveKit Cloud project; copy the wss URL, API key and secret into the server env.

Nothing in the code assumes localhost except the two defaults in `.env.example`.

## Version note: Next.js 14.2.35

`next` is pinned to **14.2.35** (still Next.js 14). The original scaffold used 14.2.5, which
carries two HIGH advisories (CVE-2025-55184, CVE-2025-67779); Railway's deploy gate refuses to
build a service whose lockfile contains them. The bump is a patch-level change inside the same
major version and no app code changed for it.

## Rules as implemented (v2)

- Deck: one 52-card deck plus four of each named special. Named specials are worth **10**:
  عين سيد, مبادلة, بصرا (the old نسخة طبق الأصل), خد وهات, خود بس.
  The two Skru cards carry their own values: **سكرو خضراء = 0**, **سكرو حمراء = 25**.
- Hands are not fixed at four. A hand shrinks when a matching card goes down on the centre and
  grows when the player takes the centre card or is given one.
- A turn: if the hand holds a card with the same **rank** as the centre card, put it on the
  centre and the turn ends. Otherwise take the centre card into the hand and the turn ends.
  Drawing from the pile stays available; a discarded card becomes the new centre card.
- عين سيد / مبادلة / بصرا / خد وهات / خود بس only act when drawn from the pile, not when dealt.
- The Skru call is unchanged: not in the first three turns of a deal, everyone else gets one
  more turn after the call, and a wrong caller's score doubles.
