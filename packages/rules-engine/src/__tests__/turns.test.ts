import { describe, expect, it } from 'vitest';
import {
  autoPlay,
  playMatch,
  takeCenterIntoHand,
  buildDeck,
  callSkru,
  drawCard,
  getLegalActions,
  handCount,
  handOf,
  resolveDraw,
  RuleError,
  serializeFor,
  takeCenter,
  useCommand,
  useCommand,
} from '../index.js';
import { cardOf, forceNextDraw, makeGame, specialOf } from './helpers.js';

describe('deal set-up', () => {
  it('deals four cards each, peeks the two rightmost, flips one plain card', () => {
    const state = makeGame(4);
    expect(state.phase).toBe('playing');
    for (const player of state.players) {
      expect(handOf(state, player.id)).toHaveLength(4);
      expect(handOf(state, player.id).filter(Boolean)).toHaveLength(4);
      const knowledge = state.knowledge[player.id];
      expect(knowledge.map((item) => item.slotIndex).sort()).toEqual([0, 1]);
      for (const item of knowledge) expect(item.card).toEqual(handOf(state, player.id)[item.slotIndex]);
    }
    expect(state.discard).toHaveLength(1);
    expect(state.discard[0].kind).not.toBe('special');
    expect(state.deck.length).toBe(buildDeck().length - 16 - 1);
    expect(state.currentPlayerId).not.toBe(state.dealerId);
  });
});

describe('turn validation', () => {
  it('rejects a move out of turn', () => {
    const state = makeGame(4);
    const other = state.players.find((player) => player.id !== state.currentPlayerId)!;
    expect(() => drawCard(state, other.id)).toThrowError(RuleError);
    try {
      drawCard(state, other.id);
    } catch (error) {
      expect((error as RuleError).code).toBe('not_your_turn');
    }
  });

  it('rejects drawing twice in one turn', () => {
    const state = makeGame(4);
    const current = state.currentPlayerId!;
    drawCard(state, current);
    expect(() => drawCard(state, current)).toThrowError(/مسحوبة/);
  });

  it('rejects taking the center card while a drawn card is pending', () => {
    const state = makeGame(4);
    const current = state.currentPlayerId!;
    drawCard(state, current);
    expect(() => takeCenter(state, current, 0)).toThrowError(RuleError);
  });

  it('rejects an empty slot', () => {
    const state = makeGame(4);
    const current = state.currentPlayerId!;
    state.hands[current][2] = null;
    expect(() => takeCenter(state, current, 2)).toThrowError(/فاضي/);
  });

  it('rejects Skru during the first three turns of a deal', () => {
    const state = makeGame(4);
    const current = state.currentPlayerId!;
    try {
      callSkru(state, current);
    } catch (error) {
      expect((error as RuleError).code).toBe('skru_too_early');
    }
    autoPlay(state, current);
    autoPlay(state, state.currentPlayerId!);
    autoPlay(state, state.currentPlayerId!);
    expect(state.turnNumber).toBe(3);
    expect(getLegalActions(state, state.currentPlayerId!).canSkru).toBe(true);
    expect(() => callSkru(state, state.currentPlayerId!)).not.toThrow();
  });
});

describe('the three turn options', () => {
  it('replaces the center card blindly', () => {
    const state = makeGame(4);
    const current = state.currentPlayerId!;
    const top = state.discard[state.discard.length - 1];
    const old = handOf(state, current)[2];
    takeCenter(state, current, 2);
    expect(handOf(state, current)[2]).toEqual(top);
    expect(state.discard[state.discard.length - 1]).toEqual(old);
    expect(state.currentPlayerId).not.toBe(current);
  });

  it('draws then swaps with one of the four cards', () => {
    const state = makeGame(4);
    const current = state.currentPlayerId!;
    const drawn = cardOf('A');
    forceNextDraw(state, drawn);
    drawCard(state, current);
    const old = handOf(state, current)[3];
    resolveDraw(state, current, { action: 'swap', slotIndex: 3 });
    expect(handOf(state, current)[3]!.id).toBe(drawn.id);
    expect(state.discard[state.discard.length - 1]).toEqual(old);
    expect(state.knowledge[current].some((item) => item.slotIndex === 3 && item.card.id === drawn.id)).toBe(true);
  });

  it('draws then discards the drawn card', () => {
    const state = makeGame(4);
    const current = state.currentPlayerId!;
    const drawn = cardOf('K');
    forceNextDraw(state, drawn);
    drawCard(state, current);
    resolveDraw(state, current, { action: 'discard' });
    expect(state.discard[state.discard.length - 1].id).toBe(drawn.id);
    expect(handCount(state, current)).toBe(4);
  });

  it('basra throws one of your own cards away', () => {
    const state = makeGame(4);
    const current = state.currentPlayerId!;
    const basra = specialOf('basra');
    forceNextDraw(state, basra);
    drawCard(state, current);
    expect(getLegalActions(state, current).canReplica).toBe(true);
    const removed = handOf(state, current)[1];
    resolveDraw(state, current, { action: 'basra', slotIndex: 1 });
    expect(handOf(state, current)[1]).toBeNull();
    expect(handCount(state, current)).toBe(3);
    expect(state.discard.slice(-2).map((card) => card.id)).toEqual([removed!.id, basra.id]);
  });

  it('rejects basra when the drawn card is not a basra', () => {
    const state = makeGame(4);
    const current = state.currentPlayerId!;
    forceNextDraw(state, cardOf('5'));
    drawCard(state, current);
    expect(getLegalActions(state, current).canReplica).toBe(false);
    expect(() => resolveDraw(state, current, { action: 'basra', slotIndex: 0 })).toThrowError(/النسخ/);
  });
});

describe('turn model: match the centre or take it', () => {
  it('puts a matching card on the centre and shrinks the hand', () => {
    const state = makeGame(4);
    const current = state.currentPlayerId!;
    const centre = cardOf('9');
    state.discard.push(centre);
    const hand = handOf(state, current);
    hand[2] = { ...cardOf('9'), id: 'match-9' };
    const before = handCount(state, current);
    const legal = getLegalActions(state, current);
    expect(legal.canPlayMatch).toBe(true);
    expect(legal.matchingSlots).toContain(2);
    playMatch(state, current, 2);
    expect(handCount(state, current)).toBe(before - 1);
    expect(state.discard[state.discard.length - 1].id).toBe('match-9');
    expect(state.currentPlayerId).not.toBe(current);
  });

  it('rejects a card that does not match the centre', () => {
    const state = makeGame(4);
    const current = state.currentPlayerId!;
    state.discard.push(cardOf('9'));
    handOf(state, current)[0] = { ...cardOf('4'), id: 'wrong-4' };
    expect(() => playMatch(state, current, 0)).toThrowError(/مطابقة/);
  });

  it('taking the centre card grows the hand and flips the previous centre', () => {
    const state = makeGame(4);
    const current = state.currentPlayerId!;
    const below = cardOf('3');
    const centre = cardOf('K');
    state.discard.push(below, centre);
    const before = handCount(state, current);
    expect(getLegalActions(state, current).canTakeCenterIntoHand).toBe(true);
    takeCenterIntoHand(state, current);
    expect(handCount(state, current)).toBe(before + 1);
    expect(handOf(state, current).some((card) => card?.id === centre.id)).toBe(true);
    expect(state.discard[state.discard.length - 1].id).toBe(below.id);
    expect(state.currentPlayerId).not.toBe(current);
  });

  it('keeps slot knowledge lined up when a hand card leaves', () => {
    const state = makeGame(4);
    const current = state.currentPlayerId!;
    state.discard.push(cardOf('9'));
    const hand = handOf(state, current);
    hand[1] = { ...cardOf('9'), id: 'match-1' };
    hand[2] = { ...cardOf('6'), id: 'known-2' };
    state.knowledge[current] = [...(state.knowledge[current] ?? []), { playerId: current, slotIndex: 2, card: hand[2]! }];
    playMatch(state, current, 1);
    const known = state.knowledge[current].find((item) => item.card.id === 'known-2');
    expect(known?.slotIndex).toBe(1);
  });
});

describe('give cards', () => {
  it('خد وهات trades one card each way, face down', () => {
    const state = makeGame(4);
    const current = state.currentPlayerId!;
    const other = state.players.find((player) => player.id !== current)!.id;
    const takeGive = specialOf('take_give');
    forceNextDraw(state, takeGive);
    drawCard(state, current);
    const myBefore = handCount(state, current);
    const theirBefore = handCount(state, other);
    const givenCard = handOf(state, current)[0]!;
    const reveals = useCommand(state, current, { kind: 'take_give', mySlot: 0, targetPlayerId: other });
    expect(reveals).toHaveLength(0);
    expect(handCount(state, current)).toBe(myBefore);
    expect(handCount(state, other)).toBe(theirBefore);
    expect(handOf(state, other).some((card) => card?.id === givenCard.id)).toBe(true);
    expect(state.currentPlayerId).not.toBe(current);
  });

  it('خود بس hands one card over with nothing back', () => {
    const state = makeGame(4);
    const current = state.currentPlayerId!;
    const other = state.players.find((player) => player.id !== current)!.id;
    forceNextDraw(state, specialOf('give_only'));
    drawCard(state, current);
    const myBefore = handCount(state, current);
    const theirBefore = handCount(state, other);
    useCommand(state, current, { kind: 'give_only', mySlot: 0, targetPlayerId: other });
    expect(handCount(state, current)).toBe(myBefore - 1);
    expect(handCount(state, other)).toBe(theirBefore + 1);
    expect(state.currentPlayerId).not.toBe(current);
  });

  it('rejects خد وهات when the drawn card is something else', () => {
    const state = makeGame(4);
    const current = state.currentPlayerId!;
    const other = state.players.find((player) => player.id !== current)!.id;
    forceNextDraw(state, cardOf('5'));
    drawCard(state, current);
    expect(() => useCommand(state, current, { kind: 'take_give', mySlot: 0, targetPlayerId: other })).toThrowError(
      /خد وهات/,
    );
  });
});

describe('special cards', () => {
  it('7 and 8 peek at your own card', () => {
    const state = makeGame(4);
    const current = state.currentPlayerId!;
    forceNextDraw(state, cardOf('7'));
    drawCard(state, current);
    const reveals = useCommand(state, current, { kind: 'peek_own', slotIndex: 2 });
    expect(reveals).toHaveLength(1);
    expect(reveals[0].card).toEqual(handOf(state, current)[2]);
    expect(state.knowledge[current].some((item) => item.slotIndex === 2)).toBe(true);
    expect(state.currentPlayerId).not.toBe(current);
  });

  it('9 and 10 peek at another player', () => {
    const state = makeGame(4);
    const current = state.currentPlayerId!;
    const target = state.players.find((player) => player.id !== current)!;
    forceNextDraw(state, cardOf('9'));
    drawCard(state, current);
    const reveals = useCommand(state, current, { kind: 'peek_other', targetPlayerId: target.id, slotIndex: 1 });
    expect(reveals[0].playerId).toBe(target.id);
    expect(reveals[0].card).toEqual(handOf(state, target.id)[1]);
  });

  it('eye master sees one card of every other player', () => {
    const state = makeGame(4);
    const current = state.currentPlayerId!;
    forceNextDraw(state, specialOf('eye_master'));
    drawCard(state, current);
    const reveals = useCommand(state, current, { kind: 'eye_master_all' });
    expect(reveals).toHaveLength(3);
    expect(new Set(reveals.map((item) => item.playerId)).size).toBe(3);
  });

  it('eye master can see two of your own cards instead', () => {
    const state = makeGame(4);
    const current = state.currentPlayerId!;
    forceNextDraw(state, specialOf('eye_master'));
    drawCard(state, current);
    const reveals = useCommand(state, current, { kind: 'eye_master_own', slotIndices: [2, 3] });
    expect(reveals.map((item) => item.slotIndex)).toEqual([2, 3]);
  });

  it('swap exchanges a card with another player, both stay face down', () => {
    const state = makeGame(4);
    const current = state.currentPlayerId!;
    const target = state.players.find((player) => player.id !== current)!;
    const mine = handOf(state, current)[0];
    const theirs = handOf(state, target.id)[2];
    forceNextDraw(state, specialOf('swap'));
    drawCard(state, current);
    useCommand(state, current, { kind: 'swap_players', mySlot: 0, targetPlayerId: target.id, targetSlot: 2 });
    expect(handOf(state, current)[0]).toEqual(theirs);
    expect(handOf(state, target.id)[2]).toEqual(mine);
    expect(state.knowledge[current].some((item) => item.slotIndex === 0)).toBe(false);
  });

  it('rejects an effect the drawn card does not have', () => {
    const state = makeGame(4);
    const current = state.currentPlayerId!;
    const target = state.players.find((player) => player.id !== current)!;
    forceNextDraw(state, cardOf('7'));
    drawCard(state, current);
    expect(() =>
      useCommand(state, current, { kind: 'peek_other', targetPlayerId: target.id, slotIndex: 0 }),
    ).toThrowError(/خصم/);
  });
});

describe('Skru', () => {
  it('gives every other player exactly one more turn, then reveals', () => {
    const state = makeGame(4);
    for (let i = 0; i < 3; i++) autoPlay(state, state.currentPlayerId!);
    const caller = state.currentPlayerId!;
    callSkru(state, caller);
    expect(state.skruCallerId).toBe(caller);
    expect(state.turnsAfterSkru).toBe(3);
    expect(state.currentPlayerId).not.toBe(caller);

    autoPlay(state, state.currentPlayerId!);
    expect(state.turnsAfterSkru).toBe(2);
    autoPlay(state, state.currentPlayerId!);
    expect(state.turnsAfterSkru).toBe(1);
    autoPlay(state, state.currentPlayerId!);
    expect(state.phase).toBe('deal_scoring');
    expect(state.lastDealResult).not.toBeNull();
  });

  it('only accepts the first call', () => {
    const state = makeGame(4);
    for (let i = 0; i < 3; i++) autoPlay(state, state.currentPlayerId!);
    const caller = state.currentPlayerId!;
    callSkru(state, caller);
    const next = state.currentPlayerId!;
    expect(() => callSkru(state, next)).toThrowError(/سكرو/);
  });
});

describe('a player who missed the whole deal', () => {
  it('is flagged as forfeit and scored as-is instead of taking the zero', () => {
    const state = makeGame(4);
    const absent = state.players[0]; // fourth in turn order
    absent.connected = false;
    for (let i = 0; i < 3; i++) autoPlay(state, state.currentPlayerId!);
    // The disconnected player calls Skru on their turn and never plays: zero turns this deal.
    callSkru(state, absent.id);
    while (state.phase === 'playing') autoPlay(state, state.currentPlayerId!);

    expect(state.players[0].forfeitDeal).toBe(true);
    expect(state.turnsByPlayer[absent.id]).toBe(0);
    const result = state.lastDealResult!;
    const ownSum = handOf(state, absent.id).reduce((sum, card) => sum + (card ? card.value : 0), 0);
    expect(result.breakdown.winners).not.toContain(absent.id);
    // No auto-zero: their own hand is added, doubled here because their Skru call was wrong.
    expect(result.breakdown.dealScores[absent.id]).toBe(ownSum * 2);
  });
});

describe('information hiding', () => {
  it('never sends hidden cards to a player', () => {
    const state = makeGame(4);
    const viewer = state.currentPlayerId!;
    const view = serializeFor(state, viewer);
    expect(view.mySlots[0]).not.toBe('hidden');
    expect(view.mySlots[1]).not.toBe('hidden');
    expect(view.mySlots[2]).toBe('hidden');
    expect(view.mySlots[3]).toBe('hidden');
    expect(view.revealedHands).toBeNull();
    const other = state.players.find((player) => player.id !== viewer)!;
    expect(JSON.stringify(view)).not.toContain(handOf(state, other.id)[2]!.id);
  });

  it('reveals every hand once the deal is scored', () => {
    const state = makeGame(4);
    for (let i = 0; i < 3; i++) autoPlay(state, state.currentPlayerId!);
    callSkru(state, state.currentPlayerId!);
    while (state.phase === 'playing') autoPlay(state, state.currentPlayerId!);
    const view = serializeFor(state, state.players[0].id);
    expect(view.revealedHands).not.toBeNull();
    expect(Object.keys(view.revealedHands!)).toHaveLength(4);
  });
});
