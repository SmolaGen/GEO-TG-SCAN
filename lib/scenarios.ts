import { RawGeoPoint } from './detector';

export interface ScenarioDefinition {
  id: string;
  title: string;
  description: string;
  expected_status: 'clean' | 'suspicious' | 'flagged';
  generator: () => RawGeoPoint[];
}

function round6(n: number): number {
  return Math.round(n * 1e6) / 1e6;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export function generateNormalWalk(): RawGeoPoint[] {
  const points: RawGeoPoint[] = [];
  const baseLat = 55.751244;
  const baseLon = 37.618423;
  const baseTime = 1700000000;
  for (let i = 0; i < 12; i++) {
    const lat = baseLat + i * 0.000091 + (i % 3) * 0.000012;
    const lon = baseLon + i * 0.000123 - (i % 2) * 0.000008;
    points.push({
      contact_id: 'test_walk',
      contact_name: 'Пешая прогулка (Алексей)',
      chat_id: 'chat_walk',
      message_id: 100 + i,
      point_type: 'live',
      lat: round6(lat),
      lon: round6(lon),
      accuracy: round1(8.0 + (i % 4) * 2.0),
      heading: 45 + (i % 3) * 4,
      live_period: 2147483647,
      edit_date: baseTime + i * 8,
      received_at: (baseTime + i * 8) * 1000,
      edit_number: i + 1,
      is_after_gap: false,
    });
  }
  return points;
}

export function generateTeleportation(): RawGeoPoint[] {
  const points = generateNormalWalk().slice(0, 4);
  const baseTime = points[points.length - 1].edit_date;
  points.push({
    contact_id: 'test_teleport',
    contact_name: 'Телепортация (Скачок 55 км)',
    chat_id: 'chat_teleport',
    message_id: 105,
    point_type: 'live',
    lat: 56.251244,
    lon: 37.618423,
    accuracy: 10.0,
    heading: 0,
    live_period: 2147483647,
    edit_date: baseTime + 4,
    received_at: (baseTime + 4) * 1000,
    edit_number: 5,
    is_after_gap: false,
  });
  return points;
}

export function generateFlight(): RawGeoPoint[] {
  const points: RawGeoPoint[] = [];
  const baseLat = 56.000123;
  const baseLon = 37.000456;
  const baseTime = 1700000000;
  const stepLat = 0.015123;
  const stepLon = 0.020456;
  for (let i = 0; i < 8; i++) {
    points.push({
      contact_id: 'test_flight',
      contact_name: 'Авиаперелёт (Шереметьево - Пулково)',
      chat_id: 'chat_flight',
      message_id: 200 + i,
      point_type: 'live',
      lat: round6(baseLat + i * stepLat),
      lon: round6(baseLon + i * stepLon),
      accuracy: round1(15.0 + (i % 2) * 5.0),
      heading: 43,
      live_period: 2147483647,
      edit_date: baseTime + i * 10,
      received_at: (baseTime + i * 10) * 1000,
      edit_number: i + 1,
      is_after_gap: false,
    });
  }
  return points;
}

export function generateSapsanTrain(): RawGeoPoint[] {
  const points: RawGeoPoint[] = [];
  const baseLat = 57.000123;
  const baseLon = 34.000456;
  const baseTime = 1700000000;
  for (let i = 0; i < 10; i++) {
    const noiseLat = ((i % 5) - 2) * 0.000015;
    const noiseLon = ((i % 3) - 1) * 0.000018;
    points.push({
      contact_id: 'test_sapsan',
      contact_name: 'Поезд «Сапсан» (180 км/ч)',
      chat_id: 'chat_sapsan',
      message_id: 300 + i,
      point_type: 'live',
      lat: round6(baseLat + i * 0.003512 + noiseLat),
      lon: round6(baseLon + i * 0.002812 + noiseLon),
      accuracy: round1(12.0 + (i % 3) * 3.0),
      heading: 30,
      live_period: 2147483647,
      edit_date: baseTime + i * 10,
      received_at: (baseTime + i * 10) * 1000,
      edit_number: i + 1,
      is_after_gap: false,
    });
  }
  return points;
}

export function generateHighwayDrive(): RawGeoPoint[] {
  const points: RawGeoPoint[] = [];
  const baseLat = 56.500123;
  const baseLon = 36.000456;
  let currTime = 1700000000;
  for (let i = 0; i < 35; i++) {
    const noiseLat = Math.sin(i) * 0.000041;
    const noiseLon = Math.cos(i) * 0.000042;
    const accNoise = 8.0 + (i % 7) * 1.5;
    currTime += 8 + (i % 3);
    points.push({
      contact_id: 'test_highway',
      contact_name: 'Трасса М11 (Автомобиль 125 км/ч)',
      chat_id: 'chat_highway',
      message_id: 400 + i,
      point_type: 'live',
      lat: round6(baseLat + i * 0.002812 + noiseLat),
      lon: round6(baseLon + i * 0.002212 + noiseLon),
      accuracy: round1(accNoise),
      heading: Math.trunc((40 + Math.sin(i * 0.5) * 5) % 360),
      live_period: 2147483647,
      edit_date: currTime,
      received_at: currTime * 1000,
      edit_number: i + 1,
      is_after_gap: false,
    });
  }
  return points;
}

export function generateTunnelSignalLoss(): RawGeoPoint[] {
  const points: RawGeoPoint[] = [];
  const baseLat = 55.700123;
  const baseLon = 37.500456;
  const baseTime = 1700000000;
  for (let i = 0; i < 3; i++) {
    const timeStep = 10 + i;
    points.push({
      contact_id: 'test_tunnel',
      contact_name: 'Туннель (Пропадание сигнала)',
      chat_id: 'chat_tunnel',
      message_id: 500 + i,
      point_type: 'live',
      lat: round6(baseLat + i * 0.001123),
      lon: round6(baseLon + i * 0.001123),
      accuracy: 10.0,
      heading: 45,
      live_period: 2147483647,
      edit_date: baseTime + i * timeStep,
      received_at: (baseTime + i * timeStep) * 1000,
      edit_number: i + 1,
      is_after_gap: false,
    });
  }
  points.push({
    contact_id: 'test_tunnel',
    contact_name: 'Туннель (Пропадание сигнала)',
    chat_id: 'chat_tunnel',
    message_id: 503,
    point_type: 'live',
    lat: round6(baseLat + 0.035123),
    lon: round6(baseLon + 0.035123),
    accuracy: 15.0,
    heading: 45,
    live_period: 2147483647,
    edit_date: baseTime + 30 + 900,
    received_at: (baseTime + 30 + 900) * 1000,
    edit_number: 4,
    is_after_gap: true,
  });
  return points;
}

export function generatePingPong(): RawGeoPoint[] {
  const baseTime = 1700000000;
  return [
    {
      contact_id: 'test_pingpong',
      contact_name: 'Метание (Ping-Pong)',
      chat_id: 'chat_pp',
      message_id: 601,
      point_type: 'live',
      lat: 55.751244,
      lon: 37.618423,
      accuracy: 12.0,
      heading: 0,
      live_period: 2147483647,
      edit_date: baseTime,
      received_at: baseTime * 1000,
      edit_number: 1,
      is_after_gap: false,
    },
    {
      contact_id: 'test_pingpong',
      contact_name: 'Метание (Ping-Pong)',
      chat_id: 'chat_pp',
      message_id: 602,
      point_type: 'live',
      lat: 55.773123,
      lon: 37.618423,
      accuracy: 12.0,
      heading: 0,
      live_period: 2147483647,
      edit_date: baseTime + 10,
      received_at: (baseTime + 10) * 1000,
      edit_number: 2,
      is_after_gap: false,
    },
    {
      contact_id: 'test_pingpong',
      contact_name: 'Метание (Ping-Pong)',
      chat_id: 'chat_pp',
      message_id: 603,
      point_type: 'live',
      lat: 55.751312,
      lon: 37.618512,
      accuracy: 12.0,
      heading: 0,
      live_period: 2147483647,
      edit_date: baseTime + 20,
      received_at: (baseTime + 20) * 1000,
      edit_number: 3,
      is_after_gap: false,
    },
  ];
}

export function generateFrozenLive(): RawGeoPoint[] {
  const points: RawGeoPoint[] = [];
  const baseTime = 1700000000;
  for (let i = 0; i < 7; i++) {
    points.push({
      contact_id: 'test_frozen',
      contact_name: 'Зависший Live (Frozen)',
      chat_id: 'chat_frozen',
      message_id: 700 + i,
      point_type: 'live',
      lat: 55.751234,
      lon: 37.618456,
      accuracy: 10.0,
      heading: 90,
      live_period: 2147483647,
      edit_date: baseTime + i * 5,
      received_at: (baseTime + i * 5) * 1000,
      edit_number: i + 1,
      is_after_gap: false,
    });
  }
  return points;
}

export const SCENARIO_GENERATORS: Record<string, ScenarioDefinition> = {
  normal_walk: {
    id: 'normal_walk',
    title: 'Пешая прогулка (Алексей)',
    description: 'Естественное перемещение пешехода 4-5 км/ч. Ожидается: аномалий не найдено.',
    expected_status: 'clean',
    generator: generateNormalWalk,
  },
  flight: {
    id: 'flight',
    title: 'Пассажирский авиаперелёт (850 км/ч)',
    description:
      'Крейсерская скорость >350 км/ч вдоль трассы. Ожидается: «возможно, перелёт» без штрафа.',
    expected_status: 'clean',
    generator: generateFlight,
  },
  sapsan_train: {
    id: 'sapsan_train',
    title: 'Скоростной поезд «Сапсан» (210 км/ч)',
    description: 'Движение по железной дороге с естественным шумом. Ожидается: аномалий не найдено.',
    expected_status: 'clean',
    generator: generateSapsanTrain,
  },
  highway_drive: {
    id: 'highway_drive',
    title: 'Автомагистраль М11 (125 км/ч)',
    description:
      '35 точек на высокой скорости с естественной дисперсией датчиков. Ожидается: аномалий не найдено.',
    expected_status: 'clean',
    generator: generateHighwayDrive,
  },
  tunnel_gap: {
    id: 'tunnel_gap',
    title: 'Туннель и пропадание связи',
    description:
      'Перерыв в получении данных 15 минут. Точка после пробела не штрафуется за скорость.',
    expected_status: 'clean',
    generator: generateTunnelSignalLoss,
  },
  teleportation: {
    id: 'teleportation',
    title: 'Скачок координат (Телепортация)',
    description: 'Мгновенное перемещение на 55 км за 4 секунды. Ожидается: найдены аномалии.',
    expected_status: 'flagged',
    generator: generateTeleportation,
  },
  ping_pong: {
    id: 'ping_pong',
    title: 'Метание координат (Ping-Pong)',
    description:
      'Бросок на 2.5 км и возврат в исходную точку за 20 секунд (вышка Wi-Fi / spoofing).',
    expected_status: 'suspicious',
    generator: generatePingPong,
  },
  frozen_live: {
    id: 'frozen_live',
    title: 'Зависшие координаты при активных правках',
    description: '7 правок подряд с абсолютно неизменными координатами (0.0 м дрейфа).',
    expected_status: 'suspicious',
    generator: generateFrozenLive,
  },
};
