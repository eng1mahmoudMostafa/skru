import { describe, expect, it } from 'vitest';
import {
  buildDeck,
  cardValue,
  handSum,
  isGameOver,
  pickWinner,
  rankPlayers,
  scoreDeal,
  scoreRound,
} from '../index.js';
import type { Card } from '../index.js';

const card = (rank: string, value: number): Card => ({
  id: `${rank}-test`,
  suit: 'hearts',
  rank,
  value,
  kind: 'number',
  label: rank,
});

describe('card values', () => {
  it('follows the value table', () => {
    expect(cardValue('A')).toBe(1);
    expect(cardValue('5')).toBe(5);
    expect(cardValue('10')).toBe(10);
    expect(cardValue('J')).toBe(10);
    expect(cardValue('Q')).toBe(10);
    expect(cardValue('K')).toBe(10);
  });

  it('builds a 52 card deck plus four of each of the seven specials', () => {
    const deck = buildDeck();
    expect(deck).toHaveLength(52 + 7 * 4);
    const specials = deck.filter((item) => item.kind === 'special');
    expect(specials).toHaveLength(28);
    for (const special of specials) {
      const expected = special.specialType === 'skru_green' ? 0 : special.specialType === 'skru_red' ? 25 : 10;
      expect(special.value).toBe(expected);
    }
  });

  it('labels the two Skru cards and بصرا separately', () => {
    const deck = buildDeck();
    const labelOf = (type: string) => deck.find((item) => item.specialType === type)?.label;
    expect(labelOf('skru_green')).toBe('سكرو خضراء');
    expect(labelOf('skru_red')).toBe('سكرو حمراء');
    expect(labelOf('basra')).toBe('بصرا');
    expect(labelOf('take_give')).toBe('خد وهات');
    expect(labelOf('give_only')).toBe('خود بس');
  });

  it('marks 7,8,9,10 as command cards', () => {
    const deck = buildDeck();
    const commands = deck.filter((item) => item.kind === 'command');
    expect(commands).toHaveLength(16);
    expect(new Set(commands.map((item) => item.rank))).toEqual(new Set(['7', '8', '9', '10']));
  });

  it('sums a hand and ignores empty slots', () => {
    expect(handSum([card('A', 1), null, card('K', 10), null])).toBe(11);
  });
});

describe('per-deal scoring', () => {
  it('gives 0 to the lowest hand and their own sum to everyone else', () => {
    const result = scoreDeal({ A: 4, B: 12, C: 8, D: 20 });
    expect(result.lowest).toBe(4);
    expect(result.winners).toEqual(['A']);
    expect(result.dealScores).toEqual({ A: 0, B: 12, C: 8, D: 20 });
  });

  it('gives 0 to every tied lowest hand', () => {
    const result = scoreDeal({ A: 6, B: 6, C: 9 });
    expect(result.winners.sort()).toEqual(['A', 'B']);
    expect(result.dealScores).toEqual({ A: 0, B: 0, C: 9 });
  });

  it('doubles a wrong Skru caller', () => {
    const result = scoreDeal({ A: 3, B: 14, C: 9 }, { skruCallerId: 'B' });
    expect(result.dealScores.B).toBe(28);
    expect(result.skruCallerDoubled).toBe(true);
    expect(result.dealScores.A).toBe(0);
  });

  it('does not double a correct Skru caller', () => {
    const result = scoreDeal({ A: 3, B: 14 }, { skruCallerId: 'A' });
    expect(result.dealScores.A).toBe(0);
    expect(result.skruCallerDoubled).toBe(false);
  });

  it('doubles every score in a double round, and the wrong call doubles on top of that', () => {
    const result = scoreDeal({ A: 4, B: 9, C: 6 }, { doubleRound: true, skruCallerId: 'B' });
    // B: 9 -> 18 for the wrong call -> 36 for the double round.
    expect(result.dealScores).toEqual({ A: 0, B: 36, C: 12 });
  });

  it('adds the silent round penalty to the talker', () => {
    const result = scoreDeal({ A: 2, B: 5 }, { silentPenalties: { B: 10 } });
    expect(result.dealScores).toEqual({ A: 0, B: 15 });
  });

  it('ranks teams by the sum of the teammates', () => {
    const groups = { A1: 'A', A2: 'A', B1: 'B', B2: 'B' };
    const result = scoreDeal({ A1: 5, A2: 4, B1: 9, B2: 8 }, { groups });
    expect(result.entitySums).toEqual({ A: 9, B: 17 });
    expect(result.dealScores).toEqual({ A1: 0, A2: 0, B1: 9, B2: 8 });
  });

  it('keeps the Skru penalty on the caller before team aggregation', () => {
    const groups = { A1: 'A', A2: 'A', B1: 'B', B2: 'B' };
    const result = scoreDeal({ A1: 2, A2: 5, B1: 1, B2: 9 }, { groups, skruCallerId: 'B1' });
    // B1 doubled to 2, so team B = 2 + 9 = 11, team A = 7
    expect(result.entitySums).toEqual({ A: 7, B: 11 });
    expect(result.dealScores).toEqual({ A1: 0, A2: 0, B1: 2, B2: 9 });
  });

  it('never auto-zeroes a player who missed the deal', () => {
    const result = scoreDeal({ A: 1, B: 7, C: 9 }, { forfeit: { A: true } });
    expect(result.winners).toEqual(['B']);
    expect(result.dealScores).toEqual({ A: 1, B: 0, C: 9 });
  });
});

describe('per-round scoring', () => {
  it('matches the worked example from the spec', () => {
    const deals = [
      { A: 0, B: 12, C: 8, D: 20 },
      { A: 5, B: 0, C: 15, D: 9 },
      { A: 10, B: 3, C: 0, D: 7 },
      { A: 2, B: 14, C: 6, D: 0 },
    ];
    const roundScores = { A: 0, B: 0, C: 0, D: 0 };
    for (const deal of deals) {
      for (const playerId of Object.keys(deal)) {
        roundScores[playerId as keyof typeof roundScores] += deal[playerId as keyof typeof deal];
      }
    }
    expect(roundScores).toEqual({ A: 17, B: 29, C: 29, D: 36 });

    const result = scoreRound(roundScores);
    expect(result.lowest).toBe(17);
    expect(result.winners).toEqual(['A']);
    expect(result.added).toEqual({ A: 0, B: 29, C: 29, D: 36 });

    const totals = { A: 0, B: 29, C: 29, D: 36 };
    expect(pickWinner(totals)).toBe('A');
    expect(rankPlayers(totals)).toEqual(['A', 'B', 'C', 'D']);
  });

  it('gives 0 to tied teams', () => {
    const groups = { A1: 'A', A2: 'A', B1: 'B', B2: 'B' };
    const result = scoreRound({ A1: 10, A2: 10, B1: 12, B2: 8 }, groups);
    expect(result.entitySums).toEqual({ A: 20, B: 20 });
    expect(result.added).toEqual({ A1: 0, A2: 0, B1: 0, B2: 0 });
  });
});

describe('game end', () => {
  it('ends when any total reaches the threshold and the lowest total wins', () => {
    const totals = { A: 42, B: 101, C: 60 };
    expect(isGameOver(totals, 100)).toBe(true);
    expect(isGameOver(totals, 200)).toBe(false);
    expect(pickWinner(totals)).toBe('A');
  });
});
