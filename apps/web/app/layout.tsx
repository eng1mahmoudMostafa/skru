import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'سكرو — لعبة الورق أونلاين',
  description: 'العب سكرو مع أصحابك أونلاين، بصوت مفتوح وطاولة عربية.',
};

export const viewport: Viewport = {
  themeColor: '#08281d',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl">
      <body className="min-h-screen font-sans">{children}</body>
    </html>
  );
}
