'use client';

import type { Card, PublicPlayer, SerializedState } from '@skru/rules-engine';
import { PlayingCard } from './PlayingCard';
import { Seat } from './Seat';
import { formatNumber } from '@/lib/format';
import { cn } from '@/lib/cn';

export interface TableHandlers {
  onMySlotClick?: (slotIndex: number) => void;
  onOpponentSlotClick?: (playerId: string, slotIndex: number) => void;
  onDrawPileClick?: () => void;
  onDiscardClick?: () => void;
  selectedMySlots?: number[];
  selectedOpponent?: { playerId: string; slotIndex: number } | null;
  targeting?: boolean;
}

export function GameTable({
  state,
  hostId,
  speakingIds,
  handlers,
  myId,
  revealedSlots,
  unreadChatFrom = [],
}: {
  state: SerializedState;
  hostId: string;
  speakingIds: string[];
  handlers: TableHandlers;
  myId: string;
  /** Slots the player is allowed to see right now: peeks flip back down after the reveal window. */
  revealedSlots: number[];
  /** Players with a chat message the viewer has not opened yet. */
  unreadChatFrom?: string[];
}) {
  const me = state.players.find((player) => player.id === myId);
  const opponents = state.players.filter((player) => player.id !== myId);
  const revealed = state.revealedHands;
  const isMyTurn = state.currentPlayerId === myId;

  return (
    <div className="flex flex-col gap-3">
      <section aria-label="اللاعبون الآخرون" className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {opponents.map((player) => (
          <div key={player.id} className="flex flex-col gap-2">
            <Seat
              player={player}
              isTurn={state.currentPlayerId === player.id}
              isHost={player.id === hostId}
              speaking={speakingIds.includes(player.id)}
              hasUnreadChat={unreadChatFrom.includes(player.id)}
            />
            <div className="flex justify-center gap-1.5">
              {Array.from({ length: 4 }).map((_, slotIndex) => {
                const card = revealed?.[player.id]?.[slotIndex] ?? null;
                const empty = player.handCount <= slotIndex && !revealed;
                const isTarget =
                  handlers.selectedOpponent?.playerId === player.id &&
                  handlers.selectedOpponent?.slotIndex === slotIndex;
                const onPick = handlers.onOpponentSlotClick;
                return (
                  <PlayingCard
                    key={`${player.id}-${slotIndex}`}
                    size="sm"
                    card={card}
                    faceDown={!card && !empty}
                    empty={empty}
                    selected={isTarget}
                    disabled={!onPick || empty}
                    onClick={onPick ? () => onPick(player.id, slotIndex) : undefined}
                    label={
                      card
                        ? `بطاقة ${player.nickname}: ${card.label}`
                        : `بطاقة مقلوبة عند ${player.nickname} رقم ${slotIndex + 1}`
                    }
                  />
                );
              })}
            </div>
          </div>
        ))}
      </section>

      <section
        aria-label="الطاولة"
        className={cn(
          'felt-panel relative mx-auto flex w-full max-w-2xl items-center justify-center gap-8 px-6 py-6 shadow-table',
          isMyTurn && 'ring-1 ring-gold-400/40',
        )}
      >
        <div className="flex flex-col items-center gap-2">
          <PlayingCard
            faceDown
            size="lg"
            disabled={!handlers.onDrawPileClick}
            onClick={handlers.onDrawPileClick}
            label={`كومة السحب، ${state.deckCount} بطاقة`}
          />
          <span className="text-xs text-white/70">السحب · {formatNumber(state.deckCount)}</span>
        </div>

        <div className="flex flex-col items-center gap-2">
          {state.discardTop ? (
            <PlayingCard
              card={state.discardTop}
              size="lg"
              disabled={!handlers.onDiscardClick}
              onClick={handlers.onDiscardClick}
              label={`البطاقة المركزية: ${state.discardTop.label}`}
            />
          ) : (
            <PlayingCard empty size="lg" label="مفيش بطاقة مركزية" />
          )}
          <span className="text-xs text-white/70">المركزية</span>
        </div>

        {state.pendingDrawnCard ? (
          <div className="flex flex-col items-center gap-2 rounded-2xl border border-gold-400/60 bg-gold-500/10 p-3">
            <PlayingCard card={state.pendingDrawnCard} size="lg" label={`سحبت: ${state.pendingDrawnCard.label}`} />
            <span className="text-xs text-gold-400">الورقة المسحوبة</span>
          </div>
        ) : null}
      </section>

      <section aria-label="بطاقاتك" className="flex flex-col items-center gap-2">
        <div className="flex items-center gap-2 text-xs text-white/60">
          <span>إيدك</span>
          {me ? <span>· نقاط الجولة: {formatNumber(me.roundScore)}</span> : null}
          {me ? <span>· المجموع: {formatNumber(me.score)}</span> : null}
        </div>
        <div className="flex flex-wrap justify-center gap-1 sm:gap-2">
          {(state.mySlots ?? []).map((slot, slotIndex) => {
            const known = slot && slot !== 'hidden' ? (slot as Card) : null;
            const faceUp = known !== null && revealedSlots.includes(slotIndex);
            const selected = handlers.selectedMySlots?.includes(slotIndex) ?? false;
            const onPick = handlers.onMySlotClick;
            return (
              <PlayingCard
                key={slotIndex}
                size="hand"
                card={faceUp ? known : null}
                empty={slot === null}
                faceDown={slot === 'hidden' || (known !== null && !faceUp)}
                selected={selected}
                disabled={!onPick || slot === null}
                onClick={onPick ? () => onPick(slotIndex) : undefined}
                label={faceUp && known ? `بطاقتك: ${known.label}` : `بطاقتك المقلوبة رقم ${slotIndex + 1}`}
              />
            );
          })}
        </div>
      </section>
    </div>
  );
}
