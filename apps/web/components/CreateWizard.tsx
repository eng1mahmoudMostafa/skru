'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import type { GameMode, RoomSnapshot } from '@skru/rules-engine';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Switch } from './ui/switch';
import { AVATARS, loadIdentity, upsertIdentity } from '@/lib/identity';
import { emitAck } from '@/lib/socket';
import { cn } from '@/lib/cn';
import { formatNumber } from '@/lib/format';

type Privacy = 'public' | 'private';

export function CreateWizard() {
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [nickname, setNickname] = useState(loadIdentity()?.nickname ?? '');
  const [avatar, setAvatar] = useState(loadIdentity()?.avatar ?? AVATARS[0]);
  const [mode, setMode] = useState<GameMode>('solo');
  const [playerCount, setPlayerCount] = useState(4);
  const [teamCount, setTeamCount] = useState(2);
  const [threshold, setThreshold] = useState(100);
  const [silentRound, setSilentRound] = useState(false);
  const [doubleRound, setDoubleRound] = useState(false);
  const [privacy, setPrivacy] = useState<Privacy>('private');
  const [voice, setVoice] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const totalPlayers = mode === 'teams' ? teamCount * 2 : playerCount;
  const nicknameValid = nickname.trim().length >= 2 && nickname.trim().length <= 16;

  const create = async () => {
    setBusy(true);
    setError(null);
    const identity = upsertIdentity(nickname.trim(), avatar);
    const result = await emitAck<RoomSnapshot>('room:create', {
      profile: identity,
      mode,
      settings: { threshold, silentRound, doubleRound, turnTimerSec: 30 },
      playerCount,
      teamCount: mode === 'teams' ? teamCount : undefined,
      privacy,
      voice,
    });
    setBusy(false);
    if (!result.ok) {
      setError(result.error.message);
      return;
    }
    router.push(`/room/${result.data.state.code}`);
  };

  const stepTitles = ['بياناتك', 'نوع اللعب', 'عدد اللاعبين', 'إعدادات الغرفة'];

  return (
    <div className="mx-auto w-full max-w-lg">
      <div className="mb-4 flex items-center justify-between text-xs text-white/60">
        <span>
          خطوة {formatNumber(step)} من {formatNumber(4)} · {stepTitles[step - 1]}
        </span>
        <span className="text-white/40">{formatNumber(totalPlayers)} لاعبين</span>
      </div>

      <div className="felt-panel space-y-4 p-5">
        {step === 1 ? (
          <>
            <label className="block text-sm text-white/80" htmlFor="nickname">
              الاسم (من ٢ لـ ١٦ حرف)
            </label>
            <Input
              id="nickname"
              value={nickname}
              onChange={(event) => setNickname(event.target.value)}
              placeholder="اكتب اسمك"
              maxLength={16}
              autoComplete="nickname"
            />
            <div>
              <p className="mb-2 text-sm text-white/80">اختار شكل</p>
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="اختيار الشكل">
                {AVATARS.map((option) => (
                  <button
                    key={option}
                    type="button"
                    role="radio"
                    aria-checked={avatar === option}
                    aria-label={`شكل ${option}`}
                    onClick={() => setAvatar(option)}
                    className={cn(
                      'flex h-12 w-12 items-center justify-center rounded-2xl border text-2xl transition',
                      avatar === option
                        ? 'border-gold-400 bg-gold-500/20'
                        : 'border-white/15 bg-black/20 hover:border-white/30',
                    )}
                  >
                    {option}
                  </button>
                ))}
              </div>
            </div>
          </>
        ) : null}

        {step === 2 ? (
          <div className="space-y-2" role="radiogroup" aria-label="نوع اللعب">
            {[
              { value: 'solo' as GameMode, title: 'لعب فردي', hint: 'كل واحد بيحسب لوحده' },
              { value: 'teams' as GameMode, title: 'لعب بالمجموعات', hint: 'فريقين أو ٣ فرق، كل فريق لاعبين' },
            ].map((option) => (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={mode === option.value}
                onClick={() => setMode(option.value)}
                className={cn(
                  'w-full rounded-2xl border px-4 py-3 text-right transition',
                  mode === option.value
                    ? 'border-gold-400 bg-gold-500/10'
                    : 'border-white/15 bg-black/20 hover:border-white/30',
                )}
              >
                <span className="block font-semibold text-white">{option.title}</span>
                <span className="block text-xs text-white/60">{option.hint}</span>
              </button>
            ))}
          </div>
        ) : null}

        {step === 3 ? (
          <div className="space-y-4">
            {mode === 'solo' ? (
              <>
                <p className="text-sm text-white/80">عدد اللاعبين</p>
                <div className="flex flex-wrap gap-2">
                  {[2, 3, 4, 5, 6].map((count) => (
                    <button
                      key={count}
                      type="button"
                      onClick={() => setPlayerCount(count)}
                      aria-pressed={playerCount === count}
                      className={cn(
                        'h-12 w-12 rounded-2xl border text-lg font-bold transition',
                        playerCount === count
                          ? 'border-gold-400 bg-gold-500/20 text-gold-400'
                          : 'border-white/15 bg-black/20 text-white/80',
                      )}
                    >
                      {formatNumber(count)}
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <>
                <p className="text-sm text-white/80">عدد الفرق</p>
                <div className="flex gap-2">
                  {[2, 3].map((count) => (
                    <button
                      key={count}
                      type="button"
                      onClick={() => setTeamCount(count)}
                      aria-pressed={teamCount === count}
                      className={cn(
                        'h-12 flex-1 rounded-2xl border text-sm font-bold transition',
                        teamCount === count
                          ? 'border-gold-400 bg-gold-500/20 text-gold-400'
                          : 'border-white/15 bg-black/20 text-white/80',
                      )}
                    >
                      {formatNumber(count)} فرق
                    </button>
                  ))}
                </div>
                <p className="text-xs text-white/60">كل فريق لاعبين، يعني {formatNumber(teamCount * 2)} لاعبين.</p>
              </>
            )}
            <div className="rounded-2xl border border-white/10 bg-black/25 px-4 py-3 text-sm text-white/80">
              {mode === 'solo'
                ? `${formatNumber(playerCount)} لاعبين — فردي`
                : `${formatNumber(teamCount * 2)} لاعبين — ${formatNumber(teamCount)} فرق (${['أ', 'ب', 'ج']
                    .slice(0, teamCount)
                    .join('، ')})`}
            </div>
          </div>
        ) : null}

        {step === 4 ? (
          <div className="space-y-3">
            <div>
              <p className="mb-2 text-sm text-white/80">حد النقاط اللي بتخلص عنده اللعبة</p>
              <div className="flex gap-2">
                {[50, 100, 200].map((value) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setThreshold(value)}
                    aria-pressed={threshold === value}
                    className={cn(
                      'h-11 flex-1 rounded-2xl border text-sm font-bold transition',
                      threshold === value
                        ? 'border-gold-400 bg-gold-500/20 text-gold-400'
                        : 'border-white/15 bg-black/20 text-white/80',
                    )}
                  >
                    {formatNumber(value)}
                  </button>
                ))}
              </div>
            </div>
            <Switch id="silent" checked={silentRound} onCheckedChange={setSilentRound} label="جولة صامتة (+١٠ للي يتكلم)" />
            <Switch id="double" checked={doubleRound} onCheckedChange={setDoubleRound} label="جولة مضاعفة (النقاط ×٢)" />
            <Switch id="voice" checked={voice} onCheckedChange={setVoice} label="الشات الصوتي (الميك مفتوح)" />
            <div>
              <p className="mb-2 text-sm text-white/80">الخصوصية</p>
              <div className="flex gap-2">
                {[
                  { value: 'private' as Privacy, label: 'خاصة (كود)' },
                  { value: 'public' as Privacy, label: 'عامة' },
                ].map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => setPrivacy(option.value)}
                    aria-pressed={privacy === option.value}
                    className={cn(
                      'h-11 flex-1 rounded-2xl border text-sm font-bold transition',
                      privacy === option.value
                        ? 'border-gold-400 bg-gold-500/20 text-gold-400'
                        : 'border-white/15 bg-black/20 text-white/80',
                    )}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : null}

        {error ? <p className="text-sm text-red-300">{error}</p> : null}

        <div className="flex gap-2 pt-2">
          {step > 1 ? (
            <Button variant="secondary" size="lg" className="flex-1" onClick={() => setStep(step - 1)}>
              رجوع
            </Button>
          ) : null}
          {step < 4 ? (
            <Button
              size="lg"
              className="flex-1"
              disabled={step === 1 && !nicknameValid}
              onClick={() => setStep(step + 1)}
            >
              التالي
            </Button>
          ) : (
            <Button size="lg" className="flex-1" disabled={busy || !nicknameValid} onClick={() => void create()}>
              {busy ? 'بيجهز الغرفة…' : 'إنشاء الغرفة'}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
