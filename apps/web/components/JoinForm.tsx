'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import type { RoomSnapshot } from '@skru/rules-engine';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { AVATARS, loadIdentity, upsertIdentity } from '@/lib/identity';
import { emitAck } from '@/lib/socket';
import { cn } from '@/lib/cn';

export function JoinForm({ initialCode = '' }: { initialCode?: string }) {
  const router = useRouter();
  const [code, setCode] = useState(initialCode.toUpperCase());
  const [nickname, setNickname] = useState(loadIdentity()?.nickname ?? '');
  const [avatar, setAvatar] = useState(loadIdentity()?.avatar ?? AVATARS[0]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const valid = code.trim().length >= 4 && nickname.trim().length >= 2 && nickname.trim().length <= 16;

  const join = async () => {
    setBusy(true);
    setError(null);
    const identity = upsertIdentity(nickname.trim(), avatar);
    const result = await emitAck<RoomSnapshot>('room:join', { code: code.trim().toUpperCase(), profile: identity });
    setBusy(false);
    if (!result.ok) {
      setError(result.error.message);
      return;
    }
    router.push(`/room/${result.data.state.code}`);
  };

  return (
    <div className="mx-auto w-full max-w-md space-y-4">
      <div className="felt-panel space-y-4 p-5">
        <div>
          <label htmlFor="code" className="mb-2 block text-sm text-white/80">
            كود الغرفة
          </label>
          <Input
            id="code"
            value={code}
            onChange={(event) => setCode(event.target.value.toUpperCase())}
            placeholder="ABC123"
            maxLength={8}
            className="text-center text-xl tracking-[0.4em]"
            autoCapitalize="characters"
          />
        </div>
        <div>
          <label htmlFor="join-nickname" className="mb-2 block text-sm text-white/80">
            اسمك
          </label>
          <Input
            id="join-nickname"
            value={nickname}
            onChange={(event) => setNickname(event.target.value)}
            placeholder="اكتب اسمك"
            maxLength={16}
          />
        </div>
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
                  avatar === option ? 'border-gold-400 bg-gold-500/20' : 'border-white/15 bg-black/20',
                )}
              >
                {option}
              </button>
            ))}
          </div>
        </div>
        {error ? <p className="text-sm text-red-300">{error}</p> : null}
        <Button size="lg" className="w-full" disabled={!valid || busy} onClick={() => void join()}>
          {busy ? 'بيدخل…' : 'ادخل الغرفة'}
        </Button>
      </div>
    </div>
  );
}
