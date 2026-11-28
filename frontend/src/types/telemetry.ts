export type SensorStatus = 'online' | 'offline';

export type DataSourceMode = 'SIMULATED' | 'HARDWARE' | 'OFFLINE';

export type WebSocketConnectionState = 'connecting' | 'connected' | 'disconnected';

export type NavPageId =
  | 'dashboard'
  | 'analytics'
  | 'history'
  | 'intelligence'
  | 'alerts'
  | 'device'
  | 'settings';

export type TimeRangeKey = '1h' | '6h' | '12h' | '24h';

/**
 * Contract matching POST /api/v1/telemetry from the ESP32 firmware.
 */
export interface TelemetryPayload {
  device_id: string;
  inside_temperature: number | null;
  outside_temperature: number | null;
  inside_sensor_status: SensorStatus;
  outside_sensor_status: SensorStatus;
  timestamp: string;
}

export interface TelemetryReading extends TelemetryPayload {
  id: string;
  source: 'SIMULATED' | 'HARDWARE';
  epochMs: number;
}

export interface DeviceHealth {
  deviceId: string;
  esp32Online: boolean;
  wifiConnected: boolean;
  wifiMode: string;
  wifiRssiDbm: number | null;
  insideSensorStatus: SensorStatus;
  outsideSensorStatus: SensorStatus;
  oledStatus: 'online' | 'offline';
  lastHeartbeat: string | null;
  hardwareReady: boolean;
  seenValidInside: boolean;
  seenValidOutside: boolean;
  wsState: WebSocketConnectionState;
}

export interface AlertEvent {
  id: string;
  severity: 'warning' | 'critical' | 'info';
  sensor: 'inside' | 'outside' | 'device';
  title: string;
  message: string;
  valueC?: number;
  timestamp: string;
  source: 'SIMULATED' | 'HARDWARE';
  acknowledged: boolean;
}

export interface AppSettings {
  simulationEnabled: boolean;
  simulationIntervalMs: number;
  insideMinThresholdC: number;
  insideMaxThresholdC: number;
  outsideMaxThresholdC: number;
  backendApiUrl: string;
  wsUrl: string;
}

export interface BackendTelemetryReading {
  id: string;
  device_id: string;
  inside_temperature: number | null;
  outside_temperature: number | null;
  inside_sensor_status: SensorStatus;
  outside_sensor_status: SensorStatus;
  timestamp: string;
  received_at: string;
  source: 'HARDWARE';
  epoch_ms: number;
}

export interface BackendDeviceStatus {
  device_id: string;
  esp32_online: boolean;
  hardware_ready: boolean;
  data_source: 'HARDWARE' | 'OFFLINE';
  seen_valid_inside: boolean;
  seen_valid_outside: boolean;
  inside_sensor_status: SensorStatus;
  outside_sensor_status: SensorStatus;
  last_inside_temperature: number | null;
  last_outside_temperature: number | null;
  last_heartbeat: string | null;
  heartbeat_timeout_seconds: number;
}

export type TelemetryWebSocketMessage =
  | {
      type: 'snapshot';
      device: BackendDeviceStatus;
      readings: BackendTelemetryReading[];
    }
  | {
      type: 'telemetry_update';
      reading: BackendTelemetryReading;
      device: BackendDeviceStatus;
    }
  | {
      type: 'device_status';
      device: BackendDeviceStatus;
    }
  | {
      type: 'intelligence_update';
      summary: IntelligenceSummary;
    }
  | {
      type: 'pong';
    };

export type FindingCategory = 'anomaly' | 'diagnostic' | 'predictive_warning';
export type FindingSeverity = 'info' | 'warning' | 'critical';
export type SensorDiagnosticHealth =
  | 'healthy'
  | 'degraded'
  | 'fault'
  | 'insufficient_data';

export interface DataAssessment {
  device_id: string;
  data_source: 'HARDWARE';
  total_hardware_samples: number;
  valid_inside_samples: number;
  valid_outside_samples: number;
  excluded_invalid_samples: number;
  observation_span_minutes: number;
  median_interval_seconds: number | null;
  gap_count: number;
  max_gap_seconds: number;
  sufficient_for_anomalies: boolean;
  sufficient_for_forecast: boolean;
  sufficient_for_drift: boolean;
}

export interface SensorDiagnostic {
  sensor: 'inside' | 'outside';
  health: SensorDiagnosticHealth;
  valid_samples: number;
  missing_or_offline_count: number;
  frozen_detected: boolean;
  implausible_jump_count: number;
  drift_suspected: boolean;
  summary: string;
  checks: string[];
}

export interface RecoveryEvent {
  started_at: string;
  peak_at: string;
  recovered_at: string | null;
  peak_temperature_c: number;
  baseline_temperature_c: number;
  recovery_minutes: number | null;
  cooling_rate_c_per_min: number | null;
  status: 'recovered' | 'recovering';
}

export interface CoolingPerformance {
  status: 'available' | 'insufficient_data';
  inside_outside_delta_c: number | null;
  mean_delta_c: number | null;
  inside_rate_c_per_min: number | null;
  outside_rate_c_per_min: number | null;
  cooling_trend: 'cooling' | 'warming' | 'steady' | 'insufficient_data';
  avg_recovery_minutes: number | null;
  recovery_events: RecoveryEvent[];
  methodology_note: string;
}

export interface ForecastPoint {
  timestamp: string;
  horizon_minutes: number;
  predicted_c: number;
  lower_c: number;
  upper_c: number;
}

export interface SensorForecast {
  sensor: 'inside' | 'outside';
  status: 'available' | 'insufficient_data';
  reason?: string | null;
  horizon_minutes: number;
  slope_c_per_min?: number | null;
  uncertainty_c?: number | null;
  threshold_c?: number | null;
  threshold_crossing_minutes?: number | null;
  threshold_crossing_direction: 'above_max' | 'below_min' | 'none';
  points: ForecastPoint[];
}

export interface IntelligenceFinding {
  id: number;
  finding_key: string;
  device_id: string;
  data_source: 'HARDWARE';
  category: FindingCategory;
  finding_type: string;
  sensor: 'inside' | 'outside' | 'system';
  severity: FindingSeverity;
  title: string;
  explanation: string;
  metric_value: number | null;
  baseline_value: number | null;
  algorithm_version: string;
  detected_at: string;
  last_seen_at: string;
  acknowledged: boolean;
  acknowledged_at: string | null;
}

export interface IntelligenceSummary {
  device_id: string;
  algorithm_version: string;
  analyzed_at: string;
  overall_status: 'normal' | 'attention' | 'critical' | 'insufficient_data';
  calibration_disclaimer: string;
  forecast_disclaimer: string;
  assessment: DataAssessment;
  sensor_diagnostics: SensorDiagnostic[];
  cooling_performance: CoolingPerformance;
  inside_forecast: SensorForecast;
  outside_forecast: SensorForecast;
  active_findings: IntelligenceFinding[];
  historical_findings: IntelligenceFinding[];
}
