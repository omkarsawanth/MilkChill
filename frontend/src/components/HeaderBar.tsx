import { Clock, Menu, Radio, Wifi, WifiOff } from 'lucide-react';
import type { DataSourceMode, DeviceHealth } from '../types/telemetry';
import { formatHeaderDateTime } from '../utils/formatters';

interface HeaderBarProps {
  now: Date;
  dataSource: DataSourceMode;
  deviceHealth: DeviceHealth;
  onOpenMobileMenu: () => void;
  mobileMenuOpen: boolean;
}

export function HeaderBar({
  now,
  dataSource,
  deviceHealth,
  onOpenMobileMenu,
  mobileMenuOpen,
}: HeaderBarProps) {
  const isSimulated = dataSource === 'SIMULATED';
  const isHardware = dataSource === 'HARDWARE';
  const isOnline = deviceHealth.esp32Online;

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-expanded={mobileMenuOpen}
            aria-label="Open navigation menu"
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 lg:hidden"
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
          </button>

          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="text-lg font-bold tracking-tight text-navy-900 sm:text-xl">
                MilkChill Monitor
              </span>
              <span className="hidden rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs font-medium text-slate-600 ring-1 ring-slate-200 sm:inline-block">
                {deviceHealth.deviceId}
              </span>
            </div>
            <p className="text-xs text-slate-500">
              Dual-sensor milk chilling container telemetry
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
          {/* Device connection status */}
          <div
            className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-semibold ring-1 ${
              isOnline
                ? 'bg-emerald-50 text-emerald-800 ring-emerald-200'
                : 'bg-rose-50 text-rose-800 ring-rose-200'
            }`}
          >
            {isOnline ? (
              <>
                <span
                  aria-hidden="true"
                  className="animate-telemetry-dot h-2 w-2 rounded-full bg-emerald-500"
                />
                <Wifi className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{isSimulated ? 'ESP32 Online (Sim)' : 'ESP32 Online'}</span>
              </>
            ) : (
              <>
                <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
                <span>ESP32 Offline</span>
              </>
            )}
          </div>

          {/* Data source indicator */}
          <div
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold tracking-wide ring-1 ${
              isSimulated
                ? 'bg-amber-50 text-amber-900 ring-amber-300'
                : isHardware
                  ? 'bg-sky-50 text-sky-900 ring-sky-300'
                  : 'bg-slate-100 text-slate-700 ring-slate-300'
            }`}
          >
            <Radio className="h-3.5 w-3.5" aria-hidden="true" />
            <span>SOURCE: {dataSource}</span>
          </div>

          {/* Current date and time */}
          <div className="hidden items-center gap-2 rounded-lg bg-navy-900 px-3 py-1.5 font-mono text-xs font-medium text-slate-100 tabular-nums md:inline-flex">
            <Clock className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
            <time dateTime={now.toISOString()}>{formatHeaderDateTime(now)}</time>
          </div>
        </div>
      </div>
    </header>
  );
}
