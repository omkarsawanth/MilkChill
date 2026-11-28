import { CheckCircle2, CircleDashed, Cpu, Server, Wifi } from 'lucide-react';
import type { DataSourceMode, DeviceHealth } from '../types/telemetry';

interface DeviceManagementPageProps {
  deviceHealth: DeviceHealth;
  dataSource: DataSourceMode;
}

const PINOUT_ROWS = [
  {
    component: 'DS18B20 Sensor 1 (Inside Container)',
    interface: '1-Wire Digital',
    gpio: 'GPIO 4 (DATA)',
    notes: '4.7 kΩ pull-up to 3.3V · Shared OneWire bus',
  },
  {
    component: 'DS18B20 Sensor 2 (Outside Ambient)',
    interface: '1-Wire Digital',
    gpio: 'GPIO 4 (DATA)',
    notes: 'Addressed by 64-bit ROM address on GPIO 4',
  },
  {
    component: 'SSD1306 OLED (128×64)',
    interface: 'I2C (0x3C)',
    gpio: 'SDA: GPIO 21 · SCL: GPIO 22',
    notes: 'Displays live inside/outside °C & Wi-Fi state',
  },
  {
    component: 'Wi-Fi Uplink',
    interface: '802.11 b/g/n (2.4 GHz)',
    gpio: 'Internal RF',
    notes: 'Connects via 2.4 GHz mobile hotspot; Arduino IDE 2.x',
  },
];

const EXAMPLE_PAYLOAD = `{
  "device_id": "MILK_ESP32_01",
  "inside_temperature": 4.2,
  "outside_temperature": 28.5,
  "inside_sensor_status": "online",
  "outside_sensor_status": "online",
  "timestamp": "2026-11-28T15:08:00Z"
}`;

export function DeviceManagementPage({
  deviceHealth,
  dataSource,
}: DeviceManagementPageProps) {
  const readinessChecks = [
    {
      label: 'ESP32 Firmware Target',
      detail: 'Arduino IDE 2.x (HTTP POST + OLED + DallasTemperature)',
      done: true,
    },
    {
      label: 'Backend WebSocket Stream',
      detail: `FastAPI + MySQL WebSocket (${deviceHealth.wsState})`,
      done: deviceHealth.wsState === 'connected',
    },
    {
      label: 'Inside DS18B20 Valid Reading',
      detail: 'Required before activating HARDWARE mode',
      done: deviceHealth.seenValidInside,
    },
    {
      label: 'Outside DS18B20 Valid Reading',
      detail: 'Required before activating HARDWARE mode',
      done: deviceHealth.seenValidOutside,
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 id="main-heading" tabIndex={-1} className="text-2xl font-bold tracking-tight text-navy-900">
          Device Management
        </h1>
        <p className="mt-0.5 text-sm text-slate-600">
          ESP32 hardware specification, Arduino IDE 2.x pinout, and telemetry API
          contract
        </p>
      </div>

      {/* Hardware profile cards */}
      <section aria-label="Device profile" className="grid gap-4 md:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center gap-2.5 text-navy-900">
            <Cpu className="h-5 w-5 text-sky-600" aria-hidden="true" />
            <h2 className="text-sm font-bold">Registered Device</h2>
          </div>
          <p className="mt-3 font-mono text-lg font-bold text-slate-900">
            {deviceHealth.deviceId}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Current mode: <span className="font-semibold">{dataSource}</span>
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center gap-2.5 text-navy-900">
            <Wifi className="h-5 w-5 text-sky-600" aria-hidden="true" />
            <h2 className="text-sm font-bold">Network Profile</h2>
          </div>
          <p className="mt-3 text-sm font-semibold text-slate-900">
            {deviceHealth.wifiMode}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            HTTP POST uplink every cycle · Heartbeat timeout monitors disconnects
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center gap-2.5 text-navy-900">
            <Server className="h-5 w-5 text-sky-600" aria-hidden="true" />
            <h2 className="text-sm font-bold">Data Isolation Policy</h2>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-slate-600">
            Simulated readings and real ESP32 readings are strictly isolated and never
            mixed. Hardware mode activates only once valid readings arrive from{' '}
            <strong>both</strong> DS18B20 sensors.
          </p>
        </div>
      </section>

      {/* Hardware Pinout Table */}
      <section
        aria-labelledby="pinout-heading"
        className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
      >
        <h2 id="pinout-heading" className="text-base font-bold text-navy-900">
          Arduino IDE 2.x Pin Configuration
        </h2>
        <p className="mt-0.5 text-xs text-slate-500">
          Standard GPIO wiring for the physical MilkChill ESP32 node
        </p>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs uppercase tracking-wider text-slate-500">
                <th scope="col" className="py-2.5 pr-4">
                  Hardware Component
                </th>
                <th scope="col" className="py-2.5 pr-4">
                  Bus / Protocol
                </th>
                <th scope="col" className="py-2.5 pr-4">
                  ESP32 Pin Mapping
                </th>
                <th scope="col" className="py-2.5">
                  Notes
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {PINOUT_ROWS.map((row) => (
                <tr key={row.component}>
                  <th scope="row" className="py-3 pr-4 font-semibold text-slate-900">
                    {row.component}
                  </th>
                  <td className="py-3 pr-4 text-slate-600">{row.interface}</td>
                  <td className="py-3 pr-4 font-mono text-xs font-semibold text-sky-800">
                    {row.gpio}
                  </td>
                  <td className="py-3 text-xs text-slate-600">{row.notes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Readiness & API Contract */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section
          aria-labelledby="readiness-heading"
          className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
        >
          <h2 id="readiness-heading" className="text-base font-bold text-navy-900">
            Hardware Mode Readiness
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Transition criteria before switching display source to HARDWARE
          </p>
          <ul className="mt-4 space-y-3">
            {readinessChecks.map((item) => (
              <li
                key={item.label}
                className="flex items-start gap-3 rounded-lg border border-slate-100 bg-slate-50 p-3"
              >
                {item.done ? (
                  <CheckCircle2
                    className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600"
                    aria-hidden="true"
                  />
                ) : (
                  <CircleDashed
                    className="mt-0.5 h-4 w-4 shrink-0 text-slate-400"
                    aria-hidden="true"
                  />
                )}
                <div>
                  <p className="text-xs font-semibold text-slate-900">{item.label}</p>
                  <p className="text-xs text-slate-500">{item.detail}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section
          aria-labelledby="contract-heading"
          className="rounded-xl border border-slate-200 bg-navy-900 p-5 text-slate-100 shadow-xs"
        >
          <h2 id="contract-heading" className="text-base font-bold text-white">
            Expected Telemetry Endpoint
          </h2>
          <p className="mt-1 font-mono text-xs text-sky-300">
            POST /api/v1/telemetry
          </p>
          <pre className="mt-3 overflow-x-auto rounded-lg bg-navy-950 p-4 font-mono text-xs leading-relaxed text-emerald-300 ring-1 ring-white/10">
            <code>{EXAMPLE_PAYLOAD}</code>
          </pre>
        </section>
      </div>
    </div>
  );
}
