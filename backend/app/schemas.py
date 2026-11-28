from datetime import datetime, timedelta, timezone
import math
import re
from typing import Literal

from pydantic import BaseModel, Field, field_validator, model_validator

SensorStatus = Literal["online", "offline"]
DataSourceMode = Literal["HARDWARE", "OFFLINE"]

DEVICE_ID_PATTERN = re.compile(r"^[A-Za-z0-9_-]{1,64}$")
DS18B20_MIN_C = -55.0
DS18B20_MAX_C = 125.0
MAX_FUTURE_SKEW = timedelta(minutes=5)


def to_utc_iso(dt: datetime | None) -> str | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    else:
        dt = dt.astimezone(timezone.utc)
    return dt.isoformat().replace("+00:00", "Z")


class TelemetryIngestRequest(BaseModel):
    device_id: str = Field(..., min_length=1, max_length=64)
    inside_temperature: float | None = None
    outside_temperature: float | None = None
    inside_sensor_status: SensorStatus
    outside_sensor_status: SensorStatus
    timestamp: str

    @field_validator("device_id")
    @classmethod
    def validate_device_id(cls, value: str) -> str:
        trimmed = value.strip()
        if not DEVICE_ID_PATTERN.match(trimmed):
            raise ValueError(
                "device_id must contain 1-64 alphanumeric, underscore, or hyphen characters"
            )
        return trimmed

    @field_validator("inside_temperature", "outside_temperature")
    @classmethod
    def validate_temperature_bounds(cls, value: float | None) -> float | None:
        if value is None:
            return None
        if not math.isfinite(value):
            raise ValueError("Temperature must be a finite number")
        if value < DS18B20_MIN_C or value > DS18B20_MAX_C:
            raise ValueError(
                f"Temperature {value} °C is outside valid DS18B20 range "
                f"({DS18B20_MIN_C} to {DS18B20_MAX_C} °C)"
            )
        return round(value, 2)

    @field_validator("timestamp")
    @classmethod
    def validate_iso_timestamp(cls, value: str) -> str:
        raw = value.strip()
        if "T" not in raw and " " not in raw:
            raise ValueError("timestamp must be a full ISO-8601 date-time string")
        normalized = raw[:-1] + "+00:00" if raw.endswith("Z") else raw
        try:
            parsed = datetime.fromisoformat(normalized)
        except ValueError as exc:
            raise ValueError("timestamp must be a valid ISO-8601 timestamp") from exc

        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=timezone.utc)
        else:
            parsed = parsed.astimezone(timezone.utc)

        if parsed > datetime.now(timezone.utc) + MAX_FUTURE_SKEW:
            raise ValueError("timestamp cannot be more than 5 minutes in the future")

        return parsed.isoformat().replace("+00:00", "Z")

    @model_validator(mode="after")
    def validate_sensor_consistency(self) -> "TelemetryIngestRequest":
        if self.inside_sensor_status == "online" and self.inside_temperature is None:
            raise ValueError(
                "inside_temperature is required when inside_sensor_status is 'online'"
            )
        if self.outside_sensor_status == "online" and self.outside_temperature is None:
            raise ValueError(
                "outside_temperature is required when outside_sensor_status is 'online'"
            )
        return self

    def parsed_utc_naive_timestamp(self) -> datetime:
        dt = datetime.fromisoformat(self.timestamp.replace("Z", "+00:00"))
        return dt.astimezone(timezone.utc).replace(tzinfo=None)


class TelemetryReadingOut(BaseModel):
    id: str
    device_id: str
    inside_temperature: float | None
    outside_temperature: float | None
    inside_sensor_status: SensorStatus
    outside_sensor_status: SensorStatus
    timestamp: str
    received_at: str
    source: Literal["HARDWARE"] = "HARDWARE"
    epoch_ms: int


class DeviceStatusOut(BaseModel):
    device_id: str
    esp32_online: bool
    hardware_ready: bool
    data_source: DataSourceMode
    seen_valid_inside: bool
    seen_valid_outside: bool
    inside_sensor_status: SensorStatus
    outside_sensor_status: SensorStatus
    last_inside_temperature: float | None
    last_outside_temperature: float | None
    last_heartbeat: str | None
    heartbeat_timeout_seconds: int


class TelemetryIngestResponse(BaseModel):
    status: Literal["accepted"] = "accepted"
    reading: TelemetryReadingOut
    device: DeviceStatusOut


class TelemetryHistoryResponse(BaseModel):
    device_id: str
    hours: int
    count: int
    readings: list[TelemetryReadingOut]


FindingCategory = Literal["anomaly", "diagnostic", "predictive_warning"]
FindingSeverity = Literal["info", "warning", "critical"]
SensorDiagnosticHealth = Literal["healthy", "degraded", "fault", "insufficient_data"]


class DataAssessmentOut(BaseModel):
    device_id: str
    data_source: Literal["HARDWARE"] = "HARDWARE"
    total_hardware_samples: int
    valid_inside_samples: int
    valid_outside_samples: int
    excluded_invalid_samples: int
    observation_span_minutes: float
    median_interval_seconds: float | None
    gap_count: int
    max_gap_seconds: float
    sufficient_for_anomalies: bool
    sufficient_for_forecast: bool
    sufficient_for_drift: bool


class SensorDiagnosticOut(BaseModel):
    sensor: Literal["inside", "outside"]
    health: SensorDiagnosticHealth
    valid_samples: int
    missing_or_offline_count: int
    frozen_detected: bool
    implausible_jump_count: int
    drift_suspected: bool
    summary: str
    checks: list[str]


class RecoveryEventOut(BaseModel):
    started_at: str
    peak_at: str
    recovered_at: str | None
    peak_temperature_c: float
    baseline_temperature_c: float
    recovery_minutes: float | None
    cooling_rate_c_per_min: float | None
    status: Literal["recovered", "recovering"]


class CoolingPerformanceOut(BaseModel):
    status: Literal["available", "insufficient_data"]
    inside_outside_delta_c: float | None
    mean_delta_c: float | None
    inside_rate_c_per_min: float | None
    outside_rate_c_per_min: float | None
    cooling_trend: Literal["cooling", "warming", "steady", "insufficient_data"]
    avg_recovery_minutes: float | None
    recovery_events: list[RecoveryEventOut]
    methodology_note: str


class ForecastPointOut(BaseModel):
    timestamp: str
    horizon_minutes: int
    predicted_c: float
    lower_c: float
    upper_c: float


class SensorForecastOut(BaseModel):
    sensor: Literal["inside", "outside"]
    status: Literal["available", "insufficient_data"]
    reason: str | None = None
    horizon_minutes: int
    slope_c_per_min: float | None = None
    uncertainty_c: float | None = None
    threshold_c: float | None = None
    threshold_crossing_minutes: float | None = None
    threshold_crossing_direction: Literal["above_max", "below_min", "none"] = "none"
    points: list[ForecastPointOut] = []


class IntelligenceFindingOut(BaseModel):
    id: int
    finding_key: str
    device_id: str
    data_source: Literal["HARDWARE"] = "HARDWARE"
    category: FindingCategory
    finding_type: str
    sensor: Literal["inside", "outside", "system"]
    severity: FindingSeverity
    title: str
    explanation: str
    metric_value: float | None
    baseline_value: float | None
    algorithm_version: str
    detected_at: str
    last_seen_at: str
    acknowledged: bool
    acknowledged_at: str | None


class IntelligenceSummaryOut(BaseModel):
    device_id: str
    algorithm_version: str
    analyzed_at: str
    overall_status: Literal["normal", "attention", "critical", "insufficient_data"]
    calibration_disclaimer: str
    forecast_disclaimer: str
    assessment: DataAssessmentOut
    sensor_diagnostics: list[SensorDiagnosticOut]
    cooling_performance: CoolingPerformanceOut
    inside_forecast: SensorForecastOut
    outside_forecast: SensorForecastOut
    active_findings: list[IntelligenceFindingOut]
    historical_findings: list[IntelligenceFindingOut]
