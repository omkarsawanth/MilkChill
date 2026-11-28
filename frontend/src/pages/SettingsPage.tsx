import { useId } from 'react';
import { Radio, Sliders } from 'lucide-react';
import type { AppSettings, DataSourceMode } from '../types/telemetry';

interface SettingsPageProps {
  settings: AppSettings;
  dataSource: DataSourceMode;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
}

export function SettingsPage({
  settings,
  dataSource,
  onUpdateSettings,
}: SettingsPageProps) {
  const simSwitchId = useId();
  const minThresholdId = useId();
  const maxThresholdId = useId();
  const outsideMaxId = useId();
  const apiUrlId = useId();
  const wsUrlId = useId();

  return (
    <div className="space-y-6">
      <div>
        <h1 id="main-heading" tabIndex={-1} className="text-2xl font-bold tracking-tight text-navy-900">
          Settings
        </h1>
        <p className="mt-0.5 text-sm text-slate-600">
          Configure simulation mode, illustrative alert thresholds, and Stage 2 backend
          endpoints
        </p>
      </div>

      {/* Simulation Control */}
      <section
        aria-labelledby="sim-control-heading"
        className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs"
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-xl">
            <div className="flex items-center gap-2.5">
              <Radio className="h-5 w-5 text-sky-600" aria-hidden="true" />
              <h2 id="sim-control-heading" className="text-base font-bold text-navy-900">
                Telemetry Simulation Mode
              </h2>
              <span
                className={`rounded px-2 py-0.5 text-[11px] font-bold tracking-wider ${
                  dataSource === 'SIMULATED'
                    ? 'bg-amber-100 text-amber-900'
                    : dataSource === 'HARDWARE'
                      ? 'bg-emerald-100 text-emerald-900'
                      : 'bg-slate-200 text-slate-800'
                }`}
              >
                {dataSource}
              </span>
            </div>
            <p className="mt-2 text-sm text-slate-600">
              When enabled, MilkChill Monitor generates realistic inside (2–8 °C) and
              outside (24–35 °C) test readings every 2 seconds without physical hardware.
              Disabling simulation switches the dashboard to wait strictly for verified
              ESP32 hardware readings (never mixing simulated and real data).
            </p>
          </div>

          <div className="flex items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
            <label
              htmlFor={simSwitchId}
              className="cursor-pointer text-sm font-semibold text-navy-900"
            >
              Enable Simulation Mode
            </label>
            <input
              id={simSwitchId}
              type="checkbox"
              {...({ switch: '' } as Record<string, string>)}
              checked={settings.simulationEnabled}
              onChange={(e) =>
                onUpdateSettings({ simulationEnabled: e.target.checked })
              }
            />
          </div>
        </div>
      </section>

      {/* Illustrative Alert Thresholds */}
      <section
        aria-labelledby="thresholds-heading"
        className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs"
      >
        <div className="flex items-center gap-2.5">
          <Sliders className="h-5 w-5 text-sky-600" aria-hidden="true" />
          <h2 id="thresholds-heading" className="text-base font-bold text-navy-900">
            Illustrative Alert Thresholds
          </h2>
        </div>
        <p className="mt-1 text-xs text-slate-500">
          These values are illustrative test bounds for dashboard alerting, not validated
          food-safety limits.
        </p>

        <div className="mt-5 grid gap-5 sm:grid-cols-3">
          <div>
            <label
              htmlFor={minThresholdId}
              className="block text-xs font-semibold text-slate-700"
            >
              Inside Minimum (°C)
            </label>
            <input
              id={minThresholdId}
              type="number"
              step="0.5"
              value={settings.insideMinThresholdC}
              onChange={(e) =>
                onUpdateSettings({
                  insideMinThresholdC: Number(e.target.value) || 0,
                })
              }
              className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900"
            />
          </div>

          <div>
            <label
              htmlFor={maxThresholdId}
              className="block text-xs font-semibold text-slate-700"
            >
              Inside Maximum (°C)
            </label>
            <input
              id={maxThresholdId}
              type="number"
              step="0.5"
              value={settings.insideMaxThresholdC}
              onChange={(e) =>
                onUpdateSettings({
                  insideMaxThresholdC: Number(e.target.value) || 0,
                })
              }
              className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900"
            />
          </div>

          <div>
            <label
              htmlFor={outsideMaxId}
              className="block text-xs font-semibold text-slate-700"
            >
              Outside Ambient Maximum (°C)
            </label>
            <input
              id={outsideMaxId}
              type="number"
              step="0.5"
              value={settings.outsideMaxThresholdC}
              onChange={(e) =>
                onUpdateSettings({
                  outsideMaxThresholdC: Number(e.target.value) || 0,
                })
              }
              className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900"
            />
          </div>
        </div>
      </section>

      {/* Stage 2 Backend Connection Settings */}
      <section
        aria-labelledby="backend-config-heading"
        className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs"
      >
        <h2 id="backend-config-heading" className="text-base font-bold text-navy-900">
          Backend Connection (Stage 2 Ready)
        </h2>
        <p className="mt-1 text-xs text-slate-500">
          Target FastAPI REST and WebSocket URLs used when hardware integration is
          connected in Stage 2.
        </p>

        <div className="mt-5 grid gap-5 sm:grid-cols-2">
          <div>
            <label
              htmlFor={apiUrlId}
              className="block text-xs font-semibold text-slate-700"
            >
              Backend REST Base URL
            </label>
            <input
              id={apiUrlId}
              type="url"
              value={settings.backendApiUrl}
              onChange={(e) =>
                onUpdateSettings({ backendApiUrl: e.target.value })
              }
              className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900"
            />
          </div>

          <div>
            <label
              htmlFor={wsUrlId}
              className="block text-xs font-semibold text-slate-700"
            >
              WebSocket Telemetry URL
            </label>
            <input
              id={wsUrlId}
              type="url"
              value={settings.wsUrl}
              onChange={(e) => onUpdateSettings({ wsUrl: e.target.value })}
              className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900"
            />
          </div>
        </div>
      </section>
    </div>
  );
}
