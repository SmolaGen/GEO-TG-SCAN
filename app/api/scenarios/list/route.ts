import { NextResponse } from 'next/server';
import { SCENARIO_GENERATORS } from '@/lib/scenarios';

export async function GET() {
  const list = Object.values(SCENARIO_GENERATORS).map((s) => ({
    id: s.id,
    title: s.title,
    description: s.description,
    expected_status: s.expected_status,
  }));
  return NextResponse.json(list);
}
