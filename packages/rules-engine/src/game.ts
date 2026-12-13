import { buildDeck, commandOf, isCommandCard } from './cards.js';
import { nextRandom, randomInt, shuffle } from './rng.js';
import { handSum, isGameOver, pickWinner, rankPlayers, scoreDeal, scoreRound } from './scoring.js';
import {
  DEFAULT_SETTINGS,
  RuleError,
  type Card,
  type DealResult,
  type GameMode,
  type GameState,
  type LegalActions,
  type LogEntry,
  type LogKind,
  type PeekReveal,
  type Phase,
  type PlayerState,
  type RoomSettings,
  type RoundResult,
} from './types.js';

export const DEALS_PER_ROUND = 4;
export const SILENT_ROUND_PENALTY = 10;
export const SKRU_MIN_TURNS = 3;

export interface PlayerSeed {
  id: string;
  nickname: string;
  avatar: string;
  team?: string | null;
  seat?: number;
  isBot?: boolean;
}

export interface CreateGameOptions {
  code: string;
  mode: GameMode;
  settings?: Partial<RoomSettings>;
  players: PlayerSeed[];
  seed?: number;
}

function teamForSeat(mode: GameMode, seat: number, teams: number): string | null {
  if (mode !== 'teams') return null;
  const letters = ['A', 'B', 'C'];
  return letters[seat % teams];
}

export function createGame(options: CreateGameOptions): GameState {
  const settings: RoomSettings = { ...DEFAULT_SETTINGS, ...options.settings, dealsPerRound: DEALS_PER_ROUND };
  const teamCount = options.mode === 'teams' ? Math.max(2, Math.round(options.players.length / 2)) : 0;
  const players: PlayerState[] = options.players
    .map((seed, index) => ({
      id: seed.id,
      nickname: seed.nickname,
      avatar: seed.avatar,
      seat: seed.seat ?? index,
      team: seed.team ?? teamForSeat(options.mode, seed.seat ?? index, teamCount),
      ready: false,
      connected: true,
      score: 0,
      roundScore: 0,
      dealScore: 0,
      forfeitDeal: false,
      isBot: seed.isBot,
    }))
    .sort((a, b) => a.seat - b.seat);

  const state: GameState = {
    code: options.code,
    mode: options.mode,
    settings,
    players,
    phase: 'lobby',
    round: 1,
    dealInRound: 1,
    dealerId: players[0].id,
    currentPlayerId: null,
    turnNumber: 0,
    skruCallerId: null,
    turnsAfterSkru: null,
    deck: [],
    discard: [],
    hands: {},
    pendingDraw: null,
    knowledge: {},
    dealScores: {},
    roundScores: {},
    totals: Object.fromEntries(players.map((player) => [player.id, 0])),
    scoreHistory: {},
    silentViolations: [],
    turnsByPlayer: {},
    lastDealResult: null,
    lastRoundResult: null,
    winnerId: null,
    ranking: [],
    log: [],
    logSeq: 0,
    rngState: (options.seed ?? Date.now()) >>> 0,
    createdAt: Date.now(),
  };
  addLog(state, 'system', `تم إنشاء الغرفة ${state.code}`);
  return state;
}

/* ------------------------------------------------------------------ helpers */

export function playerById(state: GameState, playerId: string): PlayerState {
  const player = state.players.find((candidate) => candidate.id === playerId);
  if (!player) throw new RuleError('unknown_player', 'لاعب غير معروف');
  return player;
}

export function addLog(state: GameState, kind: LogKind, text: string, playerId?: string, targetId?: string): LogEntry {
  const entry: LogEntry = { id: ++state.logSeq, at: Date.now(), kind, text, playerId, targetId };
  state.log.push(entry);
  if (state.log.length > 250) state.log.splice(0, state.log.length - 250);
  return entry;
}

function assertPhase(state: GameState, phase: Phase) {
  if (state.phase !== phase) throw new RuleError('wrong_phase', `المرحلة الحالية ${state.phase}`);
}

function assertTurn(state: GameState, playerId: string) {
  assertPhase(state, 'playing');
  if (state.currentPlayerId !== playerId) throw new RuleError('not_your_turn', 'مش دورك');
}

function orderedPlayers(state: GameState): PlayerState[] {
  return state.players.slice().sort((a, b) => a.seat - b.seat);
}

/** Everyone after `playerId` in seat order, wrapping around. */
function playersAfter(state: GameState, playerId: string): PlayerState[] {
  const ordered = orderedPlayers(state);
  const index = ordered.findIndex((player) => player.id === playerId);
  return [...ordered.slice(index + 1), ...ordered.slice(0, index + 1)].filter((player) => player.id !== playerId);
}

function nextActivePlayer(state: GameState, playerId: string): string | null {
  for (const player of playersAfter(state, playerId)) {
    const hand = state.hands[player.id];
    if (hand && hand.some((card) => card !== null)) return player.id;
  }
  return null;
}

export function handOf(state: GameState, playerId: string): (Card | null)[] {
  return state.hands[playerId] ?? [null, null, null, null];
}

export function handCount(state: GameState, playerId: string): number {
  return handOf(state, playerId).filter((card) => card !== null).length;
}

function groupsOf(state: GameState): Record<string, string> | undefined {
  if (state.mode !== 'teams') return undefined;
  const groups: Record<string, string> = {};
  for (const player of state.players) groups[player.id] = player.team ?? player.id;
  return groups;
}

function ensureDrawPile(state: GameState) {
  if (state.deck.length > 0) return;
  if (state.discard.length <= 1) throw new RuleError('deck_exhausted', 'مفيش ورق للسحب');
  const top = state.discard[state.discard.length - 1];
  const rest = state.discard.slice(0, -1);
  state.deck = shuffle(rest, state);
  state.discard = [top];
  addLog(state, 'system', 'خلص ورق السحب، اتخلط ورق الأرض من تاني');
}

function recordKnowledge(state: GameState, playerId: string, reveal: PeekReveal) {
  const list = state.knowledge[playerId] ?? [];
  const existing = list.findIndex((item) => item.playerId === reveal.playerId && item.slotIndex === reveal.slotIndex);
  if (existing >= 0) list[existing] = reveal;
  else list.push(reveal);
  state.knowledge[playerId] = list;
}

/* -------------------------------------------------------------- deal set-up */

export function startDeal(state: GameState) {
  const deck = shuffle(buildDeck(), state);
  state.deck = deck;
  state.discard = [];
  state.hands = {};
  state.knowledge = {};
  state.pendingDraw = null;
  state.skruCallerId = null;
  state.turnsAfterSkru = null;
  state.turnNumber = 0;
  state.silentViolations = [];
  state.turnsByPlayer = Object.fromEntries(state.players.map((player) => [player.id, 0]));
  state.lastDealResult = null;
  state.phase = 'dealing';

  for (const player of state.players) {
    state.hands[player.id] = [null, null, null, null];
    player.dealScore = 0;
    player.forfeitDeal = false;
  }

  // Cards go round starting with the player to the dealer's left; the dealer is last.
  const dealOrder = [...playersAfter(state, state.dealerId), playerById(state, state.dealerId)];
  const firstPlayer = dealOrder[0];
  for (let slot = 0; slot < 4; slot++) {
    for (const player of dealOrder) {
      const card = state.deck.pop();
      if (!card) throw new RuleError('deck_exhausted', 'الورق مش كفاية');
      state.hands[player.id][slot] = card;
    }
  }

  // The two rightmost cards of each hand are shown once at the start of the deal.
  // Slot 0 is the rightmost card from the owner's point of view.
  for (const player of state.players) {
    for (const slotIndex of [0, 1]) {
      const card = state.hands[player.id][slotIndex];
      if (card) recordKnowledge(state, player.id, { playerId: player.id, slotIndex, card });
    }
  }

  // Flip the first plain card to start the discard pile; command cards go back under the deck.
  let guard = 0;
  while (state.discard.length === 0) {
    const card = state.deck.pop();
    if (!card) throw new RuleError('deck_exhausted', 'الورق مش كفاية');
    if (isCommandCard(card) || card.value < 0) {
      state.deck.unshift(card);
      guard += 1;
      if (guard > 80) {
        state.discard.push(card);
      }
      continue;
    }
    state.discard.push(card);
  }

  state.currentPlayerId = firstPlayer.id;
  state.phase = 'playing';
  addLog(
    state,
    'deal_start',
    `توزيعة ${state.dealInRound}/4 — الجولة ${state.round}. الدور على ${firstPlayer.nickname}`,
  );
}

/* ---------------------------------------------------------------- turn moves */

export function getLegalActions(state: GameState, playerId: string): LegalActions {
  const isTurn = state.phase === 'playing' && state.currentPlayerId === playerId;
  const pending = state.pendingDraw && state.pendingDraw.playerId === playerId ? state.pendingDraw : null;
  return {
    canDraw: isTurn && !pending,
    canTakeCenter: isTurn && !pending && state.discard.length > 0,
    canReplica: Boolean(pending && pending.card.specialType === 'basra'),
    canSkru: isTurn && !pending && !state.skruCallerId && state.turnNumber >= SKRU_MIN_TURNS,
    canPlayMatch: isTurn && !pending && matchingSlots(state, playerId).length > 0,
    canTakeCenterIntoHand: isTurn && !pending && state.discard.length > 0,
    matchingSlots: isTurn && !pending ? matchingSlots(state, playerId) : [],
    awaitingResolution: Boolean(pending),
    pendingCardIsCommand: Boolean(pending && isCommandCard(pending.card)),
  };
}

export function drawCard(state: GameState, playerId: string): Card {
  assertTurn(state, playerId);
  if (state.pendingDraw) throw new RuleError('already_drew', 'عندك ورقة مسحوبة لازم تحلها الأول');
  ensureDrawPile(state);
  const card = state.deck.pop();
  if (!card) throw new RuleError('deck_exhausted', 'مفيش ورق للسحب');
  state.pendingDraw = { playerId, card };
  const player = playerById(state, playerId);
  addLog(state, 'turn_draw', `${player.nickname} سحب ورقة من كومة السحب`, playerId);
  return card;
}

export type ResolveAction =
  | { action: 'swap'; slotIndex: number }
  | { action: 'discard' }
  | { action: 'basra'; slotIndex: number };

export function resolveDraw(state: GameState, playerId: string, move: ResolveAction): void {
  assertTurn(state, playerId);
  const pending = state.pendingDraw;
  if (!pending || pending.playerId !== playerId) throw new RuleError('nothing_drawn', 'مفيش ورقة مسحوبة');
  const player = playerById(state, playerId);
  const hand = handOf(state, playerId);

  if (move.action === 'swap') {
    assertSlot(hand, move.slotIndex);
    const old = hand[move.slotIndex];
    hand[move.slotIndex] = pending.card;
    if (old) state.discard.push(old);
    // The player now knows the card they put down.
    recordKnowledge(state, playerId, { playerId, slotIndex: move.slotIndex, card: pending.card });
    addLog(state, 'turn_swap', `${player.nickname} بدّل ورقة مسحوبة مع بطاقة رقم ${move.slotIndex + 1}`, playerId);
  } else if (move.action === 'discard') {
    state.discard.push(pending.card);
    addLog(state, 'turn_discard', `${player.nickname} رمى الورقة المسحوبة على الأرض`, playerId);
  } else {
    if (pending.card.specialType !== 'basra') throw new RuleError('not_basra', 'النسخ متاح بس لو سحبت بطاقة بصرا');
    assertSlot(hand, move.slotIndex);
    const removed = hand[move.slotIndex];
    hand[move.slotIndex] = null;
    if (removed) state.discard.push(removed);
    state.discard.push(pending.card);
    state.knowledge[playerId] = (state.knowledge[playerId] ?? []).filter(
      (item) => !(item.playerId === playerId && item.slotIndex === move.slotIndex),
    );
    addLog(state, 'turn_basra', `${player.nickname} رمى بطاقة من إيده بالنسخة (بقى عنده ${handCount(state, playerId)})`, playerId);
  }

  state.pendingDraw = null;
  endTurn(state, playerId);
}

function assertSlot(hand: (Card | null)[], slotIndex: number) {
  if (!Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex > 3) {
    throw new RuleError('bad_slot', 'بطاقة غير موجودة');
  }
  if (!hand[slotIndex]) throw new RuleError('empty_slot', 'المكان ده فاضي');
}

export function takeCenter(state: GameState, playerId: string, slotIndex: number): void {
  assertTurn(state, playerId);
  if (state.pendingDraw) throw new RuleError('resolve_draw_first', 'لازم تحل الورقة المسحوبة الأول');
  const top = state.discard[state.discard.length - 1];
  if (!top) throw new RuleError('no_center_card', 'مفيش بطاقة على الأرض');
  const player = playerById(state, playerId);
  const hand = handOf(state, playerId);
  assertSlot(hand, slotIndex);
  const old = hand[slotIndex];
  hand[slotIndex] = top;
  state.discard[state.discard.length - 1] = old as Card;
  recordKnowledge(state, playerId, { playerId, slotIndex, card: top });
  addLog(state, 'turn_center', `${player.nickname} خد البطاقة المركزية وبدّلها بدون ما يشوف القديمة`, playerId);
  endTurn(state, playerId);
}


/**
 * Remove one card from a hand and keep slot-based knowledge lined up.
 *
 * Hands are not fixed at four any more: they grow when a player takes the centre card
 * and shrink when a card goes down on the centre, so removing a slot shifts the slots
 * after it. Every viewer's knowledge of that hand is re-keyed with it.
 */
function removeFromHand(state: GameState, playerId: string, slotIndex: number): Card {
  const hand = handOf(state, playerId);
  const card = hand[slotIndex];
  if (!card) throw new RuleError('empty_slot', 'المكان ده فاضي');
  hand.splice(slotIndex, 1);
  state.hands[playerId] = hand;
  for (const viewer of Object.keys(state.knowledge)) {
    state.knowledge[viewer] = (state.knowledge[viewer] ?? [])
      .filter((item) => !(item.playerId === playerId && item.slotIndex === slotIndex))
      .map((item) =>
        item.playerId === playerId && item.slotIndex > slotIndex ? { ...item, slotIndex: item.slotIndex - 1 } : item,
      );
  }
  return card;
}

/** Slots in this player's hand that match the centre card's rank. */
export function matchingSlots(state: GameState, playerId: string): number[] {
  const top = state.discard[state.discard.length - 1];
  if (!top || !top.rank) return [];
  return handOf(state, playerId)
    .map((card, index) => (card && card.kind !== 'special' && card.rank === top.rank ? index : -1))
    .filter((index) => index >= 0);
}

/** Put a matching card from the hand on the centre pile; the hand shrinks by one. */
export function playMatch(state: GameState, playerId: string, slotIndex: number): Card {
  assertTurn(state, playerId);
  if (state.pendingDraw) throw new RuleError('resolve_draw_first', 'لازم تحل الورقة المسحوبة الأول');
  const top = state.discard[state.discard.length - 1];
  if (!top) throw new RuleError('no_center_card', 'مفيش بطاقة على الأرض');
  const player = playerById(state, playerId);
  const hand = handOf(state, playerId);
  const card = hand[slotIndex];
  if (!card) throw new RuleError('empty_slot', 'المكان ده فاضي');
  if (!top.rank || card.kind === 'special' || card.rank !== top.rank) {
    throw new RuleError('no_match', 'البطاقة دي مش مطابقة للبطاقة المركزية');
  }
  removeFromHand(state, playerId, slotIndex);
  state.discard.push(card);
  addLog(
    state,
    'turn_match',
    `${player.nickname} نزّل ${card.label} على المركزية (بقى معاه ${handCount(state, playerId)} ورقات)`,
    playerId,
  );
  endTurn(state, playerId);
  return card;
}

/** Take the centre card into the hand; the hand grows by one. */
export function takeCenterIntoHand(state: GameState, playerId: string): Card {
  assertTurn(state, playerId);
  if (state.pendingDraw) throw new RuleError('resolve_draw_first', 'لازم تحل الورقة المسحوبة الأول');
  const top = state.discard.pop();
  if (!top) throw new RuleError('no_center_card', 'مفيش بطاقة على الأرض');
  const player = playerById(state, playerId);
  const hand = handOf(state, playerId);
  hand.push(top);
  state.hands[playerId] = hand;
  recordKnowledge(state, playerId, { playerId, slotIndex: hand.length - 1, card: top });
  addLog(
    state,
    'turn_take_center',
    `${player.nickname} خد البطاقة المركزية في إيده (بقى معاه ${handCount(state, playerId)} ورقات)`,
    playerId,
  );
  endTurn(state, playerId);
  return top;
}

export type CommandEffect =
  | { kind: 'peek_own'; slotIndex: number }
  | { kind: 'peek_other'; targetPlayerId: string; slotIndex: number }
  | { kind: 'eye_master_all' }
  | { kind: 'eye_master_own'; slotIndices: [number, number] }
  | { kind: 'swap_players'; mySlot: number; targetPlayerId: string; targetSlot: number }
  | { kind: 'take_give'; mySlot: number; targetPlayerId: string }
  | { kind: 'give_only'; mySlot: number; targetPlayerId: string };

export function useCommand(state: GameState, playerId: string, effect: CommandEffect): PeekReveal[] {
  assertTurn(state, playerId);
  const pending = state.pendingDraw;
  if (!pending || pending.playerId !== playerId) throw new RuleError('nothing_drawn', 'مفيش ورقة مسحوبة');
  const card = pending.card;
  const player = playerById(state, playerId);
  const hand = handOf(state, playerId);
  const reveals: PeekReveal[] = [];

  switch (effect.kind) {
    case 'peek_own': {
      if (commandOf(card) !== 'peek_own') throw new RuleError('wrong_command', 'البطاقة دي مش بتخليك تشوف بطاقتك');
      assertSlot(hand, effect.slotIndex);
      const reveal = { playerId, slotIndex: effect.slotIndex, card: hand[effect.slotIndex] as Card };
      recordKnowledge(state, playerId, reveal);
      reveals.push(reveal);
      addLog(state, 'peek_own', `${player.nickname} بص على بطاقة من عنده (${card.rank ?? 'أمر'})`, playerId);
      break;
    }
    case 'peek_other': {
      if (commandOf(card) !== 'peek_other') throw new RuleError('wrong_command', 'البطاقة دي مش بتخليك تشوف بطاقة خصم');
      if (effect.targetPlayerId === playerId) throw new RuleError('bad_target', 'اختار لاعب تاني');
      const targetHand = handOf(state, effect.targetPlayerId);
      assertSlot(targetHand, effect.slotIndex);
      const reveal = { playerId: effect.targetPlayerId, slotIndex: effect.slotIndex, card: targetHand[effect.slotIndex] as Card };
      recordKnowledge(state, playerId, reveal);
      reveals.push(reveal);
      const target = playerById(state, effect.targetPlayerId);
      addLog(state, 'peek_other', `${player.nickname} بص على بطاقة عند ${target.nickname}`, playerId, target.id);
      break;
    }
    case 'eye_master_all': {
      if (card.specialType !== 'eye_master') throw new RuleError('wrong_command', 'دي مش بطاقة عين سيد');
      for (const other of state.players) {
        if (other.id === playerId) continue;
        const otherHand = handOf(state, other.id);
        const occupied = otherHand.map((item, index) => (item ? index : -1)).filter((index) => index >= 0);
        if (occupied.length === 0) continue;
        const slotIndex = occupied[randomInt(state, occupied.length)];
        const reveal = { playerId: other.id, slotIndex, card: otherHand[slotIndex] as Card };
        recordKnowledge(state, playerId, reveal);
        reveals.push(reveal);
      }
      addLog(state, 'eye_master', `${player.nickname} لعب عين سيد وشاف بطاقة من كل لاعب`, playerId);
      break;
    }
    case 'eye_master_own': {
      if (card.specialType !== 'eye_master') throw new RuleError('wrong_command', 'دي مش بطاقة عين سيد');
      for (const slotIndex of effect.slotIndices) {
        assertSlot(hand, slotIndex);
        const reveal = { playerId, slotIndex, card: hand[slotIndex] as Card };
        recordKnowledge(state, playerId, reveal);
        reveals.push(reveal);
      }
      addLog(state, 'eye_master', `${player.nickname} لعب عين سيد وشاف بطاقتين من عنده`, playerId);
      break;
    }
    case 'swap_players': {
      if (card.specialType !== 'swap') throw new RuleError('wrong_command', 'دي مش بطاقة مبادلة');
      if (effect.targetPlayerId === playerId) throw new RuleError('bad_target', 'اختار لاعب تاني');
      const targetHand = handOf(state, effect.targetPlayerId);
      assertSlot(hand, effect.mySlot);
      assertSlot(targetHand, effect.targetSlot);
      const mine = hand[effect.mySlot] as Card;
      const theirs = targetHand[effect.targetSlot] as Card;
      hand[effect.mySlot] = theirs;
      targetHand[effect.targetSlot] = mine;
      state.knowledge[playerId] = (state.knowledge[playerId] ?? []).filter(
        (item) =>
          !(item.playerId === playerId && item.slotIndex === effect.mySlot) &&
          !(item.playerId === effect.targetPlayerId && item.slotIndex === effect.targetSlot),
      );
      const target = playerById(state, effect.targetPlayerId);
      addLog(state, 'swap_players', `${player.nickname} عمل مبادلة عمياني مع ${target.nickname}`, playerId, target.id);
      break;
    }
    case 'take_give': {
      if (card.specialType !== 'take_give') throw new RuleError('wrong_command', 'دي مش بطاقة خد وهات');
      if (effect.targetPlayerId === playerId) throw new RuleError('bad_target', 'اختار لاعب تاني');
      const targetHand = handOf(state, effect.targetPlayerId);
      const given = removeFromHand(state, playerId, effect.mySlot);
      const target = playerById(state, effect.targetPlayerId);
      // Nobody sees the values: the card you take back is picked at random from their hand.
      const takenIndex = targetHand.length > 0 ? randomInt(state, targetHand.length) : -1;
      const taken = takenIndex >= 0 ? (removeFromHand(state, effect.targetPlayerId, takenIndex) as Card) : null;
      const myHand = handOf(state, playerId);
      if (taken) myHand.push(taken);
      targetHand.push(given);
      state.hands[playerId] = myHand;
      state.hands[effect.targetPlayerId] = targetHand;
      addLog(
        state,
        'turn_give',
        `${player.nickname} عمل خد وهات مع ${target.nickname}: ادّاه ورقة وخد منه ورقة، الاتنين مقفولين`,
        playerId,
        target.id,
      );
      break;
    }
    case 'give_only': {
      if (card.specialType !== 'give_only') throw new RuleError('wrong_command', 'دي مش بطاقة خود بس');
      if (effect.targetPlayerId === playerId) throw new RuleError('bad_target', 'اختار لاعب تاني');
      const given = removeFromHand(state, playerId, effect.mySlot);
      const targetHand = handOf(state, effect.targetPlayerId);
      targetHand.push(given);
      state.hands[effect.targetPlayerId] = targetHand;
      const target = playerById(state, effect.targetPlayerId);
      addLog(state, 'turn_give', `${player.nickname} ادّى ورقة من عنده لـ ${target.nickname}`, playerId, target.id);
      break;
    }
    default:
      throw new RuleError('unknown_effect', 'أمر غير معروف');
  }

  state.discard.push(card);
  state.pendingDraw = null;
  endTurn(state, playerId);
  return reveals;
}

export function callSkru(state: GameState, playerId: string): void {
  assertTurn(state, playerId);
  if (state.pendingDraw) throw new RuleError('resolve_draw_first', 'لازم تحل الورقة المسحوبة الأول');
  if (state.skruCallerId) throw new RuleError('skru_already_called', 'سكرو اتقال في التوزيعة دي');
  if (state.turnNumber < SKRU_MIN_TURNS) {
    throw new RuleError('skru_too_early', 'مينفعش تقول سكرو في أول ٣ أدوار من التوزيعة');
  }
  const player = playerById(state, playerId);
  state.skruCallerId = playerId;
  state.turnsAfterSkru = state.players.filter(
    (other) => other.id !== playerId && handOf(state, other.id).some((card) => card !== null),
  ).length;
  addLog(state, 'skru', `${player.nickname} قال سكرو! كل لاعب عنده دور أخير واحد`, playerId);
  if (state.turnsAfterSkru <= 0) {
    finishDeal(state);
    return;
  }
  state.currentPlayerId = nextActivePlayer(state, playerId);
  if (!state.currentPlayerId) finishDeal(state);
}

function endTurn(state: GameState, playerId: string) {
  state.pendingDraw = null;
  state.turnNumber += 1;
  state.turnsByPlayer[playerId] = (state.turnsByPlayer[playerId] ?? 0) + 1;

  if (state.skruCallerId && playerId !== state.skruCallerId && state.turnsAfterSkru !== null) {
    state.turnsAfterSkru -= 1;
    if (state.turnsAfterSkru <= 0) {
      finishDeal(state);
      return;
    }
  }

  if (handCount(state, playerId) === 0) {
    addLog(state, 'system', `${playerById(state, playerId).nickname} خلص ورق إيده — التوزيعة بتنتهي`, playerId);
    finishDeal(state);
    return;
  }

  const next = nextActivePlayer(state, playerId);
  if (!next) {
    finishDeal(state);
    return;
  }
  state.currentPlayerId = next;
}

/** Safe turn for a timeout or a disconnected player: draw, then throw it away. */
export function autoPlay(state: GameState, playerId: string): void {
  if (state.phase !== 'playing' || state.currentPlayerId !== playerId) return;
  const player = playerById(state, playerId);
  addLog(state, 'timeout', `${player.nickname} مسكش دوره، اتلعب دوره تلقائي`, playerId);
  if (state.pendingDraw && state.pendingDraw.playerId === playerId) {
    resolveDraw(state, playerId, { action: 'discard' });
    return;
  }
  // The turn model: match the centre when you can, otherwise take the centre card.
  const matches = matchingSlots(state, playerId);
  if (matches.length > 0) {
    playMatch(state, playerId, matches[0]);
    return;
  }
  if (state.discard.length > 0) {
    takeCenterIntoHand(state, playerId);
    return;
  }
  drawCard(state, playerId);
  resolveDraw(state, playerId, { action: 'discard' });
}

/* --------------------------------------------------------------- scoring end */

function finishDeal(state: GameState) {
  const playerIds = state.players.map((player) => player.id);
  const handSums: Record<string, number> = {};
  for (const playerId of playerIds) handSums[playerId] = handSum(handOf(state, playerId));

  const silentPenalties: Record<string, number> = {};
  if (state.settings.silentRound) {
    for (const playerId of state.silentViolations) silentPenalties[playerId] = SILENT_ROUND_PENALTY;
  }
  // A player who was disconnected for the whole deal is scored as-is: no auto-zero.
  const forfeit: Record<string, boolean> = {};
  for (const player of state.players) {
    const missed = !player.connected && (state.turnsByPlayer[player.id] ?? 0) === 0;
    player.forfeitDeal = missed;
    forfeit[player.id] = missed;
  }

  const breakdown = scoreDeal(handSums, {
    skruCallerId: state.skruCallerId,
    doubleRound: state.settings.doubleRound,
    silentPenalties,
    groups: groupsOf(state),
    forfeit,
  });

  for (const player of state.players) {
    player.dealScore = breakdown.dealScores[player.id] ?? 0;
    player.roundScore += player.dealScore;
  }
  state.dealScores = breakdown.dealScores;
  state.roundScores = Object.fromEntries(state.players.map((player) => [player.id, player.roundScore]));

  const handsSnapshot: Record<string, (Card | null)[]> = {};
  for (const playerId of playerIds) handsSnapshot[playerId] = handOf(state, playerId).slice();

  const dealResult: DealResult = {
    dealNumber: state.dealInRound,
    roundNumber: state.round,
    breakdown,
    hands: handsSnapshot,
  };
  state.lastDealResult = dealResult;
  state.pendingDraw = null;
  state.currentPlayerId = null;

  const historyRound = (state.scoreHistory[String(state.round)] ??= {});
  historyRound[String(state.dealInRound)] = { ...breakdown.dealScores };

  const winnerNames = breakdown.winners.map((id) => playerById(state, id).nickname).join(' و ');
  addLog(
    state,
    'deal_end',
    `خلصت التوزيعة ${state.dealInRound}/4 — أقل مجموع: ${winnerNames || 'لا أحد'} (${breakdown.lowest})`,
  );

  if (state.dealInRound >= DEALS_PER_ROUND) {
    finishRound(state);
  } else {
    state.phase = 'deal_scoring';
  }
}

function finishRound(state: GameState) {
  const roundScores: Record<string, number> = {};
  for (const player of state.players) roundScores[player.id] = player.roundScore;

  const breakdown = scoreRound(roundScores, groupsOf(state));
  for (const player of state.players) {
    player.score += breakdown.added[player.id] ?? 0;
    player.dealScore = 0;
    player.roundScore = 0;
  }
  state.totals = Object.fromEntries(state.players.map((player) => [player.id, player.score]));
  state.roundScores = roundScores;

  const roundResult: RoundResult = {
    roundNumber: state.round,
    breakdown,
    totals: { ...state.totals },
  };
  state.lastRoundResult = roundResult;

  const winnerNames = breakdown.winners.map((id) => playerById(state, id).nickname).join(' و ');
  addLog(state, 'round_end', `خلصت الجولة ${state.round} — الفايز: ${winnerNames || 'لا أحد'}`);

  if (isGameOver(state.totals, state.settings.threshold)) {
    state.ranking = rankPlayers(state.totals);
    state.winnerId = pickWinner(state.totals);
    state.phase = 'ended';
    addLog(
      state,
      'game_end',
      `خلصت اللعبة — الفايز ${state.winnerId ? playerById(state, state.winnerId).nickname : 'لا أحد'}`,
    );
  } else {
    state.phase = 'round_summary';
  }
}

/** Move on from the deal summary (deals 1-3) or from the round summary (after deal 4). */
export function advance(state: GameState): void {
  if (state.phase === 'deal_scoring') {
    state.dealInRound += 1;
    state.dealerId = nextDealer(state);
    startDeal(state);
    return;
  }
  if (state.phase === 'round_summary') {
    state.round += 1;
    state.dealInRound = 1;
    state.dealerId = nextDealer(state);
    for (const player of state.players) {
      player.dealScore = 0;
      player.roundScore = 0;
    }
    startDeal(state);
    return;
  }
  throw new RuleError('nothing_to_advance', 'مفيش حاجة مستنية تكمل');
}

function nextDealer(state: GameState): string {
  const ordered = orderedPlayers(state);
  const index = ordered.findIndex((player) => player.id === state.dealerId);
  return ordered[(index + 1) % ordered.length].id;
}

export function startGame(state: GameState): void {
  if (state.phase !== 'lobby') throw new RuleError('already_started', 'اللعبة بدأت بالفعل');
  if (state.players.length < 2) throw new RuleError('not_enough_players', 'محتاج لاعبين على الأقل');
  state.round = 1;
  state.dealInRound = 1;
  for (const player of state.players) {
    player.score = 0;
    player.roundScore = 0;
    player.dealScore = 0;
  }
  state.totals = Object.fromEntries(state.players.map((player) => [player.id, 0]));
  state.scoreHistory = {};
  state.ranking = [];
  state.winnerId = null;
  startDeal(state);
}

/* ------------------------------------------------------------ serialization */

export interface PublicPlayer {
  id: string;
  nickname: string;
  avatar: string;
  seat: number;
  team: string | null;
  ready: boolean;
  connected: boolean;
  score: number;
  roundScore: number;
  dealScore: number;
  handCount: number;
  forfeitDeal: boolean;
  isBot?: boolean;
}

export interface SerializedState {
  code: string;
  /** Who this snapshot was built for. */
  viewerId: string;
  mode: GameMode;
  settings: RoomSettings;
  phase: Phase;
  round: number;
  dealInRound: number;
  dealerId: string;
  currentPlayerId: string | null;
  turnNumber: number;
  skruCallerId: string | null;
  turnsAfterSkru: number | null;
  players: PublicPlayer[];
  deckCount: number;
  discardTop: Card | null;
  discardCount: number;
  /** The viewer's four slots: null = empty, 'hidden' = face down, Card = known to the viewer. */
  mySlots: (null | 'hidden' | Card)[];
  myKnowledge: PeekReveal[];
  pendingDrawnCard: Card | null;
  legal: LegalActions;
  revealedHands: Record<string, (Card | null)[]> | null;
  lastDealResult: DealResult | null;
  lastRoundResult: RoundResult | null;
  winnerId: string | null;
  ranking: string[];
  log: LogEntry[];
  totals: Record<string, number>;
  scoreHistory: Record<string, Record<string, Record<string, number>>>;
}

const REVEAL_PHASES: Phase[] = ['deal_scoring', 'round_summary', 'ended'];

export function serializeFor(state: GameState, viewerId: string): SerializedState {
  const revealed = REVEAL_PHASES.includes(state.phase);
  const myHand = handOf(state, viewerId);
  const knowledge = state.knowledge[viewerId] ?? [];
  const mySlots: (null | 'hidden' | Card)[] = myHand.map((card, slotIndex) => {
    if (!card) return null;
    const known = knowledge.find((item) => item.playerId === viewerId && item.slotIndex === slotIndex);
    return known ? known.card : 'hidden';
  });

  const revealedHands: Record<string, (Card | null)[]> | null = revealed
    ? Object.fromEntries(state.players.map((player) => [player.id, handOf(state, player.id).slice()]))
    : null;

  return {
    code: state.code,
    viewerId,
    mode: state.mode,
    settings: state.settings,
    phase: state.phase,
    round: state.round,
    dealInRound: state.dealInRound,
    dealerId: state.dealerId,
    currentPlayerId: state.currentPlayerId,
    turnNumber: state.turnNumber,
    skruCallerId: state.skruCallerId,
    turnsAfterSkru: state.turnsAfterSkru,
    players: state.players.map((player) => ({
      id: player.id,
      nickname: player.nickname,
      avatar: player.avatar,
      seat: player.seat,
      team: player.team,
      ready: player.ready,
      connected: player.connected,
      score: player.score,
      roundScore: player.roundScore,
      dealScore: player.dealScore,
      handCount: handCount(state, player.id),
      forfeitDeal: player.forfeitDeal,
      isBot: player.isBot,
    })),
    deckCount: state.deck.length,
    discardTop: state.discard.length > 0 ? state.discard[state.discard.length - 1] : null,
    discardCount: state.discard.length,
    mySlots,
    myKnowledge: knowledge.slice(),
    pendingDrawnCard:
      state.pendingDraw && state.pendingDraw.playerId === viewerId ? state.pendingDraw.card : null,
    legal: getLegalActions(state, viewerId),
    revealedHands,
    lastDealResult: state.lastDealResult,
    lastRoundResult: state.lastRoundResult,
    winnerId: state.winnerId,
    ranking: state.ranking,
    log: state.log.slice(-60),
    totals: { ...state.totals },
    scoreHistory: state.scoreHistory,
  };
}

/** Chat during a silent round costs the sender 10 points. */
export function noteSilentViolation(state: GameState, playerId: string) {
  if (!state.settings.silentRound || state.phase !== 'playing') return;
  if (!state.silentViolations.includes(playerId)) {
    state.silentViolations.push(playerId);
    addLog(state, 'penalty', `${playerById(state, playerId).nickname} اتكلم في جولة صامتة: +${SILENT_ROUND_PENALTY}`, playerId);
  }
}
