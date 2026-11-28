import type { TelemetryReading, TimeRangeKey } from '../types/telemetry';

const dateTimeFormatter = new Intl.DateTimeFormat(undefined, {
  year: 'numeric',
  month: 'short',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

const timeShortFormatter = new Intl.DateTimeFormat(undefined, {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

const axisTimeFormatter = new Intl.DateTimeFormat(undefined, {
  hour: '2-digit',
  minute: '2-digit',
});

export function formatHeaderDateTime(date: Date): string {
  return dateTimeFormatter.format(date);
}

export function formatTimeShort(isoOrMs: string | number | null): string {
  if (isoOrMs === null) return '—';
  const d = typeof isoOrMs === 'number' ? new Date(isoOrMs) : new Date(isoOrMs);
  if (Number.isNaN(d.getTime())) return '—';
  return timeShortFormatter.format(d);
}

export function formatFullTimestamp(isoOrMs: string | number | null): string {
  if (isoOrMs === null) return '—';
  const d = typeof isoOrMs === 'number' ? new Date(isoOrMs) : new Date(isoOrMs);
  if (Number.isNaN(d.getTime())) return '—';
  return dateTimeFormatter.format(d);
}

export function formatAxisTime(epochMs: number): string {
  return axisTimeFormatter.format(new Date(epochMs));
}

export function formatRelativeSeconds(isoTimestamp: string | null, nowMs: number): string {
  if (!isoTimestamp) return 'No heartbeat';
  const ts = Date.parse(isoTimestamp);
  if (Number.isNaN(ts)) return 'Unknown';
  const diffSec = Math.max(0, Math.round((nowMs - ts) / 1000));
  if (diffSec < 5) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  return `${diffHr}h ago`;
}

export function formatTemp(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return value.toFixed(1);
}

export const TIME_RANGE_MS: Record<TimeRangeKey, number> = {
  '1h': 60 * 60 * 1000,
  '6h': 6 * 60 * 60 * 1000,
  '12h': 12 * 60 * 60 * 1000,
  '24h': 24 * 60 * 60 * 1000,
};

export function exportReadingsToCsv(readings: TelemetryReading[]): void {
  const headers = [
    'timestamp',
    'device_id',
    'inside_temperature_c',
    'outside_temperature_c',
    'inside_sensor_status',
    'outside_sensor_status',
    'data_source',
  ];

  const rows = readings.map((r) => [
    r.timestamp,
    r.device_id,
    r.inside_temperature !== null ? r.inside_temperature.toFixed(2) : '',
    r.outside_temperature !== null ? r.outside_temperature.toFixed(2) : '',
    r.inside_sensor_status,
    r.outside_sensor_status,
    r.source,
  ]);

  const csvContent = [headers.join(','), ...rows.map((row) => row.join(','))].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `milkchill-telemetry-${new Date().toISOString().slice(0, 19).replace(/:/g, '-')}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
