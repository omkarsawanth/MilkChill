import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  generateNextSimulatedReading,
  seedHistoricalSimulatedReadings,
  SIMULATED_DEVICE_ID,
} from '../services/simulator';
import type {
  AlertEvent,
  AppSettings,
  BackendDeviceStatus,
  BackendTelemetryReading,
  DataSourceMode,
  DeviceHealth,
  IntelligenceSummary,
  TelemetryReading,
  TelemetryWebSocketMessage,
  TimeRangeKey,
  WebSocketConnectionState,
} from '../types/telemetry';
import { TIME_RANGE_MS } from '../utils/formatters';

const SETTINGS_STORAGE_KEY = 'milkchill.settings.v1';

const DEFAULT_SETTINGS: AppSettings = {
  simulationEnabled: true,
  simulationIntervalMs: 2000,
  insideMinThresholdC: 2.0,
  insideMaxThresholdC: 6.0,
  outsideMaxThresholdC: 35.0,
  backendApiUrl: 'http://localhost:8000',
  wsUrl: 'ws://localhost:8000/ws/telemetry',
};

function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function mapBackendReading(item: BackendTelemetryReading): TelemetryReading {
  return {
    id: item.id,
    device_id: item.device_id,
    inside_temperature: item.inside_temperature,
    outside_temperature: item.outside_temperature,
    inside_sensor_status: item.inside_sensor_status,
    outside_sensor_status: item.outside_sensor_status,
    timestamp: item.timestamp,
    source: 'HARDWARE',
    epochMs: item.epoch_ms,
  };
}

function deriveInitialAlerts(
  readings: TelemetryReading[],
  settings: AppSettings,
): AlertEvent[] {
  const alerts: AlertEvent[] = [];
  for (let i = Math.max(0, readings.length - 120); i < readings.length; i += 15) {
    const r = readings[i];
    if (
      r.inside_temperature !== null &&
      r.inside_temperature > settings.insideMaxThresholdC
    ) {
      alerts.push({
        id: `alert-init-${r.epochMs}`,
        severity:
          r.inside_temperature > settings.insideMaxThresholdC + 1.2
            ? 'critical'
            : 'warning',
        sensor: 'inside',
        title: 'Inside temperature above illustrative threshold',
        message: `Inside DS18B20 reading reached ${r.inside_temperature.toFixed(1)} °C (threshold: ${settings.insideMaxThresholdC.toFixed(1)} °C).`,
        valueC: r.inside_temperature,
        timestamp: r.timestamp,
        source: r.source,
        acknowledged: i < readings.length - 30,
      });
    }
  }
  return alerts.reverse();
}

export function useTelemetryStore() {
  const [settings, setSettings] = useState<AppSettings>(loadSettings);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  // Strictly isolated telemetry buffers: simulated and hardware readings are never mixed.
  const [simulatedReadings, setSimulatedReadings] = useState<TelemetryReading[]>(() =>
    seedHistoricalSimulatedReadings(Date.now()),
  );
  const [hardwareReadings, setHardwareReadings] = useState<TelemetryReading[]>([]);
  const [backendDevice, setBackendDevice] = useState<BackendDeviceStatus | null>(null);
  const [wsState, setWsState] = useState<WebSocketConnectionState>('connecting');

  // Once valid readings from BOTH sensors arrive from hardware, simulation stops
  // and stays inactive even if the ESP32 later disconnects (shows OFFLINE instead).
  const [hardwareModeLocked, setHardwareModeLocked] = useState<boolean>(false);

  const [alerts, setAlerts] = useState<AlertEvent[]>(() =>
    deriveInitialAlerts(seedHistoricalSimulatedReadings(Date.now()), loadSettings()),
  );

  const [intelligenceSummary, setIntelligenceSummary] = useState<IntelligenceSummary | null>(null);
  const [intelligenceLoading, setIntelligenceLoading] = useState<boolean>(false);
  const [intelligenceError, setIntelligenceError] = useState<string | null>(null);

  const maxThresholdRef = useRef(settings.insideMaxThresholdC);
  maxThresholdRef.current = settings.insideMaxThresholdC;

  const evaluateThresholdAlert = useCallback((reading: TelemetryReading) => {
    const threshold = maxThresholdRef.current;
    if (reading.inside_temperature === null || reading.inside_temperature <= threshold) {
      return;
    }
    const tickNow = Date.now();
    setAlerts((prevAlerts) => {
      const recentSame = prevAlerts.find(
        (a) =>
          a.sensor === 'inside' &&
          a.source === reading.source &&
          !a.acknowledged &&
          tickNow - Date.parse(a.timestamp) < 60_000,
      );
      if (recentSame) return prevAlerts;
      const event: AlertEvent = {
        id: `alert-${reading.source}-${tickNow}`,
        severity:
          reading.inside_temperature! > threshold + 1.2 ? 'critical' : 'warning',
        sensor: 'inside',
        title: 'Inside temperature above illustrative threshold',
        message: `Inside DS18B20 reached ${reading.inside_temperature!.toFixed(1)} °C (configured test limit: ${threshold.toFixed(1)} °C).`,
        valueC: reading.inside_temperature ?? undefined,
        timestamp: reading.timestamp,
        source: reading.source,
        acknowledged: false,
      };
      return [event, ...prevAlerts].slice(0, 50);
    });
  }, []);

  // Persist settings changes
  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // Ignore storage quota errors
    }
  }, [settings]);

  // Live 1-second wall clock for header date/time
  useEffect(() => {
    const clockId = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(clockId);
  }, []);

  // Backend WebSocket connection for real ESP32 hardware telemetry
  useEffect(() => {
    let cancelled = false;
    let socket: WebSocket | null = null;
    let reconnectTimer: number | undefined;

    const connect = () => {
      if (cancelled) return;
      setWsState('connecting');

      try {
        const url = new URL(settings.wsUrl);
        if (!url.searchParams.has('device_id')) {
          url.searchParams.set('device_id', SIMULATED_DEVICE_ID);
        }
        socket = new WebSocket(url.toString());
      } catch {
        setWsState('disconnected');
        reconnectTimer = window.setTimeout(connect, 3000);
        return;
      }

      socket.onopen = () => {
        if (!cancelled) setWsState('connected');
      };

      socket.onmessage = (event) => {
        if (cancelled) return;
        try {
          const msg = JSON.parse(event.data) as TelemetryWebSocketMessage;

          if (msg.type === 'snapshot') {
            setBackendDevice(msg.device);
            const mapped = msg.readings.map(mapBackendReading);
            setHardwareReadings(mapped);
            if (msg.device.hardware_ready && msg.device.esp32_online) {
              setHardwareModeLocked(true);
              setSettings((prev) =>
                prev.simulationEnabled ? { ...prev, simulationEnabled: false } : prev,
              );
            }
          } else if (msg.type === 'telemetry_update') {
            setBackendDevice(msg.device);
            const nextReading = mapBackendReading(msg.reading);
            setHardwareReadings((prev) => {
              const cutoff = Date.now() - 24 * 60 * 60 * 1000;
              const filtered = prev.filter(
                (item) => item.epochMs >= cutoff && item.id !== nextReading.id,
              );
              return [...filtered, nextReading];
            });

            if (msg.device.hardware_ready && msg.device.esp32_online) {
              setHardwareModeLocked(true);
              setSettings((prev) =>
                prev.simulationEnabled ? { ...prev, simulationEnabled: false } : prev,
              );
            }
            evaluateThresholdAlert(nextReading);
          } else if (msg.type === 'device_status') {
            setBackendDevice(msg.device);
          } else if (msg.type === 'intelligence_update') {
            setIntelligenceSummary(msg.summary);
          }
        } catch {
          // Ignore malformed frames
        }
      };

      socket.onclose = () => {
        if (cancelled) return;
        setWsState('disconnected');
        reconnectTimer = window.setTimeout(connect, 3000);
      };

      socket.onerror = () => {
        socket?.close();
      };
    };

    connect();

    return () => {
      cancelled = true;
      if (reconnectTimer !== undefined) window.clearTimeout(reconnectTimer);
      socket?.close();
    };
  }, [settings.wsUrl, evaluateThresholdAlert]);

  const simulationActive = settings.simulationEnabled && !hardwareModeLocked;

  // Simulation engine: generates a new simulated reading every 2 seconds only while simulation is active.
  useEffect(() => {
    if (!simulationActive) return undefined;

    const simId = window.setInterval(() => {
      const tickNow = Date.now();
      setSimulatedReadings((prev) => {
        const next = generateNextSimulatedReading(prev[prev.length - 1], tickNow);
        const cutoff = tickNow - 24 * 60 * 60 * 1000;
        const trimmed = prev.filter((item) => item.epochMs >= cutoff);
        evaluateThresholdAlert(next);
        return [...trimmed, next];
      });
    }, settings.simulationIntervalMs);

    return () => window.clearInterval(simId);
  }, [simulationActive, settings.simulationIntervalMs, evaluateThresholdAlert]);

  // Never mix simulated readings and real hardware readings.
  const dataSource: DataSourceMode = useMemo(() => {
    if (simulationActive) return 'SIMULATED';
    if (
      wsState === 'connected' &&
      backendDevice?.hardware_ready &&
      backendDevice?.esp32_online
    ) {
      return 'HARDWARE';
    }
    return 'OFFLINE';
  }, [simulationActive, wsState, backendDevice]);

  const activeReadings: TelemetryReading[] = useMemo(() => {
    if (simulationActive) return simulatedReadings;
    return hardwareReadings;
  }, [simulationActive, simulatedReadings, hardwareReadings]);

  const latestReading = activeReadings[activeReadings.length - 1] ?? null;
  const previousReading = activeReadings[activeReadings.length - 2] ?? null;

  const deviceHealth: DeviceHealth = useMemo(() => {
    if (simulationActive) {
      return {
        deviceId: SIMULATED_DEVICE_ID,
        esp32Online: true,
        wifiConnected: true,
        wifiMode: '2.4 GHz Hotspot (Simulated)',
        wifiRssiDbm: -56,
        insideSensorStatus: latestReading?.inside_sensor_status ?? 'online',
        outsideSensorStatus: latestReading?.outside_sensor_status ?? 'online',
        oledStatus: 'online',
        lastHeartbeat: latestReading?.timestamp ?? null,
        hardwareReady: false,
        seenValidInside: false,
        seenValidOutside: false,
        wsState,
      };
    }

    const online = wsState === 'connected' && Boolean(backendDevice?.esp32_online);

    return {
      deviceId: backendDevice?.device_id ?? SIMULATED_DEVICE_ID,
      esp32Online: online,
      wifiConnected: online,
      wifiMode: '2.4 GHz Mobile Hotspot',
      wifiRssiDbm: null,
      insideSensorStatus: online
        ? (backendDevice?.inside_sensor_status ?? 'offline')
        : 'offline',
      outsideSensorStatus: online
        ? (backendDevice?.outside_sensor_status ?? 'offline')
        : 'offline',
      oledStatus: online ? 'online' : 'offline',
      lastHeartbeat: backendDevice?.last_heartbeat ?? null,
      hardwareReady: Boolean(backendDevice?.hardware_ready),
      seenValidInside: Boolean(backendDevice?.seen_valid_inside),
      seenValidOutside: Boolean(backendDevice?.seen_valid_outside),
      wsState,
    };
  }, [simulationActive, latestReading, backendDevice, wsState]);

  const getReadingsForRange = useCallback(
    (range: TimeRangeKey): TelemetryReading[] => {
      const cutoff = nowMs - TIME_RANGE_MS[range];
      return activeReadings.filter((r) => r.epochMs >= cutoff);
    },
    [activeReadings, nowMs],
  );

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    if (patch.simulationEnabled === true) {
      setHardwareModeLocked(false);
    }
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const acknowledgeAlert = useCallback((id: string) => {
    setAlerts((prev) =>
      prev.map((item) => (item.id === id ? { ...item, acknowledged: true } : item)),
    );
  }, []);

  const acknowledgeAllAlerts = useCallback(() => {
    setAlerts((prev) => prev.map((item) => ({ ...item, acknowledged: true })));
  }, []);

  const unacknowledgedAlertCount = useMemo(
    () => alerts.filter((a) => !a.acknowledged).length,
    [alerts],
  );

  const refreshIntelligence = useCallback(async () => {
    setIntelligenceLoading(true);
    setIntelligenceError(null);
    try {
      const base = settings.backendApiUrl.replace(/\/+$/, '');
      const params = new URLSearchParams({
        device_id: SIMULATED_DEVICE_ID,
        hours: '24',
        inside_min_threshold_c: String(settings.insideMinThresholdC),
        inside_max_threshold_c: String(settings.insideMaxThresholdC),
        outside_max_threshold_c: String(settings.outsideMaxThresholdC),
      });
      const res = await fetch(`${base}/api/v1/intelligence/summary?${params.toString()}`);
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = (await res.json()) as IntelligenceSummary;
      setIntelligenceSummary(data);
    } catch (err) {
      setIntelligenceError(err instanceof Error ? err.message : 'Request failed');
    } finally {
      setIntelligenceLoading(false);
    }
  }, [
    settings.backendApiUrl,
    settings.insideMinThresholdC,
    settings.insideMaxThresholdC,
    settings.outsideMaxThresholdC,
  ]);

  useEffect(() => {
    void refreshIntelligence();
  }, [refreshIntelligence]);

  const acknowledgeIntelligenceFinding = useCallback(
    async (id: number) => {
      try {
        const base = settings.backendApiUrl.replace(/\/+$/, '');
        const res = await fetch(`${base}/api/v1/intelligence/findings/${id}/acknowledge`, {
          method: 'POST',
        });
        if (res.ok) {
          await refreshIntelligence();
        }
      } catch {
        // Ignore transient network errors
      }
    },
    [settings.backendApiUrl, refreshIntelligence],
  );

  const acknowledgeAllIntelligenceFindings = useCallback(async () => {
    try {
      const base = settings.backendApiUrl.replace(/\/+$/, '');
      const params = new URLSearchParams({ device_id: SIMULATED_DEVICE_ID });
      const res = await fetch(
        `${base}/api/v1/intelligence/findings/acknowledge-all?${params.toString()}`,
        { method: 'POST' },
      );
      if (res.ok) {
        await refreshIntelligence();
      }
    } catch {
      // Ignore transient network errors
    }
  }, [settings.backendApiUrl, refreshIntelligence]);

  const unacknowledgedFindingCount = intelligenceSummary?.active_findings.length ?? 0;

  return {
    now: new Date(nowMs),
    nowMs,
    settings,
    updateSettings,
    dataSource,
    activeReadings,
    latestReading,
    previousReading,
    deviceHealth,
    getReadingsForRange,
    alerts,
    unacknowledgedAlertCount,
    acknowledgeAlert,
    acknowledgeAllAlerts,
    intelligenceSummary,
    intelligenceLoading,
    intelligenceError,
    refreshIntelligence,
    acknowledgeIntelligenceFinding,
    acknowledgeAllIntelligenceFindings,
    unacknowledgedFindingCount,
  };
}
