# How to test a full round (4 deals)

A round is exactly four deals. This is the fastest path to see one end to end, plus what to
look at while it runs.

## 1. Start the stack

```bash
npm install
npm run dev:server     # terminal 1
npm run dev:web        # terminal 2
```

## 2. Fill a table (four tabs)

1. Tab 1: **إنشاء غرفة** → name + avatar → **لعب فردي** → ٤ لاعبين → **خاصة** → **إنشاء الغرفة**.
2. Copy the 6-character code from the lobby.
3. Tabs 2-4: **الانضمام إلى غرفة** → paste the code → name → **ادخل الغرفة**.
4. In every tab press **أنا جاهز**.
5. In tab 1 press **بدء اللعبة**.

## 3. Play one deal

- Each player sees two cards at the start (the two rightmost); the other two stay face down.
- On your turn use **اسحب**, **استبدل بالمركزية**, or **نسخ (Replica)**. After a draw you get
  **بدّل المسحوبة** / **ارمي المسحوبة**, plus a special action when the drawn card is 7, 8, 9,
  10, Eye Master, Swap or Replica.
- **سكرو** stays disabled until the fourth turn of the deal. Press it and watch the counter:
  every other player gets exactly one more turn, then all hands flip.
- Timeouts: leave a tab idle for 30 seconds and the server plays a safe turn (draw + discard).

## 4. What to check

| Check | Where |
|---|---|
| The lowest hand shows `0` and ties all show `0` | Deal summary |
| A wrong Skru caller's score is doubled | Deal summary note |
| Four deals appear before the round summary | Round summary table columns ت١..ت٤ |
| The lowest round total adds `0`, everyone else adds their own | Round summary, "يُضاف للمجموع" |
| A player who was disconnected all deal is scored as-is | Deal summary (their hand sum, no zero) |
| Nobody ever sees a hidden card in the browser | DevTools → WS frames: your own unknown slots are `"hidden"` |

## 5. Automate it instead

```bash
node scripts/demo-round.mjs http://localhost:4000
```

Four headless clients create a room, ready up, and play legal moves until deal four is scored.
Expected output ends with a round summary table and `deals recorded in round 1: 1, 2, 3, 4`.
Useful env for a fast run: `DEAL_SUMMARY_MS=400 ROUND_SUMMARY_MS=400 npm run dev:server`.

## 6. Voice, locally and without an account

```bash
docker compose up redis livekit      # LiveKit in dev mode: devkey / secret on ws://localhost:7880
LIVEKIT_URL=ws://localhost:7880 LIVEKIT_API_KEY=devkey LIVEKIT_API_SECRET=secret npm run dev:server
npm run dev:web
```

Open the room in two browsers on the same machine: both should show الميك مفتوح, each player
should appear in the other's voice room, and اكتم should flip to الميك مكتوم. Allow the
microphone when the browser asks; if you deny it the game keeps running and the bar says
الميك مرفوض.

## 7. Engine-level checks

```bash
cd packages/rules-engine
npx vitest run
```

The suite covers the deal set-up, every turn option, every special card, the Skru window, the
worked example from the brief (A=17, B=29, C=29, D=36 → A wins with 0), team scoring, forfeits,
and the hidden-information guarantees.
