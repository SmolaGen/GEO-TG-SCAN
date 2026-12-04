import { NextResponse } from 'next/server';

export async function POST() {
  return NextResponse.json(
    {
      status: 'error',
      error:
        'Проверка 2FA Telegram MTProto выполняется в локальном Python-демоне (./run.sh).',
    },
    { status: 501 }
  );
}
