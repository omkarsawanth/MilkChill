from datetime import datetime

from sqlalchemy import Boolean, DateTime, Float, Index, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


class TelemetryReadingModel(Base):
    __tablename__ = "telemetry_readings"
    __table_args__ = (
        Index("idx_telemetry_device_time", "device_id", "reading_timestamp"),
        Index("idx_telemetry_timestamp", "reading_timestamp"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    device_id: Mapped[str] = mapped_column(String(64), nullable=False)
    inside_temperature: Mapped[float | None] = mapped_column(Float, nullable=True)
    outside_temperature: Mapped[float | None] = mapped_column(Float, nullable=True)
    inside_sensor_status: Mapped[str] = mapped_column(String(16), nullable=False)
    outside_sensor_status: Mapped[str] = mapped_column(String(16), nullable=False)
    reading_timestamp: Mapped[datetime] = mapped_column(DateTime(timezone=False), nullable=False)
    received_at: Mapped[datetime] = mapped_column(DateTime(timezone=False), nullable=False)
    source: Mapped[str] = mapped_column(String(16), nullable=False, default="HARDWARE")


class DeviceStatusModel(Base):
    __tablename__ = "device_status"

    device_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    last_heartbeat: Mapped[datetime | None] = mapped_column(DateTime(timezone=False), nullable=True)
    inside_sensor_status: Mapped[str] = mapped_column(String(16), nullable=False, default="offline")
    outside_sensor_status: Mapped[str] = mapped_column(String(16), nullable=False, default="offline")
    seen_valid_inside: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    seen_valid_outside: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    hardware_ready: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    last_inside_temperature: Mapped[float | None] = mapped_column(Float, nullable=True)
    last_outside_temperature: Mapped[float | None] = mapped_column(Float, nullable=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=False), nullable=False)


class IntelligenceFindingModel(Base):
    __tablename__ = "intelligence_findings"
    __table_args__ = (
        Index("idx_findings_device_ack", "device_id", "acknowledged"),
        Index("idx_findings_key", "finding_key"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    finding_key: Mapped[str] = mapped_column(String(128), nullable=False)
    device_id: Mapped[str] = mapped_column(String(64), nullable=False)
    data_source: Mapped[str] = mapped_column(String(16), nullable=False, default="HARDWARE")
    category: Mapped[str] = mapped_column(String(32), nullable=False)
    finding_type: Mapped[str] = mapped_column(String(64), nullable=False)
    sensor: Mapped[str] = mapped_column(String(16), nullable=False)
    severity: Mapped[str] = mapped_column(String(16), nullable=False)
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    explanation: Mapped[str] = mapped_column(Text, nullable=False)
    metric_value: Mapped[float | None] = mapped_column(Float, nullable=True)
    baseline_value: Mapped[float | None] = mapped_column(Float, nullable=True)
    algorithm_version: Mapped[str] = mapped_column(String(32), nullable=False)
    detected_at: Mapped[datetime] = mapped_column(DateTime(timezone=False), nullable=False)
    last_seen_at: Mapped[datetime] = mapped_column(DateTime(timezone=False), nullable=False)
    acknowledged: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    acknowledged_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=False), nullable=True)
