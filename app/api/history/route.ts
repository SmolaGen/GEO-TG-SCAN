import { NextRequest, NextResponse } from 'next/server';
import { deleteContactHistory, getContactHistory } from '@/lib/config-store';

export async function GET(request: NextRequest) {
  const contactId = request.nextUrl.searchParams.get('contact_id') || '';
  const onlyAnomalies =
    request.nextUrl.searchParams.get('only_anomalies') === 'true';

  if (!contactId) {
    return NextResponse.json({ points: [], gaps: [] });
  }

  const result = getContactHistory(contactId, onlyAnomalies);
  return NextResponse.json(result);
}

export async function DELETE(request: NextRequest) {
  const contactId = request.nextUrl.searchParams.get('contact_id') || '';
  if (!contactId) {
    return NextResponse.json({ deleted_points: 0, status: 'deleted' });
  }
  const deleted = deleteContactHistory(contactId);
  return NextResponse.json({ deleted_points: deleted, status: 'deleted' });
}
