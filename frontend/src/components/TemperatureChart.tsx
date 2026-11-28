import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { DataSourceMode, TelemetryReading, TimeRangeKey } from '../types/telemetry';
import { formatAxisTime, formatFullTimestamp } from '../utils/formatters';

interface TemperatureChartProps {
  readings: TelemetryReading[];
  selectedRange: TimeRangeKey;
  onSelectRange: (range: TimeRangeKey) => void;
  dataSource: DataSourceMode;
}

const RANGES: { key: TimeRangeKey; label: string }[] = [
  { key: '1h', label: '1 Hour' },
  { key: '6h', label: '6 Hours' },
  { key: '12h', label: '12 Hours' },
  { key: '24h', label: '24 Hours' },
];

export function TemperatureChart({
  readings,
  selectedRange,
  onSelectRange,
  dataSource,
}: TemperatureChartProps) {
  // Downsample gently for 12h/24h rendering smoothness while always preserving newest live points
  const chartData =
    readings.length > 260
      ? readings.filter((_, idx) => idx % 2 === 0 || idx >= readings.length - 30)
      : readings;

  return (
    <section
      aria-labelledby="chart-heading"
      className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="chart-heading" className="text-base font-bold text-navy-900">
              Live Temperature Trend
            </h2>
            {dataSource === 'SIMULATED' && (
              <span className="rounded bg-amber-100 px-2 py-0.5 text-[11px] font-bold tracking-wider text-amber-900">
                SIMULATED DATA
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            Inside container vs. outside ambient temperature (°C) over time
          </p>
        </div>

        <div
          role="group"
          aria-label="Chart time range"
          className="inline-flex rounded-lg bg-slate-100 p-1 ring-1 ring-slate-200"
        >
          {RANGES.map((range) => {
            const active = selectedRange === range.key;
            return (
              <button
                key={range.key}
                type="button"
                aria-pressed={active}
                onClick={() => onSelectRange(range.key)}
                className={`min-h-9 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-navy-900 text-white shadow-xs'
                    : 'text-slate-600 hover:bg-white hover:text-slate-900'
                }`}
              >
                {range.label}
              </button>
            );
          })}
        </div>
      </div>

      <figure className="mt-4">
        {dataSource === 'OFFLINE' || chartData.length === 0 ? (
          <div className="flex h-72 flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 px-4 text-center">
            <p className="text-sm font-semibold text-slate-800">
              No active telemetry stream
            </p>
            <p className="mt-1 max-w-md text-xs text-slate-500">
              Simulation mode is disabled and no hardware ESP32 readings have been
              received yet. Enable simulation in Settings or connect the ESP32 backend
              in Stage 2.
            </p>
          </div>
        ) : (
          <div className="h-72 w-full sm:h-80">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={chartData}
                margin={{ top: 10, right: 16, left: 0, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis
                  dataKey="epochMs"
                  type="number"
                  domain={['dataMin', 'dataMax']}
                  tickFormatter={formatAxisTime}
                  tick={{ fill: '#64748b', fontSize: 11 }}
                  stroke="#cbd5e1"
                  minTickGap={36}
                />
                <YAxis
                  unit="°C"
                  domain={[0, 40]}
                  tick={{ fill: '#64748b', fontSize: 11 }}
                  stroke="#cbd5e1"
                  width={48}
                />
                <Tooltip
                  labelFormatter={(label) => formatFullTimestamp(Number(label))}
                  formatter={(value, name) => [
                    `${Number(value).toFixed(1)} °C`,
                    name === 'inside_temperature'
                      ? 'Inside Container'
                      : 'Outside Ambient',
                  ]}
                  contentStyle={{
                    backgroundColor: '#0b162c',
                    borderColor: '#1d335c',
                    borderRadius: '0.5rem',
                    color: '#f8fafc',
                    fontSize: '12px',
                  }}
                  itemStyle={{ color: '#f8fafc' }}
                  labelStyle={{ color: '#94a3b8', marginBottom: '4px' }}
                />
                <Legend
                  verticalAlign="top"
                  height={32}
                  formatter={(value) =>
                    value === 'inside_temperature'
                      ? 'Inside Container (°C)'
                      : 'Outside Ambient (°C)'
                  }
                />
                <Line
                  type="monotone"
                  dataKey="inside_temperature"
                  stroke="#0284c7"
                  strokeWidth={2.5}
                  dot={false}
                  activeDot={{ r: 5 }}
                  isAnimationActive={false}
                />
                <Line
                  type="monotone"
                  dataKey="outside_temperature"
                  stroke="#d97706"
                  strokeWidth={2.25}
                  dot={false}
                  activeDot={{ r: 5 }}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
        <figcaption className="mt-2 text-xs text-slate-500">
          Showing {chartData.length} data points over the last {selectedRange}. Illustrative
          simulation curves are displayed only when simulation mode is enabled.
        </figcaption>
      </figure>
    </section>
  );
}
