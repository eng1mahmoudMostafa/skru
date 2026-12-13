'use client';

import Link from 'next/link';
import { Globe, HelpCircle, Plus, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { RulesModal } from '@/components/RulesModal';

export default function LandingPage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-8 px-5 py-10">
      <header className="text-center">
        <p className="text-xs tracking-[0.4em] text-gold-400">SKRU</p>
        <h1 className="mt-2 text-5xl font-black text-white drop-shadow">سكرو</h1>
        <p className="mt-3 max-w-sm text-sm text-white/70">
          لعبة الورق المصرية أونلاين. طاولة واحدة، صوت مفتوح، وأقل مجموع نقاط يكسب.
        </p>
      </header>

      <div className="flex w-full max-w-sm flex-col gap-3">
        <Button asChild size="xl" className="w-full">
          <Link href="/create">
            <Plus className="h-5 w-5" aria-hidden />
            إنشاء غرفة
          </Link>
        </Button>
        <Button asChild size="xl" variant="secondary" className="w-full">
          <Link href="/join">
            <Users className="h-5 w-5" aria-hidden />
            الانضمام إلى غرفة
          </Link>
        </Button>
      </div>

      <div className="flex items-center gap-4">
        <RulesModal
          trigger={
            <Button variant="ghost" size="sm">
              <HelpCircle className="h-4 w-4" aria-hidden />
              كيف تلعب؟
            </Button>
          }
        />
        <span className="flex items-center gap-1 rounded-full border border-white/15 px-3 py-1 text-[11px] text-white/60">
          <Globe className="h-3 w-3" aria-hidden />
          العربية
        </span>
      </div>

      <footer className="mt-4 max-w-md text-center text-[11px] leading-5 text-white/40">
        من ٢ لـ ٦ لاعبين · فردي أو فرق · توزيعة ٤ بطاقات · ٤ توزيعات في الجولة.
        <br />
        القواعد متأكدة من تطبيق سكرو الرسمي.
      </footer>
    </main>
  );
}
