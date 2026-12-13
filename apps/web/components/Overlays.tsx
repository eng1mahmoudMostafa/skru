'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useState } from 'react';
import type { PeekReveal, SerializedState } from '@skru/rules-engine';
import { Button } from './ui/button';
import { PlayingCard } from './PlayingCard';
import { formatNumber } from '@/lib/format';
import { cn } from '@/lib/cn';

export function PeekOverlay({
  reveals,
  names,
  onDone,
}: {
  reveals: PeekReveal[];
  names: Record<string, string>;
  onDone: () => void;
}) {
  useEffect(() => {
    if (reveals.length === 0) return;
    const timer = setTimeout(onDone, 4000);
    return () => clearTimeout(timer);
  }, [reveals, onDone]);

  return (
    <AnimatePresence>
      {reveals.length > 0 ? (
        <motion.div
          role="dialog"
          aria-label="بطاقات كشفتها"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 20 }}
          className="fixed inset-x-0 bottom-4 z-40 mx-auto flex w-[94vw] max-w-md flex-wrap items-center justify-center gap-3 rounded-3xl border border-gold-400/60 bg-felt-800/95 p-4 shadow-2xl"
        >
          <p className="w-full text-center text-sm text-gold-400">البطاقات اللي شفتها (بتختفي بعد ٤ ثواني)</p>
          {reveals.map((reveal) => (
            <div key={`${reveal.playerId}-${reveal.slotIndex}`} className="flex flex-col items-center gap-1">
              <PlayingCard card={reveal.card} size="lg" />
              <span className="text-[11px] text-white/70">{names[reveal.playerId] ?? ''}</span>
            </div>
          ))}
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

function ScoreTable({ rows }: { rows: { id: string; name: string; hand: number; score: number; winner: boolean }[] }) {
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="text-white/60">
          <th className="p-2 text-right">اللاعب</th>
          <th className="p-2">مجموع الورق</th>
          <th className="p-2">نقاط التوزيعة</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.id} className={cn('border-t border-white/10', row.winner && 'bg-emerald-500/10')}>
            <td className="p-2 text-right">
              {row.name}
              {row.winner ? <span className="mr-2 text-[11px] text-emerald-300">الأقل ✓</span> : null}
            </td>
            <td className="p-2 text-center">{formatNumber(row.hand)}</td>
            <td className="p-2 text-center font-bold">{formatNumber(row.score)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function DealSummaryOverlay({ state, onContinue }: { state: SerializedState; onContinue: () => void }) {
  const result = state.lastDealResult;
  if (!result) return null;
  const rows = state.players.map((player) => ({
    id: player.id,
    name: player.nickname,
    hand: result.breakdown.handSums[player.id] ?? 0,
    score: result.breakdown.dealScores[player.id] ?? 0,
    winner: result.breakdown.winners.includes(player.id),
  }));

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/70 p-4">
      <motion.div
        initial={{ scale: 0.94, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        className="w-full max-w-md rounded-3xl border border-white/10 bg-felt-800 p-5"
        role="dialog"
        aria-label="نتيجة التوزيعة"
      >
        <h2 className="text-lg font-bold text-white">نتيجة التوزيعة {formatNumber(result.dealNumber)}/٤</h2>
        <p className="mt-1 text-xs text-white/60">
          {result.breakdown.skruCallerDoubled ? 'اللي قال سكرو كان غلط، نقاطه اتضاعفت. ' : ''}
          {state.settings.doubleRound ? 'جولة مضاعفة: كل النقاط ×٢.' : ''}
        </p>
        <div className="mt-3">
          <ScoreTable rows={rows} />
        </div>
        <Button className="mt-4 w-full" size="lg" onClick={onContinue}>
          {state.dealInRound >= 4 ? 'شوف نتيجة الجولة' : 'التوزيعة اللي بعدها'}
        </Button>
      </motion.div>
    </div>
  );
}

export function RoundSummaryOverlay({ state, onContinue }: { state: SerializedState; onContinue: () => void }) {
  const result = state.lastRoundResult;
  if (!result) return null;
  const deals = state.scoreHistory?.[String(result.roundNumber)] ?? {};
  const dealNumbers = Object.keys(deals).sort();

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center overflow-y-auto bg-black/75 p-4">
      <motion.div
        initial={{ scale: 0.94, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        className="my-8 w-full max-w-xl rounded-3xl border border-white/10 bg-felt-800 p-5"
        role="dialog"
        aria-label="نتيجة الجولة"
      >
        <h2 className="text-lg font-bold text-white">نتيجة الجولة {formatNumber(result.roundNumber)}</h2>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[420px] text-sm">
            <thead>
              <tr className="text-white/60">
                <th className="p-2 text-right">اللاعب</th>
                {dealNumbers.map((deal) => (
                  <th key={deal} className="p-2">
                    ت{formatNumber(Number(deal))}
                  </th>
                ))}
                <th className="p-2">مجموع الجولة</th>
                <th className="p-2">يُضاف للمجموع</th>
                <th className="p-2">المجموع الكلي</th>
              </tr>
            </thead>
            <tbody>
              {state.players.map((player) => {
                const won = result.breakdown.winners.includes(player.id);
                return (
                  <tr key={player.id} className={cn('border-t border-white/10', won && 'bg-emerald-500/10')}>
                    <td className="p-2 text-right">
                      {player.nickname}
                      {won ? <span className="mr-2 text-[11px] text-emerald-300">فايز ✓</span> : null}
                    </td>
                    {dealNumbers.map((deal) => (
                      <td key={deal} className="p-2 text-center">
                        {formatNumber(deals[deal]?.[player.id] ?? 0)}
                      </td>
                    ))}
                    <td className="p-2 text-center">{formatNumber(result.breakdown.roundScores[player.id] ?? 0)}</td>
                    <td className="p-2 text-center font-bold">
                      {formatNumber(result.breakdown.added[player.id] ?? 0)}
                    </td>
                    <td className="p-2 text-center">{formatNumber(player.score)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-white/60">
          أقل مجموع في الجولة بياخد صفر، والباقي بيتضاف لمجموع اللعبة. اللعبة بتخلص لما أي حد يوصل{' '}
          {formatNumber(state.settings.threshold)}.
        </p>
        <Button className="mt-4 w-full" size="lg" onClick={onContinue}>
          الجولة اللي بعدها
        </Button>
      </motion.div>
    </div>
  );
}

export function GameEndOverlay({ state, onLeave }: { state: SerializedState; onLeave: () => void }) {
  const winner = state.players.find((player) => player.id === state.winnerId);
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/80 p-4">
      <motion.div
        initial={{ scale: 0.9, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        className="w-full max-w-md rounded-3xl border border-gold-400/40 bg-felt-800 p-6 text-center"
        role="dialog"
        aria-label="نهاية اللعبة"
      >
        <p className="text-sm text-white/60">خلصت اللعبة</p>
        <h2 className="mt-2 text-2xl font-black text-gold-400">
          {winner ? `${winner.avatar} ${winner.nickname}` : 'لا فايز'}
        </h2>
        <p className="mt-1 text-sm text-white/70">أقل مجموع نقاط</p>
        <ul className="mt-4 space-y-1 text-sm">
          {state.ranking.map((playerId, index) => {
            const player = state.players.find((candidate) => candidate.id === playerId);
            if (!player) return null;
            return (
              <li key={playerId} className="flex items-center justify-between rounded-xl bg-black/25 px-3 py-2">
                <span>
                  {formatNumber(index + 1)}. {player.nickname}
                </span>
                <span className="font-bold">{formatNumber(player.score)}</span>
              </li>
            );
          })}
        </ul>
        <Button className="mt-5 w-full" size="lg" onClick={onLeave}>
          ارجع للرئيسية
        </Button>
      </motion.div>
    </div>
  );
}

export function ErrorToast({ message, onClose }: { message: string | null; onClose: () => void }) {
  const [visible, setVisible] = useState(Boolean(message));
  useEffect(() => {
    setVisible(Boolean(message));
    if (!message) return;
    const timer = setTimeout(onClose, 4000);
    return () => clearTimeout(timer);
  }, [message, onClose]);
  if (!visible || !message) return null;
  return (
    <div
      role="alert"
      className="fixed inset-x-0 top-3 z-50 mx-auto w-[92vw] max-w-md rounded-2xl border border-red-400/50 bg-red-950/90 px-4 py-3 text-sm text-red-100 shadow-xl"
    >
      {message}
    </div>
  );
}
