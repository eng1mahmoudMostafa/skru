import { autoPlay, buildDeck, createGame, startGame, type Card, type GameState } from '../index.js';

export function makeGame(
  playerCount = 4,
  options: { mode?: 'solo' | 'teams'; seed?: number; threshold?: number } = {},
): GameState {
  const players = Array.from({ length: playerCount }, (_, index) => ({
    id: `p${index + 1}`,
    nickname: `لاعب ${index + 1}`,
    avatar: '🦅',
    seat: index,
  }));
  const state = createGame({
    code: 'TEST01',
    mode: options.mode ?? 'solo',
    settings: { threshold: options.threshold ?? 100 },
    players,
    seed: options.seed ?? 42,
  });
  startGame(state);
  return state;
}

const deck = buildDeck();
const byRank = new Map<string, Card>();
for (const card of deck) {
  if (card.rank && !byRank.has(card.rank)) byRank.set(card.rank, card);
}

export function cardOf(rank: string): Card {
  const found = byRank.get(rank);
  if (!found) throw new Error(`no card for rank ${rank}`);
  return { ...found, id: `${found.id}-forced` };
}

export function specialOf(
  type: 'eye_master' | 'swap' | 'basra' | 'take_give' | 'give_only' | 'skru_green' | 'skru_red',
): Card {
  const found = deck.find((card) => card.specialType === type);
  if (!found) throw new Error('no special');
  return { ...found, id: `${found.id}-forced` };
}

/** Force the next drawn card by placing it on top of the draw pile. */
export function forceNextDraw(state: GameState, card: Card) {
  state.deck.push(card);
}

export function passTurn(state: GameState) {
  const current = state.currentPlayerId;
  if (!current) throw new Error('no current player');
  autoPlay(state, current);
}
