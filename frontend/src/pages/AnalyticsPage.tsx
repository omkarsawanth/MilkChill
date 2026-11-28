import { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { DataSourceMode, TelemetryReading, TimeRangeKey } from '../types/telemetry';
import { formatTemp } from '../utils/formatters';

interface AnalyticsPageProps {
  readings: TelemetryReading[];
  selectedRange: TimeRangeKey;
  onSelectRange: (range: TimeRangeKey) => void;
  dataSource: DataSourceMode;
  insideMaxThresholdC: number;
}

const RANGES: { key: TimeRangeKey; label: string }[] = [
  { key: '1h', label: '1 Hour' },
  { key: '6h', label: '6 Hours' },
  { key: '12h', label: '12 Hours' },
  { key: '24h', label: '24 Hours' },
];

export function AnalyticsPage({
  readings,
  selectedRange,
  onSelectRange,
  dataSource,
  insideMaxThresholdC,
}: AnalyticsPageProps) {
  const stats = useMemo(() => {
    const insideVals = readings
      .map((r) => r.inside_temperature)
      .filter((v): v is number => v !== null);
    const outsideVals = readings
      .map((r) => r.outside_temperature)
      .filter((v): v is number => v !== null);

    const calc = (arr: number[]) => {
      if (arr.length === 0) return { min: null, max: null, avg: null };
      const min = Math.min(...arr);
      const max = Math.max(...arr);
      const avg = arr.reduce((acc, n) => acc + n, 0) / arr.length;
      return { min, max, avg };
    };

    const inside = calc(insideVals);
    const outside = calc(outsideVals);
    const excursions = insideVals.filter((v) => v > insideMaxThresholdC).length;
    const avgDelta =
      inside.avg !== null && outside.avg !== null ? outside.avg - inside.avg : null;

    // Group into chronological buckets for bar chart comparison
    const bucketSize = Math.max(1, Math.floor(readings.length / 8));
    const buckets: {
      bucket: string;
      avgInside: number;
      avgOutside: number;
    }[] = [];

    for (let i = 0; i < readings.length; i += bucketSize) {
      const slice = readings.slice(i, i + bucketSize);
      const inSlice = slice
        .map((s) => s.inside_temperature)
        .filter((v): v is number => v !== null);
      const outSlice = slice
        .map((s) => s.outside_temperature)
        .filter((v): v is number => v !== null);
      if (inSlice.length === 0 || outSlice.length === 0) continue;

      const labelDate = new Date(slice[0].epochMs);
      const label = labelDate.toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      });
      buckets.push({
        bucket: label,
        avgInside: Number(
          (inSlice.reduce((a, b) => a + b, 0) / inSlice.length).toFixed(1),
        ),
        avgOutside: Number(
          (outSlice.reduce((a, b) => a + b, 0) / outSlice.length).toFixed(1),
        ),
      });
    }

    return { inside, outside, excursions, avgDelta, buckets };
  }, [readings, insideMaxThresholdC]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 id="main-heading" tabIndex={-1} className="text-2xl font-bold tracking-tight text-navy-900">
            Thermal Analytics
          </h1>
          <p className="mt-0.5 text-sm text-slate-600">
            Statistical summary across the selected monitoring window ({dataSource})
          </p>
        </div>

        <div
          role="group"
          aria-label="Analytics time range"
          className="inline-flex rounded-lg bg-white p-1 ring-1 ring-slate-200"
        >
          {RANGES.map((range) => (
            <button
              key={range.key}
              type="button"
              aria-pressed={selectedRange === range.key}
              onClick={() => onSelectRange(range.key)}
              className={`min-h-9 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                selectedRange === range.key
                  ? 'bg-navy-900 text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              {range.label}
            </button>
          ))}
        </div>
      </div>

      <section aria-label="Summary metrics" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Inside Avg / Min / Max
          </p>
          <p className="mt-2 font-mono text-2xl font-bold text-sky-700 tabular-nums">
            {formatTemp(stats.inside.avg)} °C
          </p>
          <p className="mt-1 font-mono text-xs text-slate-600 tabular-nums">
            Min {formatTemp(stats.inside.min)} °C · Max {formatTemp(stats.inside.max)} °C
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Outside Avg / Min / Max
          </p>
          <p className="mt-2 font-mono text-2xl font-bold text-amber-700 tabular-nums">
            {formatTemp(stats.outside.avg)} °C
          </p>
          <p className="mt-1 font-mono text-xs text-slate-600 tabular-nums">
            Min {formatTemp(stats.outside.min)} °C · Max {formatTemp(stats.outside.max)} °C
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Mean Thermal Gradient (ΔT)
          </p>
          <p className="mt-2 font-mono text-2xl font-bold text-navy-900 tabular-nums">
            {formatTemp(stats.avgDelta)} °C
          </p>
          <p className="mt-1 text-xs text-slate-600">
            Average cooling differential maintained
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Test Threshold Excursions
          </p>
          <p className="mt-2 font-mono text-2xl font-bold text-navy-900 tabular-nums">
            {stats.excursions}
          </p>
          <p className="mt-1 text-xs text-slate-600">
            Samples above {insideMaxThresholdC.toFixed(1)} °C illustrative threshold
          </p>
        </div>
      </section>

      <section
        aria-labelledby="analytics-chart-heading"
        className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
          <div>
            <h2 id="analytics-chart-heading" className="text-base font-bold text-navy-900">
              Interval Comparison (Inside vs. Outside)
            </h2>
            <p className="text-xs text-slate-500">
              Averaged thermal profile across {stats.buckets.length} sub-intervals
            </p>
          </div>
          {dataSource === 'SIMULATED' && (
            <span className="rounded bg-amber-100 px-2 py-0.5 text-[11px] font-bold tracking-wider text-amber-900">
              SIMULATED
            </span>
          )}
        </div>

        <figure className="mt-4">
          {stats.buckets.length === 0 ? (
            <p className="py-12 text-center text-sm text-slate-500">
              No readings available to aggregate in the current mode.
            </p>
          ) : (
            <div className="h-72 w-full sm:h-80">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={stats.buckets}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="bucket" tick={{ fill: '#64748b', fontSize: 11 }} />
                  <YAxis unit="°C" tick={{ fill: '#64748b', fontSize: 11 }} width={48} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0b162c',
                      borderColor: '#1d335c',
                      borderRadius: '0.5rem',
                      color: '#f8fafc',
                      fontSize: '12px',
                    }}
                  />
                  <Legend />
                  <Bar
                    dataKey="avgInside"
                    name="Avg Inside (°C)"
                    fill="#0284c7"
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="avgOutside"
                    name="Avg Outside (°C)"
                    fill="#d97706"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
          <figcaption className="mt-2 text-xs text-slate-500">
            Comparison of inside container and outside ambient temperatures over the{' '}
            {selectedRange} window.
          </figcaption>
        </figure>
      </section>
    </div>
  );
}
