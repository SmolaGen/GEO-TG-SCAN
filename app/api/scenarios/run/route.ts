import { NextRequest, NextResponse } from 'next/server';
import { getDetectorConfig, saveContactEvaluation, DataGap } from '@/lib/config-store';
import { evaluatePoint, EvaluatedGeoPoint } from '@/lib/detector';
import { SCENARIO_GENERATORS } from '@/lib/scenarios';

export async function POST(request: NextRequest) {
  const scenarioId = request.nextUrl.searchParams.get('id') || '';
  const scDef = SCENARIO_GENERATORS[scenarioId];

  if (!scDef) {
    return NextResponse.json({ detail: 'Сценарий не найден' }, { status: 404 });
  }

  const cfg = getDetectorConfig();
  const rawPoints = scDef.generator();
  const evaluatedPoints: EvaluatedGeoPoint[] = [];

  for (const p of rawPoints) {
    const evaluated = evaluatePoint(p, evaluatedPoints, cfg);
    evaluatedPoints.push(evaluated);
  }

  const gaps: DataGap[] = [];
  for (let i = 1; i < evaluatedPoints.length; i++) {
    if (evaluatedPoints[i].is_after_gap) {
      gaps.push({
        contact_id: evaluatedPoints[i].contact_id,
        gap_start_ts: evaluatedPoints[i - 1].edit_date,
        gap_end_ts: evaluatedPoints[i].edit_date,
        reason: 'tunnel_signal_loss',
      });
    }
  }

  saveContactEvaluation(scenarioId, evaluatedPoints, gaps);

  return NextResponse.json({
    scenario: {
      id: scDef.id,
      title: scDef.title,
      description: scDef.description,
      expected_status: scDef.expected_status,
    },
    points: evaluatedPoints,
    gaps,
  });
}
