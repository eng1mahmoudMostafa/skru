import type { Card, SpecialType, Suit } from './types.js';

/**
 * Card value table.
 *
 * Verified sources (see RULES_RESEARCH.md) describe the deck and the special
 * cards but do NOT publish a numeric value table. The Egyptian physical decks
 * (Nilco / Ektny) value every command card at 10 points. The product spec asks
 * for 15 for the three named specials, so 15 is the default here and the whole
 * table is one constant: change `SPECIAL_CARD_VALUE` to 10 to match the printed
 * decks, and nothing else in the engine has to move.
 */
export const SPECIAL_CARD_VALUE = 15;

export const FACE_CARD_VALUE = 10;
export const ACE_VALUE = 1;

export const SUIT_LABELS: Record<Suit, string> = {
  hearts: 'كبة',
  diamonds: 'ديناري',
  clubs: 'سباتي',
  spades: 'بستوني',
};

export const RANK_LABELS: Record<string, string> = {
  A: 'آس',
  J: 'ولد',
  Q: 'بنت',
  K: 'شايب',
};

export const SPECIAL_LABELS: Record<SpecialType, string> = {
  eye_master: 'عين سيد',
  swap: 'مبادلة',
  basra: 'بصرا',
  take_give: 'خد وهات',
  give_only: 'خود بس',
  skru_green: 'سكرو خضراء',
  skru_red: 'سكرو حمراء',
};

/** The two Skru cards carry their own values; every other special keeps SPECIAL_CARD_VALUE. */
export const SKRU_GREEN_VALUE = 0;
export const SKRU_RED_VALUE = 25;

export const SPECIAL_VALUES: Record<SpecialType, number> = {
  eye_master: SPECIAL_CARD_VALUE,
  swap: SPECIAL_CARD_VALUE,
  basra: SPECIAL_CARD_VALUE,
  take_give: SPECIAL_CARD_VALUE,
  give_only: SPECIAL_CARD_VALUE,
  skru_green: SKRU_GREEN_VALUE,
  skru_red: SKRU_RED_VALUE,
};


export const SPECIAL_ORDER: SpecialType[] = [
  'eye_master',
  'swap',
  'basra',
  'take_give',
  'give_only',
  'skru_green',
  'skru_red',
];

export function cardValue(rank: string): number {
  if (rank === 'A') return ACE_VALUE;
  if (rank === 'J' || rank === 'Q' || rank === 'K') return FACE_CARD_VALUE;
  const n = Number(rank);
  if (Number.isFinite(n)) return n;
  throw new Error(`unknown rank ${rank}`);
}

/** 7 and 8 peek one of your own cards, 9 and 10 peek another player's card. */
export function commandOf(card: Card): 'peek_own' | 'peek_other' | null {
  if (card.rank === '7' || card.rank === '8') return 'peek_own';
  if (card.rank === '9' || card.rank === '10') return 'peek_other';
  return null;
}

export function isCommandCard(card: Card): boolean {
  return commandOf(card) !== null || card.kind === 'special';
}

export function cardLabel(card: Card): string {
  return card.label;
}

const SUITS: Suit[] = ['hearts', 'diamonds', 'clubs', 'spades'];
const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

export interface DeckOptions {
  /** How many of each named special card to include. Default 4 of each (12 specials). */
  specialsPerType?: number;
  /** Include the optional -1 / -10 cards from the printed decks. Off by default. */
  includeNegativeCards?: boolean;
}

/**
 * Deck used by the digital game: one 52-card deck plus 12 specials = 64 cards.
 * The 52-card base keeps 7/8/9/10 as the command cards the official apps describe,
 * and A..K fill the number and face slots of the value table.
 */
export function buildDeck(options: DeckOptions = {}): Card[] {
  const specialsPerType = options.specialsPerType ?? 4;
  const cards: Card[] = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      const kind = rank === '7' || rank === '8' || rank === '9' || rank === '10' ? 'command' : rank === 'J' || rank === 'Q' || rank === 'K' ? 'face' : 'number';
      cards.push({
        id: `${suit}-${rank}`,
        suit,
        rank,
        value: cardValue(rank),
        kind,
        label: `${RANK_LABELS[rank] ?? rank} ${SUIT_LABELS[suit]}`,
      });
    }
  }
  for (const type of SPECIAL_ORDER) {
    for (let i = 0; i < specialsPerType; i++) {
      cards.push({
        id: `${type}-${i + 1}`,
        suit: null,
        rank: null,
        value: SPECIAL_VALUES[type],
        kind: 'special',
        specialType: type,
        label: SPECIAL_LABELS[type],
      });
    }
  }
  if (options.includeNegativeCards) {
    cards.push({ id: 'minus-1', suit: null, rank: null, value: -1, kind: 'special', label: 'سالب ١' });
    cards.push({ id: 'minus-10', suit: null, rank: null, value: -10, kind: 'special', label: 'سالب ١٠' });
  }
  return cards;
}
