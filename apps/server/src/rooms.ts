import {
  createGame,
  serializeFor,
  type ChatMessage,
  type CreateRoomPayload,
  type GameMode,
  type GameState,
  type RoomSettings,
  type RoomSnapshot,
} from '@skru/rules-engine';
import type { RoomStore, Spectator, StoredRoom } from './store.js';

const TEAM_LETTERS = ['A', 'B', 'C'];

export class Room {
  state: GameState;
  hostId: string;
  privacy: 'public' | 'private';
  voiceEnabled: boolean;
  teamCount: number;
  capacity: number;
  createdAt: number;
  spectators: Spectator[] = [];
  chat: ChatMessage[] = [];
  /** playerId (or spectator id) -> socket id */
  sockets = new Map<string, string>();
  spectatorSockets = new Map<string, string>();
  timer: NodeJS.Timeout | null = null;
  lock: Promise<unknown> = Promise.resolve();

  constructor(state: GameState, options: {
    hostId: string;
    privacy: 'public' | 'private';
    voiceEnabled: boolean;
    teamCount: number;
    capacity: number;
    createdAt?: number;
  }) {
    this.state = state;
    this.hostId = options.hostId;
    this.privacy = options.privacy;
    this.voiceEnabled = options.voiceEnabled;
    this.teamCount = options.teamCount;
    this.capacity = options.capacity;
    this.createdAt = options.createdAt ?? Date.now();
  }

  static fromStored(stored: StoredRoom): Room {
    const room = new Room(stored.state, {
      hostId: stored.hostId,
      privacy: stored.privacy,
      voiceEnabled: stored.voiceEnabled,
      teamCount: stored.teamCount,
      capacity: stored.capacity,
      createdAt: stored.createdAt,
    });
    room.spectators = stored.spectators ?? [];
    return room;
  }

  toStored(): StoredRoom {
    return {
      code: this.state.code,
      hostId: this.hostId,
      privacy: this.privacy,
      voiceEnabled: this.voiceEnabled,
      teamCount: this.teamCount,
      capacity: this.capacity,
      createdAt: this.createdAt,
      updatedAt: Date.now(),
      state: this.state,
      spectators: this.spectators,
    };
  }

  isFull(): boolean {
    return this.state.players.length >= this.capacity;
  }

  nextSeat(): number {
    const used = new Set(this.state.players.map((player) => player.seat));
    for (let seat = 0; seat < this.capacity; seat++) if (!used.has(seat)) return seat;
    return this.state.players.length;
  }

  /** Seats alternate between teams: player 1 -> A, player 2 -> B, player 3 -> C, player 4 -> A ... */
  assignTeams(): void {
    for (const player of this.state.players) {
      player.team = this.state.mode === 'teams' ? TEAM_LETTERS[player.seat % this.teamCount] : null;
    }
  }

  snapshotFor(viewerId: string): RoomSnapshot {
    return {
      state: serializeFor(this.state, viewerId),
      hostId: this.hostId,
      privacy: this.privacy,
      voiceEnabled: this.voiceEnabled,
      spectatorCount: this.spectators.length,
      teamCount: this.teamCount,
      capacity: this.capacity,
      chat: this.chat.slice(-40),
    };
  }

  connectedPlayerCount(): number {
    return this.state.players.filter((player) => player.connected).length;
  }

  migrateHost(): void {
    const next = this.state.players.find((player) => player.connected && player.id !== this.hostId);
    if (next) this.hostId = next.id;
  }
}

export function buildState(payload: CreateRoomPayload, code: string): { state: GameState; teamCount: number; capacity: number } {
  const mode: GameMode = payload.mode === 'teams' ? 'teams' : 'solo';
  const teamCount = mode === 'teams' ? Math.min(3, Math.max(2, payload.teamCount ?? 2)) : 0;
  const capacity = mode === 'teams' ? teamCount * 2 : Math.min(6, Math.max(2, payload.playerCount ?? 4));
  const settings: Partial<RoomSettings> = {
    threshold: [50, 100, 200].includes(Number(payload.settings?.threshold)) ? Number(payload.settings?.threshold) : 100,
    silentRound: Boolean(payload.settings?.silentRound),
    doubleRound: Boolean(payload.settings?.doubleRound),
    turnTimerSec: Math.min(120, Math.max(10, Number(payload.settings?.turnTimerSec ?? 30))),
  };
  const state = createGame({
    code,
    mode,
    settings,
    players: [
      {
        id: payload.profile.playerId,
        nickname: payload.profile.nickname,
        avatar: payload.profile.avatar,
        seat: 0,
      },
    ],
  });
  return { state, teamCount, capacity };
}

export class RoomManager {
  private cache = new Map<string, Room>();

  constructor(private store: RoomStore) {}

  get storeKind(): string {
    return this.store.kind;
  }

  generateCode(): string {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    for (let attempt = 0; attempt < 50; attempt++) {
      let code = '';
      for (let i = 0; i < 6; i++) code += alphabet[Math.floor(Math.random() * alphabet.length)];
      if (!this.cache.has(code)) return code;
    }
    return `R${Date.now().toString(36).toUpperCase().slice(-5)}`;
  }

  async get(code: string): Promise<Room | null> {
    const normalized = code.trim().toUpperCase();
    const cached = this.cache.get(normalized);
    if (cached) return cached;
    const stored = await this.store.get(normalized);
    if (!stored) return null;
    const room = Room.fromStored(stored);
    this.cache.set(normalized, room);
    return room;
  }

  async create(payload: CreateRoomPayload): Promise<Room> {
    const code = this.generateCode();
    const { state, teamCount, capacity } = buildState(payload, code);
    const room = new Room(state, {
      hostId: payload.profile.playerId,
      privacy: payload.privacy === 'public' ? 'public' : 'private',
      voiceEnabled: payload.voice !== false,
      teamCount,
      capacity,
    });
    room.assignTeams();
    this.cache.set(code, room);
    await this.save(room);
    return room;
  }

  async save(room: Room): Promise<void> {
    this.cache.set(room.state.code, room);
    await this.store.set(room.toStored());
  }

  async remove(code: string): Promise<void> {
    this.cache.delete(code);
    await this.store.delete(code);
  }

  async listPublic(): Promise<{ code: string; mode: string; players: number; capacity: number; phase: string; hostNickname: string }[]> {
    const rows = await this.store.listPublic();
    return rows.map((row) => ({ ...row, capacity: this.cache.get(row.code)?.capacity ?? row.capacity }));
  }

  all(): Room[] {
    return [...this.cache.values()];
  }
}
