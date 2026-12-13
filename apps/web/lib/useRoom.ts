'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChatMessage, RoomSnapshot } from '@skru/rules-engine';
import { emitAck, getSocket } from './socket';
import { loadIdentity, type Identity } from './identity';

export interface RoomConnection {
  snapshot: RoomSnapshot | null;
  chat: ChatMessage[];
  connected: boolean;
  error: string | null;
  clearError: () => void;
  identity: Identity | null;
}

/** Subscribes to one room: joins or resumes on connect, then follows every state push. */
export function useRoom(code: string | null): RoomConnection {
  const [snapshot, setSnapshot] = useState<RoomSnapshot | null>(null);
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [identity, setIdentity] = useState<Identity | null>(null);
  const joinedRef = useRef<string | null>(null);

  useEffect(() => {
    setIdentity(loadIdentity());
  }, []);

  const joinOrResume = useCallback(async (activeCode: string, me: Identity) => {
    const resumed = await emitAck<RoomSnapshot>('room:resume', { code: activeCode, playerId: me.playerId });
    if (resumed.ok) {
      setSnapshot(resumed.data);
      return;
    }
    const joined = await emitAck<RoomSnapshot>('room:join', {
      code: activeCode,
      profile: { playerId: me.playerId, nickname: me.nickname, avatar: me.avatar },
    });
    if (joined.ok) setSnapshot(joined.data);
    else setError(joined.error.message);
  }, []);

  useEffect(() => {
    const socket = getSocket();

    const onState = (next: RoomSnapshot) => {
      setSnapshot(next);
      if (next.chat?.length) setChat(next.chat);
    };
    const onChat = (message: ChatMessage) => {
      setChat((current) => [...current.filter((item) => item.id !== message.id), message].slice(-60));
    };
    const onClosed = ({ reason }: { reason: string }) => setError(reason);
    const onConnect = () => {
      setConnected(true);
      const me = loadIdentity();
      if (code && me && joinedRef.current !== `${code}:${me.playerId}`) {
        joinedRef.current = `${code}:${me.playerId}`;
        void joinOrResume(code, me);
      }
    };
    const onDisconnect = () => {
      setConnected(false);
      // A reconnect arrives with a new socket id, so the server has lost the link to
      // this player. Clear the guard so the next connect resumes the seat again;
      // without this the tab keeps a frozen table until a manual reload.
      joinedRef.current = null;
    };
    const onConnectError = () => setError('مش قادر أوصل للسيرفر. اتأكد إنه شغال.');

    socket.on('room:state', onState);
    socket.on('chat:message', onChat);
    socket.on('room:closed', onClosed);
    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('connect_error', onConnectError);

    if (socket.connected) onConnect();

    return () => {
      socket.off('room:state', onState);
      socket.off('chat:message', onChat);
      socket.off('room:closed', onClosed);
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('connect_error', onConnectError);
    };
  }, [code, joinOrResume]);

  return {
    snapshot,
    chat,
    connected,
    error,
    clearError: () => setError(null),
    identity,
  };
}
