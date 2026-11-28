import { useState } from 'react';
import { AlertCircle, BrainCircuit, CheckCircle2, Info, ShieldAlert } from 'lucide-react';
import type {
  AlertEvent,
  AppSettings,
  DataSourceMode,
  IntelligenceFinding,
} from '../types/telemetry';
import { formatFullTimestamp } from '../utils/formatters';

interface AlertsPageProps {
  alerts: AlertEvent[];
  intelligenceFindings: IntelligenceFinding[];
  settings: AppSettings;
  dataSource: DataSourceMode;
  onAcknowledge: (id: string) => void;
  onAcknowledgeAll: () => void;
  onAcknowledgeFinding: (id: number) => void;
  onNavigateIntelligence: () => void;
}

export function AlertsPage({
  alerts,
  intelligenceFindings,
  settings,
  dataSource,
  onAcknowledge,
  onAcknowledgeAll,
  onAcknowledgeFinding,
  onNavigateIntelligence,
}: AlertsPageProps) {
  const [filter, setFilter] = useState<'all' | 'active'>('all');

  const visibleAlerts =
    filter === 'active' ? alerts.filter((a) => !a.acknowledged) : alerts;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 id="main-heading" tabIndex={-1} className="text-2xl font-bold tracking-tight text-navy-900">
            Alerts &amp; Thresholds
          </h1>
          <p className="mt-0.5 text-sm text-slate-600">
            Illustrative threshold events for {dataSource} monitoring (not validated
            food-safety limits)
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <div
            role="group"
            aria-label="Alert filter"
            className="inline-flex rounded-lg bg-white p-1 ring-1 ring-slate-200"
          >
            <button
              type="button"
              aria-pressed={filter === 'all'}
              onClick={() => setFilter('all')}
              className={`min-h-9 rounded-md px-3 py-1 text-xs font-semibold ${
                filter === 'all' ? 'bg-navy-900 text-white' : 'text-slate-600'
              }`}
            >
              All ({alerts.length})
            </button>
            <button
              type="button"
              aria-pressed={filter === 'active'}
              onClick={() => setFilter('active')}
              className={`min-h-9 rounded-md px-3 py-1 text-xs font-semibold ${
                filter === 'active' ? 'bg-navy-900 text-white' : 'text-slate-600'
              }`}
            >
              Unacknowledged ({alerts.filter((a) => !a.acknowledged).length})
            </button>
          </div>

          <button
            type="button"
            onClick={onAcknowledgeAll}
            disabled={alerts.every((a) => a.acknowledged)}
            className="min-h-10 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Acknowledge All
          </button>
        </div>
      </div>

      {/* Configured illustrative test rules */}
      <section
        aria-labelledby="rules-heading"
        className="grid gap-4 sm:grid-cols-3"
      >
        <h2 id="rules-heading" className="visually-hidden">
          Configured illustrative threshold rules
        </h2>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Inside Low Bound (Test)
          </p>
          <p className="mt-1 font-mono text-xl font-bold text-navy-900 tabular-nums">
            {settings.insideMinThresholdC.toFixed(1)} °C
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Inside High Bound (Test)
          </p>
          <p className="mt-1 font-mono text-xl font-bold text-navy-900 tabular-nums">
            {settings.insideMaxThresholdC.toFixed(1)} °C
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Outside Ambient High (Test)
          </p>
          <p className="mt-1 font-mono text-xl font-bold text-navy-900 tabular-nums">
            {settings.outsideMaxThresholdC.toFixed(1)} °C
          </p>
        </div>
      </section>

      <section
        aria-labelledby="events-heading"
        className="rounded-xl border border-slate-200 bg-white shadow-xs"
      >
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 id="events-heading" className="text-base font-bold text-navy-900">
            Alert Event Log
          </h2>
        </div>

        {visibleAlerts.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
            <CheckCircle2 className="h-10 w-10 text-emerald-500" aria-hidden="true" />
            <p className="mt-3 text-sm font-semibold text-slate-800">
              No matching alerts
            </p>
            <p className="mt-1 text-xs text-slate-500">
              All monitored readings are currently within the configured illustrative
              thresholds.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {visibleAlerts.map((alert) => {
              const Icon =
                alert.severity === 'critical'
                  ? ShieldAlert
                  : alert.severity === 'warning'
                    ? AlertCircle
                    : Info;

              return (
                <li
                  key={alert.id}
                  className={`flex flex-wrap items-center justify-between gap-4 px-5 py-4 ${
                    alert.acknowledged ? 'bg-slate-50/60 opacity-75' : 'bg-white'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <div
                      className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                        alert.severity === 'critical'
                          ? 'bg-rose-100 text-rose-700'
                          : alert.severity === 'warning'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-sky-100 text-sky-700'
                      }`}
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-semibold text-slate-900">
                          {alert.title}
                        </p>
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold tracking-wider text-slate-700">
                          {alert.source}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-600">{alert.message}</p>
                      <p className="mt-1 font-mono text-[11px] text-slate-500 tabular-nums">
                        {formatFullTimestamp(alert.timestamp)}
                      </p>
                    </div>
                  </div>

                  {alert.acknowledged ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                      Acknowledged
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onAcknowledge(alert.id)}
                      className="min-h-9 rounded-lg bg-navy-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-navy-800"
                    >
                      Acknowledge
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Predictive & Diagnostic Intelligence Warnings (strictly separated from threshold violations) */}
      <section
        aria-labelledby="predictive-warnings-heading"
        className="rounded-xl border border-slate-200 bg-white shadow-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div className="flex items-center gap-2">
            <BrainCircuit className="h-4 w-4 text-sky-600" aria-hidden="true" />
            <div>
              <h2 id="predictive-warnings-heading" className="text-base font-bold text-navy-900">
                Predictive &amp; Diagnostic Intelligence Warnings (HARDWARE)
              </h2>
              <p className="text-xs text-slate-500">
                Kept separate from confirmed threshold violations; generated from MySQL hardware telemetry
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onNavigateIntelligence}
            className="min-h-9 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-navy-900 hover:bg-slate-50"
          >
            Open Intelligence Page
          </button>
        </div>

        {intelligenceFindings.length === 0 ? (
          <p className="px-5 py-6 text-center text-xs text-slate-500">
            No unacknowledged predictive or diagnostic intelligence warnings.
          </p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {intelligenceFindings.map((finding) => (
              <li
                key={finding.id}
                className="flex flex-wrap items-center justify-between gap-4 px-5 py-4"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-slate-900">
                      {finding.title}
                    </span>
                    <span className="rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-sky-900">
                      {finding.category.replace('_', ' ')}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-600">{finding.explanation}</p>
                  <p className="mt-1 font-mono text-[11px] text-slate-500 tabular-nums">
                    {formatFullTimestamp(finding.last_seen_at)} · {finding.algorithm_version}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => onAcknowledgeFinding(finding.id)}
                  className="min-h-9 rounded-lg bg-navy-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-navy-800"
                >
                  Acknowledge
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
