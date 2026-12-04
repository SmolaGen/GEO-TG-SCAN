import { NextRequest, NextResponse } from 'next/server';
import { getContactHistory } from '@/lib/config-store';

export async function GET(request: NextRequest) {
  const contactId = request.nextUrl.searchParams.get('contact_id') || '';
  if (!contactId) {
    return NextResponse.json({ gaps: [] });
  }
  const { gaps } = getContactHistory(contactId);
  return NextResponse.json({ gaps });
}
