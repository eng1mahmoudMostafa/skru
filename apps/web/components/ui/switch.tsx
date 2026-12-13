'use client';

import * as React from 'react';
import * as SwitchPrimitive from '@radix-ui/react-switch';
import { cn } from '@/lib/cn';

export function Switch({
  checked,
  onCheckedChange,
  id,
  label,
}: {
  checked: boolean;
  onCheckedChange: (value: boolean) => void;
  id: string;
  label: string;
}) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-2xl border border-white/10 bg-black/20 px-4 py-3">
      <label htmlFor={id} className="text-sm text-white/85">
        {label}
      </label>
      <SwitchPrimitive.Root
        id={id}
        checked={checked}
        onCheckedChange={onCheckedChange}
        className={cn(
          'relative h-7 w-12 shrink-0 rounded-full border border-white/20 transition-colors',
          checked ? 'bg-gold-500' : 'bg-white/15',
        )}
      >
        <SwitchPrimitive.Thumb
          className={cn(
            'block h-5 w-5 rounded-full bg-white shadow transition-transform',
            checked ? '-translate-x-1 rtl:translate-x-[-22px]' : 'rtl:translate-x-[-2px]',
          )}
        />
      </SwitchPrimitive.Root>
    </div>
  );
}
