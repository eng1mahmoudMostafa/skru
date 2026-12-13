'use client';

import { Check, Copy, Crown, Play, UserMinus } from 'lucide-react';
import { useState } from 'react';
import type { RoomSnapshot } from '@skru/rules-engine';
import { Button } from './ui/button';
import { Seat } from './Seat';
import { formatNumber, teamLabel } from '@/lib/format';
import { cn } from '@/lib/cn';

export function Lobby({
  snapshot,
  myId,
  speakingIds,
  onReady,
  onStart,
  onKick,
  onMove,
}: {
  snapshot: RoomSnapshot;
  myId: string;
  speakingIds: string[];
  onReady: (ready: boolean) => void;
  onStart: () => void;
  onKick: (playerId: string) => void;
  onMove: (playerId: string, team: string) => void;
}) {
  const [copied, setCopied] = useState(false);
  const state = snapshot.state;
  const me = state.players.find((player) => player.id === myId);
  const isHost = snapshot.hostId === myId;
  const allReady = state.players.length === snapshot.capacity && state.players.every((player) => player.ready);

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(state.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="felt-panel flex flex-wrap items-center justify-between gap-3 p-4">
        <div>
          <p className="text-xs text-white/60">كود الغرفة</p>
          <p className="text-2xl font-black tracking-[0.3em] text-gold-400">{state.code}</p>
        </div>
        <Button variant="secondary" size="sm" onClick={() => void copyCode()} aria-live="polite">
          {copied ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
          {copied ? 'اتنسخ' : 'انسخ الكود'}
        </Button>
        <div className="text-xs text-white/60">
          {state.mode === 'solo' ? 'لعب فردي' : `مجموعات · ${formatNumber(snapshot.teamCount)} فرق`} ·{' '}
          {formatNumber(state.players.length)}/{formatNumber(snapshot.capacity)} لاعبين · حد النقاط{' '}
          {formatNumber(state.settings.threshold)}
        </div>
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        {state.players.map((player) => (
          <Seat
            key={player.id}
            player={player}
            isMe={player.id === myId}
            isHost={player.id === snapshot.hostId}
            speaking={speakingIds.includes(player.id)}
          >
            <div className="flex items-center gap-1">
              {player.id === snapshot.hostId ? <Crown className="h-4 w-4 text-gold-400" aria-hidden /> : null}
              {isHost && player.id !== myId ? (
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label={`اطرد ${player.nickname}`}
                  onClick={() => onKick(player.id)}
                >
                  <UserMinus className="h-4 w-4" aria-hidden />
                </Button>
              ) : null}
            </div>
          </Seat>
        ))}
        {Array.from({ length: Math.max(0, snapshot.capacity - state.players.length) }).map((_, index) => (
          <div
            key={`empty-${index}`}
            className="flex h-[62px] items-center justify-center rounded-2xl border border-dashed border-white/15 text-xs text-white/40"
          >
            مكان فاضي — ابعت الكود لصاحبك
          </div>
        ))}
      </div>

      {state.mode === 'teams' ? (
        <div className="felt-panel p-4">
          <p className="mb-2 text-sm text-white/80">توزيع الفرق (الهوست يقدر يغيّر)</p>
          <div className="flex flex-wrap gap-2">
            {state.players.map((player) => (
              <div key={player.id} className="flex items-center gap-2 rounded-xl bg-black/25 px-3 py-2 text-xs">
                <span>{player.avatar}</span>
                <span className="text-white/80">{player.nickname}</span>
                <select
                  aria-label={`فريق ${player.nickname}`}
                  value={player.team ?? 'A'}
                  disabled={!isHost}
                  onChange={(event) => onMove(player.id, event.target.value)}
                  className="rounded-lg border border-white/20 bg-felt-800 px-2 py-1 text-xs"
                >
                  {['A', 'B', 'C'].slice(0, snapshot.teamCount).map((team) => (
                    <option key={team} value={team}>
                      {teamLabel(team)}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      <div className="flex flex-col gap-2 sm:flex-row">
        <Button
          size="lg"
          variant={me?.ready ? 'secondary' : 'primary'}
          className={cn('flex-1', me?.ready && 'ring-1 ring-emerald-400/60')}
          onClick={() => onReady(!me?.ready)}
        >
          {me?.ready ? 'جاهز ✓ (اضغط للإلغاء)' : 'أنا جاهز'}
        </Button>
        {isHost ? (
          <Button size="lg" className="flex-1" disabled={!allReady} onClick={onStart}>
            <Play className="h-4 w-4" aria-hidden />
            بدء اللعبة
          </Button>
        ) : (
          <div className="flex flex-1 items-center justify-center rounded-2xl border border-white/10 bg-black/20 px-4 py-3 text-xs text-white/60">
            مستنيين الهوست يبدأ
          </div>
        )}
      </div>
      {!allReady && isHost ? (
        <p className="text-center text-xs text-white/50">
          المقاعد لازم تكتمل ({formatNumber(state.players.length)}/{formatNumber(snapshot.capacity)}) والكل يبقى جاهز.
        </p>
      ) : null}
    </div>
  );
}
