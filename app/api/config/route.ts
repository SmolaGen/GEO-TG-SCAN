import { NextRequest, NextResponse } from 'next/server';
import { getDetectorConfig, updateDetectorConfig } from '@/lib/config-store';
import { DetectorConfig } from '@/lib/detector';

export async function GET() {
  return NextResponse.json(getDetectorConfig());
}

export async function PUT(request: NextRequest) {
  try {
    const body = (await request.json()) as Partial<DetectorConfig>;
    const sanitized: Partial<DetectorConfig> = {};

    const numericKeys: (keyof DetectorConfig)[] = [
      'max_credible_speed_kmh',
      'flight_speed_threshold_kmh',
      'flight_min_points',
      'teleport_min_distance_m',
      'ping_pong_min_dist_m',
      'ping_pong_max_time_s',
      'heading_diff_threshold_deg',
      'heading_min_speed_kmh',
      'smoothness_min_points',
      'smoothness_max_speed_std',
      'smoothness_max_bearing_std',
      'accuracy_min_realistic_m',
      'accuracy_fixed_reps',
      'min_decimal_places',
      'frozen_min_edits',
      'timing_max_weight',
      'type_discontinuity_dist_m',
      'stale_timeout_s',
    ];

    for (const key of numericKeys) {
      const val = body[key];
      if (typeof val === 'number' && Number.isFinite(val)) {
        if (key === 'timing_max_weight') {
          sanitized[key] = Math.min(5, Math.max(0, Math.round(val)));
        } else {
          (sanitized[key] as number) = val;
        }
      }
    }

    if (typeof body.check_impossible_location === 'boolean') {
      sanitized.check_impossible_location = body.check_impossible_location;
    }

    const updated = updateDetectorConfig(sanitized);
    return NextResponse.json({ status: 'updated', config: updated });
  } catch {
    return NextResponse.json(
      { detail: 'Некорректный JSON конфигурации' },
      { status: 400 }
    );
  }
}
