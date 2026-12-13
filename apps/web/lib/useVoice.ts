'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Room, RoomEvent, Track } from 'livekit-client';
import { SERVER_URL } from './socket';
import type { Identity } from './identity';

export type VoiceStatus = 'idle' | 'connecting' | 'connected' | 'disabled' | 'denied' | 'error';

export interface VoiceState {
  status: VoiceStatus;
  reason: string | null;
  muted: boolean;
  speakingIds: string[];
  /** True when the browser blocked audio playback until the user taps (mobile Safari and Chrome). */
  needsAudioUnlock: boolean;
  connect: () => Promise<void>;
  toggleMute: () => Promise<void>;
  unlockAudio: () => Promise<void>;
  leave: () => void;
}

/**
 * LiveKit voice with open microphones. If the server has no LiveKit keys the hook
 * reports `disabled` and the game keeps working as text-only.
 */
export function useVoice(roomCode: string | null, identity: Identity | null, enabled: boolean): VoiceState {
  const roomRef = useRef<Room | null>(null);
  const [status, setStatus] = useState<VoiceStatus>('idle');
  const [reason, setReason] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [needsAudioUnlock, setNeedsAudioUnlock] = useState(false);
  const [speakingIds, setSpeakingIds] = useState<string[]>([]);
  const connectingRef = useRef(false);

  const leave = useCallback(() => {
    roomRef.current?.disconnect();
    roomRef.current = null;
    setStatus('idle');
    setSpeakingIds([]);
    setNeedsAudioUnlock(false);
  }, []);

  const connect = useCallback(async () => {
    if (!roomCode || !identity || !enabled || connectingRef.current || roomRef.current) return;
    connectingRef.current = true;
    setStatus('connecting');
    try {
      const response = await fetch(`${SERVER_URL}/api/voice/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roomCode, playerId: identity.playerId, nickname: identity.nickname }),
      });
      const data = (await response.json()) as { enabled: boolean; reason?: string; url?: string; token?: string };
      if (!data.enabled || !data.url || !data.token) {
        // The server's reason is technical (env var names); the UI stays in Arabic.
        setStatus('disabled');
        setReason(
          data.reason?.includes('LiveKit is not configured')
            ? 'الصوت مش متفعّل على السيرفر — تقدر تكمل بالشات'
            : 'الصوت مقفول في الغرفة دي — تقدر تكمل بالشات',
        );
        return;
      }
      const room = new Room({
        adaptiveStream: true,
        dynacast: true,
        audioCaptureDefaults: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      room.on(RoomEvent.ActiveSpeakersChanged, (speakers) => {
        setSpeakingIds(speakers.map((participant) => participant.identity));
      });
      // The plain JS SDK does not put remote audio in the page by itself: without this the
      // player joins the room and hears nothing. Skip tracks the SDK already attached.
      room.on(RoomEvent.TrackSubscribed, (track) => {
        if (track.kind !== Track.Kind.Audio) return;
        if (track.attachedElements.length > 0) return;
        const element = track.attach();
        element.autoplay = true;
        document.body.appendChild(element);
      });
      room.on(RoomEvent.TrackUnsubscribed, (track) => {
        track.detach().forEach((element) => element.remove());
      });
      // Mobile browsers block audio until a tap; surface that instead of playing silently.
      room.on(RoomEvent.AudioPlaybackStatusChanged, () => {
        setNeedsAudioUnlock(!room.canPlaybackAudio);
      });
      room.on(RoomEvent.Disconnected, () => {
        setStatus('idle');
        roomRef.current = null;
      });
      await room.connect(data.url, data.token);
      roomRef.current = room;
      setStatus('connected');
      if (!room.canPlaybackAudio) setNeedsAudioUnlock(true);
      // A refused microphone must not cost the player the audio they can hear.
      try {
        await room.localParticipant.setMicrophoneEnabled(true);
        setMuted(false);
      } catch {
        setMuted(true);
      }
      // Debug handle: the capture and smoke-test scripts read the real LiveKit room from here.
      (window as unknown as Record<string, unknown>).__skruVoiceRoom = room;
    } catch (error) {
      const name = error instanceof Error ? error.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setStatus('denied');
        setReason('الميكروفون مرفوض من المتصفح — تقدر تكمل بالشات');
      } else {
        setStatus('error');
        setReason('تعذّر تشغيل الصوت — تقدر تكمل بالشات');
      }
    } finally {
      connectingRef.current = false;
    }
  }, [roomCode, identity, enabled]);

  const unlockAudio = useCallback(async () => {
    const room = roomRef.current;
    if (!room) return;
    await room.startAudio();
    setNeedsAudioUnlock(!room.canPlaybackAudio);
  }, []);

  const toggleMute = useCallback(async () => {
    const room = roomRef.current;
    if (!room) return;
    const next = !muted;
    await room.localParticipant.setMicrophoneEnabled(!next);
    setMuted(next);
  }, [muted]);

  useEffect(() => {
    if (status === 'idle' && enabled && roomCode && identity) void connect();
  }, [status, enabled, roomCode, identity, connect]);

  useEffect(() => () => leave(), [leave]);

  return { status, reason, muted, speakingIds, needsAudioUnlock, connect, toggleMute, unlockAudio, leave };
}
