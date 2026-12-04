import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Telegram Live Geo Inspector',
  description:
    'Локальное приложение для мониторинга бессрочной live-геопозиции из Telegram, анализа истории и обнаружения аномалий в переданных координатах.',
  openGraph: {
    title: 'Telegram Live Geo Inspector',
    description:
      'Локальное приложение для мониторинга бессрочной live-геопозиции из Telegram, анализа истории и обнаружения аномалий в переданных координатах.',
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ru">
      <body className="min-h-screen flex flex-col bg-[#090d16] text-[#f3f4f6] antialiased">
        {children}
      </body>
    </html>
  );
}
