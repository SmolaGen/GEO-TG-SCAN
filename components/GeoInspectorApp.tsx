'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import type { AnomalyFlag, DetectorConfig, EvaluatedGeoPoint } from '@/lib/detector';

const GeoMap = dynamic(() => import('@/components/GeoMap'), {
  ssr: false,
  loading: () => (
    <div className="h-[480px] w-full rounded-lg border border-[#374151] bg-[#1f2937] flex items-center justify-center text-sm text-[#9ca3af]">
      Загрузка карты...
    </div>
  ),
});

interface ScenarioMeta {
  id: string;
  title: string;
  description: string;
  expected_status: 'clean' | 'suspicious' | 'flagged';
}

interface ContactOption {
  id: string;
  title: string;
}

type ModalType = 'none' | 'what_cannot_see' | 'settings' | 'scenarios' | 'auth';

interface FlagDisplayItem extends AnomalyFlag {
  pointNum: number;
}

const DEFAULT_CFG: DetectorConfig = {
  max_credible_speed_kmh: 250,
  flight_speed_threshold_kmh: 350,
  flight_min_points: 4,
  teleport_min_distance_m: 2000,
  ping_pong_min_dist_m: 1000,
  ping_pong_max_time_s: 120,
  heading_diff_threshold_deg: 65,
  heading_min_speed_kmh: 15,
  smoothness_min_points: 30,
  smoothness_max_speed_std: 0.05,
  smoothness_max_bearing_std: 0.05,
  accuracy_min_realistic_m: 1,
  accuracy_fixed_reps: 8,
  min_decimal_places: 4,
  frozen_min_edits: 5,
  timing_max_weight: 5,
  type_discontinuity_dist_m: 100,
  check_impossible_location: true,
  stale_timeout_s: 180,
};

export default function GeoInspectorApp() {
  // Audio state
  const audioCtxRef = useRef<AudioContext | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [soundBannerVisible, setSoundBannerVisible] = useState(true);
  const prevAlertStatusRef = useRef<'clean' | 'suspicious' | 'flagged'>('clean');

  // Scenarios & contacts state
  const [scenarios, setScenarios] = useState<ScenarioMeta[]>([]);
  const [contactOptions, setContactOptions] = useState<ContactOption[]>([]);
  const [activeContactId, setActiveContactId] = useState<string>('normal_walk');
  const [points, setPoints] = useState<EvaluatedGeoPoint[]>([]);
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [fitTrigger, setFitTrigger] = useState<number>(0);

  // Playback & filters
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const [followLive, setFollowLive] = useState(true);
  const [onlyCurrentPoint, setOnlyCurrentPoint] = useState(false);
  const [filterTableAnomalies, setFilterTableAnomalies] = useState(false);

  // Modals & UI feedback
  const [activeModal, setActiveModal] = useState<ModalType>('none');
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  // Settings form state
  const [config, setConfig] = useState<DetectorConfig>(DEFAULT_CFG);
  const [settingsSaving, setSettingsSaving] = useState(false);

  // Auth modal state
  const [authStep, setAuthStep] = useState<1 | 2 | 3 | 4>(1);
  const [apiId, setApiId] = useState('');
  const [apiHash, setApiHash] = useState('');
  const [phone, setPhone] = useState('');
  const [authCode, setAuthCode] = useState('');
  const [twoFaPassword, setTwoFaPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);

  const [nowSec, setNowSec] = useState<number>(() =>
    Math.floor(Date.now() / 1000)
  );

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
  }, []);

  useEffect(() => {
    if (!toastMsg) return;
    const timer = setTimeout(() => setToastMsg(null), 4000);
    return () => clearTimeout(timer);
  }, [toastMsg]);

  const playTone = useCallback(
    (freq: number, type: OscillatorType, duration: number, delay = 0) => {
      const ctx = audioCtxRef.current;
      if (!soundEnabled || !ctx) return;
      try {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, ctx.currentTime + delay);
        gain.gain.setValueAtTime(0.12, ctx.currentTime + delay);
        gain.gain.exponentialRampToValueAtTime(
          0.001,
          ctx.currentTime + delay + duration
        );
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(ctx.currentTime + delay);
        osc.stop(ctx.currentTime + delay + duration);
      } catch {
        // Ignore audio errors
      }
    },
    [soundEnabled]
  );

  const handleUnlockSound = useCallback(() => {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!audioCtxRef.current && AudioCtx) {
      audioCtxRef.current = new AudioCtx();
    }
    if (audioCtxRef.current && audioCtxRef.current.state === 'suspended') {
      void audioCtxRef.current.resume();
    }
    setSoundEnabled(true);
    setSoundBannerVisible(false);
  }, []);

  const runScenario = useCallback(
    async (scenarioId: string) => {
      try {
        const res = await fetch(
          `/api/scenarios/run?id=${encodeURIComponent(scenarioId)}`,
          { method: 'POST' }
        );
        if (!res.ok) {
          showToast('Ошибка при запуске сценария');
          return;
        }
        const data = (await res.json()) as {
          scenario: ScenarioMeta;
          points: EvaluatedGeoPoint[];
        };
        setIsPlaying(false);
        setConfirmDeleteOpen(false);
        setActiveContactId(data.scenario.id);
        setPoints(data.points || []);
        setCurrentIndex(Math.max(0, (data.points || []).length - 1));
        setFollowLive(true);
        setFitTrigger((n) => n + 1);
        setNowSec(Math.floor(Date.now() / 1000));

        setContactOptions((prev) => {
          if (prev.some((c) => c.id === data.scenario.id)) return prev;
          return [...prev, { id: data.scenario.id, title: data.scenario.title }];
        });
      } catch {
        showToast('Ошибка сети при запуске сценария');
      }
    },
    [showToast]
  );

  const loadSettings = useCallback(async () => {
    try {
      const res = await fetch('/api/config');
      if (res.ok) {
        const cfg = (await res.json()) as DetectorConfig;
        setConfig(cfg);
      }
    } catch {
      // Ignore config fetch error
    }
  }, []);

  useEffect(() => {
    const timer = setInterval(() => {
      setNowSec(Math.floor(Date.now() / 1000));
    }, 5000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function init() {
      try {
        const [cfgRes, listRes, runRes] = await Promise.all([
          fetch('/api/config'),
          fetch('/api/scenarios/list'),
          fetch('/api/scenarios/run?id=normal_walk', { method: 'POST' }),
        ]);

        if (cancelled) return;

        if (cfgRes.ok) {
          const cfg = (await cfgRes.json()) as DetectorConfig;
          if (!cancelled) setConfig(cfg);
        }

        if (listRes.ok) {
          const list = (await listRes.json()) as ScenarioMeta[];
          if (!cancelled) {
            setScenarios(list);
            setContactOptions(list.map((s) => ({ id: s.id, title: s.title })));
          }
        }

        if (runRes.ok) {
          const data = (await runRes.json()) as {
            scenario: ScenarioMeta;
            points: EvaluatedGeoPoint[];
          };
          if (!cancelled) {
            setActiveContactId(data.scenario.id);
            setPoints(data.points || []);
            setCurrentIndex(Math.max(0, (data.points || []).length - 1));
            setFollowLive(true);
            setFitTrigger((n) => n + 1);
            setNowSec(Math.floor(Date.now() / 1000));
          }
        }
      } catch {
        // Ignore initial load failures
      }
    }

    void init();
    return () => {
      cancelled = true;
    };
  }, []);

  // Playback timer
  useEffect(() => {
    if (!isPlaying || points.length === 0) return;
    const intervalMs = Math.max(250, 1000 / playbackSpeed);
    const timer = setInterval(() => {
      setCurrentIndex((prev) => {
        if (prev >= points.length - 1) {
          setIsPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, intervalMs);
    return () => clearInterval(timer);
  }, [isPlaying, playbackSpeed, points.length]);

  // Compute session summary (strictly bounded phrasing from server results)
  const sessionSummary = useMemo(() => {
    if (points.length === 0) {
      return {
        maxScore: 0,
        worstStatus: 'clean' as const,
        statusText: 'аномалий не найдено',
      };
    }

    let maxScore = 0;
    let worstStatus: 'clean' | 'suspicious' | 'flagged' = 'clean';
    let statusText = 'аномалий не найдено';

    for (const p of points) {
      const sc = p.anomaly_score || 0;
      if (sc > maxScore) maxScore = sc;
      if (sc >= 50) {
        worstStatus = 'flagged';
        statusText = p.status_text || 'найдены аномалии: комплексные отклонения';
      } else if (sc >= 20 && worstStatus !== 'flagged') {
        worstStatus = 'suspicious';
        statusText = p.status_text || 'есть подозрительные признаки: нерегулярности';
      }
    }

    return { maxScore, worstStatus, statusText };
  }, [points]);

  // Sound chimes & dynamic browser tab title + favicon
  useEffect(() => {
    const { worstStatus, statusText } = sessionSummary;
    if (worstStatus !== prevAlertStatusRef.current) {
      if (worstStatus === 'flagged') {
        playTone(440, 'triangle', 0.2, 0);
        playTone(330, 'triangle', 0.3, 0.18);
      } else if (worstStatus === 'suspicious') {
        playTone(520, 'sine', 0.2, 0);
        playTone(660, 'sine', 0.3, 0.15);
      }
      prevAlertStatusRef.current = worstStatus;
    }

    let prefix = '[✓]';
    let color = '%2310b981';
    if (worstStatus === 'flagged') {
      prefix = '[!]';
      color = '%23ef4444';
    } else if (worstStatus === 'suspicious') {
      prefix = '[?]';
      color = '%23f59e0b';
    }

    document.title = `${prefix} ${statusText} | Telegram Geo Inspector`;

    let link = document.querySelector<HTMLLinkElement>("link[rel='icon']");
    if (!link) {
      link = document.createElement('link');
      link.rel = 'icon';
      link.type = 'image/svg+xml';
      document.head.appendChild(link);
    }
    link.href = `data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><circle cx='50' cy='50' r='46' fill='${color}'/><polygon points='50,20 62,55 50,48 38,55' fill='white'/></svg>`;
  }, [sessionSummary, playTone]);

  const activePoint =
    points[currentIndex] || points[points.length - 1] || null;

  const freshnessInfo = useMemo(() => {
    if (!activePoint) {
      return {
        timerText: 'нет данных',
        badgeText: '◌ Нет данных',
        colorClass: 'text-[#9ca3af]',
      };
    }
    const diffSec = Math.max(0, nowSec - (activePoint.edit_date || nowSec));
    const timerText = diffSec === 0 ? 'только что' : `${diffSec} с назад`;

    if (activePoint.point_type === 'static') {
      return {
        timerText,
        badgeText: '⏹ Статичная метка',
        colorClass: 'text-[#a855f7]',
      };
    }
    if (diffSec < 45) {
      return {
        timerText,
        badgeText: '● В сети (Online)',
        colorClass: 'text-[#10b981]',
      };
    }
    if (diffSec < 180) {
      return {
        timerText,
        badgeText: '○ Свежие (Recent)',
        colorClass: 'text-[#f59e0b]',
      };
    }
    return {
      timerText,
      badgeText: '◌ Устарели (Stale)',
      colorClass: 'text-[#ef4444]',
    };
  }, [activePoint, nowSec]);

  const flagsToShow = useMemo<FlagDisplayItem[]>(() => {
    if (onlyCurrentPoint && activePoint) {
      return (activePoint.anomaly_flags || []).map((f) => ({
        ...f,
        pointNum: activePoint.edit_number,
      }));
    }
    const all: FlagDisplayItem[] = [];
    for (const p of points) {
      for (const f of p.anomaly_flags || []) {
        all.push({ ...f, pointNum: p.edit_number });
      }
    }
    return all;
  }, [onlyCurrentPoint, activePoint, points]);

  const tableRows = useMemo(() => {
    const indexed = points.map((p, idx) => ({ point: p, originalIdx: idx }));
    if (filterTableAnomalies) {
      return indexed.filter(
        ({ point }) =>
          (point.anomaly_score || 0) >= 20 ||
          (point.anomaly_flags && point.anomaly_flags.length > 0)
      );
    }
    return indexed;
  }, [points, filterTableAnomalies]);

  const downloadBlob = (content: string, filename: string, mime: string) => {
    const blob = new Blob([content], { type: `${mime};charset=utf-8;` });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleExportGPX = () => {
    if (points.length === 0) {
      showToast('История пуста');
      return;
    }
    let gpx = `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Telegram Live Geo Inspector">\n  <trk>\n    <name>${activeContactId || 'Track'}</name>\n    <trkseg>\n`;
    for (const p of points) {
      const isoTime = new Date(p.edit_date * 1000).toISOString();
      gpx += `      <trkpt lat="${p.lat}" lon="${p.lon}"><time>${isoTime}</time></trkpt>\n`;
    }
    gpx += `    </trkseg>\n  </trk>\n</gpx>`;
    downloadBlob(
      gpx,
      `telegram_track_${activeContactId}_${Date.now()}.gpx`,
      'application/gpx+xml'
    );
  };

  const handleExportCSV = () => {
    if (points.length === 0) {
      showToast('История пуста');
      return;
    }
    let csv =
      'edit_number,edit_date,iso_time,point_type,lat,lon,accuracy,heading,speed_kmh,bearing_deg,anomaly_score,flags\n';
    for (const p of points) {
      const isoTime = new Date(p.edit_date * 1000).toISOString();
      const flagsStr = (p.anomaly_flags || []).map((f) => f.rule_id).join(';');
      csv += `${p.edit_number},${p.edit_date},${isoTime},${p.point_type},${p.lat},${p.lon},${p.accuracy ?? ''},${p.heading ?? ''},${p.speed_kmh ?? ''},${p.bearing_deg ?? ''},${p.anomaly_score || 0},"${flagsStr}"\n`;
    }
    downloadBlob(
      csv,
      `telegram_telemetry_${activeContactId}_${Date.now()}.csv`,
      'text/csv'
    );
  };

  const handleConfirmDeleteHistory = async () => {
    if (!activeContactId) return;
    try {
      await fetch(
        `/api/history?contact_id=${encodeURIComponent(activeContactId)}`,
        { method: 'DELETE' }
      );
      setPoints([]);
      setCurrentIndex(0);
      setConfirmDeleteOpen(false);
      showToast('История выбранного контакта очищена');
    } catch {
      showToast('Не удалось очистить историю');
    }
  };

  const handleScanBroadcasts = async () => {
    try {
      const res = await fetch('/api/broadcasts/scan?refresh=true');
      if (res.ok) {
        const data = (await res.json()) as {
          streams: { contact_id: string; contact_name: string }[];
          note?: string;
        };
        const streams = data.streams || [];
        if (streams.length > 0) {
          setContactOptions(
            streams.map((s) => ({ id: s.contact_id, title: s.contact_name }))
          );
        }
        showToast(data.note || `Найдено потоков: ${streams.length}`);
      }
    } catch {
      showToast('Ошибка сканирования трансляций');
    }
  };

  const handleSaveSettings = async () => {
    setSettingsSaving(true);
    try {
      const res = await fetch('/api/config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(config),
      });
      if (res.ok) {
        setActiveModal('none');
        showToast('Пороги сохранены на сервере');
        if (activeContactId) {
          await runScenario(activeContactId);
        }
      } else {
        showToast('Ошибка сохранения порогов');
      }
    } catch {
      showToast('Ошибка сети при сохранении порогов');
    } finally {
      setSettingsSaving(false);
    }
  };

  const handleAuthStart = async () => {
    setAuthError(null);
    const parsedApiId = parseInt(apiId, 10);
    if (!parsedApiId || !apiHash.trim() || !phone.trim()) {
      setAuthError('Заполните все три поля.');
      return;
    }
    try {
      const res = await fetch('/api/auth/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          api_id: parsedApiId,
          api_hash: apiHash.trim(),
          phone: phone.trim(),
        }),
      });
      const data = (await res.json()) as { status?: string; error?: string; detail?: string };
      if (!res.ok || data.status === 'error') {
        setAuthError(data.error || data.detail || 'Ошибка отправки кода');
      } else {
        setAuthStep(2);
      }
    } catch {
      setAuthError('Ошибка сети');
    }
  };

  const handleAuthCode = async () => {
    setAuthError(null);
    try {
      const res = await fetch('/api/auth/code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: authCode.trim() }),
      });
      const data = (await res.json()) as { status?: string; error?: string };
      if (data.status === '2fa_required') {
        setAuthStep(3);
      } else if (data.status === 'authenticated') {
        setAuthStep(4);
      } else {
        setAuthError(data.error || 'Неверный код');
      }
    } catch {
      setAuthError('Ошибка соединения');
    }
  };

  const handleAuth2FA = async () => {
    setAuthError(null);
    try {
      const res = await fetch('/api/auth/2fa', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: twoFaPassword }),
      });
      const data = (await res.json()) as { status?: string; error?: string };
      if (data.status === 'authenticated') {
        setAuthStep(4);
      } else {
        setAuthError(data.error || 'Неверный пароль 2FA');
      }
    } catch {
      setAuthError('Ошибка соединения');
    }
  };

  const handleLogout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    setAuthStep(1);
    setAuthError(null);
  };

  const statusColorClass =
    sessionSummary.worstStatus === 'flagged'
      ? 'text-[#ef4444]'
      : sessionSummary.worstStatus === 'suspicious'
        ? 'text-[#f59e0b]'
        : 'text-[#10b981]';

  const statusEmoji =
    sessionSummary.worstStatus === 'flagged'
      ? '🔴'
      : sessionSummary.worstStatus === 'suspicious'
        ? '🟡'
        : '🟢';

  return (
    <div className="min-h-screen flex flex-col bg-[#090d16] text-[#f3f4f6]">
      {/* Audio Unlock Banner */}
      {soundBannerVisible && (
        <div className="bg-[#1e1b4b] border-b border-[#4338ca] px-5 py-2 flex flex-wrap items-center justify-between gap-2 text-[0.825rem] text-[#c7d2fe]">
          <span>
            🔊 <strong>Звуковые оповещения:</strong> отключены по умолчанию.
            Включите звук для оповещений при смене статуса.
          </span>
          <div className="flex items-center gap-3">
            <span className="text-xs text-[#a5b4fc]">
              (Работает только пока вкладка активна — ограничение браузера)
            </span>
            <button
              type="button"
              onClick={handleUnlockSound}
              className="bg-[#2563eb] hover:bg-[#1d4ed8] border border-[#1d4ed8] text-white px-3 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors"
            >
              Включить звук
            </button>
          </div>
        </div>
      )}

      {/* Header */}
      <header className="bg-[#111827] border-b border-[#374151] px-5 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 text-lg font-bold text-white">
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="#3b82f6"
            strokeWidth="2"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="10" />
            <polygon points="12 2 15 11 12 9 9 11" />
          </svg>
          <span>Telegram Live Geo Inspector</span>
          <span className="bg-[#10b981]/20 text-[#34d399] border border-[#10b981]/40 px-2 py-0.5 rounded-full text-xs font-semibold">
            Локальный анализатор
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Выберите отслеживаемый контакт"
            value={activeContactId}
            onChange={(e) => void runScenario(e.target.value)}
            className="bg-[#1f2937] text-[#f3f4f6] border border-[#374151] px-2.5 py-1.5 rounded-md text-[0.825rem]"
          >
            {contactOptions.length === 0 && (
              <option value="">Загрузка сценариев...</option>
            )}
            {contactOptions.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => void handleScanBroadcasts()}
            title="Поиск активных трансляций в личных диалогах"
            className="bg-[#1f2937] hover:bg-[#374151] text-[#f3f4f6] border border-[#374151] px-3 py-1.5 rounded-md text-[0.825rem] font-medium cursor-pointer transition-colors"
          >
            🔍 Сканировать
          </button>

          <button
            type="button"
            onClick={() => setActiveModal('scenarios')}
            className="bg-[#2563eb] hover:bg-[#1d4ed8] text-white border border-[#1d4ed8] px-3 py-1.5 rounded-md text-[0.825rem] font-medium cursor-pointer transition-colors"
          >
            🧪 Сценарии тестов
          </button>

          <button
            type="button"
            onClick={() => setActiveModal('what_cannot_see')}
            className="bg-[#1f2937] hover:bg-[#374151] text-[#f3f4f6] border border-[#374151] px-3 py-1.5 rounded-md text-[0.825rem] font-medium cursor-pointer transition-colors"
          >
            ℹ️ Что не видит
          </button>

          <button
            type="button"
            onClick={() => {
              void loadSettings();
              setActiveModal('settings');
            }}
            className="bg-[#1f2937] hover:bg-[#374151] text-[#f3f4f6] border border-[#374151] px-3 py-1.5 rounded-md text-[0.825rem] font-medium cursor-pointer transition-colors"
          >
            ⚙️ Пороги
          </button>

          <button
            type="button"
            onClick={() => {
              setAuthError(null);
              setActiveModal('auth');
            }}
            className="bg-[#1f2937] hover:bg-[#374151] text-[#f3f4f6] border border-[#374151] px-3 py-1.5 rounded-md text-[0.825rem] font-medium cursor-pointer transition-colors"
          >
            🔑 Вход в Telegram
          </button>
        </div>
      </header>

      {/* Inline Toast Notification */}
      {toastMsg && (
        <div className="bg-[#1e293b] border-b border-[#3b82f6] px-5 py-2 text-xs text-[#93c5fd] flex items-center justify-between">
          <span>{toastMsg}</span>
          <button
            type="button"
            onClick={() => setToastMsg(null)}
            className="text-[#94a3b8] hover:text-white cursor-pointer px-2"
          >
            ×
          </button>
        </div>
      )}

      {/* Legal & Negative Constraints Disclaimer */}
      <div className="bg-[#1e293b]/70 border-b border-[#475569]/40 px-5 py-1.5 text-xs text-[#94a3b8] flex flex-wrap items-center justify-between gap-2">
        <span>
          ⚠️ <strong>Принцип работы:</strong> Telegram передаёт только
          заявленные отправителем координаты. Приложение НЕ может доказать
          подмену и НЕ может доказать подлинность. Любая аномалия —
          предупреждение эвристики.
        </span>
        <span className="font-semibold text-[#e2e8f0]">
          {sessionSummary.statusText}
        </span>
      </div>

      {/* 3 Pillars Metrics Bar */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 px-5 py-3 bg-[#111827] border-b border-[#374151]">
        <div className="bg-[#090d16] border border-[#374151] rounded-lg px-4 py-3 flex flex-col gap-1">
          <div className="text-xs text-[#9ca3af] uppercase tracking-wider flex items-center justify-between">
            <span>1. Достоверность координат</span>
            <span className="font-bold text-[#e5e7eb]">
              {sessionSummary.maxScore} / 100
            </span>
          </div>
          <div className="text-lg font-bold flex items-center gap-2">
            <span>{statusEmoji}</span>
            <span className={statusColorClass}>
              {sessionSummary.statusText}
            </span>
          </div>
        </div>

        <div className="bg-[#090d16] border border-[#374151] rounded-lg px-4 py-3 flex flex-col gap-1">
          <div className="text-xs text-[#9ca3af] uppercase tracking-wider flex items-center justify-between">
            <span>2. Свежесть данных</span>
            <span>{freshnessInfo.timerText}</span>
          </div>
          <div className="text-base font-bold flex items-center gap-2">
            <span className={freshnessInfo.colorClass}>
              {freshnessInfo.badgeText}
            </span>
          </div>
        </div>

        <div className="bg-[#090d16] border border-[#374151] rounded-lg px-4 py-3 flex flex-col gap-1">
          <div className="text-xs text-[#9ca3af] uppercase tracking-wider flex items-center justify-between">
            <span>3. Параметры телеметрии</span>
            <span>Правка #{activePoint?.edit_number ?? 1}</span>
          </div>
          <div className="text-[0.95rem] font-medium flex flex-wrap items-center gap-2">
            <span>
              Скорость:{' '}
              {activePoint ? activePoint.speed_kmh.toFixed(1) : '0.0'} км/ч
            </span>
            <span className="text-[#4b5563]">|</span>
            <span>
              Точность: ±
              {activePoint && activePoint.accuracy !== null
                ? activePoint.accuracy.toFixed(1)
                : '10.0'}{' '}
              м
            </span>
            <span className="text-[#4b5563]">|</span>
            <span>
              Курс:{' '}
              {activePoint &&
              activePoint.heading !== null &&
              activePoint.heading !== undefined
                ? `${activePoint.heading}°`
                : 'н/д'}
            </span>
          </div>
        </div>
      </div>

      {/* Main Workspace */}
      <main className="flex-1 px-5 py-4 grid grid-cols-1 lg:grid-cols-[1fr_360px] gap-4">
        {/* Left Column: Map & Scrubber */}
        <div className="flex flex-col gap-3">
          <GeoMap
            points={points}
            currentIndex={currentIndex}
            followLive={followLive}
            fitTrigger={fitTrigger}
          />

          {/* Scrubber */}
          <div className="bg-[#111827] border border-[#374151] rounded-lg px-4 py-3 flex flex-col gap-2">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (!isPlaying && currentIndex >= points.length - 1) {
                      setCurrentIndex(0);
                    }
                    setIsPlaying((p) => !p);
                  }}
                  disabled={points.length === 0}
                  className="bg-[#1f2937] hover:bg-[#374151] disabled:opacity-50 text-[#f3f4f6] border border-[#374151] px-3 py-1.5 rounded-md text-[0.825rem] font-medium cursor-pointer"
                >
                  {isPlaying ? '⏸ Пауза' : '▶ Воспроизвести'}
                </button>
                <select
                  aria-label="Скорость воспроизведения"
                  value={playbackSpeed}
                  onChange={(e) => setPlaybackSpeed(parseFloat(e.target.value))}
                  className="bg-[#1f2937] text-[#f3f4f6] border border-[#374151] px-2.5 py-1.5 rounded-md text-[0.825rem]"
                >
                  <option value={1}>1x</option>
                  <option value={2}>2x</option>
                  <option value={5}>5x</option>
                </select>
              </div>

              <label className="text-[0.8rem] flex items-center gap-1.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={followLive}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setFollowLive(checked);
                    if (checked && points.length > 0) {
                      setCurrentIndex(points.length - 1);
                    }
                  }}
                />
                Следить за Live
              </label>
            </div>

            <div className="flex items-center gap-3 w-full">
              <span className="text-xs text-[#9ca3af] min-w-[64px]">
                {activePoint
                  ? new Date(activePoint.edit_date * 1000).toLocaleTimeString()
                  : '--:--'}
              </span>
              <input
                type="range"
                aria-label="Временная шкала точек"
                min={0}
                max={Math.max(0, points.length - 1)}
                value={currentIndex}
                onChange={(e) => {
                  setCurrentIndex(parseInt(e.target.value, 10));
                  setFollowLive(false);
                }}
                className="flex-1 accent-[#3b82f6]"
              />
              <span className="text-xs text-[#9ca3af] min-w-[48px] text-right">
                {points.length > 0 ? `${currentIndex + 1} / ${points.length}` : '0 / 0'}
              </span>
            </div>
          </div>
        </div>

        {/* Right Column: Anomaly List */}
        <div className="flex flex-col">
          <div className="bg-[#111827] border border-[#374151] rounded-lg p-3.5 flex flex-col gap-2.5 flex-1">
            <div className="text-[0.9rem] font-semibold text-white flex items-center justify-between gap-2">
              <span>Анализ аномалий</span>
              <label className="text-xs font-normal cursor-pointer flex items-center gap-1.5 select-none">
                <input
                  type="checkbox"
                  checked={onlyCurrentPoint}
                  onChange={(e) => setOnlyCurrentPoint(e.target.checked)}
                />
                Только текущая точка
              </label>
            </div>

            <div className="flex flex-col gap-2 overflow-y-auto max-h-[480px]">
              {flagsToShow.length === 0 ? (
                <div className="text-[#9ca3af] text-[0.8rem] text-center py-8 px-4">
                  Аномалий не обнаружено. Данные соответствуют физически
                  правдоподобному перемещению.
                </div>
              ) : (
                flagsToShow.map((f, idx) => {
                  const borderClass =
                    f.weight === 0
                      ? 'border-l-[#3b82f6]'
                      : f.weight < 30
                        ? 'border-l-[#f59e0b]'
                        : 'border-l-[#ef4444]';
                  return (
                    <div
                      key={`${f.rule_id}-${f.pointNum}-${idx}`}
                      className={`bg-[#1e293b] border-l-4 ${borderClass} px-3 py-2.5 rounded text-[0.8rem] flex flex-col gap-1`}
                    >
                      <div className="flex justify-between font-semibold gap-2">
                        <span>{f.rule_name}</span>
                        <span className="shrink-0">
                          {f.weight > 0 ? `+${f.weight} б.` : '0 б.'}
                        </span>
                      </div>
                      <div className="text-[#cbd5e1] leading-snug">
                        {f.explanation}
                      </div>
                      <div className="text-[0.7rem] text-[#94a3b8]">
                        Правка #{f.pointNum} | Значение: {f.observed_value}{' '}
                        (Порог: {f.threshold})
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* Bottom History Table */}
        <div className="lg:col-span-2 bg-[#111827] border border-[#374151] rounded-lg p-3.5 overflow-x-auto">
          <div className="flex flex-wrap justify-between items-center gap-2 mb-3">
            <div className="font-semibold text-[0.9rem]">
              История координат и телеметрии ({points.length} точек)
            </div>
            <div className="flex flex-wrap gap-2 items-center">
              <label className="text-[0.8rem] cursor-pointer flex items-center gap-1.5 select-none">
                <input
                  type="checkbox"
                  checked={filterTableAnomalies}
                  onChange={(e) => setFilterTableAnomalies(e.target.checked)}
                />
                Только аномалии
              </label>

              <button
                type="button"
                onClick={handleExportGPX}
                className="bg-[#1f2937] hover:bg-[#374151] text-[#f3f4f6] border border-[#374151] px-3 py-1.5 rounded-md text-[0.825rem] font-medium cursor-pointer"
              >
                Экспорт GPX
              </button>

              <button
                type="button"
                onClick={handleExportCSV}
                className="bg-[#1f2937] hover:bg-[#374151] text-[#f3f4f6] border border-[#374151] px-3 py-1.5 rounded-md text-[0.825rem] font-medium cursor-pointer"
              >
                Экспорт CSV
              </button>

              {!confirmDeleteOpen ? (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteOpen(true)}
                  className="bg-[#ef4444]/20 hover:bg-[#ef4444]/30 text-[#f87171] border border-[#ef4444]/40 px-3 py-1.5 rounded-md text-[0.825rem] font-medium cursor-pointer"
                >
                  Очистить историю
                </button>
              ) : (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleConfirmDeleteHistory()}
                    className="bg-[#ef4444] hover:bg-[#dc2626] text-white px-3 py-1.5 rounded-md text-[0.8rem] font-medium cursor-pointer"
                  >
                    Подтвердить очистку
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteOpen(false)}
                    className="bg-[#1f2937] hover:bg-[#374151] text-[#d1d5db] border border-[#374151] px-2.5 py-1.5 rounded-md text-[0.8rem] cursor-pointer"
                  >
                    Отмена
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="overflow-x-auto max-h-[280px]">
            <table className="w-full border-collapse text-[0.8rem] text-left">
              <thead>
                <tr className="bg-[#111827] text-[#9ca3af]">
                  <th className="p-2 border-b border-[#1f2937] font-semibold">#</th>
                  <th className="p-2 border-b border-[#1f2937] font-semibold">
                    Время (edit_date)
                  </th>
                  <th className="p-2 border-b border-[#1f2937] font-semibold">Тип</th>
                  <th className="p-2 border-b border-[#1f2937] font-semibold">
                    Широта, Долгота
                  </th>
                  <th className="p-2 border-b border-[#1f2937] font-semibold">
                    Дистанция
                  </th>
                  <th className="p-2 border-b border-[#1f2937] font-semibold">
                    Скорость
                  </th>
                  <th className="p-2 border-b border-[#1f2937] font-semibold">
                    Курс
                  </th>
                  <th className="p-2 border-b border-[#1f2937] font-semibold">
                    Точность
                  </th>
                  <th className="p-2 border-b border-[#1f2937] font-semibold">
                    Балл
                  </th>
                  <th className="p-2 border-b border-[#1f2937] font-semibold">
                    Флаги детектора
                  </th>
                </tr>
              </thead>
              <tbody>
                {tableRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={10}
                      className="p-4 text-center text-[#9ca3af] border-b border-[#1f2937]"
                    >
                      Точек не найдено
                    </td>
                  </tr>
                ) : (
                  tableRows.map(({ point: p, originalIdx }) => {
                    const isSelected = originalIdx === currentIndex;
                    const isAnomaly = (p.anomaly_score || 0) >= 20;
                    const rowClass = isSelected
                      ? 'bg-[#3b82f6]/15'
                      : isAnomaly
                        ? 'bg-[#ef4444]/10'
                        : '';
                    const scoreClass =
                      (p.anomaly_score || 0) >= 50
                        ? 'text-[#ef4444]'
                        : (p.anomaly_score || 0) >= 20
                          ? 'text-[#f59e0b]'
                          : 'text-[#10b981]';
                    const flagSummary =
                      (p.anomaly_flags || []).map((f) => f.rule_name).join(', ') ||
                      '—';

                    return (
                      <tr
                        key={`${p.message_id}-${p.edit_number}-${originalIdx}`}
                        onClick={() => {
                          setCurrentIndex(originalIdx);
                          setFollowLive(false);
                        }}
                        className={`${rowClass} hover:bg-[#1f2937] cursor-pointer transition-colors`}
                      >
                        <td className="p-2 border-b border-[#1f2937]">
                          {p.edit_number}
                        </td>
                        <td className="p-2 border-b border-[#1f2937]">
                          {new Date(p.edit_date * 1000).toLocaleTimeString()}
                        </td>
                        <td className="p-2 border-b border-[#1f2937]">
                          {p.point_type === 'live' ? 'Live' : 'Static'}
                        </td>
                        <td className="p-2 border-b border-[#1f2937] font-mono text-xs">
                          {p.lat.toFixed(5)}, {p.lon.toFixed(5)}
                        </td>
                        <td className="p-2 border-b border-[#1f2937]">
                          {p.distance_from_prev
                            ? `${p.distance_from_prev.toFixed(0)} м`
                            : '0 м'}
                        </td>
                        <td className="p-2 border-b border-[#1f2937]">
                          {p.speed_kmh ? `${p.speed_kmh.toFixed(1)} км/ч` : '0 км/ч'}
                        </td>
                        <td className="p-2 border-b border-[#1f2937]">
                          {p.heading !== null && p.heading !== undefined
                            ? `${p.heading}°`
                            : '—'}
                        </td>
                        <td className="p-2 border-b border-[#1f2937]">
                          {p.accuracy !== null && p.accuracy !== undefined
                            ? `±${p.accuracy.toFixed(0)} м`
                            : '—'}
                        </td>
                        <td
                          className={`p-2 border-b border-[#1f2937] font-semibold ${scoreClass}`}
                        >
                          {p.anomaly_score || 0}
                        </td>
                        <td className="p-2 border-b border-[#1f2937] text-xs text-[#cbd5e1]">
                          {flagSummary}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </main>

      {/* Modal: Что приложение не видит */}
      {activeModal === 'what_cannot_see' && (
        <div
          onClick={() => setActiveModal('none')}
          className="fixed inset-0 bg-black/75 backdrop-blur-sm flex items-center justify-center z-[9999] p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[#111827] border border-[#374151] rounded-xl max-w-[600px] w-full max-h-[85vh] flex flex-col overflow-hidden shadow-2xl"
          >
            <div className="px-5 py-4 border-b border-[#374151] flex items-center justify-between font-bold">
              <span>Что приложение принципиально НЕ видит</span>
              <button
                type="button"
                onClick={() => setActiveModal('none')}
                className="text-xl text-white hover:text-[#9ca3af] cursor-pointer px-1"
              >
                ×
              </button>
            </div>
            <div className="p-5 overflow-y-auto flex flex-col gap-3 text-[0.85rem] leading-relaxed">
              <p>
                Telegram присылает вашему клиенту исключительно те параметры,
                которые сформировал телефон отправителя:
              </p>
              <ul className="list-disc pl-5 flex flex-col gap-1.5">
                <li>Широта и долгота (WGS84)</li>
                <li>Необязательный радиус горизонтальной точности (0–1500 м)</li>
                <li>Курс компаса (0–360°) и период трансляции</li>
                <li>
                  Время правок сообщения на сервере Telegram (с точностью до
                  целой секунды)
                </li>
              </ul>
              <div className="bg-[#ef4444]/15 border-l-3 border-[#ef4444] p-3 rounded">
                <strong>Чего НЕТ в протоколе Telegram:</strong>
                <ul className="list-disc pl-5 mt-1.5 flex flex-col gap-1">
                  <li>Признака симуляции GPS (Mock Locations / Fake GPS)</li>
                  <li>
                    Данных сервиса Локатор Apple (Find My) или Google Fused
                    Location Provider
                  </li>
                  <li>Реального IP-адреса устройства или признака работы VPN</li>
                  <li>
                    Сырых данных спутников GNSS (NMEA, SNR, созвездия, видимые
                    спутники)
                  </li>
                </ul>
              </div>
              <div className="bg-[#3b82f6]/15 border-l-3 border-[#3b82f6] p-3 rounded">
                <strong>Особенности авиаперелётов и симуляции:</strong>
                <p className="mt-1.5 text-[0.85rem]">
                  Плавный маршрут на большой скорости (&gt;350 км/ч) определяется
                  эвристикой как <em>возможный перелёт</em>. Если злоумышленник
                  программно симулирует плавный полёт самолёта, такая подмена{' '}
                  <strong>принципиально неотличима</strong> по присланным
                  Telegram координатам от реального нахождения на борту рейса.
                </p>
              </div>
              <p className="text-[#9ca3af] text-xs">
                Поэтому приложение оперирует исключительно геометрической и
                кинематической проверкой правдоподобия. Оно{' '}
                <strong>НЕ может доказать подмену</strong> и{' '}
                <strong>НЕ может подтвердить подлинность</strong>.
              </p>
            </div>
            <div className="px-5 py-3 border-t border-[#374151] flex justify-end bg-[#090d16]">
              <button
                type="button"
                onClick={() => setActiveModal('none')}
                className="bg-[#2563eb] hover:bg-[#1d4ed8] text-white px-4 py-1.5 rounded-md text-sm font-medium cursor-pointer"
              >
                Понятно
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Настройки порогов */}
      {activeModal === 'settings' && (
        <div
          onClick={() => setActiveModal('none')}
          className="fixed inset-0 bg-black/75 backdrop-blur-sm flex items-center justify-center z-[9999] p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[#111827] border border-[#374151] rounded-xl max-w-[600px] w-full max-h-[85vh] flex flex-col overflow-hidden shadow-2xl"
          >
            <div className="px-5 py-4 border-b border-[#374151] flex items-center justify-between font-bold">
              <span>Настройки порогов детектора аномалий</span>
              <button
                type="button"
                onClick={() => setActiveModal('none')}
                className="text-xl text-white hover:text-[#9ca3af] cursor-pointer px-1"
              >
                ×
              </button>
            </div>
            <div className="p-5 overflow-y-auto flex flex-col gap-3 text-sm">
              <label className="flex justify-between items-center gap-3">
                <span>Макс. наземная скорость (км/ч):</span>
                <input
                  type="number"
                  value={config.max_credible_speed_kmh}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      max_credible_speed_kmh: Number(e.target.value),
                    })
                  }
                  className="w-28 bg-[#1f2937] border border-[#374151] rounded-md px-2.5 py-1.5 text-white"
                />
              </label>

              <label className="flex justify-between items-center gap-3">
                <span>Порог скорости авиаперелёта (км/ч):</span>
                <input
                  type="number"
                  value={config.flight_speed_threshold_kmh}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      flight_speed_threshold_kmh: Number(e.target.value),
                    })
                  }
                  className="w-28 bg-[#1f2937] border border-[#374151] rounded-md px-2.5 py-1.5 text-white"
                />
              </label>

              <label className="flex justify-between items-center gap-3">
                <span>Мин. точек для подтверждения перелёта:</span>
                <input
                  type="number"
                  value={config.flight_min_points}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      flight_min_points: Number(e.target.value),
                    })
                  }
                  className="w-28 bg-[#1f2937] border border-[#374151] rounded-md px-2.5 py-1.5 text-white"
                />
              </label>

              <label className="flex justify-between items-center gap-3">
                <span>Мин. скачок телепортации (м):</span>
                <input
                  type="number"
                  value={config.teleport_min_distance_m}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      teleport_min_distance_m: Number(e.target.value),
                    })
                  }
                  className="w-28 bg-[#1f2937] border border-[#374151] rounded-md px-2.5 py-1.5 text-white"
                />
              </label>

              <label className="flex justify-between items-center gap-3">
                <span>Расхождение курса компаса (градусы):</span>
                <input
                  type="number"
                  value={config.heading_diff_threshold_deg}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      heading_diff_threshold_deg: Number(e.target.value),
                    })
                  }
                  className="w-28 bg-[#1f2937] border border-[#374151] rounded-md px-2.5 py-1.5 text-white"
                />
              </label>

              <label className="flex justify-between items-center gap-3">
                <span>Выборка для теста гладкости (точек):</span>
                <input
                  type="number"
                  value={config.smoothness_min_points}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      smoothness_min_points: Number(e.target.value),
                    })
                  }
                  className="w-28 bg-[#1f2937] border border-[#374151] rounded-md px-2.5 py-1.5 text-white"
                />
              </label>

              <label className="flex justify-between items-center gap-3">
                <span>Макс. вес тайминга (баллы ≤ 5):</span>
                <input
                  type="number"
                  max={5}
                  min={0}
                  value={config.timing_max_weight}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      timing_max_weight: Math.min(5, Math.max(0, Number(e.target.value))),
                    })
                  }
                  className="w-28 bg-[#1f2937] border border-[#374151] rounded-md px-2.5 py-1.5 text-white"
                />
              </label>
            </div>
            <div className="px-5 py-3 border-t border-[#374151] flex justify-end gap-2 bg-[#090d16]">
              <button
                type="button"
                onClick={() => setActiveModal('none')}
                className="bg-[#1f2937] hover:bg-[#374151] text-[#f3f4f6] border border-[#374151] px-3 py-1.5 rounded-md text-sm cursor-pointer"
              >
                Отмена
              </button>
              <button
                type="button"
                disabled={settingsSaving}
                onClick={() => void handleSaveSettings()}
                className="bg-[#2563eb] hover:bg-[#1d4ed8] disabled:opacity-50 text-white px-4 py-1.5 rounded-md text-sm font-medium cursor-pointer"
              >
                {settingsSaving ? 'Сохранение...' : 'Сохранить на бэкенде'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Сценарии тестов */}
      {activeModal === 'scenarios' && (
        <div
          onClick={() => setActiveModal('none')}
          className="fixed inset-0 bg-black/75 backdrop-blur-sm flex items-center justify-center z-[9999] p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[#111827] border border-[#374151] rounded-xl max-w-[650px] w-full max-h-[85vh] flex flex-col overflow-hidden shadow-2xl"
          >
            <div className="px-5 py-4 border-b border-[#374151] flex items-center justify-between font-bold">
              <span>Сценарии тестирования детектора</span>
              <button
                type="button"
                onClick={() => setActiveModal('none')}
                className="text-xl text-white hover:text-[#9ca3af] cursor-pointer px-1"
              >
                ×
              </button>
            </div>
            <div className="p-5 overflow-y-auto flex flex-col gap-3">
              <p className="text-[#9ca3af] text-xs">
                Сценарии синтезируются и прогоняются на сервере через единый
                модуль детектора без дублирования логики на клиенте.
              </p>

              <div className="flex flex-col gap-2.5">
                {scenarios.length === 0 ? (
                  <div className="text-center text-[#9ca3af] text-sm py-4">
                    Загрузка списка сценариев...
                  </div>
                ) : (
                  scenarios.map((sc) => {
                    const badgeClass =
                      sc.expected_status === 'flagged'
                        ? 'text-[#ef4444]'
                        : sc.expected_status === 'suspicious'
                          ? 'text-[#f59e0b]'
                          : 'text-[#10b981]';
                    const badgeLabel =
                      sc.expected_status === 'flagged'
                        ? 'Ожидается: Аномалия'
                        : sc.expected_status === 'suspicious'
                          ? 'Ожидается: Подозрительно'
                          : 'Ожидается: Чисто';

                    return (
                      <div
                        key={sc.id}
                        className="bg-[#1e293b] p-3 rounded-md flex items-center justify-between gap-3"
                      >
                        <div className="flex-1">
                          <div className="font-semibold text-sm text-white">
                            {sc.title}
                          </div>
                          <div className="text-[#9ca3af] text-xs mt-0.5">
                            {sc.description}
                          </div>
                          <div className={`text-xs mt-1 ${badgeClass}`}>
                            {badgeLabel}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            void runScenario(sc.id);
                            setActiveModal('none');
                          }}
                          className="bg-[#2563eb] hover:bg-[#1d4ed8] text-white px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer shrink-0"
                        >
                          Запустить
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
            <div className="px-5 py-3 border-t border-[#374151] flex justify-end bg-[#090d16]">
              <button
                type="button"
                onClick={() => setActiveModal('none')}
                className="bg-[#1f2937] hover:bg-[#374151] text-[#f3f4f6] border border-[#374151] px-3 py-1.5 rounded-md text-sm cursor-pointer"
              >
                Закрыть
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Вход в Telegram */}
      {activeModal === 'auth' && (
        <div
          onClick={() => setActiveModal('none')}
          className="fixed inset-0 bg-black/75 backdrop-blur-sm flex items-center justify-center z-[9999] p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[#111827] border border-[#374151] rounded-xl max-w-[480px] w-full max-h-[85vh] flex flex-col overflow-hidden shadow-2xl"
          >
            <div className="px-5 py-4 border-b border-[#374151] flex items-center justify-between font-bold">
              <span>Вход в аккаунт Telegram (MTProto)</span>
              <button
                type="button"
                onClick={() => setActiveModal('none')}
                className="text-xl text-white hover:text-[#9ca3af] cursor-pointer px-1"
              >
                ×
              </button>
            </div>
            <div className="p-5 overflow-y-auto flex flex-col gap-3 text-sm">
              <div className="bg-[#1e293b] border border-[#334155] rounded-md p-3 text-xs text-[#cbd5e1] leading-relaxed">
                Для живого мониторинга личных диалогов MTProto (Telethon)
                запустите локальный Python-демон командой{' '}
                <code className="text-[#93c5fd]">./run.sh</code> на вашем
                устройстве. В веб-сборке доступны серверный детектор, все 8
                тестовых сценариев, настройка порогов и экспорт GPX/CSV.
              </div>

              {authStep === 1 && (
                <div className="flex flex-col gap-2.5">
                  <p className="text-xs text-[#9ca3af]">
                    Учетные данные личного приложения с my.telegram.org:
                  </p>
                  <input
                    type="number"
                    placeholder="App api_id (например, 123456)"
                    value={apiId}
                    onChange={(e) => setApiId(e.target.value)}
                    className="bg-[#1f2937] border border-[#374151] rounded-md px-3 py-2 text-sm text-white"
                  />
                  <input
                    type="password"
                    placeholder="App api_hash"
                    value={apiHash}
                    onChange={(e) => setApiHash(e.target.value)}
                    className="bg-[#1f2937] border border-[#374151] rounded-md px-3 py-2 text-sm text-white"
                  />
                  <input
                    type="text"
                    placeholder="Номер телефона (+79991234567)"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="bg-[#1f2937] border border-[#374151] rounded-md px-3 py-2 text-sm text-white"
                  />
                  {authError && (
                    <div className="text-[#f87171] text-xs">{authError}</div>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleAuthStart()}
                    className="bg-[#2563eb] hover:bg-[#1d4ed8] text-white py-2 rounded-md text-sm font-medium cursor-pointer"
                  >
                    Отправить код в Telegram
                  </button>
                </div>
              )}

              {authStep === 2 && (
                <div className="flex flex-col gap-2.5">
                  <p className="text-xs">
                    Код подтверждения отправлен в ваш аккаунт Telegram. Введите
                    его:
                  </p>
                  <input
                    type="text"
                    placeholder="Код подтверждения"
                    value={authCode}
                    onChange={(e) => setAuthCode(e.target.value)}
                    className="bg-[#1f2937] border border-[#374151] rounded-md px-3 py-2 text-sm text-white"
                  />
                  {authError && (
                    <div className="text-[#f87171] text-xs">{authError}</div>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleAuthCode()}
                    className="bg-[#2563eb] hover:bg-[#1d4ed8] text-white py-2 rounded-md text-sm font-medium cursor-pointer"
                  >
                    Войти
                  </button>
                </div>
              )}

              {authStep === 3 && (
                <div className="flex flex-col gap-2.5">
                  <p className="text-xs">
                    В аккаунте включена двухфакторная защита (2FA). Введите
                    пароль:
                  </p>
                  <input
                    type="password"
                    placeholder="Пароль 2FA"
                    value={twoFaPassword}
                    onChange={(e) => setTwoFaPassword(e.target.value)}
                    className="bg-[#1f2937] border border-[#374151] rounded-md px-3 py-2 text-sm text-white"
                  />
                  {authError && (
                    <div className="text-[#f87171] text-xs">{authError}</div>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleAuth2FA()}
                    className="bg-[#2563eb] hover:bg-[#1d4ed8] text-white py-2 rounded-md text-sm font-medium cursor-pointer"
                  >
                    Подтвердить
                  </button>
                </div>
              )}

              {authStep === 4 && (
                <div className="text-center py-4 flex flex-col items-center gap-2">
                  <div className="text-2xl">✅</div>
                  <p className="font-semibold">Авторизация успешна!</p>
                  <p className="text-xs text-[#9ca3af]">
                    Сессия сохранена в <code>data/</code> с правами 0600.
                  </p>
                  <button
                    type="button"
                    onClick={() => void handleLogout()}
                    className="bg-[#ef4444]/20 hover:bg-[#ef4444]/30 text-[#f87171] border border-[#ef4444]/40 px-4 py-1.5 rounded-md text-xs font-medium cursor-pointer mt-2"
                  >
                    Выйти из аккаунта
                  </button>
                </div>
              )}
            </div>
            <div className="px-5 py-3 border-t border-[#374151] flex justify-end bg-[#090d16]">
              <button
                type="button"
                onClick={() => setActiveModal('none')}
                className="bg-[#1f2937] hover:bg-[#374151] text-[#f3f4f6] border border-[#374151] px-3 py-1.5 rounded-md text-sm cursor-pointer"
              >
                Закрыть
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
