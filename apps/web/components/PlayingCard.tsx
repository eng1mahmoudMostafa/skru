'use client';

import { motion } from 'framer-motion';
import type { Card } from '@skru/rules-engine';
import { cn } from '@/lib/cn';
import { cardEffect } from '@/lib/card-effects';

const SUIT_GLYPH: Record<string, string> = {
  hearts: '♥',
  diamonds: '♦',
  clubs: '♣',
  spades: '♠',
};

const SPECIAL_GLYPH: Record<string, string> = {
  eye_master: '👁',
  swap: '🔁',
  basra: '🗂',
  take_give: '🔀',
  give_only: '🎁',
  skru_green: '🟩',
  skru_red: '🟥',
};

const SIZE = {
  sm: 'h-14 w-10 text-[10px] rounded-lg',
  md: 'h-20 w-14 text-xs rounded-xl',
  lg: 'h-28 w-20 text-sm rounded-2xl',
  xl: 'h-32 w-24 text-base rounded-2xl',
  /** The player's own hand: fits four cards across a 390px screen. */
  hand: 'h-28 w-[4.75rem] text-[11px] rounded-xl sm:h-32 sm:w-24 sm:text-base sm:rounded-2xl',
};

export interface PlayingCardProps {
  card?: Card | null;
  faceDown?: boolean;
  size?: keyof typeof SIZE;
  selected?: boolean;
  onClick?: () => void;
  disabled?: boolean;
  empty?: boolean;
  label?: string;
  className?: string;
}

export function PlayingCard({
  card,
  faceDown = false,
  size = 'md',
  selected = false,
  onClick,
  disabled = false,
  empty = false,
  label,
  className,
}: PlayingCardProps) {
  const interactive = Boolean(onClick) && !disabled;
  const suit = card?.suit ?? null;
  const isRed = suit === 'hearts' || suit === 'diamonds';
  const glyph = suit ? SUIT_GLYPH[suit] : card?.specialType ? SPECIAL_GLYPH[card.specialType] : '';
  const effect = card && !faceDown ? cardEffect(card) : null;
  // Opponent cards at `sm` have no room for text, and they are face down anyway.
  const showEffect = Boolean(effect) && size !== 'sm';

  const ariaLabel = label ?? (faceDown ? 'بطاقة مقلوبة' : card ? card.label : 'مكان فاضي');

  return (
    <motion.button
      type="button"
      layout
      whileTap={interactive ? { scale: 0.96 } : undefined}
      onClick={interactive ? onClick : undefined}
      disabled={!interactive}
      aria-label={effect ? `${ariaLabel}. ${effect.full}` : ariaLabel}
      title={effect ? effect.full : undefined}
      className={cn(
        'relative flex select-none flex-col items-center justify-center border font-bold shadow-card transition',
        SIZE[size],
        empty
          ? 'border-dashed border-white/25 bg-black/20 text-white/30'
          : faceDown
            ? 'border-white/20 bg-gradient-to-br from-card-back to-red-950 text-white/80'
            : 'border-black/10 bg-card-face text-ink-900',
        selected && 'ring-4 ring-gold-400',
        interactive && 'cursor-pointer hover:-translate-y-1',
        className,
      )}
    >
      {empty ? (
        <span className="text-lg">＋</span>
      ) : faceDown ? (
        <span className="text-lg opacity-70">🂠</span>
      ) : card ? (
        showEffect && effect ? (
          <span className="flex h-full w-full flex-col items-center justify-between px-1 py-1 text-center leading-none">
            <span className="flex w-full items-center justify-between text-[0.95em] leading-none">
              <span className={isRed ? 'text-red-600' : 'text-ink-900'}>
                {card.rank ?? ''} {glyph}
              </span>
              <span className="text-[0.62em] font-semibold text-ink-600">{card.value}</span>
            </span>
            {card.specialType ? (
              <span className="text-[0.72em] font-black leading-tight text-ink-900">{card.label}</span>
            ) : null}
            <span className="text-[8px] font-semibold leading-[1.2] text-ink-600 sm:text-[8.5px]">
              {effect.short}
            </span>
          </span>
        ) : (
          <span className="flex flex-col items-center leading-tight">
            <span className={cn('text-[1.1em]', isRed ? 'text-red-600' : 'text-ink-900')}>
              {card.rank ?? ''} {glyph}
            </span>
            <span className="mt-1 text-[0.65em] font-semibold text-ink-600">{card.value}</span>
          </span>
        )
      ) : null}
    </motion.button>
  );
}
