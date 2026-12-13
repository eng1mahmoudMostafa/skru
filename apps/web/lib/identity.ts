export interface Identity {
  playerId: string;
  nickname: string;
  avatar: string;
}

export const AVATARS = ['🦅', '🐺', '🦊', '🐼', '🦁', '🐯'];
const KEY = 'skru.identity.v1';

export function loadIdentity(): Identity | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Identity;
    if (!parsed.playerId || !parsed.nickname) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveIdentity(identity: Identity) {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(KEY, JSON.stringify(identity));
}

export function newPlayerId(): string {
  if (typeof window !== 'undefined' && 'randomUUID' in window.crypto) return window.crypto.randomUUID();
  return `p-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
}

/** Keeps the stable player id across sessions so reconnecting restores the same seat. */
export function upsertIdentity(nickname: string, avatar: string): Identity {
  const existing = loadIdentity();
  const identity: Identity = {
    playerId: existing?.playerId ?? newPlayerId(),
    nickname,
    avatar,
  };
  saveIdentity(identity);
  return identity;
}
