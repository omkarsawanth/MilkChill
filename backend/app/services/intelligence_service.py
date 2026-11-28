from dataclasses import dataclass
from datetime import datetime, timedelta
import math
from statistics import median
from typing import Literal

from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.models import IntelligenceFindingModel, TelemetryReadingModel
from app.schemas import (
    CoolingPerformanceOut,
    DataAssessmentOut,
    ForecastPointOut,
    IntelligenceFindingOut,
    IntelligenceSummaryOut,
    RecoveryEventOut,
    SensorDiagnosticOut,
    SensorForecastOut,
    to_utc_iso,
)
from app.services.telemetry_service import utc_now_naive

ALGORITHM_VERSION = "milkchill-diag-v1.0"

MIN_SAMPLES_ANOMALY = 12
MIN_SAMPLES_FORECAST = 24
MIN_FORECAST_SPAN_SEC = 120.0
MIN_SAMPLES_DRIFT = 36
MIN_DRIFT_SPAN_SEC = 900.0  # 15 minutes

SEGMENT_GAP_SECONDS = 60.0
FROZEN_MIN_SAMPLES = 30
FROZEN_MIN_SECONDS = 180.0
IMPLAUSIBLE_JUMP_C = 5.0
SUDDEN_CHANGE_C = 1.5

CALIBRATION_DISCLAIMER = (
    "Software diagnostics assess signal continuity, quantization behavior, and statistical "
    "plausibility only; they do not verify physical sensor calibration accuracy."
)
FORECAST_DISCLAIMER = (
    "Short-term trend projections use recency-weighted linear regression with a 95% "
    "prediction interval based on recent residuals and are not guaranteed thermal outcomes."
)
COOLING_METHODOLOGY_NOTE = (
    "Temperature recovery analysis measures thermal change rate (°C/min), inside-outside "
    "differential (ΔT), and excursion recovery duration from DS18B20 telemetry; it does "
    "not directly measure compressor power or refrigeration COP efficiency."
)


@dataclass
class SamplePoint:
    ts: datetime
    epoch_sec: float
    value: float


@dataclass
class CandidateFinding:
    finding_key: str
    category: Literal["anomaly", "diagnostic", "predictive_warning"]
    finding_type: str
    sensor: Literal["inside", "outside", "system"]
    severity: Literal["info", "warning", "critical"]
    title: str
    explanation: str
    metric_value: float | None
    baseline_value: float | None
    detected_at: datetime


def _is_valid_temp(status: str, value: float | None) -> bool:
    return (
        status == "online"
        and value is not None
        and math.isfinite(value)
        and -55.0 <= value <= 125.0
    )


def _mean_std(values: list[float]) -> tuple[float, float]:
    n = len(values)
    if n == 0:
        return 0.0, 0.0
    mu = sum(values) / n
    if n < 2:
        return mu, 0.0
    var = sum((v - mu) ** 2 for v in values) / (n - 1)
    return mu, math.sqrt(var)


def _split_continuous_segments(
    points: list[SamplePoint], max_gap_sec: float = SEGMENT_GAP_SECONDS
) -> list[list[SamplePoint]]:
    if not points:
        return []
    segments: list[list[SamplePoint]] = [[points[0]]]
    for pt in points[1:]:
        if pt.epoch_sec - segments[-1][-1].epoch_sec > max_gap_sec:
            segments.append([pt])
        else:
            segments[-1].append(pt)
    return segments


def _ols_slope_per_min(points: list[SamplePoint]) -> tuple[float, float, float]:
    """Return (slope_c_per_min, intercept_at_t0, r_squared) over relative minutes."""
    if len(points) < 2:
        return 0.0, points[0].value if points else 0.0, 0.0
    t0 = points[0].epoch_sec
    xs = [(p.epoch_sec - t0) / 60.0 for p in points]
    ys = [p.value for p in points]
    span = xs[-1] - xs[0]
    if span <= 0:
        return 0.0, ys[-1], 0.0

    x_mean = sum(xs) / len(xs)
    y_mean = sum(ys) / len(ys)
    sxx = sum((x - x_mean) ** 2 for x in xs)
    if sxx <= 1e-12:
        return 0.0, y_mean, 0.0
    sxy = sum((x - x_mean) * (y - y_mean) for x, y in zip(xs, ys))
    syy = sum((y - y_mean) ** 2 for y in ys)
    slope = sxy / sxx
    intercept = y_mean - slope * x_mean
    r2 = (sxy * sxy) / (sxx * syy) if syy > 1e-12 else 0.0
    return slope, intercept, r2


def _weighted_ols_forecast(
    points: list[SamplePoint],
    horizon_minutes_list: list[int],
    half_life_min: float = 10.0,
) -> tuple[float, float, list[ForecastPointOut]]:
    """Recency-weighted OLS linear trend with residual prediction intervals."""
    t_end = points[-1].epoch_sec
    xs = [(p.epoch_sec - t_end) / 60.0 for p in points]  # <= 0, 0 at latest point
    ys = [p.value for p in points]
    ws = [math.exp(math.log(0.5) * (abs(x) / half_life_min)) for x in xs]

    w_sum = sum(ws)
    x_bar = sum(w * x for w, x in zip(ws, xs)) / w_sum
    y_bar = sum(w * y for w, y in zip(ws, ys)) / w_sum

    sxx = sum(w * (x - x_bar) ** 2 for w, x in zip(ws, xs))
    sxy = sum(w * (x - x_bar) * (y - y_bar) for w, x, y in zip(ws, xs, ys))
    slope = sxy / sxx if sxx > 1e-12 else 0.0
    intercept = y_bar - slope * x_bar

    # Unweighted residual standard error over the local segment for conservative interval width
    residuals = [y - (intercept + slope * x) for x, y in zip(xs, ys)]
    dof = max(1, len(points) - 2)
    sse = sum(r * r for r in residuals)
    sigma_res = max(0.15, math.sqrt(sse / dof))

    n = len(points)
    unweighted_x_bar = sum(xs) / n
    unweighted_sxx = max(1.0, sum((x - unweighted_x_bar) ** 2 for x in xs))

    last_ts = points[-1].ts
    forecast_points: list[ForecastPointOut] = []
    max_half_width = 0.0
    for h in horizon_minutes_list:
        y_hat = intercept + slope * h
        se_pred = sigma_res * math.sqrt(
            1.0 + (1.0 / n) + (((h - unweighted_x_bar) ** 2) / unweighted_sxx)
        )
        half_width = 1.96 * se_pred
        max_half_width = max(max_half_width, half_width)
        forecast_points.append(
            ForecastPointOut(
                timestamp=to_utc_iso(last_ts + timedelta(minutes=h)) or "",
                horizon_minutes=h,
                predicted_c=round(y_hat, 2),
                lower_c=round(y_hat - half_width, 2),
                upper_c=round(y_hat + half_width, 2),
            )
        )

    return round(slope, 4), round(max_half_width, 2), forecast_points


def _assess_data(
    device_id: str,
    rows: list[TelemetryReadingModel],
) -> tuple[
    DataAssessmentOut,
    list[SamplePoint],
    list[SamplePoint],
    int,
    int,
    list[tuple[datetime, datetime, float]],
]:
    inside_pts: list[SamplePoint] = []
    outside_pts: list[SamplePoint] = []
    inside_missing = 0
    outside_missing = 0
    excluded_invalid = 0

    for row in rows:
        epoch = row.reading_timestamp.timestamp()
        in_ok = _is_valid_temp(row.inside_sensor_status, row.inside_temperature)
        out_ok = _is_valid_temp(row.outside_sensor_status, row.outside_temperature)

        if in_ok:
            inside_pts.append(
                SamplePoint(ts=row.reading_timestamp, epoch_sec=epoch, value=float(row.inside_temperature))
            )
        else:
            inside_missing += 1

        if out_ok:
            outside_pts.append(
                SamplePoint(ts=row.reading_timestamp, epoch_sec=epoch, value=float(row.outside_temperature))
            )
        else:
            outside_missing += 1

        if not in_ok or not out_ok:
            excluded_invalid += 1

    intervals: list[float] = []
    gaps: list[tuple[datetime, datetime, float]] = []
    for i in range(1, len(rows)):
        dt = (rows[i].reading_timestamp - rows[i - 1].reading_timestamp).total_seconds()
        if dt >= 0:
            intervals.append(dt)

    med_interval = median(intervals) if intervals else None
    gap_threshold = max(20.0, (med_interval or 5.0) * 3.0)
    for i in range(1, len(rows)):
        dt = (rows[i].reading_timestamp - rows[i - 1].reading_timestamp).total_seconds()
        if dt > gap_threshold:
            gaps.append((rows[i - 1].reading_timestamp, rows[i].reading_timestamp, dt))

    span_min = (
        (rows[-1].reading_timestamp - rows[0].reading_timestamp).total_seconds() / 60.0
        if len(rows) >= 2
        else 0.0
    )

    sufficient_anomalies = len(rows) >= MIN_SAMPLES_ANOMALY and (
        len(inside_pts) >= MIN_SAMPLES_ANOMALY or len(outside_pts) >= MIN_SAMPLES_ANOMALY
    )

    in_segs = _split_continuous_segments(inside_pts, max_gap_sec=120.0)
    out_segs = _split_continuous_segments(outside_pts, max_gap_sec=120.0)
    in_forecast_ok = bool(
        in_segs
        and len(in_segs[-1]) >= MIN_SAMPLES_FORECAST
        and (in_segs[-1][-1].epoch_sec - in_segs[-1][0].epoch_sec) >= MIN_FORECAST_SPAN_SEC
    )
    out_forecast_ok = bool(
        out_segs
        and len(out_segs[-1]) >= MIN_SAMPLES_FORECAST
        and (out_segs[-1][-1].epoch_sec - out_segs[-1][0].epoch_sec) >= MIN_FORECAST_SPAN_SEC
    )

    drift_ok = (
        len(inside_pts) >= MIN_SAMPLES_DRIFT
        and (inside_pts[-1].epoch_sec - inside_pts[0].epoch_sec) >= MIN_DRIFT_SPAN_SEC
    ) or (
        len(outside_pts) >= MIN_SAMPLES_DRIFT
        and (outside_pts[-1].epoch_sec - outside_pts[0].epoch_sec) >= MIN_DRIFT_SPAN_SEC
    )

    assessment = DataAssessmentOut(
        device_id=device_id,
        total_hardware_samples=len(rows),
        valid_inside_samples=len(inside_pts),
        valid_outside_samples=len(outside_pts),
        excluded_invalid_samples=excluded_invalid,
        observation_span_minutes=round(span_min, 2),
        median_interval_seconds=round(med_interval, 2) if med_interval is not None else None,
        gap_count=len(gaps),
        max_gap_seconds=round(max((g[2] for g in gaps), default=0.0), 1),
        sufficient_for_anomalies=sufficient_anomalies,
        sufficient_for_forecast=in_forecast_ok or out_forecast_ok,
        sufficient_for_drift=drift_ok,
    )

    return assessment, inside_pts, outside_pts, inside_missing, outside_missing, gaps


def _analyze_sensor(
    device_id: str,
    sensor: Literal["inside", "outside"],
    points: list[SamplePoint],
    other_points: list[SamplePoint],
    missing_count: int,
    total_rows: int,
) -> tuple[SensorDiagnosticOut, list[CandidateFinding]]:
    findings: list[CandidateFinding] = []
    checks: list[str] = []

    if len(points) < MIN_SAMPLES_ANOMALY:
        return (
            SensorDiagnosticOut(
                sensor=sensor,
                health="insufficient_data",
                valid_samples=len(points),
                missing_or_offline_count=missing_count,
                frozen_detected=False,
                implausible_jump_count=0,
                drift_suspected=False,
                summary=(
                    f"Insufficient {sensor} hardware data ({len(points)}/{MIN_SAMPLES_ANOMALY} "
                    "valid samples required)."
                ),
                checks=[
                    f"Collected {len(points)} valid samples; minimum {MIN_SAMPLES_ANOMALY} needed."
                ],
            ),
            findings,
        )

    segments = _split_continuous_segments(points, max_gap_sec=SEGMENT_GAP_SECONDS)
    implausible_jumps = 0
    max_step_abs = 0.0
    max_step_pt: SamplePoint | None = None
    max_sudden_abs = 0.0
    max_sudden_pt: SamplePoint | None = None

    for seg in segments:
        for i in range(1, len(seg)):
            dt = seg[i].epoch_sec - seg[i - 1].epoch_sec
            diff = abs(seg[i].value - seg[i - 1].value)
            if dt <= 20.0 and diff >= IMPLAUSIBLE_JUMP_C:
                implausible_jumps += 1
                if diff > max_step_abs:
                    max_step_abs = diff
                    max_step_pt = seg[i]
            elif dt <= 30.0 and diff >= SUDDEN_CHANGE_C:
                if diff > max_sudden_abs:
                    max_sudden_abs = diff
                    max_sudden_pt = seg[i]

    if max_step_pt is not None:
        findings.append(
            CandidateFinding(
                finding_key=f"{device_id}:{sensor}:implausible_jump",
                category="diagnostic",
                finding_type="implausible_jump",
                sensor=sensor,
                severity="critical",
                title=f"Implausible temperature jump on {sensor} DS18B20",
                explanation=(
                    f"Detected {implausible_jumps} abrupt single-step jump(s) up to "
                    f"{max_step_abs:.2f} °C within <=20s (physical DS18B20 wiring/EMI fault indicator)."
                ),
                metric_value=round(max_step_abs, 2),
                baseline_value=IMPLAUSIBLE_JUMP_C,
                detected_at=max_step_pt.ts,
            )
        )
        checks.append(f"Implausible jump detected: max Δ{max_step_abs:.2f} °C.")
    else:
        checks.append("No implausible single-step jumps (>= 5.0 °C).")

    if max_sudden_pt is not None:
        findings.append(
            CandidateFinding(
                finding_key=f"{device_id}:{sensor}:sudden_change",
                category="anomaly",
                finding_type="sudden_change",
                sensor=sensor,
                severity="warning",
                title=f"Sudden temperature change on {sensor} sensor",
                explanation=(
                    f"Observed a rapid {max_sudden_abs:.2f} °C shift within <=30s on "
                    f"continuous {sensor} telemetry."
                ),
                metric_value=round(max_sudden_abs, 2),
                baseline_value=SUDDEN_CHANGE_C,
                detected_at=max_sudden_pt.ts,
            )
        )
        checks.append(f"Sudden step change observed: Δ{max_sudden_abs:.2f} °C.")
    else:
        checks.append("Step changes within normal thermal transition bounds.")

    # Frozen / abnormal stability check on trailing continuous segment
    latest_seg = segments[-1]
    frozen_detected = False
    if len(latest_seg) >= FROZEN_MIN_SAMPLES:
        run_val = latest_seg[-1].value
        run_count = 1
        run_start_ts = latest_seg[-1].ts
        for idx in range(len(latest_seg) - 2, -1, -1):
            if latest_seg[idx].value == run_val:
                run_count += 1
                run_start_ts = latest_seg[idx].ts
            else:
                break
        run_duration = (latest_seg[-1].ts - run_start_ts).total_seconds()

        # Check if the other sensor varied noticeably during the same frozen span
        other_span_ptp = 0.0
        other_in_window = [p.value for p in other_points if p.ts >= run_start_ts]
        if len(other_in_window) >= 6:
            other_span_ptp = max(other_in_window) - min(other_in_window)

        if run_count >= FROZEN_MIN_SAMPLES and run_duration >= FROZEN_MIN_SECONDS:
            frozen_detected = True
            findings.append(
                CandidateFinding(
                    finding_key=f"{device_id}:{sensor}:frozen_sensor",
                    category="diagnostic",
                    finding_type="frozen_sensor",
                    sensor=sensor,
                    severity="warning",
                    title=f"Abnormal constant/frozen {sensor} readings",
                    explanation=(
                        f"{sensor.capitalize()} DS18B20 reported exactly {run_val:.2f} °C for "
                        f"{run_count} consecutive samples ({run_duration / 60.0:.1f} min, 0.00 °C variance)"
                        + (
                            f" while the paired sensor varied by {other_span_ptp:.2f} °C."
                            if other_span_ptp >= 0.5
                            else "."
                        )
                    ),
                    metric_value=float(run_count),
                    baseline_value=float(FROZEN_MIN_SAMPLES),
                    detected_at=latest_seg[-1].ts,
                )
            )
            checks.append(
                f"Frozen reading suspect: {run_count} identical samples ({run_duration:.0f}s)."
            )
        else:
            checks.append("No frozen sensor condition (normal DS18B20 LSB quantization).")
    else:
        checks.append(
            f"Trailing segment has {len(latest_seg)} samples (<{FROZEN_MIN_SAMPLES} needed for freeze check)."
        )

    # Unexpected temperature fluctuations (rolling std vs DS18B20 noise floor + baseline)
    recent_window = latest_seg[-min(len(latest_seg), 20) :]
    recent_vals = [p.value for p in recent_window]
    recent_mean, recent_std = _mean_std(recent_vals)
    baseline_pts = points[:-len(recent_window)] if len(points) > len(recent_window) + 10 else points
    baseline_mean, baseline_std = _mean_std([p.value for p in baseline_pts])

    fluctuation_threshold = max(0.8, 2.5 * baseline_std)
    if recent_std >= fluctuation_threshold:
        findings.append(
            CandidateFinding(
                finding_key=f"{device_id}:{sensor}:unexpected_fluctuation",
                category="anomaly",
                finding_type="unexpected_fluctuation",
                sensor=sensor,
                severity="warning",
                title=f"Unexpected temperature fluctuations on {sensor} sensor",
                explanation=(
                    f"Trailing {len(recent_window)}-sample rolling σ={recent_std:.2f} °C "
                    f"exceeds threshold {fluctuation_threshold:.2f} °C (baseline σ={baseline_std:.2f} °C)."
                ),
                metric_value=round(recent_std, 2),
                baseline_value=round(baseline_std, 2),
                detected_at=recent_window[-1].ts,
            )
        )
        checks.append(f"Elevated fluctuation: rolling σ={recent_std:.2f} °C.")
    else:
        checks.append(f"Rolling volatility normal (σ={recent_std:.2f} °C).")

    # Unusual temperature increase (primarily critical on inside milk container)
    short_cutoff = latest_seg[-1].epoch_sec - 300.0
    short_pts = [p for p in latest_seg if p.epoch_sec >= short_cutoff]
    if len(short_pts) >= 6:
        short_slope, _, _ = _ols_slope_per_min(short_pts)
        mean_rise = recent_mean - baseline_mean
        if sensor == "inside" and (
            short_slope >= 0.25
            or (mean_rise >= max(1.5, 3.0 * baseline_std) and short_slope > 0.08)
        ):
            findings.append(
                CandidateFinding(
                    finding_key=f"{device_id}:{sensor}:unusual_increase",
                    category="anomaly",
                    finding_type="unusual_increase",
                    sensor=sensor,
                    severity="critical" if short_slope >= 0.4 or mean_rise >= 2.5 else "warning",
                    title="Unusual inside container temperature rise",
                    explanation=(
                        f"Inside temperature is rising at +{short_slope:.2f} °C/min "
                        f"(trailing mean {recent_mean:.2f} °C vs baseline {baseline_mean:.2f} °C)."
                    ),
                    metric_value=round(short_slope, 3),
                    baseline_value=round(baseline_mean, 2),
                    detected_at=short_pts[-1].ts,
                )
            )
            checks.append(f"Unusual inside rise detected (+{short_slope:.2f} °C/min).")
        else:
            checks.append(f"Short-term slope nominal ({short_slope:+.2f} °C/min).")

    # Potential sensor drift detection (long sustained monotonic trend)
    drift_suspected = False
    span_sec = points[-1].epoch_sec - points[0].epoch_sec
    if len(points) >= MIN_SAMPLES_DRIFT and span_sec >= MIN_DRIFT_SPAN_SEC:
        full_slope, _, r2 = _ols_slope_per_min(points)
        diffs = [points[i].value - points[i - 1].value for i in range(1, len(points)) if points[i].value != points[i - 1].value]
        if diffs:
            pos_ratio = sum(1 for d in diffs if d > 0) / len(diffs)
            neg_ratio = sum(1 for d in diffs if d < 0) / len(diffs)
            sign_consistency = max(pos_ratio, neg_ratio)
        else:
            sign_consistency = 0.0

        if abs(full_slope) >= 0.02 and r2 >= 0.65 and sign_consistency >= 0.70:
            drift_suspected = True
            findings.append(
                CandidateFinding(
                    finding_key=f"{device_id}:{sensor}:sensor_drift",
                    category="diagnostic",
                    finding_type="sensor_drift",
                    sensor=sensor,
                    severity="info",
                    title=f"Potential monotonic drift on {sensor} DS18B20",
                    explanation=(
                        f"Sustained {full_slope:+.3f} °C/min trend over {span_sec / 60.0:.1f} min "
                        f"(R²={r2:.2f}, directional consistency={sign_consistency:.0%}). "
                        "Verify whether this reflects ambient/process change or physical sensor drift."
                    ),
                    metric_value=round(full_slope, 4),
                    baseline_value=round(r2, 2),
                    detected_at=points[-1].ts,
                )
            )
            checks.append(f"Sustained monotonic drift signal ({full_slope:+.3f} °C/min, R²={r2:.2f}).")
        else:
            checks.append("No monotonic drift pattern observed.")
    else:
        checks.append(
            f"Drift check requires >={MIN_SAMPLES_DRIFT} samples over >={MIN_DRIFT_SPAN_SEC / 60:.0f} min."
        )

    # Repeated missing / offline readings
    missing_ratio = (missing_count / total_rows) if total_rows > 0 else 0.0
    if missing_count >= 3 or missing_ratio > 0.10:
        findings.append(
            CandidateFinding(
                finding_key=f"{device_id}:{sensor}:missing_telemetry",
                category="diagnostic",
                finding_type="missing_telemetry",
                sensor=sensor,
                severity="warning" if missing_ratio < 0.3 else "critical",
                title=f"Repeated missing/offline readings on {sensor} sensor",
                explanation=(
                    f"{missing_count} of {total_rows} hardware packets ({missing_ratio:.1%}) "
                    f"had offline or null {sensor} temperature values."
                ),
                metric_value=float(missing_count),
                baseline_value=round(missing_ratio * 100.0, 1),
                detected_at=points[-1].ts,
            )
        )
        checks.append(f"Missing/offline packets: {missing_count} ({missing_ratio:.1%}).")
    else:
        checks.append(f"Sensor availability high ({missing_count} missing/offline).")

    health: Literal["healthy", "degraded", "fault"] = "healthy"
    if any(f.severity == "critical" for f in findings):
        health = "fault"
    elif any(f.severity == "warning" for f in findings) or drift_suspected:
        health = "degraded"

    summary = (
        f"{sensor.capitalize()} DS18B20 operating nominally across {len(points)} valid readings."
        if health == "healthy"
        else f"{sensor.capitalize()} DS18B20 flagged {len(findings)} diagnostic/anomaly condition(s)."
    )

    return (
        SensorDiagnosticOut(
            sensor=sensor,
            health=health,
            valid_samples=len(points),
            missing_or_offline_count=missing_count,
            frozen_detected=frozen_detected,
            implausible_jump_count=implausible_jumps,
            drift_suspected=drift_suspected,
            summary=summary,
            checks=checks,
        ),
        findings,
    )


def _analyze_cooling_performance(
    inside_pts: list[SamplePoint],
    outside_pts: list[SamplePoint],
    inside_max_threshold_c: float,
) -> CoolingPerformanceOut:
    if len(inside_pts) < MIN_SAMPLES_ANOMALY or len(outside_pts) < MIN_SAMPLES_ANOMALY:
        return CoolingPerformanceOut(
            status="insufficient_data",
            inside_outside_delta_c=None,
            mean_delta_c=None,
            inside_rate_c_per_min=None,
            outside_rate_c_per_min=None,
            cooling_trend="insufficient_data",
            avg_recovery_minutes=None,
            recovery_events=[],
            methodology_note=COOLING_METHODOLOGY_NOTE,
        )

    # Pair nearest-timestamp points within 10s for delta-T calculations
    deltas: list[float] = []
    j = 0
    for inp in inside_pts:
        while j + 1 < len(outside_pts) and abs(outside_pts[j + 1].epoch_sec - inp.epoch_sec) <= abs(outside_pts[j].epoch_sec - inp.epoch_sec):
            j += 1
        if abs(outside_pts[j].epoch_sec - inp.epoch_sec) <= 10.0:
            deltas.append(outside_pts[j].value - inp.value)

    latest_delta = round(deltas[-1], 2) if deltas else None
    mean_delta = round(sum(deltas) / len(deltas), 2) if deltas else None

    in_segs = _split_continuous_segments(inside_pts)
    out_segs = _split_continuous_segments(outside_pts)

    in_recent = [p for p in in_segs[-1] if p.epoch_sec >= in_segs[-1][-1].epoch_sec - 300.0]
    out_recent = [p for p in out_segs[-1] if p.epoch_sec >= out_segs[-1][-1].epoch_sec - 300.0]

    in_rate = _ols_slope_per_min(in_recent)[0] if len(in_recent) >= 3 else 0.0
    out_rate = _ols_slope_per_min(out_recent)[0] if len(out_recent) >= 3 else 0.0

    if in_rate <= -0.05:
        trend: Literal["cooling", "warming", "steady"] = "cooling"
    elif in_rate >= 0.05:
        trend = "warming"
    else:
        trend = "steady"

    # Historical temperature recovery event detection
    recovery_events: list[RecoveryEventOut] = []
    baseline_window_min = inside_pts[0].value
    in_excursion = False
    excursion_start_ts = inside_pts[0].ts
    peak_val = inside_pts[0].value
    peak_ts = inside_pts[0].ts
    excursion_baseline = baseline_window_min

    for idx, pt in enumerate(inside_pts):
        if not in_excursion:
            recent_slice = [p.value for p in inside_pts[max(0, idx - 12) : idx + 1]]
            local_min = min(recent_slice)
            if (pt.value - local_min >= 0.8) or (
                pt.value > inside_max_threshold_c and local_min <= inside_max_threshold_c
            ):
                in_excursion = True
                excursion_baseline = local_min
                excursion_start_ts = pt.ts
                peak_val = pt.value
                peak_ts = pt.ts
        else:
            if pt.value > peak_val:
                peak_val = pt.value
                peak_ts = pt.ts
            target = max(excursion_baseline + 0.25, inside_max_threshold_c)
            if pt.value <= target and (peak_val - pt.value) >= 0.5:
                rec_min = (pt.ts - peak_ts).total_seconds() / 60.0
                cool_rate = (pt.value - peak_val) / rec_min if rec_min > 0 else 0.0
                recovery_events.append(
                    RecoveryEventOut(
                        started_at=to_utc_iso(excursion_start_ts) or "",
                        peak_at=to_utc_iso(peak_ts) or "",
                        recovered_at=to_utc_iso(pt.ts),
                        peak_temperature_c=round(peak_val, 2),
                        baseline_temperature_c=round(excursion_baseline, 2),
                        recovery_minutes=round(rec_min, 2),
                        cooling_rate_c_per_min=round(cool_rate, 3),
                        status="recovered",
                    )
                )
                in_excursion = False

    if in_excursion:
        recovery_events.append(
            RecoveryEventOut(
                started_at=to_utc_iso(excursion_start_ts) or "",
                peak_at=to_utc_iso(peak_ts) or "",
                recovered_at=None,
                peak_temperature_c=round(peak_val, 2),
                baseline_temperature_c=round(excursion_baseline, 2),
                recovery_minutes=None,
                cooling_rate_c_per_min=None,
                status="recovering",
            )
        )

    completed_times = [e.recovery_minutes for e in recovery_events if e.recovery_minutes is not None]
    avg_rec = round(sum(completed_times) / len(completed_times), 2) if completed_times else None

    return CoolingPerformanceOut(
        status="available",
        inside_outside_delta_c=latest_delta,
        mean_delta_c=mean_delta,
        inside_rate_c_per_min=round(in_rate, 3),
        outside_rate_c_per_min=round(out_rate, 3),
        cooling_trend=trend,
        avg_recovery_minutes=avg_rec,
        recovery_events=recovery_events[-10:],
        methodology_note=COOLING_METHODOLOGY_NOTE,
    )


def _forecast_sensor(
    device_id: str,
    sensor: Literal["inside", "outside"],
    points: list[SamplePoint],
    max_threshold_c: float,
    min_threshold_c: float | None,
) -> tuple[SensorForecastOut, CandidateFinding | None]:
    segments = _split_continuous_segments(points, max_gap_sec=120.0)
    if not segments:
        return (
            SensorForecastOut(
                sensor=sensor,
                status="insufficient_data",
                reason=f"No valid {sensor} hardware samples available.",
                horizon_minutes=30,
            ),
            None,
        )

    latest_seg = segments[-1]
    cutoff = latest_seg[-1].epoch_sec - 1800.0  # trailing 30 min continuous window
    window_pts = [p for p in latest_seg if p.epoch_sec >= cutoff]
    span_sec = window_pts[-1].epoch_sec - window_pts[0].epoch_sec if len(window_pts) >= 2 else 0.0

    if len(window_pts) < MIN_SAMPLES_FORECAST or span_sec < MIN_FORECAST_SPAN_SEC:
        return (
            SensorForecastOut(
                sensor=sensor,
                status="insufficient_data",
                reason=(
                    f"Need at least {MIN_SAMPLES_FORECAST} continuous samples spanning "
                    f">={MIN_FORECAST_SPAN_SEC:.0f}s (currently {len(window_pts)} samples, "
                    f"{span_sec:.0f}s)."
                ),
                horizon_minutes=30,
            ),
            None,
        )

    horizons = [5, 10, 15, 30]
    slope, max_uncertainty, forecast_pts = _weighted_ols_forecast(window_pts, horizons)

    latest_val = window_pts[-1].value
    crossing_min: float | None = None
    crossing_dir: Literal["above_max", "below_min", "none"] = "none"
    threshold_ref: float | None = max_threshold_c

    if slope > 1e-4 and latest_val <= max_threshold_c:
        est_min = (max_threshold_c - latest_val) / slope
        if 0.0 < est_min <= 30.0:
            crossing_min = round(est_min, 1)
            crossing_dir = "above_max"
            threshold_ref = max_threshold_c
    elif min_threshold_c is not None and slope < -1e-4 and latest_val >= min_threshold_c:
        est_min = (min_threshold_c - latest_val) / slope
        if 0.0 < est_min <= 30.0:
            crossing_min = round(est_min, 1)
            crossing_dir = "below_min"
            threshold_ref = min_threshold_c

    predictive_finding: CandidateFinding | None = None
    if crossing_min is not None and sensor == "inside":
        predictive_finding = CandidateFinding(
            finding_key=f"{device_id}:{sensor}:forecast_threshold_crossing:{crossing_dir}",
            category="predictive_warning",
            finding_type="forecast_threshold_crossing",
            sensor=sensor,
            severity="warning",
            title=f"Predicted {sensor} threshold crossing in ~{crossing_min:.1f} min",
            explanation=(
                f"Projected {sensor} trend ({slope:+.3f} °C/min from {latest_val:.2f} °C) "
                f"may cross {threshold_ref:.1f} °C within ~{crossing_min:.1f} min (±{max_uncertainty:.2f} °C 95% PI)."
            ),
            metric_value=crossing_min,
            baseline_value=threshold_ref,
            detected_at=window_pts[-1].ts,
        )

    return (
        SensorForecastOut(
            sensor=sensor,
            status="available",
            horizon_minutes=30,
            slope_c_per_min=slope,
            uncertainty_c=max_uncertainty,
            threshold_c=threshold_ref,
            threshold_crossing_minutes=crossing_min,
            threshold_crossing_direction=crossing_dir,
            points=forecast_pts,
        ),
        predictive_finding,
    )


def _serialize_finding(row: IntelligenceFindingModel) -> IntelligenceFindingOut:
    return IntelligenceFindingOut(
        id=row.id,
        finding_key=row.finding_key,
        device_id=row.device_id,
        data_source="HARDWARE",
        category=row.category,  # type: ignore[arg-type]
        finding_type=row.finding_type,
        sensor=row.sensor,  # type: ignore[arg-type]
        severity=row.severity,  # type: ignore[arg-type]
        title=row.title,
        explanation=row.explanation,
        metric_value=row.metric_value,
        baseline_value=row.baseline_value,
        algorithm_version=row.algorithm_version,
        detected_at=to_utc_iso(row.detected_at) or "",
        last_seen_at=to_utc_iso(row.last_seen_at) or "",
        acknowledged=row.acknowledged,
        acknowledged_at=to_utc_iso(row.acknowledged_at),
    )


def _sync_findings(
    db: Session,
    device_id: str,
    candidates: list[CandidateFinding],
) -> None:
    now = utc_now_naive()
    cooldown = timedelta(minutes=15)

    for cand in candidates:
        existing_unack = db.scalar(
            select(IntelligenceFindingModel)
            .where(
                IntelligenceFindingModel.device_id == device_id,
                IntelligenceFindingModel.finding_key == cand.finding_key,
                IntelligenceFindingModel.acknowledged.is_(False),
            )
            .order_by(desc(IntelligenceFindingModel.last_seen_at))
            .limit(1)
        )
        if existing_unack is not None:
            existing_unack.severity = cand.severity
            existing_unack.title = cand.title
            existing_unack.explanation = cand.explanation
            existing_unack.metric_value = cand.metric_value
            existing_unack.baseline_value = cand.baseline_value
            existing_unack.algorithm_version = ALGORITHM_VERSION
            existing_unack.last_seen_at = now
            continue

        recent_ack = db.scalar(
            select(IntelligenceFindingModel)
            .where(
                IntelligenceFindingModel.device_id == device_id,
                IntelligenceFindingModel.finding_key == cand.finding_key,
                IntelligenceFindingModel.acknowledged.is_(True),
            )
            .order_by(desc(IntelligenceFindingModel.last_seen_at))
            .limit(1)
        )
        if recent_ack is not None and (now - recent_ack.last_seen_at) < cooldown:
            continue

        db.add(
            IntelligenceFindingModel(
                finding_key=cand.finding_key,
                device_id=device_id,
                data_source="HARDWARE",
                category=cand.category,
                finding_type=cand.finding_type,
                sensor=cand.sensor,
                severity=cand.severity,
                title=cand.title,
                explanation=cand.explanation,
                metric_value=cand.metric_value,
                baseline_value=cand.baseline_value,
                algorithm_version=ALGORITHM_VERSION,
                detected_at=cand.detected_at,
                last_seen_at=now,
                acknowledged=False,
                acknowledged_at=None,
            )
        )

    if candidates:
        db.commit()


def evaluate_device_intelligence(
    db: Session,
    device_id: str,
    hours: int = 24,
    inside_min_threshold_c: float = 2.0,
    inside_max_threshold_c: float = 6.0,
    outside_max_threshold_c: float = 35.0,
    persist_findings: bool = True,
) -> IntelligenceSummaryOut:
    """
    Analyze validated HARDWARE telemetry from MySQL/SQLAlchemy strictly separated
    from any simulated data, persisting verified findings without duplicates.
    """
    cutoff = utc_now_naive() - timedelta(hours=hours)
    rows = db.scalars(
        select(TelemetryReadingModel)
        .where(
            TelemetryReadingModel.device_id == device_id,
            TelemetryReadingModel.source == "HARDWARE",
            TelemetryReadingModel.reading_timestamp >= cutoff,
        )
        .order_by(TelemetryReadingModel.reading_timestamp.asc())
    ).all()

    assessment, inside_pts, outside_pts, in_missing, out_missing, gaps = _assess_data(
        device_id, rows
    )

    candidates: list[CandidateFinding] = []
    if gaps:
        latest_gap_start, latest_gap_end, latest_gap_sec = gaps[-1]
        max_gap_sec = max(g[2] for g in gaps)
        candidates.append(
            CandidateFinding(
                finding_key=f"{device_id}:system:communication_interruption:{int(latest_gap_end.timestamp())}",
                category="diagnostic",
                finding_type="communication_interruption",
                sensor="system",
                severity="warning" if max_gap_sec < 300 else "critical",
                title="ESP32 telemetry communication gap detected",
                explanation=(
                    f"Detected {len(gaps)} telemetry gap(s) exceeding 3x median cadence "
                    f"(latest gap {latest_gap_sec:.0f}s from {to_utc_iso(latest_gap_start)} to "
                    f"{to_utc_iso(latest_gap_end)}; max gap {max_gap_sec:.0f}s)."
                ),
                metric_value=round(max_gap_sec, 1),
                baseline_value=assessment.median_interval_seconds,
                detected_at=latest_gap_end,
            )
        )

    in_diag, in_findings = _analyze_sensor(
        device_id, "inside", inside_pts, outside_pts, in_missing, len(rows)
    )
    out_diag, out_findings = _analyze_sensor(
        device_id, "outside", outside_pts, inside_pts, out_missing, len(rows)
    )
    candidates.extend(in_findings)
    candidates.extend(out_findings)

    cooling = _analyze_cooling_performance(inside_pts, outside_pts, inside_max_threshold_c)

    inside_forecast, in_pred_finding = _forecast_sensor(
        device_id,
        "inside",
        inside_pts,
        max_threshold_c=inside_max_threshold_c,
        min_threshold_c=inside_min_threshold_c,
    )
    outside_forecast, _ = _forecast_sensor(
        device_id,
        "outside",
        outside_pts,
        max_threshold_c=outside_max_threshold_c,
        min_threshold_c=None,
    )
    if in_pred_finding is not None:
        candidates.append(in_pred_finding)

    if persist_findings:
        _sync_findings(db, device_id, candidates)

    all_findings = db.scalars(
        select(IntelligenceFindingModel)
        .where(
            IntelligenceFindingModel.device_id == device_id,
            IntelligenceFindingModel.data_source == "HARDWARE",
        )
        .order_by(desc(IntelligenceFindingModel.last_seen_at))
        .limit(100)
    ).all()

    active = [_serialize_finding(f) for f in all_findings if not f.acknowledged]
    historical = [_serialize_finding(f) for f in all_findings]

    if not assessment.sufficient_for_anomalies:
        overall: Literal["normal", "attention", "critical", "insufficient_data"] = "insufficient_data"
    elif any(f.severity == "critical" for f in active) or any(
        d.health == "fault" for d in (in_diag, out_diag)
    ):
        overall = "critical"
    elif active or any(d.health == "degraded" for d in (in_diag, out_diag)):
        overall = "attention"
    else:
        overall = "normal"

    return IntelligenceSummaryOut(
        device_id=device_id,
        algorithm_version=ALGORITHM_VERSION,
        analyzed_at=to_utc_iso(utc_now_naive()) or "",
        overall_status=overall,
        calibration_disclaimer=CALIBRATION_DISCLAIMER,
        forecast_disclaimer=FORECAST_DISCLAIMER,
        assessment=assessment,
        sensor_diagnostics=[in_diag, out_diag],
        cooling_performance=cooling,
        inside_forecast=inside_forecast,
        outside_forecast=outside_forecast,
        active_findings=active,
        historical_findings=historical,
    )


def list_intelligence_findings(
    db: Session,
    device_id: str,
    limit: int = 100,
) -> list[IntelligenceFindingOut]:
    rows = db.scalars(
        select(IntelligenceFindingModel)
        .where(
            IntelligenceFindingModel.device_id == device_id,
            IntelligenceFindingModel.data_source == "HARDWARE",
        )
        .order_by(desc(IntelligenceFindingModel.last_seen_at))
        .limit(limit)
    ).all()
    return [_serialize_finding(row) for row in rows]


def acknowledge_finding(db: Session, finding_id: int) -> IntelligenceFindingOut | None:
    row = db.get(IntelligenceFindingModel, finding_id)
    if row is None:
        return None
    if not row.acknowledged:
        row.acknowledged = True
        row.acknowledged_at = utc_now_naive()
        db.commit()
        db.refresh(row)
    return _serialize_finding(row)


def acknowledge_all_findings(db: Session, device_id: str) -> int:
    rows = db.scalars(
        select(IntelligenceFindingModel).where(
            IntelligenceFindingModel.device_id == device_id,
            IntelligenceFindingModel.acknowledged.is_(False),
        )
    ).all()
    now = utc_now_naive()
    for row in rows:
        row.acknowledged = True
        row.acknowledged_at = now
    if rows:
        db.commit()
    return len(rows)
