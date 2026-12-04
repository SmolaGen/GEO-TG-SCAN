import { NextResponse } from 'next/server';

export async function GET() {
  return NextResponse.json({
    authenticated: false,
    auth_step: 'idle',
    connected_ws_clients: 0,
    mode: 'nextjs_standalone',
    disclaimer:
      'Telegram передаёт только заявленные отправителем данные. Приложение НЕ может доказать подмену и НЕ может доказать подлинность. Любая аномалия — это предупреждение эвристики.',
  });
}
