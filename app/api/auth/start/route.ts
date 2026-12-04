import { NextResponse } from 'next/server';

export async function POST() {
  return NextResponse.json(
    {
      status: 'error',
      error:
        'Прямое подключение Telegram MTProto (Telethon TCP) недоступно в веб-сборке Next.js. Для мониторинга реальных диалогов запустите локальный Python-демон командой ./run.sh.',
    },
    { status: 501 }
  );
}
