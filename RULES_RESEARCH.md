# RULES_RESEARCH — قواعد سكرو (Skru)

Research done before any code was written, 13 December 2026. Every rule point below was
cross-checked against at least two sources, and the two official apps were the tie-breakers.

## Sources

| # | Source | URL | What it is |
|---|--------|-----|-----------|
| S1 | **Skru** on Google Play, package `com.skrew.skroo.skru` (developer: themoddermods, Ismail Rashid, Egypt), Arabic listing, last updated 26/09/2026 | https://play.google.com/store/apps/details?hl=ar&id=com.skrew.skroo.skru | The app named in the brief. Its Arabic description is the fullest published statement of the rules. |
| S2 | **Skru** on the App Store, id `6478879388` (developer Ismaeel Sherif), English listing | https://apps.apple.com/eg/app/skru/id6478879388 | Same game, same rule text in English. Used as the second independent check. |
| S3 | قواعد لعبة سكرو — skrew-scores (Arabic fan site with a rules page) | https://skrew-scores.vercel.app/rules | Arabic community rules, useful for the physical-deck vocabulary (خد وهات، كعب داير، البصرة) and for the modes. |
| S4 | Nilco "Skrew" physical deck, product description (Arabic + English) | https://toytoykw.com/لعبة-بطاقات-سكرو-من-نيلكو | Printed deck: command cards are worth **10** points each. |
| S5 | Ektny "سكرو — النسخة الكاملة" (68 cards) product description | https://ektny.com/product/لعبه-سكرو/ | Printed deck: command cards worth 10; also lists +20, -1, red screw, green screw cards. |

## Cross-check of every rule point in the brief

| Rule point in the brief | S1 (Play) | S2 (App Store) | Verdict |
|---|---|---|---|
| 4 face-down cards per player | ✔ "توزيع 4 بطاقات على كل لاعب" | ✔ "distributing 4 cards for each player" | **Confirmed** |
| Peek only the 2 rightmost at deal start | ✔ "بطاقتيه الموجودتين على أقصى اليمين" | ✔ "his 2 rightmost cards" | **Confirmed**. S3 says "الكارتين اللي تحت" (the two bottom ones) — a table-layout difference, not a rule difference. The apps win: rightmost. |
| Three turn options: replace center / replica / draw | ✔ "1) استبدال البطاقة المركزية 2) نسخ بطاقة 3) سحب بطاقة" | ✔ "1) Replace the center card 2) Replicate a card 3) Draw a Card" | **Confirmed**, in that order. |
| Draw: swap with one of your cards or throw it away | ✔ | ✔ | **Confirmed** |
| 7, 8 → peek one of your own cards | ✔ | ✔ | **Confirmed** |
| 9, 10 → peek one card of another player | ✔ | ✔ | **Confirmed** |
| Eye Master (عين سيد): one card of every other player, OR two of your own | ✔ "رؤية بطاقة من كل لاعب باستثناءك، أو رؤية بطاقتين من بطاقاتك" | ✔ | **Confirmed** |
| Swap (مبادلة): swap one of your cards with another player's, both stay face down | ✔ | ✔ | **Confirmed** |
| Replica (نسخة طبق الأصل): get rid of any of your cards by throwing it | ✔ | ✔ | **Confirmed** |
| Specials only fire when drawn from the draw pile, not from the initial deal | Not stated in S1/S2 | Not stated | **Confirmed by S3 and S4** ("لازم تسحب كارت الأكشن من كومة السحب علشان تفعّله"). |
| Skru forbidden during the first 3 turns of the deal | ✔ "لا يمكنك قول Skru خلال الأدوار الثلاثة الأولى" | ✔ | **Confirmed** |
| After the call the caller stops playing; every other player gets exactly one more turn; then reveal | ✔ "لن يلعب دوره، وستنتهي الجولة بعد أن يلعب جميع اللاعبين الآخرين دورًا آخر" | ✔ | **Confirmed** |
| Lowest hand sum takes 0; ties all take 0 | ✔ | ✔ | **Confirmed** |
| Wrong Skru caller's score is doubled | ✔ "سيتم مضاعفة نقاط جولتك" | ✔ | **Confirmed** |
| Card values A=1, 2–10 face, J/Q/K=10, specials=15 | ✘ not published | ✘ not published | **Not verifiable.** See the decision below. |
| 4 deals per round, round summary, lowest total wins, threshold ends the game | ✘ not published | ✘ not published | Product decision from the brief; kept, and configurable. |

## Where the brief and the sources disagree, and what the code does

1. **Card values.** Neither official app publishes a numeric value table. The printed
   Egyptian decks (S4, S5) value **every command card at 10 points**, and give the
   numbers 1–6 face value. The brief asks for 15 for Eye Master / Swap / Replica and
   10 for J/Q/K. There is no source that contradicts the brief's table, so the code
   follows the brief and exposes the whole table as one constant:
   `SPECIAL_CARD_VALUE` in `packages/rules-engine/src/cards.ts`. Setting it to `10`
   matches the printed decks exactly; nothing else has to change. This is the only
   value the sources and the brief disagree about, and it is a one-line switch.
2. **Deck composition.** Not specified anywhere. The engine builds one 52-card deck
   (A–K in four suits) plus 4 × each of the three specials = **64 cards**. That keeps
   7/8/9/10 as the command cards the apps describe, keeps 2–6 as plain numbers, and
   leaves 47 cards in the draw pile after a 4-player deal. `buildDeck()` takes the
   special count as an option.
3. **Emptying your hand.** An App Store review of the same app reports "when I finished
   all my cards as (Basra) it automatically screw". The physical rules let hand sizes
   change too (خد بس turns 4 cards into 3). The engine therefore allows hands to shrink
   and **ends the deal the moment a player's hand reaches zero**, with no Skru penalty
   applied to anyone. Hands are stored as four slots that can be `null`.
4. **First flipped card.** If the card flipped to start the discard pile is a command
   card or a special, it is pushed back under the deck and the next card is flipped, so
   the deal always opens on a plain card. Neither app documents this; it is the only
   way to keep the opening state legal.
5. **Replica and hand size.** The brief says replica "discards any of your 4 cards
   directly (no swap)". The engine reads that literally: your card **and** the replica
   both go to the discard pile, and you are left with 3 cards. No hidden refill.
6. **Skru timing.** "Not during the first 3 turns" is implemented as
   `turnNumber >= 3` (completed turns in this deal), so the 4th turn of the deal is the
   first legal call, exactly as the brief's edge case asks.
7. **Silent round.** Chat during a silent-round deal costs the sender +10. Voice is
   scored the same way in the rules, but a server cannot prove who spoke from audio
   without storing or analysing voice, which the brief forbids, so the voice half is
   documented as **not enforceable server-side** and left out rather than faked. See
   README → "What is stubbed".
8. **Spectators.** A player who joins a room in progress becomes a spectator and is
   seated at the start of the next round with a 0 game total. Documented choice, as the
   brief allows.

## Modes that were deliberately left out of v1

The physical decks ship thief (الحرامي), ping-pong (بينج/بونج), +20, red/green screw and
-1 cards (S3, S5). The brief's rule list does not include them, and mixing them in
without a verified scoring rule would be guesswork. `buildDeck({ includeNegativeCards: true })`
already supports the -1 and -10 cards, and the value table handles negatives, so the
optional cards can be switched on when their rules are pinned down.

## Verification of the implementation against these rules

`packages/rules-engine/src/__tests__` covers each line of the table above: deal set-up and
the two-card peek, all three turn options, all five special effects, the Skru restriction
and the "one more turn each" rule, per-deal / per-round / per-game scoring, the worked
example from the brief, and the hidden-information guarantees.
