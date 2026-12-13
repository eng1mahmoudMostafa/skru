'use client';

import { io, type Socket } from 'socket.io-client';
import type {
  Ack,
  ChatMessage,
  ClientToServerEvents,
  Profile,
  RoomSnapshot,
  ServerToClientEvents,
} from '@skru/rules-engine';
import { loadIdentity } from './identity';

export const SERVER_URL = process.env.NEXT_PUBLIC_SERVER_URL ?? 'http://localhost:4000';

type GameSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

let socket: GameSocket | null = null;

export function getSocket(): GameSocket {
  if (!socket) {
    const identity = loadIdentity();
    socket = io(SERVER_URL, {
      autoConnect: true,
      transports: ['websocket'],
      auth: identity ? { ...identity } : {},
      reconnection: true,
      reconnectionAttempts: 20,
      reconnectionDelay: 800,
    });
  }
  return socket;
}

export function disconnectSocket() {
  socket?.disconnect();
  socket = null;
}

/** Promise wrapper around a Socket.IO ack. */
export function emitAck<T = undefined>(event: string, payload?: unknown): Promise<Ack<T>> {
  const active = getSocket() as unknown as { emit: (event: string, ...args: unknown[]) => void };
  return new Promise((resolve) => {
    const callback = (result: Ack<T>) => resolve(result);
    if (payload === undefined) active.emit(event, callback);
    else active.emit(event, payload, callback);
  });
}

export function profileOf(identity: { playerId: string; nickname: string; avatar: string }): Profile {
  return { playerId: identity.playerId, nickname: identity.nickname, avatar: identity.avatar };
}

export type { ChatMessage, RoomSnapshot };
