'use client';

import { Crown, MicOff, WifiOff } from 'lucide-react';
import type { PublicPlayer } from '@skru/rules-engine';
import { cn } from '@/lib/cn';
import { formatNumber, teamLabel } from '@/lib/format';

export function Seat({
  player,
  isTurn,
  isHost,
  isMe = false,
  speaking = false,
  compact = false,
  children,
}: {
  player: PublicPlayer;
  isTurn?: boolean;
  isHost?: boolean;
  isMe?: boolean;
  speaking?: boolean;
  compact?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        'flex items-center gap-3 rounded-2xl border px-3 py-2 transition-colors',
        isTurn ? 'border-gold-400/80 bg-gold-500/10' : 'border-white/10 bg-black/25',
        !player.connected && 'opacity-60',
      )}
    >
      <div
        className={cn(
          'relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/10 text-xl',
          speaking && 'animate-pulse-ring',
          isTurn && 'ring-2 ring-gold-400',
        )}
        aria-hidden
      >
        {player.avatar}
        {isHost ? (
          <Crown className="absolute -top-1 -left-1 h-3.5 w-3.5 text-gold-400" aria-label="الهوست" />
        ) : null}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="truncate text-sm font-semibold text-white">{player.nickname}</span>
          {isMe ? <span className="text-[10px] text-gold-400">(أنت)</span> : null}
          {!player.connected ? <WifiOff className="h-3 w-3 text-red-300" aria-label="غير متصل" /> : null}
          {player.ready && !compact ? <span className="text-[10px] text-emerald-300">جاهز</span> : null}
        </div>
        <div className="flex items-center gap-2 text-[11px] text-white/60">
          <span>نقاط: {formatNumber(player.score)}</span>
          {player.team ? <span>· {teamLabel(player.team)}</span> : null}
          <span>· {formatNumber(player.handCount)} بطاقات</span>
        </div>
      </div>
      {children}
    </div>
  );
}
