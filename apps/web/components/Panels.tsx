'use client';

import { useRef, useState } from 'react';
import type { ChatMessage, LogEntry } from '@skru/rules-engine';
import { Button } from './ui/button';
import { Input } from './ui/input';

export function EventLog({ entries }: { entries: LogEntry[] }) {
  const [open, setOpen] = useState(true);
  return (
    <section className="felt-panel p-3" aria-label="سجل الأحداث">
      <button
        type="button"
        className="flex w-full items-center justify-between text-sm font-semibold text-white/80"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
      >
        <span>سجل الأحداث</span>
        <span aria-hidden>{open ? '−' : '+'}</span>
      </button>
      {open ? (
        <ol className="mt-2 max-h-56 space-y-1 overflow-y-auto text-xs text-white/70" aria-live="polite">
          {entries
            .slice()
            .reverse()
            .map((entry) => (
              <li key={entry.id} className="rounded-lg bg-black/20 px-2 py-1">
                {entry.text}
              </li>
            ))}
        </ol>
      ) : null}
    </section>
  );
}

export function ChatPanel({
  messages,
  onSend,
  disabled,
  onSeen,
}: {
  messages: ChatMessage[];
  onSend: (text: string) => void;
  disabled?: boolean;
  /** Called when the player opens the chat, so the avatar badge can clear. */
  onSeen?: () => void;
}) {
  const [text, setText] = useState('');
  const seenRef = useRef(false);
  const markSeen = () => {
    if (seenRef.current) return;
    seenRef.current = true;
    onSeen?.();
  };
  return (
    <section
      className="felt-panel flex flex-col p-3"
      aria-label="الشات"
      onPointerDown={markSeen}
      onFocus={markSeen}
    >
      <h2 className="text-sm font-semibold text-white/80">الشات</h2>
      <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto text-xs" aria-live="polite">
        {messages.length === 0 ? <li className="text-white/40">لسه مفيش رسايل</li> : null}
        {messages.map((message) => (
          <li key={message.id} className="rounded-lg bg-black/20 px-2 py-1">
            <span className="font-semibold text-gold-400">{message.nickname}: </span>
            <span className="text-white/80">{message.text}</span>
          </li>
        ))}
      </ul>
      <form
        className="mt-2 flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          const value = text.trim();
          if (!value) return;
          onSend(value);
          setText('');
        }}
      >
        <Input
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="اكتب رسالة"
          aria-label="نص الرسالة"
          className="h-10 text-sm"
          disabled={disabled}
        />
        <Button type="submit" size="sm" disabled={disabled || !text.trim()}>
          إرسال
        </Button>
      </form>
    </section>
  );
}
