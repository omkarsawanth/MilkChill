import { useState } from 'react';
import {
  AlertTriangle,
  BrainCircuit,
  CheckCircle2,
  Database,
  Info,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Thermometer,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  DataSourceMode,
  IntelligenceFinding,
  IntelligenceSummary,
  SensorForecast,
} from '../types/telemetry';
import { formatFullTimestamp } from '../utils/formatters';

interface IntelligencePageProps {
  summary: IntelligenceSummary | null;
  loading: boolean;
  error: string | null;
  dataSource: DataSourceMode;
  onRefresh: () => void;
  onAcknowledgeFinding: (id: number) => void;
  onAcknowledgeAllFindings: () => void;
}

function ForecastChartCard({
  title,
  forecast,
  lineColor,
  bandColor,
}: {
  title: string;
  forecast: SensorForecast;
  lineColor: string;
  bandColor: string;
}) {
  const chartData = forecast.points.map((pt) => ({
    label: `+${pt.horizon_minutes}m`,
    predicted: pt.predicted_c,
    band: [pt.lower_c, pt.upper_c] as [number, number],
    lower: pt.lower_c,
    upper: pt.upper_c,
  }));

  return (
    <article className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-3">
        <div>
          <h3 className="text-sm font-bold text-navy-900">{title}</h3>
          <p className="text-xs text-slate-500">
            Horizon: {forecast.horizon_minutes} min · Source: HARDWARE (MySQL)
          </p>
        </div>

        {forecast.status === 'available' ? (
          <span className="rounded-md bg-sky-50 px-2.5 py-1 font-mono text-xs font-semibold text-sky-900 ring-1 ring-sky-200 tabular-nums">
            {forecast.slope_c_per_min !== null && forecast.slope_c_per_min !== undefined
              ? `${forecast.slope_c_per_min >= 0 ? '+' : ''}${forecast.slope_c_per_min.toFixed(3)} °C/min`
              : '—'}
          </span>
        ) : (
          <span className="rounded-md bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
            Insufficient Data
          </span>
        )}
      </div>

      {forecast.status === 'insufficient_data' ? (
        <div className="mt-4 flex h-56 flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 px-4 text-center">
          <p className="text-xs font-semibold text-slate-800">
            Forecast unavailable — insufficient continuous hardware telemetry
          </p>
          <p className="mt-1 max-w-sm text-xs text-slate-500">
            {forecast.reason ??
              'At least 24 continuous valid samples spanning 2 minutes are required.'}
          </p>
        </div>
      ) : (
        <figure className="mt-4">
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="label" tick={{ fill: '#64748b', fontSize: 11 }} />
                <YAxis unit="°C" width={46} tick={{ fill: '#64748b', fontSize: 11 }} domain={['auto', 'auto']} />
                <Tooltip
                  formatter={(value, name) => {
                    if (Array.isArray(value)) {
                      return [`${value[0]} – ${value[1]} °C`, '95% Interval'];
                    }
                    return [`${Number(value).toFixed(2)} °C`, name === 'predicted' ? 'Projected' : String(name)];
                  }}
                  contentStyle={{
                    backgroundColor: '#0b162c',
                    borderColor: '#1d335c',
                    borderRadius: '0.5rem',
                    color: '#f8fafc',
                    fontSize: '12px',
                  }}
                />
                {forecast.threshold_c !== null && forecast.threshold_c !== undefined && (
                  <ReferenceLine
                    y={forecast.threshold_c}
                    stroke="#ef4444"
                    strokeDasharray="4 4"
                    label={{
                      value: `Limit ${forecast.threshold_c}°C`,
                      position: 'insideTopRight',
                      fill: '#dc2626',
                      fontSize: 10,
                    }}
                  />
                )}
                <Area
                  type="monotone"
                  dataKey="band"
                  stroke="none"
                  fill={bandColor}
                  fillOpacity={0.22}
                  isAnimationActive={false}
                />
                <Line
                  type="monotone"
                  dataKey="predicted"
                  stroke={lineColor}
                  strokeWidth={2.5}
                  strokeDasharray="6 3"
                  dot={{ r: 3 }}
                  isAnimationActive={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          <figcaption className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <span>Max 95% PI half-width: ±{forecast.uncertainty_c?.toFixed(2) ?? '—'} °C</span>
            {forecast.threshold_crossing_minutes !== null &&
            forecast.threshold_crossing_minutes !== undefined ? (
              <span className="font-semibold text-amber-800">
                Predicted threshold crossing in ~{forecast.threshold_crossing_minutes.toFixed(1)} min
              </span>
            ) : (
              <span>No threshold crossing projected in 30m window</span>
            )}
          </figcaption>
        </figure>
      )}
    </article>
  );
}

function FindingRow({
  finding,
  onAcknowledge,
}: {
  finding: IntelligenceFinding;
  onAcknowledge: (id: number) => void;
}) {
  const Icon =
    finding.severity === 'critical'
      ? ShieldAlert
      : finding.severity === 'warning'
        ? AlertTriangle
        : Info;

  const categoryLabel =
    finding.category === 'predictive_warning'
      ? 'Predictive Warning'
      : finding.category === 'diagnostic'
        ? 'Sensor Diagnostic'
        : 'Thermal Anomaly';

  return (
    <li
      className={`flex flex-wrap items-start justify-between gap-4 px-5 py-4 ${
        finding.acknowledged ? 'bg-slate-50/70 opacity-75' : 'bg-white'
      }`}
    >
      <div className="flex items-start gap-3">
        <div
          className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
            finding.severity === 'critical'
              ? 'bg-rose-100 text-rose-700'
              : finding.severity === 'warning'
                ? 'bg-amber-100 text-amber-800'
                : 'bg-sky-100 text-sky-700'
          }`}
        >
          <Icon className="h-4 w-4" aria-hidden="true" />
        </div>
        <div className="max-w-3xl">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold text-slate-900">{finding.title}</span>
            <span className="rounded bg-navy-900 px-1.5 py-0.5 text-[10px] font-bold tracking-wider text-white">
              {categoryLabel}
            </span>
            <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-slate-700">
              {finding.sensor}
            </span>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">{finding.explanation}</p>
          <p className="mt-1.5 font-mono text-[11px] text-slate-500 tabular-nums">
            Detected: {formatFullTimestamp(finding.detected_at)} · Last seen:{' '}
            {formatFullTimestamp(finding.last_seen_at)} · Algo: {finding.algorithm_version}
          </p>
        </div>
      </div>

      {finding.acknowledged ? (
        <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">
          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
          Acknowledged
        </span>
      ) : (
        <button
          type="button"
          onClick={() => onAcknowledge(finding.id)}
          className="min-h-9 rounded-lg bg-navy-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-navy-800"
        >
          Acknowledge
        </button>
      )}
    </li>
  );
}

export function IntelligencePage({
  summary,
  loading,
  error,
  dataSource,
  onRefresh,
  onAcknowledgeFinding,
  onAcknowledgeAllFindings,
}: IntelligencePageProps) {
  const [findingTab, setFindingTab] = useState<'active' | 'historical'>('active');

  const findingsList =
    findingTab === 'active'
      ? summary?.active_findings ?? []
      : summary?.historical_findings ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 id="main-heading" tabIndex={-1} className="text-2xl font-bold tracking-tight text-navy-900">
              Predictive Monitoring &amp; Diagnostics
            </h1>
            {summary && (
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-bold uppercase tracking-wider ring-1 ${
                  summary.overall_status === 'normal'
                    ? 'bg-emerald-50 text-emerald-800 ring-emerald-200'
                    : summary.overall_status === 'attention'
                      ? 'bg-amber-50 text-amber-900 ring-amber-300'
                      : summary.overall_status === 'critical'
                        ? 'bg-rose-50 text-rose-800 ring-rose-300'
                        : 'bg-slate-100 text-slate-700 ring-slate-300'
                }`}
              >
                {summary.overall_status.replace('_', ' ')}
              </span>
            )}
          </div>
          <p className="mt-0.5 text-sm text-slate-600">
            Explainable anomaly detection, cooling recovery analysis, short-term forecasts,
            and sensor health strictly on validated MySQL <span className="font-semibold">HARDWARE</span> telemetry
          </p>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-navy-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-60"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          Re-run Analysis
        </button>
      </div>

      {/* Simulation vs Hardware separation banner */}
      {dataSource === 'SIMULATED' && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950">
          <Database className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
          <p>
            <strong>Data Integrity Isolation:</strong> Live dashboard cards are currently in{' '}
            <strong>SIMULATED</strong> mode, but Predictive Monitoring &amp; Diagnostics below
            analyzes <strong>only real HARDWARE records stored in MySQL</strong>. Simulated
            readings are never mixed into diagnostics or forecasts.
          </p>
        </div>
      )}

      {error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-900">
          Could not load hardware intelligence from backend: {error}
        </div>
      )}

      {summary && (
        <>
          {/* Data Assessment Strip */}
          <section
            aria-labelledby="assessment-heading"
            className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <BrainCircuit className="h-4 w-4 text-sky-600" aria-hidden="true" />
                <h2 id="assessment-heading" className="text-sm font-bold text-navy-900">
                  Hardware Telemetry Assessment
                </h2>
              </div>
              <span className="font-mono text-xs text-slate-500">
                Algo: {summary.algorithm_version} · Analyzed: {formatFullTimestamp(summary.analyzed_at)}
              </span>
            </div>

            <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Hardware Samples (24h)
                </p>
                <p className="mt-1 font-mono text-xl font-bold text-navy-900 tabular-nums">
                  {summary.assessment.total_hardware_samples}
                </p>
                <p className="text-xs text-slate-500">
                  {summary.assessment.excluded_invalid_samples} invalid/offline excluded
                </p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Observation Span
                </p>
                <p className="mt-1 font-mono text-xl font-bold text-navy-900 tabular-nums">
                  {summary.assessment.observation_span_minutes.toFixed(1)} min
                </p>
                <p className="text-xs text-slate-500">
                  Median cadence:{' '}
                  {summary.assessment.median_interval_seconds !== null
                    ? `${summary.assessment.median_interval_seconds}s`
                    : '—'}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Communication Gaps
                </p>
                <p className="mt-1 font-mono text-xl font-bold text-navy-900 tabular-nums">
                  {summary.assessment.gap_count}
                </p>
                <p className="text-xs text-slate-500">
                  Max gap: {summary.assessment.max_gap_seconds.toFixed(0)}s
                </p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Anomaly / Forecast Ready
                </p>
                <p className="mt-1 text-sm font-bold text-slate-900">
                  {summary.assessment.sufficient_for_anomalies ? 'Anomalies Ready' : 'Need ≥12 pts'} ·{' '}
                  {summary.assessment.sufficient_for_forecast ? 'Forecast Ready' : 'Need ≥24 pts'}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Drift Check Ready
                </p>
                <p className="mt-1 text-sm font-bold text-slate-900">
                  {summary.assessment.sufficient_for_drift ? 'Available (≥15 min)' : 'Insufficient Span'}
                </p>
              </div>
            </div>
          </section>

          {/* Sensor Diagnostics */}
          <section aria-labelledby="sensor-diag-heading" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="sensor-diag-heading" className="text-base font-bold text-navy-900">
                Sensor Health &amp; Diagnostics
              </h2>
              <span className="text-xs text-slate-500">{summary.calibration_disclaimer}</span>
            </div>

            <div className="grid gap-5 md:grid-cols-2">
              {summary.sensor_diagnostics.map((diag) => (
                <article
                  key={diag.sensor}
                  className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-navy-900 text-sky-300">
                        <Thermometer className="h-4 w-4" aria-hidden="true" />
                      </div>
                      <div>
                        <h3 className="text-sm font-bold text-navy-900 capitalize">
                          {diag.sensor} DS18B20 Sensor
                        </h3>
                        <p className="font-mono text-xs text-slate-500">
                          {diag.valid_samples} valid · {diag.missing_or_offline_count} missing
                        </p>
                      </div>
                    </div>

                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-bold uppercase ring-1 ${
                        diag.health === 'healthy'
                          ? 'bg-emerald-50 text-emerald-800 ring-emerald-200'
                          : diag.health === 'degraded'
                            ? 'bg-amber-50 text-amber-900 ring-amber-300'
                            : diag.health === 'fault'
                              ? 'bg-rose-50 text-rose-800 ring-rose-300'
                              : 'bg-slate-100 text-slate-700 ring-slate-300'
                      }`}
                    >
                      {diag.health.replace('_', ' ')}
                    </span>
                  </div>

                  <p className="mt-3 text-xs font-medium text-slate-700">{diag.summary}</p>
                  <ul className="mt-3 space-y-1.5 border-t border-slate-100 pt-3">
                    {diag.checks.map((chk) => (
                      <li key={chk} className="text-xs text-slate-600">
                        • {chk}
                      </li>
                    ))}
                  </ul>
                </article>
              ))}
            </div>
          </section>

          {/* Short-Term Forecasting */}
          <section aria-labelledby="forecast-heading" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-sky-600" aria-hidden="true" />
                <h2 id="forecast-heading" className="text-base font-bold text-navy-900">
                  Short-Term Temperature Forecasts (30-Minute Horizon)
                </h2>
              </div>
              <span className="text-xs text-slate-500">{summary.forecast_disclaimer}</span>
            </div>

            <div className="grid gap-5 lg:grid-cols-2">
              <ForecastChartCard
                title="Inside Container Forecast"
                forecast={summary.inside_forecast}
                lineColor="#0284c7"
                bandColor="#38bdf8"
              />
              <ForecastChartCard
                title="Outside Ambient Forecast"
                forecast={summary.outside_forecast}
                lineColor="#d97706"
                bandColor="#fbbf24"
              />
            </div>
          </section>

          {/* Cooling Performance & Recovery Trends */}
          <section
            aria-labelledby="cooling-heading"
            className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
          >
            <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h2 id="cooling-heading" className="text-base font-bold text-navy-900">
                  Cooling Performance &amp; Temperature Recovery Analysis
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  {summary.cooling_performance.methodology_note}
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-navy-900 capitalize">
                {summary.cooling_performance.cooling_trend === 'cooling' ? (
                  <TrendingDown className="h-3.5 w-3.5 text-sky-600" aria-hidden="true" />
                ) : summary.cooling_performance.cooling_trend === 'warming' ? (
                  <TrendingUp className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
                ) : null}
                Trend: {summary.cooling_performance.cooling_trend.replace('_', ' ')}
              </span>
            </div>

            <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-lg bg-slate-50 p-3.5">
                <p className="text-xs font-semibold text-slate-500">Current ΔT (Out − In)</p>
                <p className="mt-1 font-mono text-xl font-bold text-navy-900 tabular-nums">
                  {summary.cooling_performance.inside_outside_delta_c !== null
                    ? `${summary.cooling_performance.inside_outside_delta_c.toFixed(2)} °C`
                    : '—'}
                </p>
                <p className="text-[11px] text-slate-500">
                  Mean ΔT:{' '}
                  {summary.cooling_performance.mean_delta_c !== null
                    ? `${summary.cooling_performance.mean_delta_c.toFixed(2)} °C`
                    : '—'}
                </p>
              </div>

              <div className="rounded-lg bg-slate-50 p-3.5">
                <p className="text-xs font-semibold text-slate-500">Inside Rate (5m OLS)</p>
                <p className="mt-1 font-mono text-xl font-bold text-sky-700 tabular-nums">
                  {summary.cooling_performance.inside_rate_c_per_min !== null
                    ? `${summary.cooling_performance.inside_rate_c_per_min >= 0 ? '+' : ''}${summary.cooling_performance.inside_rate_c_per_min.toFixed(3)} °C/m`
                    : '—'}
                </p>
              </div>

              <div className="rounded-lg bg-slate-50 p-3.5">
                <p className="text-xs font-semibold text-slate-500">Outside Rate (5m OLS)</p>
                <p className="mt-1 font-mono text-xl font-bold text-amber-700 tabular-nums">
                  {summary.cooling_performance.outside_rate_c_per_min !== null
                    ? `${summary.cooling_performance.outside_rate_c_per_min >= 0 ? '+' : ''}${summary.cooling_performance.outside_rate_c_per_min.toFixed(3)} °C/m`
                    : '—'}
                </p>
              </div>

              <div className="rounded-lg bg-slate-50 p-3.5">
                <p className="text-xs font-semibold text-slate-500">Avg Recovery Time</p>
                <p className="mt-1 font-mono text-xl font-bold text-navy-900 tabular-nums">
                  {summary.cooling_performance.avg_recovery_minutes !== null
                    ? `${summary.cooling_performance.avg_recovery_minutes.toFixed(1)} min`
                    : 'No cycles yet'}
                </p>
                <p className="text-[11px] text-slate-500">
                  {summary.cooling_performance.recovery_events.length} historical cycle(s)
                </p>
              </div>
            </div>

            {summary.cooling_performance.recovery_events.length > 0 && (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500 uppercase">
                      <th scope="col" className="py-2 pr-4">Started</th>
                      <th scope="col" className="py-2 pr-4">Peak</th>
                      <th scope="col" className="py-2 pr-4">Baseline</th>
                      <th scope="col" className="py-2 pr-4">Recovery Time</th>
                      <th scope="col" className="py-2 pr-4">Cooling Rate</th>
                      <th scope="col" className="py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono">
                    {summary.cooling_performance.recovery_events.map((ev, idx) => (
                      <tr key={`${ev.started_at}-${idx}`}>
                        <td className="py-2 pr-4">{formatFullTimestamp(ev.started_at)}</td>
                        <td className="py-2 pr-4">{ev.peak_temperature_c.toFixed(2)} °C</td>
                        <td className="py-2 pr-4">{ev.baseline_temperature_c.toFixed(2)} °C</td>
                        <td className="py-2 pr-4">
                          {ev.recovery_minutes !== null ? `${ev.recovery_minutes.toFixed(1)} min` : 'In progress'}
                        </td>
                        <td className="py-2 pr-4">
                          {ev.cooling_rate_c_per_min !== null
                            ? `${ev.cooling_rate_c_per_min.toFixed(3)} °C/min`
                            : '—'}
                        </td>
                        <td className="py-2 uppercase">{ev.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Detected Anomalies & Historical Intelligence Records */}
          <section
            aria-labelledby="findings-heading"
            className="rounded-xl border border-slate-200 bg-white shadow-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
              <div>
                <h2 id="findings-heading" className="text-base font-bold text-navy-900">
                  Detected Anomalies, Predictive Warnings &amp; Diagnostics
                </h2>
                <p className="text-xs text-slate-500">
                  Persisted in MySQL (`intelligence_findings`) separately from confirmed threshold alerts
                </p>
              </div>

              <div className="flex items-center gap-2.5">
                <div
                  role="group"
                  aria-label="Intelligence findings view"
                  className="inline-flex rounded-lg bg-slate-100 p-1"
                >
                  <button
                    type="button"
                    aria-pressed={findingTab === 'active'}
                    onClick={() => setFindingTab('active')}
                    className={`min-h-9 rounded-md px-3 py-1 text-xs font-semibold ${
                      findingTab === 'active' ? 'bg-navy-900 text-white' : 'text-slate-600'
                    }`}
                  >
                    Active ({summary.active_findings.length})
                  </button>
                  <button
                    type="button"
                    aria-pressed={findingTab === 'historical'}
                    onClick={() => setFindingTab('historical')}
                    className={`min-h-9 rounded-md px-3 py-1 text-xs font-semibold ${
                      findingTab === 'historical' ? 'bg-navy-900 text-white' : 'text-slate-600'
                    }`}
                  >
                    Historical ({summary.historical_findings.length})
                  </button>
                </div>

                <button
                  type="button"
                  onClick={onAcknowledgeAllFindings}
                  disabled={summary.active_findings.length === 0}
                  className="min-h-9 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
                >
                  Acknowledge All
                </button>
              </div>
            </div>

            {findingsList.length === 0 ? (
              <div className="flex flex-col items-center justify-center px-6 py-10 text-center">
                <CheckCircle2 className="h-9 w-9 text-emerald-500" aria-hidden="true" />
                <p className="mt-2.5 text-sm font-semibold text-slate-800">
                  {findingTab === 'active'
                    ? 'No active anomalies or diagnostic warnings'
                    : 'No historical intelligence findings recorded'}
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {findingsList.map((f) => (
                  <FindingRow key={f.id} finding={f} onAcknowledge={onAcknowledgeFinding} />
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
