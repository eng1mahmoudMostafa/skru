import Redis from 'ioredis';
import { config } from './config.js';
import type { GameState } from '@skru/rules-engine';

export interface Spectator {
  id: string;
  nickname: string;
  avatar: string;
}

export interface StoredRoom {
  code: string;
  hostId: string;
  privacy: 'public' | 'private';
  voiceEnabled: boolean;
  teamCount: number;
  capacity: number;
  createdAt: number;
  updatedAt: number;
  state: GameState;
  spectators: Spectator[];
}

export interface PublicRoomRow {
  code: string;
  mode: string;
  players: number;
  capacity: number;
  phase: string;
  hostNickname: string;
}

export interface RoomStore {
  kind: 'redis' | 'memory';
  get(code: string): Promise<StoredRoom | null>;
  set(room: StoredRoom): Promise<void>;
  delete(code: string): Promise<void>;
  listPublic(): Promise<PublicRoomRow[]>;
}

function toRow(room: StoredRoom): PublicRoomRow {
  const host = room.state.players.find((player) => player.id === room.hostId);
  return {
    code: room.code,
    mode: room.state.mode,
    players: room.state.players.length,
    capacity: room.capacity,
    phase: room.state.phase,
    hostNickname: host?.nickname ?? '—',
  };
}

class MemoryStore implements RoomStore {
  kind = 'memory' as const;
  private rooms = new Map<string, { room: StoredRoom; expiresAt: number }>();

  async get(code: string): Promise<StoredRoom | null> {
    const entry = this.rooms.get(code);
    if (!entry) return null;
    if (entry.expiresAt < Date.now()) {
      this.rooms.delete(code);
      return null;
    }
    return entry.room;
  }

  async set(room: StoredRoom): Promise<void> {
    this.rooms.set(room.code, { room, expiresAt: Date.now() + config.roomTtlSec * 1000 });
  }

  async delete(code: string): Promise<void> {
    this.rooms.delete(code);
  }

  async listPublic(): Promise<PublicRoomRow[]> {
    const rows: PublicRoomRow[] = [];
    for (const [code, entry] of this.rooms) {
      if (entry.expiresAt < Date.now()) {
        this.rooms.delete(code);
        continue;
      }
      if (entry.room.privacy === 'public') rows.push(toRow(entry.room));
    }
    return rows;
  }
}

class RedisStore implements RoomStore {
  kind = 'redis' as const;
  private client: Redis;

  constructor(url: string) {
    this.client = new Redis(url, { maxRetriesPerRequest: 2, lazyConnect: false });
    this.client.on('error', (error) => {
      console.error('[redis]', error.message);
    });
  }

  private key(code: string): string {
    return `skru:room:${code}`;
  }

  async get(code: string): Promise<StoredRoom | null> {
    const raw = await this.client.get(this.key(code));
    return raw ? (JSON.parse(raw) as StoredRoom) : null;
  }

  async set(room: StoredRoom): Promise<void> {
    const payload = JSON.stringify(room);
    await this.client.set(this.key(room.code), payload, 'EX', config.roomTtlSec);
    if (room.privacy === 'public') {
      await this.client.hset('skru:public', room.code, JSON.stringify(toRow(room)));
    } else {
      await this.client.hdel('skru:public', room.code);
    }
  }

  async delete(code: string): Promise<void> {
    await this.client.del(this.key(code));
    await this.client.hdel('skru:public', code);
  }

  async listPublic(): Promise<PublicRoomRow[]> {
    const all = await this.client.hgetall('skru:public');
    return Object.values(all).map((raw) => JSON.parse(raw) as PublicRoomRow);
  }
}

export function createStore(): RoomStore {
  if (config.redisUrl) {
    console.log('[store] using Redis', config.redisUrl.replace(/\/\/.*@/, '//***@'));
    return new RedisStore(config.redisUrl);
  }
  console.log('[store] REDIS_URL is not set — room state lives in memory (fine for local dev)');
  return new MemoryStore();
}
