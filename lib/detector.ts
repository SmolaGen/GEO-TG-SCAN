export interface DetectorConfig {
  max_credible_speed_kmh: number;
  flight_speed_threshold_kmh: number;
  flight_min_points: number;
  teleport_min_distance_m: number;
  ping_pong_min_dist_m: number;
  ping_pong_max_time_s: number;
  heading_diff_threshold_deg: number;
  heading_min_speed_kmh: number;
  smoothness_min_points: number;
  smoothness_max_speed_std: number;
  smoothness_max_bearing_std: number;
  accuracy_min_realistic_m: number;
  accuracy_fixed_reps: number;
  min_decimal_places: number;
  frozen_min_edits: number;
  timing_max_weight: number;
  type_discontinuity_dist_m: number;
  check_impossible_location: boolean;
  stale_timeout_s: number;
}

export const DEFAULT_DETECTOR_CONFIG: DetectorConfig = {
  max_credible_speed_kmh: 250.0,
  flight_speed_threshold_kmh: 350.0,
  flight_min_points: 4,
  teleport_min_distance_m: 2000.0,
  ping_pong_min_dist_m: 1000.0,
  ping_pong_max_time_s: 120.0,
  heading_diff_threshold_deg: 65.0,
  heading_min_speed_kmh: 15.0,
  smoothness_min_points: 30,
  smoothness_max_speed_std: 0.05,
  smoothness_max_bearing_std: 0.05,
  accuracy_min_realistic_m: 1.0,
  accuracy_fixed_reps: 8,
  min_decimal_places: 4,
  frozen_min_edits: 5,
  timing_max_weight: 5,
  type_discontinuity_dist_m: 100.0,
  check_impossible_location: true,
  stale_timeout_s: 180.0,
};

export interface AnomalyFlag {
  rule_id: string;
  rule_name: string;
  weight: number;
  explanation: string;
  observed_value: string;
  threshold: string;
}

export interface RawGeoPoint {
  contact_id: string;
  contact_name: string;
  chat_id: string;
  message_id: number;
  point_type: 'live' | 'static';
  lat: number;
  lon: number;
  accuracy: number | null;
  heading: number | null;
  live_period?: number | null;
  edit_date: number;
  received_at: number;
  edit_number: number;
  is_after_gap?: boolean;
}

export interface EvaluatedGeoPoint extends RawGeoPoint {
  distance_from_prev: number;
  speed_kmh: number;
  bearing_deg: number | null;
  anomaly_score: number;
  anomaly_flags: AnomalyFlag[];
  overall_status: 'clean' | 'suspicious' | 'flagged';
  status_text: string;
  is_flight: boolean;
  is_after_gap: boolean;
}

export function haversineDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371000.0;
  const toRad = (deg: number) => (deg * Math.PI) / 180.0;
  const phi1 = toRad(lat1);
  const phi2 = toRad(lat2);
  const dphi = toRad(lat2 - lat1);
  const dlambda = toRad(lon2 - lon1);

  const a =
    Math.sin(dphi / 2.0) ** 2 +
    Math.cos(phi1) * Math.cos(phi2) * Math.sin(dlambda / 2.0) ** 2;
  const c = 2.0 * Math.atan2(Math.sqrt(a), Math.sqrt(1.0 - a));
  return R * c;
}

export function calculateBearingDeg(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180.0;
  const toDeg = (rad: number) => (rad * 180.0) / Math.PI;
  const phi1 = toRad(lat1);
  const phi2 = toRad(lat2);
  const dlambda = toRad(lon2 - lon1);

  const y = Math.sin(dlambda) * Math.cos(phi2);
  const x =
    Math.cos(phi1) * Math.sin(phi2) -
    Math.sin(phi1) * Math.cos(phi2) * Math.cos(dlambda);
  const theta = Math.atan2(y, x);
  return (toDeg(theta) + 360.0) % 360.0;
}

export function angularDifferenceDeg(a: number, b: number): number {
  const diff = Math.abs(a - b) % 360.0;
  return diff > 180.0 ? 360.0 - diff : diff;
}

export function calculateSpeedKmh(distanceM: number, deltaSeconds: number): number {
  const dt = Math.max(deltaSeconds, 1.0);
  return (distanceM / dt) * 3.6;
}

export function getDecimalPlaces(val: number): number {
  const s = val.toFixed(10).replace(/0+$/, '').replace(/\.$/, '');
  if (!s.includes('.')) return 0;
  return s.split('.')[1].length;
}

export function standardDeviation(values: number[]): number {
  if (values.length < 2) return 0.0;
  const mean = values.reduce((acc, v) => acc + v, 0) / values.length;
  const variance =
    values.reduce((acc, v) => acc + (v - mean) ** 2, 0) / (values.length - 1);
  return Math.sqrt(variance);
}

export function evaluatePoint(
  current: RawGeoPoint,
  history: EvaluatedGeoPoint[],
  cfg: DetectorConfig
): EvaluatedGeoPoint {
  const flags: AnomalyFlag[] = [];
  const prev = history.length > 0 ? history[history.length - 1] : null;

  let distanceM = 0.0;
  let speedKmh = 0.0;
  let bearingDeg: number | null = null;
  let deltaSeconds = 1.0;

  const isAfterGap = Boolean(current.is_after_gap);
  let isFlight = false;

  if (prev) {
    distanceM = haversineDistanceMeters(prev.lat, prev.lon, current.lat, current.lon);
    const editDelta = (current.edit_date || 0) - (prev.edit_date || 0);
    const recvDelta = ((current.received_at || 0) - (prev.received_at || 0)) / 1000.0;

    deltaSeconds = editDelta > 0 ? editDelta : recvDelta > 0.1 ? recvDelta : 1.0;
    speedKmh = calculateSpeedKmh(distanceM, deltaSeconds);

    if (distanceM > 0.5) {
      bearingDeg = calculateBearingDeg(prev.lat, prev.lon, current.lat, current.lon);
    } else {
      bearingDeg = prev.bearing_deg;
    }
  }

  // GAP CHECK
  if (isAfterGap) {
    flags.push({
      rule_id: 'data_gap_resumption',
      rule_name: 'Скачок после пробела (данных нет)',
      weight: 0,
      explanation: `Точка получена после перерыва в получении данных (${deltaSeconds.toFixed(
        0
      )} с). Смещение на ${distanceM.toFixed(
        0
      )} м не штрафуется за скорость, так как промежуточные точки отсутствуют.`,
      observed_value: `Пробел ${deltaSeconds.toFixed(0)} с, ${distanceM.toFixed(0)} м`,
      threshold: 'Возобновление после пробела',
    });
  } else if (prev && current.point_type === 'live' && prev.point_type === 'live') {
    const acc1 = prev.accuracy ?? 15.0;
    const acc2 = current.accuracy ?? 15.0;
    const accuracySum = acc1 + acc2;

    if (distanceM > accuracySum) {
      const instantTeleportLeap =
        distanceM >= cfg.teleport_min_distance_m && deltaSeconds <= 5.0;
      const isHighSpeed =
        !instantTeleportLeap &&
        speedKmh >= cfg.flight_speed_threshold_kmh &&
        speedKmh <= 1150.0;

      if (isHighSpeed) {
        const recentSpeeds = history
          .slice(-(cfg.flight_min_points - 1))
          .map((p) => p.speed_kmh || 0);
        const hasFlightSeries =
          recentSpeeds.length >= cfg.flight_min_points - 1 &&
          recentSpeeds.every((s) => s >= cfg.flight_speed_threshold_kmh * 0.8);

        if (hasFlightSeries || history.length < cfg.flight_min_points) {
          isFlight = true;
          flags.push({
            rule_id: 'possible_flight',
            rule_name: 'Возможно, перелёт (авиа)',
            weight: 0,
            explanation: `Скорость ${speedKmh.toFixed(0)} км/ч (${distanceM.toFixed(
              0
            )} м за ${deltaSeconds.toFixed(
              1
            )} с) характерна для авиаперелёта. Баллы за скорость не начисляются.`,
            observed_value: `${speedKmh.toFixed(0)} км/ч`,
            threshold: `> ${cfg.flight_speed_threshold_kmh.toFixed(0)} км/ч`,
          });
        } else {
          flags.push({
            rule_id: 'teleportation',
            rule_name: 'Телепортация координат',
            weight: 45,
            explanation: `Скорость перемещения ${speedKmh.toFixed(
              0
            )} км/ч без устойчивой траектории полёта превышает порог.`,
            observed_value: `${speedKmh.toFixed(0)} км/ч`,
            threshold: `${cfg.max_credible_speed_kmh.toFixed(0)} км/ч`,
          });
        }
      } else if (instantTeleportLeap || speedKmh > cfg.max_credible_speed_kmh) {
        flags.push({
          rule_id: 'teleportation',
          rule_name: 'Телепортация координат',
          weight: 45,
          explanation: `Скорость перемещения ${speedKmh.toFixed(0)} км/ч (${distanceM.toFixed(
            0
          )} м за ${deltaSeconds.toFixed(
            1
          )} с) при сумме радиусов точности ${accuracySum.toFixed(
            0
          )} м превышает правдоподобный наземный порог.`,
          observed_value: `${speedKmh.toFixed(0)} км/ч (${distanceM.toFixed(0)} м)`,
          threshold: `${cfg.max_credible_speed_kmh.toFixed(0)} км/ч`,
        });
      }
    }
  }

  // RULE 2: Ping-Pong
  if (!isAfterGap && history.length >= 2 && prev && current.point_type === 'live') {
    const pPrev = history[history.length - 2];
    const dAb = haversineDistanceMeters(pPrev.lat, pPrev.lon, prev.lat, prev.lon);
    const dBc = haversineDistanceMeters(prev.lat, prev.lon, current.lat, current.lon);
    const dAc = haversineDistanceMeters(pPrev.lat, pPrev.lon, current.lat, current.lon);
    let timeTotal = (current.edit_date || 0) - (pPrev.edit_date || 0);
    if (timeTotal <= 0) {
      timeTotal = ((current.received_at || 0) - (pPrev.received_at || 0)) / 1000.0;
    }

    if (
      dAb >= cfg.ping_pong_min_dist_m &&
      dBc >= cfg.ping_pong_min_dist_m &&
      dAc <= 350.0 &&
      timeTotal <= cfg.ping_pong_max_time_s * 2
    ) {
      flags.push({
        rule_id: 'ping_pong_jitter',
        rule_name: 'Метание координат (Bounce)',
        weight: 35,
        explanation: `Отскок на ${dAb.toFixed(
          0
        )} м и возврат в исходную область за ${timeTotal.toFixed(
          0
        )} с. Характерно для ложной базовой станции или Wi-Fi.`,
        observed_value: `Отскок ${dAb.toFixed(0)} м`,
        threshold: `< ${cfg.ping_pong_min_dist_m.toFixed(0)} м`,
      });
    }
  }

  // RULE 3: Heading mismatch
  const currHeading = current.heading;
  if (
    !isAfterGap &&
    prev &&
    currHeading !== null &&
    currHeading !== undefined &&
    bearingDeg !== null &&
    speedKmh >= cfg.heading_min_speed_kmh &&
    distanceM >= 25.0
  ) {
    const diff = angularDifferenceDeg(currHeading, bearingDeg);
    if (diff > cfg.heading_diff_threshold_deg) {
      flags.push({
        rule_id: 'heading_mismatch',
        rule_name: 'Несогласованность курса и вектора',
        weight: 20,
        explanation: `Заявленный курс компаса (${currHeading}°) расходится с вектором движения (${bearingDeg.toFixed(
          0
        )}°) на ${diff.toFixed(0)}° при скорости ${speedKmh.toFixed(1)} км/ч.`,
        observed_value: `Расхождение ${diff.toFixed(0)}°`,
        threshold: `${cfg.heading_diff_threshold_deg.toFixed(0)}°`,
      });
    }
  }

  // RULE 4: Unnatural smoothness
  if (history.length >= cfg.smoothness_min_points && current.point_type === 'live') {
    const pts: RawGeoPoint[] = [
      ...history.slice(-(cfg.smoothness_min_points - 1)),
      current,
    ];
    const speeds: number[] = [];
    const bearings: number[] = [];
    const accs: number[] = [];
    let totalD = 0.0;

    for (let i = 1; i < pts.length; i++) {
      const d = haversineDistanceMeters(
        pts[i - 1].lat,
        pts[i - 1].lon,
        pts[i].lat,
        pts[i].lon
      );
      totalD += d;
      let dt = (pts[i].edit_date || 0) - (pts[i - 1].edit_date || 0);
      if (dt <= 0) {
        dt = Math.max(((pts[i].received_at || 0) - (pts[i - 1].received_at || 0)) / 1000.0, 1.0);
      }
      speeds.push((d / dt) * 3.6);
      if (d > 3.0) {
        bearings.push(
          calculateBearingDeg(pts[i - 1].lat, pts[i - 1].lon, pts[i].lat, pts[i].lon)
        );
      }
      if (pts[i].accuracy !== null && pts[i].accuracy !== undefined) {
        accs.push(Number(pts[i].accuracy));
      }
    }

    if (totalD > 500.0 && speeds.length >= 20 && bearings.length >= 20) {
      const sStd = standardDeviation(speeds);
      const bStd = standardDeviation(bearings);
      const aStd = accs.length >= 10 ? standardDeviation(accs) : 1.0;

      if (
        sStd < cfg.smoothness_max_speed_std &&
        bStd < cfg.smoothness_max_bearing_std &&
        aStd < 0.01
      ) {
        flags.push({
          rule_id: 'unnatural_smoothness',
          rule_name: 'Искусственная прямолинейность',
          weight: 25,
          explanation: `На выборке из ${pts.length} точек (${totalD.toFixed(
            0
          )} м) зафиксирована математически нулевая дисперсия скорости (${sStd.toFixed(
            4
          )} км/ч), курса (${bStd.toFixed(4)}°) и точности (${aStd.toFixed(4)} м).`,
          observed_value: `std_v=${sStd.toFixed(4)}, std_b=${bStd.toFixed(4)}`,
          threshold: `< ${cfg.smoothness_max_speed_std} / ${cfg.smoothness_max_bearing_std}`,
        });
      }
    }
  }

  // RULE 5: Accuracy anomalies
  const currAcc = current.accuracy;
  if (currAcc !== null && currAcc !== undefined) {
    if (currAcc >= 0.0 && currAcc < cfg.accuracy_min_realistic_m) {
      flags.push({
        rule_id: 'suspicious_accuracy_low',
        rule_name: 'Нереалистично высокая точность',
        weight: 15,
        explanation: `Заявленная точность ${currAcc} м нереалистично мала для пользовательского смартфона.`,
        observed_value: `${currAcc} м`,
        threshold: `< ${cfg.accuracy_min_realistic_m} м`,
      });
    }

    if (speedKmh >= 5.0 && history.length >= cfg.accuracy_fixed_reps) {
      const recentAccs = history
        .slice(-cfg.accuracy_fixed_reps)
        .map((p) => p.accuracy)
        .filter((a): a is number => a !== null && a !== undefined);
      if (
        recentAccs.length >= cfg.accuracy_fixed_reps &&
        recentAccs.every((a) => Math.abs(a - currAcc) < 0.001)
      ) {
        flags.push({
          rule_id: 'suspicious_accuracy_fixed',
          rule_name: 'Фиксированное значение точности',
          weight: 15,
          explanation: `Точность неизменно равна ${currAcc} м ${
            cfg.accuracy_fixed_reps + 1
          } правок подряд при движении.`,
          observed_value: `${currAcc} м`,
          threshold: `${cfg.accuracy_fixed_reps} повторов`,
        });
      }
    }
  }

  // RULE 6: Low decimal precision
  const latDec = getDecimalPlaces(current.lat);
  const lonDec = getDecimalPlaces(current.lon);
  if (latDec < cfg.min_decimal_places || lonDec < cfg.min_decimal_places) {
    flags.push({
      rule_id: 'suspicious_precision',
      rule_name: 'Низкая разрядность координат',
      weight: 15,
      explanation: `Координаты имеют малое число знаков после запятой (широта: ${latDec}, долгота: ${lonDec}).`,
      observed_value: `${Math.min(latDec, lonDec)} знаков`,
      threshold: `< ${cfg.min_decimal_places}`,
    });
  }

  // RULE 7: Frozen live
  if (history.length >= cfg.frozen_min_edits && current.point_type === 'live') {
    const recentEdits = history.slice(-cfg.frozen_min_edits);
    if (
      recentEdits.every(
        (p) => Math.abs(p.lat - current.lat) < 1e-7 && Math.abs(p.lon - current.lon) < 1e-7
      )
    ) {
      flags.push({
        rule_id: 'frozen_live',
        rule_name: 'Статичность при активных правках',
        weight: 20,
        explanation: `Координаты неизменны ${
          cfg.frozen_min_edits + 1
        } правок подряд при активном потоке сообщений.`,
        observed_value: '0.0 м дрейф',
        threshold: `> ${cfg.frozen_min_edits} правок`,
      });
    }
  }

  // RULE 8: Metronome timing (capped <= 5 points)
  if (history.length >= 6) {
    const ptsTiming = [...history.slice(-5), current];
    const editIntervals: number[] = [];
    for (let i = 1; i < ptsTiming.length; i++) {
      editIntervals.push(ptsTiming[i].edit_date - ptsTiming[i - 1].edit_date);
    }
    const uniqueIntervals = new Set(editIntervals);
    if (uniqueIntervals.size === 1 && editIntervals[0] > 0) {
      flags.push({
        rule_id: 'unnatural_timing',
        rule_name: 'Ритмичный интервал правок',
        weight: Math.min(cfg.timing_max_weight, 5),
        explanation: `Интервал между правками edit_date в Telegram составляет ровно ${editIntervals[0]} с. На интервалы влияют сеть и фоновый режим iOS/Android, поэтому вес признака минимальный.`,
        observed_value: `Шаг ${editIntervals[0]} с`,
        threshold: 'Идентичный шаг правок',
      });
    }
  }

  // RULE 10: Type discontinuity
  if (
    prev &&
    ((prev.point_type === 'live' && current.point_type === 'static') ||
      (current.point_type === 'static' && distanceM >= cfg.type_discontinuity_dist_m))
  ) {
    flags.push({
      rule_id: 'type_discontinuity',
      rule_name: 'Разрыв непрерывности: статический пин',
      weight: 25,
      explanation: `Получена статическая геометка (выбранное место) со смещением ${distanceM.toFixed(
        0
      )} м вместо live-потока.`,
      observed_value: `static, ${distanceM.toFixed(0)} м`,
      threshold: 'статичная геометка',
    });
  }

  // RULE 11: Session restart gap
  if (
    !isAfterGap &&
    prev &&
    current.point_type === 'live' &&
    current.edit_number === 1 &&
    distanceM > 1000.0
  ) {
    flags.push({
      rule_id: 'session_restart_gap',
      rule_name: 'Перезапуск трансляции с разрывом',
      weight: 20,
      explanation: `Новая сессия live начата на удалении ${distanceM.toFixed(
        0
      )} м от точки завершения предыдущей.`,
      observed_value: `Разрыв ${distanceM.toFixed(0)} м`,
      threshold: '> 1000 м',
    });
  }

  // RULE 12: Impossible location
  if (cfg.check_impossible_location) {
    const isNull = Math.abs(current.lat) < 0.001 && Math.abs(current.lon) < 0.001;
    const isOob = Math.abs(current.lat) > 90.0 || Math.abs(current.lon) > 180.0;
    if (isNull || isOob) {
      flags.push({
        rule_id: 'impossible_location',
        rule_name: 'Недопустимые координаты',
        weight: 50,
        explanation: `Координаты (${current.lat}, ${current.lon}) выходят за пределы земного шара или указывают на Null Island.`,
        observed_value: `${current.lat}, ${current.lon}`,
        threshold: 'Null Island / Range',
      });
    }
  }

  // Sliding window decay scoring
  const recentPts = history.slice(-5);
  const decayFactors = [0.05, 0.08, 0.12, 0.18, 0.25];
  const offset = decayFactors.length - recentPts.length;
  let pastWeightedSum = 0.0;
  recentPts.forEach((p, idx) => {
    const w = (p.anomaly_flags || []).reduce((acc, f) => acc + (f.weight || 0), 0);
    pastWeightedSum += w * decayFactors[offset + idx];
  });

  const recentWeight = Math.min(20.0, pastWeightedSum);
  const currWeight = flags.reduce((acc, f) => acc + f.weight, 0);
  const totalScore = Math.min(100, Math.round(currWeight + recentWeight));

  const nonTimingWeights = flags.filter(
    (f) => f.rule_id !== 'unnatural_timing' && f.weight > 0
  );
  const hasOnlyTimingOrZero =
    nonTimingWeights.length === 0 &&
    recentPts.every((p) =>
      (p.anomaly_flags || []).every(
        (f) => f.rule_id === 'unnatural_timing' || (f.weight || 0) === 0
      )
    );

  let overallStatus: 'clean' | 'suspicious' | 'flagged' = 'clean';
  let statusText = 'аномалий не найдено';

  if (totalScore >= 50 && !hasOnlyTimingOrZero) {
    overallStatus = 'flagged';
    const reasons =
      flags
        .filter((f) => f.weight > 0)
        .map((f) => f.rule_name)
        .join(', ') || 'комплексные отклонения';
    statusText = `найдены аномалии: ${reasons}`;
  } else if (totalScore >= 20 && !hasOnlyTimingOrZero) {
    overallStatus = 'suspicious';
    const reasons =
      flags
        .filter((f) => f.weight > 0)
        .map((f) => f.rule_name)
        .join(', ') || 'нерегулярности';
    statusText = `есть подозрительные признаки: ${reasons}`;
  }

  return {
    ...current,
    distance_from_prev: distanceM,
    speed_kmh: speedKmh,
    bearing_deg: bearingDeg,
    anomaly_score: totalScore,
    anomaly_flags: flags,
    overall_status: overallStatus,
    status_text: statusText,
    is_flight: isFlight,
    is_after_gap: isAfterGap,
  };
}
