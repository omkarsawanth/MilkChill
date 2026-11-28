import { AlertTriangle, ArrowRightLeft, Layers } from 'lucide-react';
import { DeviceStatusPanel } from '../components/DeviceStatusPanel';
import { TemperatureCard } from '../components/TemperatureCard';
import { TemperatureChart } from '../components/TemperatureChart';
import type {
  DataSourceMode,
  DeviceHealth,
  TelemetryReading,
  TimeRangeKey,
} from '../types/telemetry';
import { formatTemp, formatTimeShort } from '../utils/formatters';

interface DashboardPageProps {
  latestReading: TelemetryReading | null;
  previousReading: TelemetryReading | null;
  chartReadings: TelemetryReading[];
  selectedRange: TimeRangeKey;
  onSelectRange: (range: TimeRangeKey) => void;
  deviceHealth: DeviceHealth;
  dataSource: DataSourceMode;
  nowMs: number;
}

export function DashboardPage({
  latestReading,
  previousReading,
  chartReadings,
  selectedRange,
  onSelectRange,
  deviceHealth,
  dataSource,
  nowMs,
}: DashboardPageProps) {
  const insideTemp = latestReading?.inside_temperature ?? null;
  const outsideTemp = latestReading?.outside_temperature ?? null;
  const thermalDelta =
    insideTemp !== null && outsideTemp !== null
      ? (outsideTemp - insideTemp).toFixed(1)
      : null;

  const recentFive = chartReadings.slice(-5).reverse();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 id="main-heading" tabIndex={-1} className="text-2xl font-bold tracking-tight text-navy-900">
            Live Monitoring Dashboard
          </h1>
          <p className="mt-0.5 text-sm text-slate-600">
            Real-time thermal telemetry for milk chilling container{' '}
            <span className="font-mono font-medium text-slate-800">
              {deviceHealth.deviceId}
            </span>
          </p>
        </div>

        {dataSource === 'SIMULATED' && (
          <div className="inline-flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-medium text-amber-950">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
            <span>
              <strong>SIMULATED MODE ACTIVE</strong> — Generating readings every 2s
              (illustrative test ranges only)
            </span>
          </div>
        )}
      </div>

      {/* Temperature Cards */}
      <section aria-label="Live sensor readings" className="grid gap-5 md:grid-cols-2">
        <TemperatureCard
          title="Inside Container Temperature"
          subtitle="DS18B20 Sensor 1 · GPIO 4"
          temperatureC={latestReading?.inside_temperature ?? null}
          previousTemperatureC={previousReading?.inside_temperature ?? null}
          sensorStatus={deviceHealth.insideSensorStatus}
          lastUpdated={latestReading?.timestamp ?? null}
          dataSource={dataSource}
          variant="inside"
          illustrativeRangeLabel="Illustrative test range: 2–8 °C"
        />

        <TemperatureCard
          title="Outside Ambient Temperature"
          subtitle="DS18B20 Sensor 2 · GPIO 4"
          temperatureC={latestReading?.outside_temperature ?? null}
          previousTemperatureC={previousReading?.outside_temperature ?? null}
          sensorStatus={deviceHealth.outsideSensorStatus}
          lastUpdated={latestReading?.timestamp ?? null}
          dataSource={dataSource}
          variant="outside"
          illustrativeRangeLabel="Illustrative test range: 24–35 °C"
        />
      </section>

      {/* Main Chart + Device Status Grid */}
      <div className="grid gap-6 xl:grid-cols-12">
        <div className="xl:col-span-8">
          <TemperatureChart
            readings={chartReadings}
            selectedRange={selectedRange}
            onSelectRange={onSelectRange}
            dataSource={dataSource}
          />
        </div>

        <div className="xl:col-span-4">
          <DeviceStatusPanel
            deviceHealth={deviceHealth}
            dataSource={dataSource}
            nowMs={nowMs}
          />
        </div>
      </div>

      {/* Bottom Operational Strip: Thermal Differential + Latest Samples */}
      <div className="grid gap-6 lg:grid-cols-3">
        <section
          aria-labelledby="differential-heading"
          className="rounded-xl border border-slate-200 bg-navy-900 p-5 text-white shadow-xs"
        >
          <div className="flex items-center justify-between">
            <h2 id="differential-heading" className="text-sm font-semibold text-slate-200">
              Thermal Differential (ΔT)
            </h2>
            <ArrowRightLeft className="h-4 w-4 text-sky-400" aria-hidden="true" />
          </div>
          <p className="mt-4 font-mono text-4xl font-bold tabular-nums text-white">
            {dataSource === 'OFFLINE' || thermalDelta === null ? '—' : `${thermalDelta} °C`}
          </p>
          <p className="mt-2 text-xs text-slate-300">
            Temperature gradient between outside ambient and inside milk container
          </p>
          <div className="mt-4 flex items-center gap-2 border-t border-white/10 pt-3 text-xs text-slate-400">
            <Layers className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
            <span>OLED 128×64 I2C (0x3C) mirrors live ΔT locally</span>
          </div>
        </section>

        <section
          aria-labelledby="recent-samples-heading"
          className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-2"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 id="recent-samples-heading" className="text-sm font-bold text-navy-900">
              Latest Telemetry Stream
            </h2>
            <span className="font-mono text-xs text-slate-500">
              {dataSource === 'SIMULATED' ? '2s cadence (SIMULATED)' : dataSource}
            </span>
          </div>

          {recentFive.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">
              No telemetry samples in the active stream.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100">
              {recentFive.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs"
                >
                  <span className="font-mono font-medium text-slate-600 tabular-nums">
                    {formatTimeShort(item.timestamp)}
                  </span>
                  <div className="flex items-center gap-4 font-mono tabular-nums">
                    <span className="font-semibold text-sky-700">
                      Inside: {formatTemp(item.inside_temperature)} °C
                    </span>
                    <span className="font-semibold text-amber-700">
                      Outside: {formatTemp(item.outside_temperature)} °C
                    </span>
                  </div>
                  <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-bold tracking-wider text-slate-700">
                    {item.source}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
