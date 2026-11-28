import { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import type { DataSourceMode, TelemetryReading, TimeRangeKey } from '../types/telemetry';
import { exportReadingsToCsv, formatFullTimestamp, formatTemp } from '../utils/formatters';

interface HistoryPageProps {
  readings: TelemetryReading[];
  selectedRange: TimeRangeKey;
  onSelectRange: (range: TimeRangeKey) => void;
  dataSource: DataSourceMode;
}

const RANGES: { key: TimeRangeKey; label: string }[] = [
  { key: '1h', label: '1H' },
  { key: '6h', label: '6H' },
  { key: '12h', label: '12H' },
  { key: '24h', label: '24H' },
];

export function HistoryPage({
  readings,
  selectedRange,
  onSelectRange,
  dataSource,
}: HistoryPageProps) {
  const [limit, setLimit] = useState<number>(50);

  const displayed = useMemo(
    () => [...readings].reverse().slice(0, limit),
    [readings, limit],
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 id="main-heading" tabIndex={-1} className="text-2xl font-bold tracking-tight text-navy-900">
            Temperature History
          </h1>
          <p className="mt-0.5 text-sm text-slate-600">
            Chronological log of dual DS18B20 readings ({readings.length} total in{' '}
            {selectedRange} window)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div
            role="group"
            aria-label="History time window"
            className="inline-flex rounded-lg bg-white p-1 ring-1 ring-slate-200"
          >
            {RANGES.map((r) => (
              <button
                key={r.key}
                type="button"
                aria-pressed={selectedRange === r.key}
                onClick={() => onSelectRange(r.key)}
                className={`min-h-9 rounded-md px-3 py-1 text-xs font-semibold ${
                  selectedRange === r.key
                    ? 'bg-navy-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>

          <label className="inline-flex items-center gap-2 rounded-lg bg-white px-3 py-1.5 text-xs font-medium text-slate-700 ring-1 ring-slate-200">
            <span>Rows:</span>
            <select
              value={limit}
              onChange={(e) => setLimit(Number(e.target.value))}
              className="bg-transparent font-semibold text-navy-900 focus:outline-none"
            >
              <option value={25}>25</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
              <option value={250}>250</option>
            </select>
          </label>

          <button
            type="button"
            disabled={readings.length === 0}
            onClick={() => exportReadingsToCsv(readings)}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-navy-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-navy-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Export CSV
          </button>
        </div>
      </div>

      <div
        tabIndex={0}
        role="region"
        aria-labelledby="history-table-caption"
        className="table-wrapper shadow-xs"
      >
        <table className="telemetry-table">
          <caption id="history-table-caption">
            MilkChill Monitor telemetry log — active source: {dataSource}. Scroll or tab
            through rows; stacks into cards automatically on narrow viewports.
          </caption>
          <thead>
            <tr>
              <th scope="col">Timestamp</th>
              <th scope="col">Inside (°C)</th>
              <th scope="col">Outside (°C)</th>
              <th scope="col">Inside Sensor</th>
              <th scope="col">Outside Sensor</th>
              <th scope="col">Source</th>
            </tr>
          </thead>
          <tbody>
            {displayed.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-10 text-center text-slate-500">
                  No historical telemetry records for the current source mode.
                </td>
              </tr>
            ) : (
              displayed.map((row) => (
                <tr key={row.id}>
                  <th scope="row" className="font-mono text-xs tabular-nums">
                    {formatFullTimestamp(row.timestamp)}
                  </th>
                  <td className="font-mono font-semibold text-sky-700 tabular-nums">
                    {formatTemp(row.inside_temperature)} °C
                  </td>
                  <td className="font-mono font-semibold text-amber-700 tabular-nums">
                    {formatTemp(row.outside_temperature)} °C
                  </td>
                  <td>
                    <span
                      className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${
                        row.inside_sensor_status === 'online'
                          ? 'bg-emerald-50 text-emerald-800'
                          : 'bg-rose-50 text-rose-800'
                      }`}
                    >
                      {row.inside_sensor_status}
                    </span>
                  </td>
                  <td>
                    <span
                      className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${
                        row.outside_sensor_status === 'online'
                          ? 'bg-emerald-50 text-emerald-800'
                          : 'bg-rose-50 text-rose-800'
                      }`}
                    >
                      {row.outside_sensor_status}
                    </span>
                  </td>
                  <td>
                    <span
                      className={`inline-flex rounded px-2 py-0.5 text-[11px] font-bold tracking-wider ${
                        row.source === 'SIMULATED'
                          ? 'bg-amber-100 text-amber-900'
                          : 'bg-emerald-100 text-emerald-900'
                      }`}
                    >
                      {row.source}
                    </span>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
