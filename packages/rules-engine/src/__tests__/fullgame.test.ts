import { describe, expect, it } from 'vitest';
import {
  advance,
  autoPlay,
  callSkru,
  createGame,
  drawCard,
  getLegalActions,
  handOf,
  nextRandom,
  resolveDraw,
  startGame,
  takeCenter,
  useCommand,
  type GameState,
} from '../index.js';

/** Plays legal random moves until the deal or the game stops. */
function playDeal(state: GameState, random: { rngState: number }) {
  let guard = 0;
  while (state.phase === 'playing' && guard++ < 500) {
    const playerId = state.currentPlayerId!;
    const legal = getLegalActions(state, playerId);
    const roll = nextRandom(random);

    if (legal.awaitingResolution) {
      const pending = state.pendingDraw!;
      if (pending.card.specialType === 'basra' && roll < 0.3) {
        resolveDraw(state, playerId, { action: 'basra', slotIndex: Math.floor(nextRandom(random) * 4) });
      } else if (pending.card.rank === '7' || pending.card.rank === '8') {
        useCommand(state, playerId, { kind: 'peek_own', slotIndex: Math.floor(nextRandom(random) * 4) });
      } else if (pending.card.rank === '9' || pending.card.rank === '10') {
        const target = state.players.find((player) => player.id !== playerId)!;
        useCommand(state, playerId, { kind: 'peek_other', targetPlayerId: target.id, slotIndex: 0 });
      } else if (pending.card.specialType === 'eye_master') {
        useCommand(state, playerId, { kind: 'eye_master_all' });
      } else if (pending.card.specialType === 'swap') {
        const target = state.players.find((player) => player.id !== playerId)!;
        useCommand(state, playerId, { kind: 'swap_players', mySlot: 0, targetPlayerId: target.id, targetSlot: 0 });
      } else if (roll < 0.5) {
        resolveDraw(state, playerId, { action: 'discard' });
      } else {
        resolveDraw(state, playerId, { action: 'swap', slotIndex: Math.floor(nextRandom(random) * 4) });
      }
      continue;
    }

    if (legal.canSkru && roll < 0.15) {
      callSkru(state, playerId);
      continue;
    }
    if (legal.canTakeCenter && roll < 0.35) {
      takeCenter(state, playerId, Math.floor(nextRandom(random) * 4));
      continue;
    }
    drawCard(state, playerId);
  }
}

describe('a full round of four deals', () => {
  it('plays through and adds the round result to the game totals', () => {
    const state = createGame({
      code: 'ROUND1',
      mode: 'solo',
      players: [
        { id: 'p1', nickname: 'أحمد', avatar: '🦅', seat: 0 },
        { id: 'p2', nickname: 'سالم', avatar: '🐺', seat: 1 },
        { id: 'p3', nickname: 'منى', avatar: '🦊', seat: 2 },
        { id: 'p4', nickname: 'هدى', avatar: '🐼', seat: 3 },
      ],
      seed: 7,
    });
    startGame(state);
    const random = { rngState: 99 };
    const roundSums: Record<string, number> = { p1: 0, p2: 0, p3: 0, p4: 0 };

    for (let deal = 1; deal <= 4; deal++) {
      expect(state.dealInRound).toBe(deal);
      playDeal(state, random);
      expect(state.lastDealResult).not.toBeNull();
      for (const playerId of Object.keys(roundSums)) {
        roundSums[playerId] += state.lastDealResult!.breakdown.dealScores[playerId];
      }
      if (deal < 4) {
        expect(state.phase).toBe('deal_scoring');
        advance(state);
      }
    }

    expect(state.phase === 'round_summary' || state.phase === 'ended').toBe(true);
    const result = state.lastRoundResult!;
    expect(result.breakdown.roundScores).toEqual(roundSums);

    const lowest = Math.min(...Object.values(roundSums));
    for (const player of state.players) {
      const added = roundSums[player.id] === lowest ? 0 : roundSums[player.id];
      expect(player.score).toBe(added);
      expect(player.roundScore).toBe(0);
    }
    expect(state.scoreHistory['1']).toBeDefined();
    expect(Object.keys(state.scoreHistory['1'])).toEqual(['1', '2', '3', '4']);
  });

  it('runs a whole game until someone reaches the threshold', () => {
    const state = createGame({
      code: 'FULL01',
      mode: 'teams',
      settings: { threshold: 30 },
      players: [
        { id: 'p1', nickname: 'أ', avatar: '🦅', seat: 0 },
        { id: 'p2', nickname: 'ب', avatar: '🐺', seat: 1 },
        { id: 'p3', nickname: 'ج', avatar: '🦊', seat: 2 },
        { id: 'p4', nickname: 'د', avatar: '🐼', seat: 3 },
      ],
      seed: 11,
    });
    startGame(state);
    expect(state.players.map((player) => player.team)).toEqual(['A', 'B', 'A', 'B']);

    const random = { rngState: 1234 };
    let guard = 0;
    while (state.phase !== 'ended' && guard++ < 40) {
      playDeal(state, random);
      if (state.phase === 'deal_scoring' || state.phase === 'round_summary') advance(state);
    }
    expect(state.phase).toBe('ended');
    expect(state.winnerId).not.toBeNull();
    const totals = state.players.map((player) => player.score);
    expect(Math.max(...totals)).toBeGreaterThanOrEqual(30);
    const winner = state.players.find((player) => player.id === state.winnerId)!;
    expect(winner.score).toBe(Math.min(...totals));
    expect(state.ranking[0]).toBe(state.winnerId);
  });

  it('auto-plays a disconnected player without stalling the deal', () => {
    const state = createGame({
      code: 'AUTO01',
      mode: 'solo',
      players: [
        { id: 'p1', nickname: 'أ', avatar: '🦅', seat: 0 },
        { id: 'p2', nickname: 'ب', avatar: '🐺', seat: 1 },
      ],
      seed: 3,
    });
    startGame(state);
    const current = state.currentPlayerId!;
    const before = handOf(state, current).length;
    autoPlay(state, current);
    // Hands move now: a match takes one off, taking the centre adds one.
    expect(Math.abs(handOf(state, current).length - before)).toBeLessThanOrEqual(1);
    expect(handOf(state, current).length).toBeGreaterThan(0);
    expect(state.currentPlayerId).not.toBe(current);
  });
});
