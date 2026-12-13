'use client';

import { Mic, MicOff, PhoneOff, Volume2 } from 'lucide-react';
import type { VoiceState } from '@/lib/useVoice';
import { Button } from './ui/button';
import { cn } from '@/lib/cn';

export function VoiceBar({ voice, speakingNames }: { voice: VoiceState; speakingNames: string[] }) {
  const statusLabel: Record<string, string> = {
    idle: 'الصوت مش متصل',
    connecting: 'بيوصل الصوت…',
    connected: voice.muted ? 'الميك مكتوم' : 'الميك مفتوح',
    disabled: 'من غير صوت (شات بس)',
    denied: 'الميك مرفوض',
    error: 'خطأ في الصوت',
  };

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-white/10 bg-black/25 px-3 py-2">
      <span
        className={cn(
          'flex items-center gap-1.5 text-xs',
          voice.status === 'connected' ? 'text-emerald-300' : 'text-white/60',
        )}
      >
        <Volume2 className="h-3.5 w-3.5" aria-hidden />
        {statusLabel[voice.status] ?? voice.status}
      </span>

      {voice.status === 'connected' ? (
        <>
          {voice.needsAudioUnlock ? (
            <Button size="sm" onClick={() => void voice.unlockAudio()}>
              <Volume2 className="h-4 w-4" aria-hidden />
              شغّل الصوت
            </Button>
          ) : null}
          <Button
            size="sm"
            variant={voice.muted ? 'danger' : 'secondary'}
            onClick={() => void voice.toggleMute()}
            aria-pressed={voice.muted}
          >
            {voice.muted ? <MicOff className="h-4 w-4" aria-hidden /> : <Mic className="h-4 w-4" aria-hidden />}
            {voice.muted ? 'شغّل الميك' : 'اكتم'}
          </Button>
          {speakingNames.length > 0 ? (
            <span className="text-xs text-gold-400">بيتكلم: {speakingNames.join('، ')}</span>
          ) : null}
        </>
      ) : (
        <>
          {voice.reason ? <span className="text-[11px] text-white/50">{voice.reason}</span> : null}
          <Button size="sm" variant="outline" onClick={() => void voice.connect()}>
            جرّب الصوت
          </Button>
          {voice.status !== 'idle' ? (
            <Button size="sm" variant="ghost" onClick={voice.leave} aria-label="اطلع من الصوت">
              <PhoneOff className="h-4 w-4" aria-hidden />
            </Button>
          ) : null}
        </>
      )}
    </div>
  );
}
