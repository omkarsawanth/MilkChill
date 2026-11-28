import { useEffect, useState } from 'react';
import { HeaderBar } from './components/HeaderBar';
import { SidebarNav } from './components/SidebarNav';
import { useTelemetryStore } from './hooks/useTelemetryStore';
import { AlertsPage } from './pages/AlertsPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { DashboardPage } from './pages/DashboardPage';
import { DeviceManagementPage } from './pages/DeviceManagementPage';
import { HistoryPage } from './pages/HistoryPage';
import { IntelligencePage } from './pages/IntelligencePage';
import { SettingsPage } from './pages/SettingsPage';
import type { NavPageId, TimeRangeKey } from './types/telemetry';

const PAGE_TITLES: Record<NavPageId, string> = {
  dashboard: 'Dashboard | MilkChill Monitor',
  analytics: 'Analytics | MilkChill Monitor',
  history: 'Temperature History | MilkChill Monitor',
  intelligence: 'Intelligence & Diagnostics | MilkChill Monitor',
  alerts: 'Alerts | MilkChill Monitor',
  device: 'Device Management | MilkChill Monitor',
  settings: 'Settings | MilkChill Monitor',
};

export function App() {
  const [activePage, setActivePage] = useState<NavPageId>('dashboard');
  const [selectedRange, setSelectedRange] = useState<TimeRangeKey>('1h');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const {
    now,
    nowMs,
    settings,
    updateSettings,
    dataSource,
    latestReading,
    previousReading,
    deviceHealth,
    getReadingsForRange,
    alerts,
    unacknowledgedAlertCount,
    acknowledgeAlert,
    acknowledgeAllAlerts,
    intelligenceSummary,
    intelligenceLoading,
    intelligenceError,
    refreshIntelligence,
    acknowledgeIntelligenceFinding,
    acknowledgeAllIntelligenceFindings,
    unacknowledgedFindingCount,
  } = useTelemetryStore();

  useEffect(() => {
    document.title = PAGE_TITLES[activePage];
  }, [activePage]);

  const rangedReadings = getReadingsForRange(selectedRange);

  return (
    <div className="flex min-h-dvh bg-slate-100 text-slate-900">
      <a href="#main-heading" className="skip-link visually-hidden">
        Skip to main content
      </a>

      <SidebarNav
        activePage={activePage}
        onSelectPage={setActivePage}
        unacknowledgedAlerts={unacknowledgedAlertCount}
        unacknowledgedFindings={unacknowledgedFindingCount}
        dataSource={dataSource}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <HeaderBar
          now={now}
          dataSource={dataSource}
          deviceHealth={deviceHealth}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          mobileMenuOpen={mobileMenuOpen}
        />

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {activePage === 'dashboard' && (
            <DashboardPage
              latestReading={latestReading}
              previousReading={previousReading}
              chartReadings={rangedReadings}
              selectedRange={selectedRange}
              onSelectRange={setSelectedRange}
              deviceHealth={deviceHealth}
              dataSource={dataSource}
              nowMs={nowMs}
            />
          )}

          {activePage === 'analytics' && (
            <AnalyticsPage
              readings={rangedReadings}
              selectedRange={selectedRange}
              onSelectRange={setSelectedRange}
              dataSource={dataSource}
              insideMaxThresholdC={settings.insideMaxThresholdC}
            />
          )}

          {activePage === 'history' && (
            <HistoryPage
              readings={rangedReadings}
              selectedRange={selectedRange}
              onSelectRange={setSelectedRange}
              dataSource={dataSource}
            />
          )}

          {activePage === 'intelligence' && (
            <IntelligencePage
              summary={intelligenceSummary}
              loading={intelligenceLoading}
              error={intelligenceError}
              dataSource={dataSource}
              onRefresh={() => void refreshIntelligence()}
              onAcknowledgeFinding={(id) => void acknowledgeIntelligenceFinding(id)}
              onAcknowledgeAllFindings={() => void acknowledgeAllIntelligenceFindings()}
            />
          )}

          {activePage === 'alerts' && (
            <AlertsPage
              alerts={alerts}
              intelligenceFindings={intelligenceSummary?.active_findings ?? []}
              settings={settings}
              dataSource={dataSource}
              onAcknowledge={acknowledgeAlert}
              onAcknowledgeAll={acknowledgeAllAlerts}
              onAcknowledgeFinding={(id) => void acknowledgeIntelligenceFinding(id)}
              onNavigateIntelligence={() => setActivePage('intelligence')}
            />
          )}

          {activePage === 'device' && (
            <DeviceManagementPage
              deviceHealth={deviceHealth}
              dataSource={dataSource}
            />
          )}

          {activePage === 'settings' && (
            <SettingsPage
              settings={settings}
              dataSource={dataSource}
              onUpdateSettings={updateSettings}
            />
          )}
        </main>
      </div>
    </div>
  );
}

export default App;
