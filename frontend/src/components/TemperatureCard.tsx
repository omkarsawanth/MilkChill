import { ArrowDownRight, ArrowUpRight, Minus, Thermometer } from 'lucide-react';
import type { DataSourceMode, SensorStatus } from '../types/telemetry';
import { formatFullTimestamp, formatTemp } from '../utils/formatters';

interface TemperatureCardProps {
  title: string;
  subtitle: string;
  temperatureC: number | null;
  previousTemperatureC: number | null;
  sensorStatus: SensorStatus;
  lastUpdated: string | null;
  dataSource: DataSourceMode;
  variant: 'inside' | 'outside';
  illustrativeRangeLabel: string;
}

export function TemperatureCard({
  title,
  subtitle,
  temperatureC,
  previousTemperatureC,
  sensorStatus,
  lastUpdated,
  dataSource,
  variant,
  illustrativeRangeLabel,
}: TemperatureCardProps) {
  const isInside = variant === 'inside';
  const delta =
    temperatureC !== null && previousTemperatureC !== null
      ? Math.round((temperatureC - previousTemperatureC) * 10) / 10
      : null;

  const accentBorder = isInside ? 'border-t-sky-600' : 'border-t-amber-500';
  const iconStyle = isInside
    ? 'bg-sky-50 text-sky-700 ring-sky-200'
    : 'bg-amber-50 text-amber-700 ring-amber-200';

  const isSensorOnline = sensorStatus === 'online' && dataSource !== 'OFFLINE';

  return (
    <article
      className={`rounded-xl border border-slate-200 border-t-4 ${accentBorder} bg-white p-5 shadow-xs transition-shadow hover:shadow-md`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg ring-1 ${iconStyle}`}
          >
            <Thermometer className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
            <p className="text-xs text-slate-500">{subtitle}</p>
          </div>
        </div>

        <div className="flex flex-col items-end gap-1">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ${
              isSensorOnline
                ? 'bg-emerald-50 text-emerald-800 ring-emerald-200'
                : 'bg-rose-50 text-rose-800 ring-rose-200'
            }`}
          >
            <span
              aria-hidden="true"
              className={`h-1.5 w-1.5 rounded-full ${
                isSensorOnline ? 'bg-emerald-500' : 'bg-rose-500'
              }`}
            />
            {isSensorOnline ? 'Online' : 'Offline'}
          </span>

          {dataSource === 'SIMULATED' && (
            <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold tracking-wider text-amber-900">
              SIMULATED
            </span>
          )}
        </div>
      </div>

      <div className="mt-5 flex items-baseline justify-between gap-4">
        <div className="flex items-baseline gap-1.5">
          <span className="font-mono text-4xl font-bold tracking-tight text-navy-900 tabular-nums sm:text-5xl">
            {dataSource === 'OFFLINE' ? '—' : formatTemp(temperatureC)}
          </span>
          <span className="text-xl font-semibold text-slate-500">°C</span>
        </div>

        {delta !== null && dataSource !== 'OFFLINE' && (
          <div
            className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-mono text-xs font-semibold tabular-nums ${
              delta > 0
                ? 'bg-amber-50 text-amber-800'
                : delta < 0
                  ? 'bg-sky-50 text-sky-800'
                  : 'bg-slate-100 text-slate-600'
            }`}
          >
            {delta > 0 ? (
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            ) : delta < 0 ? (
              <ArrowDownRight className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Minus className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>
              {delta > 0 ? `+${delta.toFixed(1)}` : delta.toFixed(1)} °C
            </span>
          </div>
        )}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500">
        <span>{illustrativeRangeLabel}</span>
        <span className="font-mono tabular-nums">
          Updated: {dataSource === 'OFFLINE' ? 'Waiting for ESP32' : formatFullTimestamp(lastUpdated)}
        </span>
      </div>
    </article>
  );
}
