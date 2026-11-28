import {
  Activity,
  Bell,
  BrainCircuit,
  Cpu,
  History,
  LayoutDashboard,
  Settings,
  Snowflake,
  X,
} from 'lucide-react';
import type { DataSourceMode, NavPageId } from '../types/telemetry';

interface NavItem {
  id: NavPageId;
  label: string;
  icon: typeof LayoutDashboard;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'analytics', label: 'Analytics', icon: Activity },
  { id: 'history', label: 'Temperature History', icon: History },
  { id: 'intelligence', label: 'Intelligence', icon: BrainCircuit },
  { id: 'alerts', label: 'Alerts', icon: Bell },
  { id: 'device', label: 'Device Management', icon: Cpu },
  { id: 'settings', label: 'Settings', icon: Settings },
];

interface SidebarNavProps {
  activePage: NavPageId;
  onSelectPage: (page: NavPageId) => void;
  unacknowledgedAlerts: number;
  unacknowledgedFindings: number;
  dataSource: DataSourceMode;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function SidebarNav({
  activePage,
  onSelectPage,
  unacknowledgedAlerts,
  unacknowledgedFindings,
  dataSource,
  mobileOpen,
  onCloseMobile,
}: SidebarNavProps) {
  const handleSelect = (page: NavPageId) => {
    onSelectPage(page);
    onCloseMobile();
  };

  const navContent = (
    <div className="flex h-full flex-col justify-between bg-navy-900 text-slate-100">
      <div>
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-sky-500/20 text-sky-300 ring-1 ring-sky-400/30">
              <Snowflake className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <span className="block text-base font-bold tracking-tight text-white">
                MilkChill
              </span>
              <span className="block text-xs font-medium uppercase tracking-wider text-slate-400">
                Cold-Chain IoT
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onCloseMobile}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-300 hover:bg-white/10 hover:text-white lg:hidden"
            aria-label="Close navigation menu"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <nav aria-label="Primary" className="px-3 py-4">
          <ul className="space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isCurrent = activePage === item.id;
              return (
                <li key={item.id}>
                  <a
                    href={`#${item.id}`}
                    aria-current={isCurrent ? 'page' : undefined}
                    onClick={(e) => {
                      e.preventDefault();
                      handleSelect(item.id);
                    }}
                    className={`group relative flex min-h-11 items-center justify-between rounded-lg px-3.5 py-2.5 text-sm transition-colors ${
                      isCurrent
                        ? 'bg-navy-800 font-semibold text-white ring-1 ring-sky-400/40'
                        : 'font-medium text-slate-300 hover:bg-white/5 hover:text-white'
                    }`}
                  >
                    {isCurrent && (
                      <span
                        aria-hidden="true"
                        className="absolute inset-y-2 left-0 w-1 rounded-r bg-sky-400"
                      />
                    )}
                    <span className="flex items-center gap-3">
                      <Icon
                        className={`h-4 w-4 shrink-0 ${
                          isCurrent
                            ? 'text-sky-400'
                            : 'text-slate-400 group-hover:text-slate-200'
                        }`}
                        aria-hidden="true"
                      />
                      <span>{item.label}</span>
                    </span>

                    {item.id === 'alerts' && unacknowledgedAlerts > 0 && (
                      <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-amber-500 px-1.5 py-0.5 text-xs font-bold text-slate-950 tabular-nums">
                        {unacknowledgedAlerts}
                      </span>
                    )}
                    {item.id === 'intelligence' && unacknowledgedFindings > 0 && (
                      <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-sky-400 px-1.5 py-0.5 text-xs font-bold text-slate-950 tabular-nums">
                        {unacknowledgedFindings}
                      </span>
                    )}
                  </a>
                </li>
              );
            })}
          </ul>
        </nav>
      </div>

      <div className="border-t border-white/10 p-4">
        <div className="rounded-lg bg-navy-950/70 p-3 ring-1 ring-white/10">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Telemetry Pipeline
          </p>
          <div className="mt-1.5 flex items-center justify-between">
            <span className="font-mono text-xs font-semibold text-white">
              MILK_ESP32_01
            </span>
            <span
              className={`rounded px-1.5 py-0.5 text-[10px] font-bold tracking-wider ${
                dataSource === 'SIMULATED'
                  ? 'bg-amber-400/20 text-amber-300 ring-1 ring-amber-400/40'
                  : dataSource === 'HARDWARE'
                    ? 'bg-emerald-400/20 text-emerald-300 ring-1 ring-emerald-400/40'
                    : 'bg-rose-400/20 text-rose-300 ring-1 ring-rose-400/40'
              }`}
            >
              {dataSource}
            </span>
          </div>
          <p className="mt-2 text-xs text-slate-400">
            2 × DS18B20 (GPIO 4) · SSD1306 (0x3C)
          </p>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop persistent sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-slate-800 lg:block">
        <div className="sticky top-0 h-dvh">{navContent}</div>
      </aside>

      {/* Mobile / tablet slide-over navigation */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true" aria-label="Site navigation">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 w-72 max-w-[85dvw] shadow-2xl">
            {navContent}
          </div>
        </div>
      )}
    </>
  );
}
