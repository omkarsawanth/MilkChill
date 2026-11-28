from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import DeviceStatusModel, TelemetryReadingModel
from app.schemas import (
    DeviceStatusOut,
    TelemetryIngestRequest,
    TelemetryReadingOut,
    to_utc_iso,
)


def utc_now_naive() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def is_heartbeat_online(
    last_heartbeat: datetime | None,
    timeout_seconds: int,
    reference_utc_naive: datetime | None = None,
) -> bool:
    if last_heartbeat is None:
        return False
    now = reference_utc_naive or utc_now_naive()
    return (now - last_heartbeat).total_seconds() <= timeout_seconds


def serialize_reading(row: TelemetryReadingModel) -> TelemetryReadingOut:
    ts_utc = row.reading_timestamp.replace(tzinfo=timezone.utc)
    return TelemetryReadingOut(
        id=f"hw-{row.id}",
        device_id=row.device_id,
        inside_temperature=row.inside_temperature,
        outside_temperature=row.outside_temperature,
        inside_sensor_status="online" if row.inside_sensor_status == "online" else "offline",
        outside_sensor_status="online" if row.outside_sensor_status == "online" else "offline",
        timestamp=to_utc_iso(row.reading_timestamp) or "",
        received_at=to_utc_iso(row.received_at) or "",
        source="HARDWARE",
        epoch_ms=int(ts_utc.timestamp() * 1000),
    )


def serialize_device_status(
    row: DeviceStatusModel | None,
    device_id: str,
    timeout_seconds: int,
    reference_utc_naive: datetime | None = None,
) -> DeviceStatusOut:
    if row is None:
        return DeviceStatusOut(
            device_id=device_id,
            esp32_online=False,
            hardware_ready=False,
            data_source="OFFLINE",
            seen_valid_inside=False,
            seen_valid_outside=False,
            inside_sensor_status="offline",
            outside_sensor_status="offline",
            last_inside_temperature=None,
            last_outside_temperature=None,
            last_heartbeat=None,
            heartbeat_timeout_seconds=timeout_seconds,
        )

    online = is_heartbeat_online(row.last_heartbeat, timeout_seconds, reference_utc_naive)
    hardware_active = online and row.hardware_ready

    return DeviceStatusOut(
        device_id=row.device_id,
        esp32_online=online,
        hardware_ready=row.hardware_ready,
        data_source="HARDWARE" if hardware_active else "OFFLINE",
        seen_valid_inside=row.seen_valid_inside,
        seen_valid_outside=row.seen_valid_outside,
        inside_sensor_status=(
            "online" if online and row.inside_sensor_status == "online" else "offline"
        ),
        outside_sensor_status=(
            "online" if online and row.outside_sensor_status == "online" else "offline"
        ),
        last_inside_temperature=row.last_inside_temperature,
        last_outside_temperature=row.last_outside_temperature,
        last_heartbeat=to_utc_iso(row.last_heartbeat),
        heartbeat_timeout_seconds=timeout_seconds,
    )


def ingest_telemetry(
    db: Session,
    payload: TelemetryIngestRequest,
    timeout_seconds: int,
) -> tuple[TelemetryReadingOut, DeviceStatusOut]:
    now = utc_now_naive()
    reading_dt = payload.parsed_utc_naive_timestamp()

    reading = TelemetryReadingModel(
        device_id=payload.device_id,
        inside_temperature=payload.inside_temperature,
        outside_temperature=payload.outside_temperature,
        inside_sensor_status=payload.inside_sensor_status,
        outside_sensor_status=payload.outside_sensor_status,
        reading_timestamp=reading_dt,
        received_at=now,
        source="HARDWARE",
    )
    db.add(reading)

    device = db.get(DeviceStatusModel, payload.device_id)
    if device is None:
        device = DeviceStatusModel(
            device_id=payload.device_id,
            last_heartbeat=now,
            inside_sensor_status=payload.inside_sensor_status,
            outside_sensor_status=payload.outside_sensor_status,
            seen_valid_inside=False,
            seen_valid_outside=False,
            hardware_ready=False,
            last_inside_temperature=None,
            last_outside_temperature=None,
            updated_at=now,
        )
        db.add(device)

    valid_inside = (
        payload.inside_sensor_status == "online" and payload.inside_temperature is not None
    )
    valid_outside = (
        payload.outside_sensor_status == "online" and payload.outside_temperature is not None
    )

    device.last_heartbeat = now
    device.inside_sensor_status = payload.inside_sensor_status
    device.outside_sensor_status = payload.outside_sensor_status
    device.seen_valid_inside = device.seen_valid_inside or valid_inside
    device.seen_valid_outside = device.seen_valid_outside or valid_outside
    # ESP32 is considered ready for hardware mode only after valid readings from BOTH sensors.
    device.hardware_ready = device.seen_valid_inside and device.seen_valid_outside

    if valid_inside:
        device.last_inside_temperature = payload.inside_temperature
    if valid_outside:
        device.last_outside_temperature = payload.outside_temperature
    device.updated_at = now

    db.commit()
    db.refresh(reading)
    db.refresh(device)

    return (
        serialize_reading(reading),
        serialize_device_status(device, payload.device_id, timeout_seconds, now),
    )


def get_device_status(
    db: Session,
    device_id: str,
    timeout_seconds: int,
) -> DeviceStatusOut:
    row = db.get(DeviceStatusModel, device_id)
    return serialize_device_status(row, device_id, timeout_seconds)


def get_telemetry_history(
    db: Session,
    device_id: str,
    hours: int = 24,
    limit: int = 1000,
) -> list[TelemetryReadingOut]:
    cutoff = utc_now_naive() - timedelta(hours=hours)
    stmt = (
        select(TelemetryReadingModel)
        .where(
            TelemetryReadingModel.device_id == device_id,
            TelemetryReadingModel.reading_timestamp >= cutoff,
        )
        .order_by(TelemetryReadingModel.reading_timestamp.asc())
        .limit(limit)
    )
    rows = db.scalars(stmt).all()
    return [serialize_reading(row) for row in rows]
