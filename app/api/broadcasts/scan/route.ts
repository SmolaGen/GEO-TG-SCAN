import { NextResponse } from 'next/server';
import { SCENARIO_GENERATORS } from '@/lib/scenarios';

export async function GET() {
  const streams = Object.values(SCENARIO_GENERATORS).map((sc) => ({
    contact_id: sc.id,
    contact_name: sc.title,
    point_type: 'live',
    cached: true,
  }));

  return NextResponse.json({
    streams,
    cached: true,
    note: 'Отображены встроенные диагностические потоки. Для live-мониторинга Telegram MTProto используйте локальный Python-демон (./run.sh).',
  });
}
