'use client';

import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { JoinForm } from '@/components/JoinForm';

export default function JoinPage() {
  return (
    <main className="mx-auto max-w-md px-4 py-6">
      <div className="mb-4 flex items-center gap-2">
        <Link href="/" aria-label="رجوع" className="rounded-full p-2 text-white/70 hover:bg-white/10">
          <ArrowRight className="h-4 w-4" aria-hidden />
        </Link>
        <h1 className="text-xl font-bold text-white">الانضمام إلى غرفة</h1>
      </div>
      <JoinForm />
    </main>
  );
}
