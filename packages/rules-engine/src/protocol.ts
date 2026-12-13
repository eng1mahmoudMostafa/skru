/**
 * Wire protocol shared by the Socket.IO server and the Next.js client.
 * It lives beside the rules engine so both sides compile against one definition.
 */
import type { CommandEffect, ResolveAction, SerializedState } from './game.js';
import type { GameMode, RoomSettings } from './types.js';

export interface Profile {
  playerId: string;
  nickname: string;
  avatar: string;
}

export interface RoomSnapshot {
  state: SerializedState;
  hostId: string;
  privacy: 'public' | 'private';
  voiceEnabled: boolean;
  spectatorCount: number;
  teamCount: number;
  /** Seats the room expects before it can start. */
  capacity: number;
  chat: ChatMessage[];
}

export interface AckError {
  code: string;
  message: string;
}

export type Ack<T = undefined> = { ok: true; data: T } | { ok: false; error: AckError };

export interface CreateRoomPayload {
  profile: Profile;
  mode: GameMode;
  settings: Partial<RoomSettings>;
  /** Solo: 2-6 players. Teams: teamCount * 2 players. */
  playerCount: number;
  teamCount?: number;
  privacy: 'public' | 'private';
  voice: boolean;
}

export interface JoinRoomPayload {
  code: string;
  profile: Profile;
}

export interface PublicRoomSummary {
  code: string;
  mode: GameMode;
  players: number;
  capacity: number;
  phase: string;
  hostNickname: string;
}

export interface ClientToServerEvents {
  'room:create': (payload: CreateRoomPayload, ack: (result: Ack<RoomSnapshot>) => void) => void;
  'room:join': (payload: JoinRoomPayload, ack: (result: Ack<RoomSnapshot>) => void) => void;
  'room:resume': (payload: { code: string; playerId: string }, ack: (result: Ack<RoomSnapshot>) => void) => void;
  'room:list': (ack: (result: Ack<PublicRoomSummary[]>) => void) => void;
  'room:ready': (payload: { ready: boolean }, ack: (result: Ack) => void) => void;
  'room:start': (ack: (result: Ack) => void) => void;
  'room:kick': (payload: { playerId: string }, ack: (result: Ack) => void) => void;
  'room:move': (payload: { playerId: string; team: string }, ack: (result: Ack) => void) => void;
  'room:leave': (ack: (result: Ack) => void) => void;
  'game:draw': (ack: (result: Ack<{ card: SerializedState['pendingDrawnCard'] }>) => void) => void;
  'game:resolve': (payload: ResolveAction, ack: (result: Ack) => void) => void;
  'game:center': (payload: { slotIndex: number }, ack: (result: Ack) => void) => void;
  'game:match': (payload: { slotIndex: number }, ack: (result: Ack) => void) => void;
  'game:take-center': (ack: (result: Ack) => void) => void;
  'game:command': (payload: CommandEffect, ack: (result: Ack) => void) => void;
  'game:skru': (ack: (result: Ack) => void) => void;
  'game:next': (ack: (result: Ack) => void) => void;
  'chat:send': (payload: { text: string }, ack: (result: Ack) => void) => void;
}

export interface ChatMessage {
  id: string;
  playerId: string;
  nickname: string;
  text: string;
  at: number;
}

export interface ServerToClientEvents {
  'room:state': (snapshot: RoomSnapshot) => void;
  'room:closed': (payload: { reason: string }) => void;
  'chat:message': (message: ChatMessage) => void;
  error: (error: AckError) => void;
}
