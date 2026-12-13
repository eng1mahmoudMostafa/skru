/** Shared types for the Skru rules engine. Server and client both consume these. */

export type Suit = 'hearts' | 'diamonds' | 'clubs' | 'spades';
export type SpecialType =
  | 'eye_master'
  | 'swap'
  | 'basra'
  | 'take_give'
  | 'give_only'
  | 'skru_green'
  | 'skru_red';
export type CardKind = 'number' | 'face' | 'command' | 'special';

export interface Card {
  /** Stable id, unique inside one deck. */
  id: string;
  suit: Suit | null;
  /** 'A' | '2'..'10' | 'J' | 'Q' | 'K' | special name */
  rank: string | null;
  /** Point value used by the scoring table. */
  value: number;
  kind: CardKind;
  specialType?: SpecialType;
  /** Arabic label for the UI and the event log. */
  label: string;
}

export type GameMode = 'solo' | 'teams';
export type Phase = 'lobby' | 'dealing' | 'playing' | 'deal_scoring' | 'round_summary' | 'ended';

export interface RoomSettings {
  /** Game total that ends the game (50 / 100 / 200). */
  threshold: number;
  /** Silent round: +10 for every player who chats during the deal. */
  silentRound: boolean;
  /** Double round: every deal score is multiplied by 2. */
  doubleRound: boolean;
  /** Seconds per turn before the server auto-plays. */
  turnTimerSec: number;
  /** Mandatory by the rules: a round is always 4 deals. */
  dealsPerRound: 4;
}

export const DEFAULT_SETTINGS: RoomSettings = {
  threshold: 100,
  silentRound: false,
  doubleRound: false,
  turnTimerSec: 30,
  dealsPerRound: 4,
};

export interface PlayerState {
  id: string;
  nickname: string;
  avatar: string;
  seat: number;
  team: string | null;
  ready: boolean;
  connected: boolean;
  /** Game total across rounds. */
  score: number;
  /** Accumulates across the 4 deals of the current round. */
  roundScore: number;
  /** Points from the most recent deal only. */
  dealScore: number;
  /** True when the player missed a whole deal (no auto-zero for them). */
  forfeitDeal: boolean;
  isBot?: boolean;
}

export type LogKind =
  | 'deal_start'
  | 'turn_draw'
  | 'turn_center'
  | 'turn_swap'
  | 'turn_discard'
  | 'turn_basra'
  | 'turn_match'
  | 'turn_take_center'
  | 'turn_give'
  | 'peek_own'
  | 'peek_other'
  | 'eye_master'
  | 'swap_players'
  | 'skru'
  | 'deal_end'
  | 'round_end'
  | 'game_end'
  | 'penalty'
  | 'timeout'
  | 'system';

export interface LogEntry {
  id: number;
  at: number;
  kind: LogKind;
  /** Public text: never contains a hidden card value. */
  text: string;
  playerId?: string;
  targetId?: string;
}

/** What a single player is allowed to do right now. Used by the UI to enable buttons. */
export interface LegalActions {
  canDraw: boolean;
  canTakeCenter: boolean;
  canReplica: boolean;
  canSkru: boolean;
  /** A card in hand matches the centre card's rank, so it can go down on the centre. */
  canPlayMatch: boolean;
  /** Taking the centre card into the hand is available. */
  canTakeCenterIntoHand: boolean;
  /** The hand slots that match the centre card. */
  matchingSlots: number[];
  /** True when a drawn card is waiting for swap/discard resolution. */
  awaitingResolution: boolean;
  /** True when the drawn card has a usable effect (7,8,9,10, eye master, swap, basra). */
  pendingCardIsCommand: boolean;
}

export interface PeekReveal {
  /** Player whose card was revealed. */
  playerId: string;
  slotIndex: number;
  card: Card;
}

export interface DealScoreBreakdown {
  handSums: Record<string, number>;
  dealScores: Record<string, number>;
  entitySums: Record<string, number>;
  lowest: number;
  winners: string[];
  skruCallerId: string | null;
  skruCallerDoubled: boolean;
}

export interface RoundScoreBreakdown {
  roundScores: Record<string, number>;
  entitySums: Record<string, number>;
  lowest: number;
  winners: string[];
  added: Record<string, number>;
}

export interface DealResult {
  dealNumber: number;
  roundNumber: number;
  breakdown: DealScoreBreakdown;
  hands: Record<string, (Card | null)[]>;
}

export interface RoundResult {
  roundNumber: number;
  breakdown: RoundScoreBreakdown;
  totals: Record<string, number>;
}

export interface GameState {
  code: string;
  mode: GameMode;
  settings: RoomSettings;
  players: PlayerState[];
  phase: Phase;
  round: number;
  dealInRound: number;
  dealerId: string;
  currentPlayerId: string | null;
  /** Completed turns in the current deal. The Skru restriction keys off this. */
  turnNumber: number;
  skruCallerId: string | null;
  /** Turns still owed to the other players after a Skru call. */
  turnsAfterSkru: number | null;
  deck: Card[];
  discard: Card[];
  hands: Record<string, (Card | null)[]>;
  /** The card a player drew this turn, waiting for swap / discard / effect. */
  pendingDraw: { playerId: string; card: Card } | null;
  /** Private knowledge: what each player has been allowed to see. */
  knowledge: Record<string, PeekReveal[]>;
  dealScores: Record<string, number>;
  roundScores: Record<string, number>;
  totals: Record<string, number>;
  scoreHistory: Record<string, Record<string, Record<string, number>>>;
  silentViolations: string[];
  lastDealResult: DealResult | null;
  lastRoundResult: RoundResult | null;
  winnerId: string | null;
  ranking: string[];
  log: LogEntry[];
  logSeq: number;
  /** Turns taken per player in the current deal, used for the missed-deal rule. */
  turnsByPlayer: Record<string, number>;
  /** Seeded RNG state, persisted so a reconnect resumes the same deck. */
  rngState: number;
  createdAt: number;
}

export class RuleError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
    this.name = 'RuleError';
  }
}
