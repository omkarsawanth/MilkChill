import { Cpu, HeartPulse, Monitor, Thermometer, Wifi } from 'lucide-react';
import type { DataSourceMode, DeviceHealth } from '../types/telemetry';
import { formatFullTimestamp, formatRelativeSeconds } from '../utils/formatters';

interface DeviceStatusPanelProps {
  deviceHealth: DeviceHealth;
  dataSource: DataSourceMode;
  nowMs: number;
}

export function DeviceStatusPanel({
  deviceHealth,
  dataSource,
  nowMs,
}: DeviceStatusPanelProps) {
  const rows = [
    {
      label: 'ESP32 Controller',
      detail: deviceHealth.deviceId,
      status: deviceHealth.esp32Online ? 'Online' : 'Offline',
      ok: deviceHealth.esp32Online,
      icon: Cpu,
    },
    {
      label: 'Wi-Fi Connection',
      detail:
        deviceHealth.wifiRssiDbm !== null
          ? `${deviceHealth.wifiMode} (${deviceHealth.wifiRssiDbm} dBm)`
          : deviceHealth.wifiMode,
      status: deviceHealth.wifiConnected ? 'Connected' : 'Disconnected',
      ok: deviceHealth.wifiConnected,
      icon: Wifi,
    },
    {
      label: 'Inside Sensor (DS18B20 #1)',
      detail: 'OneWire DATA · GPIO 4',
      status: deviceHealth.insideSensorStatus === 'online' ? 'Online' : 'Offline',
      ok: deviceHealth.insideSensorStatus === 'online',
      icon: Thermometer,
    },
    {
      label: 'Outside Sensor (DS18B20 #2)',
      detail: 'OneWire DATA · GPIO 4',
      status: deviceHealth.outsideSensorStatus === 'online' ? 'Online' : 'Offline',
      ok: deviceHealth.outsideSensorStatus === 'online',
      icon: Thermometer,
    },
    {
      label: 'OLED Display (SSD1306)',
      detail: '128×64 I2C 0x3C · SDA 21 / SCL 22',
      status: deviceHealth.oledStatus === 'online' ? 'Ready' : 'Offline',
      ok: deviceHealth.oledStatus === 'online',
      icon: Monitor,
    },
  ];

  return (
    <section
      aria-labelledby="device-status-heading"
      className="flex h-full flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
    >
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-4">
        <div>
          <h2 id="device-status-heading" className="text-base font-bold text-navy-900">
            Device Status
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            ESP32 node &amp; sensor bus health
          </p>
        </div>

        <span
          className={`rounded-md px-2 py-1 text-[11px] font-bold tracking-wider ${
            dataSource === 'SIMULATED'
              ? 'bg-amber-100 text-amber-900'
              : dataSource === 'HARDWARE'
                ? 'bg-emerald-100 text-emerald-900'
                : 'bg-slate-100 text-slate-700'
          }`}
        >
          {dataSource}
        </span>
      </div>

      <ul className="mt-4 flex-1 space-y-3">
        {rows.map((row) => {
          const Icon = row.icon;
          return (
            <li
              key={row.label}
              className="flex items-center justify-between gap-3 rounded-lg border border-slate-100 bg-slate-50/70 px-3.5 py-2.5"
            >
              <div className="flex items-center gap-3">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-navy-900 text-sky-300">
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </div>
                <div>
                  <p className="text-xs font-semibold text-slate-900">{row.label}</p>
                  <p className="font-mono text-[11px] text-slate-500">{row.detail}</p>
                </div>
              </div>

              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ${
                  row.ok
                    ? 'bg-emerald-50 text-emerald-800 ring-emerald-200'
                    : 'bg-rose-50 text-rose-800 ring-rose-200'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`h-1.5 w-1.5 rounded-full ${
                    row.ok ? 'bg-emerald-500' : 'bg-rose-500'
                  }`}
                />
                {row.status}
              </span>
            </li>
          );
        })}
      </ul>

      <div className="mt-4 space-y-2 rounded-lg bg-navy-900 px-3.5 py-3 text-xs text-slate-200">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-2 font-medium">
            <HeartPulse className="h-4 w-4 text-sky-400" aria-hidden="true" />
            Last Heartbeat
          </span>
          <span className="font-mono text-right tabular-nums text-white">
            {deviceHealth.lastHeartbeat
              ? `${formatRelativeSeconds(deviceHealth.lastHeartbeat, nowMs)} (${formatFullTimestamp(deviceHealth.lastHeartbeat)})`
              : 'No heartbeat'}
          </span>
        </div>
        <div className="flex items-center justify-between border-t border-white/10 pt-2 text-[11px] text-slate-300">
          <span>Backend WebSocket</span>
          <span className="font-mono font-semibold uppercase text-sky-300">
            {deviceHealth.wsState}
          </span>
        </div>
      </div>
    </section>
  );
}
