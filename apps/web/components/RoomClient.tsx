'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, Gift, Hand, Layers, LogOut, Repeat2, Sparkles } from 'lucide-react';
import type { PeekReveal, SerializedState } from '@skru/rules-engine';
import { Button } from './ui/button';
import { GameTable } from './GameTable';
import { Lobby } from './Lobby';
import { JoinForm } from './JoinForm';
import { EventLog, ChatPanel } from './Panels';
import { VoiceBar } from './VoiceBar';
import { RulesModal } from './RulesModal';
import { DealSummaryOverlay, ErrorToast, GameEndOverlay, PeekOverlay, RoundSummaryOverlay } from './Overlays';
import { useRoom } from '@/lib/useRoom';
import { useVoice } from '@/lib/useVoice';
import { emitAck } from '@/lib/socket';
import { formatNumber, formatTimer } from '@/lib/format';
import { cn } from '@/lib/cn';

type Interaction =
  | { kind: 'idle' }
  | { kind: 'pickSlot'; action: 'center' | 'basra' | 'swapDrawn' | 'peekOwn' | 'takeGive' | 'giveOnly' | 'match' }
  | { kind: 'giveTarget'; action: 'takeGive' | 'giveOnly'; mySlot: number }
  | { kind: 'peekOther' }
  | { kind: 'swapPlayers'; mySlot?: number }
  | { kind: 'eyeMasterOwn'; picked: number[] };

const HINTS: Record<string, string> = {
  idle: '',
  center: 'اختار بطاقة من إيدك تستبدلها بالمركزية (من غير ما تشوف اللي هتطلع).',
  basra: 'اختار البطاقة اللي عايز ترميها من إيدك.',
  swapDrawn: 'اختار مكان البطاقة المسحوبة في إيدك.',
  peekOwn: 'اختار بطاقة من إيدك تشوفها.',
  peekOther: 'اختار بطاقة عند لاعب تاني تشوفها.',
  swapPlayers: 'اختار بطاقتك الأول، وبعدين بطاقة الخصم.',
  eyeMasterOwn: 'اختار كارتين من إيدك (١ من ٢).',
  takeGive: 'اختار ورقة من إيدك تدّيها، وبعدين اختار الخصم اللي تاخد منه ورقة.',
  giveOnly: 'اختار ورقة من إيدك تدّيها، وبعدين اختار اللاعب اللي تاخدها.',
  giveTarget: 'اختار اللاعب اللي هتاخد منه/تدّيله.',
  match: 'اختار الورقة المطابقة للمركزية من إيدك.',
};

export function RoomClient({ code }: { code: string }) {
  const router = useRouter();
  const { snapshot, chat, error, clearError, identity, connected } = useRoom(code);
  const [interaction, setInteraction] = useState<Interaction>({ kind: 'idle' });
  const [localError, setLocalError] = useState<string | null>(null);
  const [reveals, setReveals] = useState<PeekReveal[]>([]);
  const [unreadChatFrom, setUnreadChatFrom] = useState<string[]>([]);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const seenKnowledge = useRef<Set<string>>(new Set());
  // Stable identity: a new function on every render would keep restarting the 4s peek timer.
  const clearReveals = useCallback(() => setReveals([]), []);

  const state = snapshot?.state ?? null;
  const myId = identity?.playerId ?? '';
  const voice = useVoice(code, identity, Boolean(snapshot?.voiceEnabled));

  const me = state?.players.find((player) => player.id === myId);
  const isSpectator = Boolean(state) && !me;

  const call = useCallback(
    async (event: string, payload?: unknown) => {
      const result = await emitAck(event, payload);
      if (!result.ok) setLocalError(result.error.message);
      return result.ok;
    },
    [],
  );

  // New peeks pop up for four seconds.
  useEffect(() => {
    if (!state) return;
    const fresh = state.myKnowledge.filter(
      (item) => !seenKnowledge.current.has(`${item.playerId}:${item.slotIndex}:${item.card.id}`),
    );
    state.myKnowledge.forEach((item) => seenKnowledge.current.add(`${item.playerId}:${item.slotIndex}:${item.card.id}`));
    if (fresh.length > 0) setReveals(fresh);
  }, [state]);

  /**
   * A failed action leaves a banner until it is dismissed. Once the table moves on that
   * banner is stale (for example "resolve the drawn card first" after the draw was
   * resolved), so drop it whenever the game state advances.
   */
  useEffect(() => {
    setLocalError(null);
  }, [state?.turnNumber, state?.phase, state?.currentPlayerId, state?.dealInRound]);

  // The turn clock, mirrored from the server's setting.
  useEffect(() => {
    if (!state || state.phase !== 'playing' || !state.currentPlayerId) {
      setSecondsLeft(null);
      return;
    }
    const deadline = Date.now() + state.settings.turnTimerSec * 1000;
    setSecondsLeft(state.settings.turnTimerSec);
    const timer = setInterval(() => {
      setSecondsLeft(Math.max(0, Math.round((deadline - Date.now()) / 1000)));
    }, 500);
    return () => clearInterval(timer);
  }, [state?.phase, state?.currentPlayerId, state?.turnNumber, state?.settings.turnTimerSec, state]);

  // A chat message from someone else leaves a badge on their avatar until the chat is opened.
  useEffect(() => {
    const last = chat[chat.length - 1];
    if (!last || last.playerId === myId) return;
    setUnreadChatFrom((current) => (current.includes(last.playerId) ? current : [...current, last.playerId]));
  }, [chat, myId]);

  const names = useMemo(() => {
    const map: Record<string, string> = {};
    state?.players.forEach((player) => {
      map[player.id] = player.nickname;
    });
    return map;
  }, [state]);

  /** Only the slots inside the current peek window are drawn face up; the rest stay hidden. */
  const myRevealedSlots = useMemo(
    () => reveals.filter((reveal) => reveal.playerId === myId).map((reveal) => reveal.slotIndex),
    [reveals, myId],
  );

  const speakingNames = voice.speakingIds.map((id) => names[id] ?? '').filter(Boolean);

  const onMySlotClick = (slotIndex: number) => {
    if (interaction.kind === 'pickSlot') {
      const action = interaction.action;
      setInteraction({ kind: 'idle' });
      if (action === 'center') void call('game:center', { slotIndex });
      if (action === 'basra') void call('game:resolve', { action: 'basra', slotIndex });
      if (action === 'swapDrawn') void call('game:resolve', { action: 'swap', slotIndex });
      if (action === 'peekOwn') void call('game:command', { kind: 'peek_own', slotIndex });
      if (action === 'takeGive' || action === 'giveOnly') setInteraction({ kind: 'giveTarget', action, mySlot: slotIndex });
      if (action === 'match') void call('game:match', { slotIndex });
      return;
    }
    if (interaction.kind === 'swapPlayers' && interaction.mySlot === undefined) {
      setInteraction({ kind: 'swapPlayers', mySlot: slotIndex });
      return;
    }
    if (interaction.kind === 'eyeMasterOwn') {
      const picked = [...interaction.picked, slotIndex];
      if (picked.length < 2) {
        setInteraction({ kind: 'eyeMasterOwn', picked });
        return;
      }
      setInteraction({ kind: 'idle' });
      void call('game:command', { kind: 'eye_master_own', slotIndices: [picked[0], picked[1]] });
    }
  };

  const onOpponentSlotClick = (playerId: string, slotIndex: number) => {
    if (interaction.kind === 'giveTarget') {
      const { action, mySlot } = interaction;
      setInteraction({ kind: 'idle' });
      void call('game:command', {
        kind: action === 'takeGive' ? 'take_give' : 'give_only',
        mySlot,
        targetPlayerId: playerId,
      });
      return;
    }
    if (interaction.kind === 'peekOther') {
      setInteraction({ kind: 'idle' });
      void call('game:command', { kind: 'peek_other', targetPlayerId: playerId, slotIndex });
      return;
    }
    if (interaction.kind === 'swapPlayers' && interaction.mySlot !== undefined) {
      const mySlot = interaction.mySlot;
      setInteraction({ kind: 'idle' });
      void call('game:command', { kind: 'swap_players', mySlot, targetPlayerId: playerId, targetSlot: slotIndex });
    }
  };

  if (!identity) {
    return (
      <main className="mx-auto max-w-md p-4">
        <h1 className="mb-4 text-center text-xl font-bold">ادخل غرفة {code}</h1>
        <JoinForm initialCode={code} />
      </main>
    );
  }

  if (!state) {
    return (
      <main className="flex min-h-[60vh] flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="text-white/70">{connected ? 'بنحمّل الغرفة…' : 'بنوصل بالسيرفر…'}</p>
        <ErrorToast message={localError ?? error} onClose={() => { setLocalError(null); clearError(); }} />
        <Button variant="secondary" onClick={() => router.push('/')}>
          الرئيسية
        </Button>
      </main>
    );
  }

  const drawn = state.pendingDrawnCard;
  const canPickMySlots =
    interaction.kind === 'pickSlot' ||
    interaction.kind === 'eyeMasterOwn' ||
    (interaction.kind === 'swapPlayers' && interaction.mySlot === undefined);
  const canPickOpponent =
    interaction.kind === 'peekOther' || interaction.kind === 'swapPlayers' || interaction.kind === 'giveTarget';

  return (
    <main className="mx-auto max-w-3xl space-y-3 p-3 pb-24">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="icon" aria-label="اطلع من الغرفة" onClick={() => router.push('/')}>
            <LogOut className="h-4 w-4" aria-hidden />
          </Button>
          <div>
            <p className="text-sm font-bold text-white">
              سكرو · <span className="tracking-widest text-gold-400">{state.code}</span>
            </p>
            <p className="text-[11px] text-white/60">
              {state.phase === 'lobby'
                ? `لوبي · ${formatNumber(snapshot?.capacity ?? 0)} مقاعد`
                : `الجولة ${formatNumber(state.round)} · التوزيعة ${formatNumber(state.dealInRound)}/٤`}
              {state.mode === 'teams' ? ` · ${formatNumber(snapshot?.teamCount ?? 2)} فرق` : ''}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {state.phase === 'playing' && state.currentPlayerId ? (
            <span className="rounded-full bg-gold-500/15 px-3 py-1 text-xs text-gold-400">
              الدور على {names[state.currentPlayerId]}
              {secondsLeft !== null ? ` · ${formatTimer(secondsLeft)}ث` : ''}
            </span>
          ) : null}
          <RulesModal
            trigger={
              <Button variant="ghost" size="sm">
                القواعد
              </Button>
            }
          />
        </div>
      </header>

      {isSpectator ? (
        <p className="rounded-2xl border border-white/10 bg-black/25 px-4 py-2 text-center text-xs text-white/70">
          أنت مشاهد. هتلعب من الجولة الجديدة.
        </p>
      ) : null}

      {snapshot?.voiceEnabled ? <VoiceBar voice={voice} speakingNames={speakingNames} /> : null}

      {state.phase === 'lobby' ? (
        <Lobby
          snapshot={snapshot!}
          myId={myId}
          speakingIds={voice.speakingIds}
          onReady={(ready) => void call('room:ready', { ready })}
          onStart={() => void call('room:start')}
          onKick={(playerId) => void call('room:kick', { playerId })}
          onMove={(playerId, team) => void call('room:move', { playerId, team })}
        />
      ) : (
        <>
          <GameTable
            state={state}
            hostId={snapshot!.hostId}
            speakingIds={voice.speakingIds}
            myId={myId}
            revealedSlots={myRevealedSlots}
            unreadChatFrom={unreadChatFrom}
            handlers={{
              onMySlotClick: canPickMySlots ? onMySlotClick : undefined,
              onOpponentSlotClick: canPickOpponent ? onOpponentSlotClick : undefined,
              selectedMySlots:
                interaction.kind === 'eyeMasterOwn'
                  ? interaction.picked
                  : interaction.kind === 'swapPlayers' && interaction.mySlot !== undefined
                    ? [interaction.mySlot]
                    : [],
              onDrawPileClick: state.legal.canDraw ? () => void call('game:draw') : undefined,
              onDiscardClick: state.legal.canTakeCenter
                ? () => setInteraction({ kind: 'pickSlot', action: 'center' })
                : undefined,
            }}
          />

          {interaction.kind !== 'idle' ? (
            <p className="rounded-2xl border border-gold-400/40 bg-gold-500/10 px-4 py-2 text-center text-sm text-gold-400">
              {interaction.kind === 'pickSlot'
                ? HINTS[interaction.action]
                : interaction.kind === 'swapPlayers'
                  ? interaction.mySlot === undefined
                    ? HINTS.swapPlayers
                    : 'دلوقتي اختار بطاقة الخصم.'
                  : HINTS[interaction.kind] ?? ''}
              <button
                type="button"
                className="mr-3 text-xs text-white/60 underline"
                onClick={() => setInteraction({ kind: 'idle' })}
              >
                إلغاء
              </button>
            </p>
          ) : null}

          {state.skruCallerId ? (
            <p className="rounded-2xl border border-gold-400/40 bg-gold-500/10 px-4 py-2 text-center text-sm text-gold-400">
              {names[state.skruCallerId]} قال سكرو · فاضل {formatNumber(state.turnsAfterSkru ?? 0)} دور وبعدها الكشف.
            </p>
          ) : null}

          <section aria-label="أفعالك" className="felt-panel flex flex-wrap items-center justify-center gap-2 p-3">
            {drawn ? (
              <>
                {drawn.rank === '7' || drawn.rank === '8' ? (
                  <Button variant="secondary" onClick={() => setInteraction({ kind: 'pickSlot', action: 'peekOwn' })}>
                    <Sparkles className="h-4 w-4" aria-hidden />
                    شوف بطاقة من عندك
                  </Button>
                ) : null}
                {drawn.rank === '9' || drawn.rank === '10' ? (
                  <Button variant="secondary" onClick={() => setInteraction({ kind: 'peekOther' })}>
                    <Sparkles className="h-4 w-4" aria-hidden />
                    شوف بطاقة عند خصم
                  </Button>
                ) : null}
                {drawn.specialType === 'eye_master' ? (
                  <>
                    <Button variant="secondary" onClick={() => void call('game:command', { kind: 'eye_master_all' })}>
                      عين سيد: كل اللاعبين
                    </Button>
                    <Button variant="secondary" onClick={() => setInteraction({ kind: 'eyeMasterOwn', picked: [] })}>
                      عين سيد: كارتين من عندي
                    </Button>
                  </>
                ) : null}
                {drawn.specialType === 'swap' ? (
                  <Button variant="secondary" onClick={() => setInteraction({ kind: 'swapPlayers' })}>
                    <Repeat2 className="h-4 w-4" aria-hidden />
                    مبادلة مع خصم
                  </Button>
                ) : null}
                {drawn.specialType === 'take_give' ? (
                  <Button variant="secondary" onClick={() => setInteraction({ kind: 'pickSlot', action: 'takeGive' })}>
                    <Repeat2 className="h-4 w-4" aria-hidden />
                    خد وهات: اختار ورقة تدّيها
                  </Button>
                ) : null}
                {drawn.specialType === 'give_only' ? (
                  <Button variant="secondary" onClick={() => setInteraction({ kind: 'pickSlot', action: 'giveOnly' })}>
                    <Gift className="h-4 w-4" aria-hidden />
                    خود بس: ادّي ورقة
                  </Button>
                ) : null}
                {drawn.specialType === 'basra' ? (
                  <Button variant="secondary" onClick={() => setInteraction({ kind: 'pickSlot', action: 'basra' })}>
                    <Layers className="h-4 w-4" aria-hidden />
                    نسخ: ارمي بطاقة من إيدك
                  </Button>
                ) : null}
                <Button variant="outline" onClick={() => setInteraction({ kind: 'pickSlot', action: 'swapDrawn' })}>
                  بدّل المسحوبة
                </Button>
                <Button variant="danger" onClick={() => void call('game:resolve', { action: 'discard' })}>
                  ارمي المسحوبة
                </Button>
              </>
            ) : (
              <>
                <Button disabled={!state.legal.canDraw} onClick={() => void call('game:draw')}>
                  <Hand className="h-4 w-4" aria-hidden />
                  اسحب
                </Button>
                <Button
                  variant="secondary"
                  disabled={!state.legal.canPlayMatch}
                  onClick={() => setInteraction({ kind: 'pickSlot', action: 'match' })}
                >
                  نزّل ورقة مطابقة
                </Button>
                <Button
                  variant="secondary"
                  disabled={!state.legal.canTakeCenterIntoHand}
                  onClick={() => void call('game:take-center')}
                >
                  خد المركزية في إيدك
                </Button>
                <Button
                  variant="secondary"
                  disabled={!state.legal.canReplica}
                  onClick={() => setInteraction({ kind: 'pickSlot', action: 'basra' })}
                >
                  نسخ (Replica)
                </Button>
                <Button
                  variant={state.legal.canSkru ? 'primary' : 'outline'}
                  disabled={!state.legal.canSkru}
                  onClick={() => void call('game:skru')}
                >
                  سكرو
                </Button>
              </>
            )}
            {!state.legal.canDraw && !drawn && state.currentPlayerId !== myId ? (
              <span className="text-xs text-white/50">مستني دورك…</span>
            ) : null}
          </section>

        </>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <EventLog entries={state.log} />
        <ChatPanel
          messages={chat}
          onSend={(text) => void call('chat:send', { text })}
          disabled={isSpectator}
          onSeen={() => setUnreadChatFrom([])}
        />
      </div>

      <PeekOverlay reveals={reveals} names={names} onDone={clearReveals} />
      {state.phase === 'deal_scoring' ? (
        <DealSummaryOverlay state={state} onContinue={() => void call('game:next')} />
      ) : null}
      {state.phase === 'round_summary' ? (
        <RoundSummaryOverlay state={state} onContinue={() => void call('game:next')} />
      ) : null}
      {state.phase === 'ended' ? <GameEndOverlay state={state} onLeave={() => router.push('/')} /> : null}
      <ErrorToast
        message={localError ?? error}
        onClose={() => {
          setLocalError(null);
          clearError();
        }}
      />

      <footer className="flex items-center justify-center gap-2 pb-4 text-[11px] text-white/40">
        <ArrowRight className="h-3 w-3" aria-hidden />
        <span>
          السيرفر هو اللي بيوزّع وبيحسب. البطاقات المقلوبة مش بتوصل للمتصفح.
        </span>
      </footer>
    </main>
  );
}

export type { SerializedState };
