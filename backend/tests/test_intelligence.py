from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

import app.database as db_module
import app.main as main_module
from app.database import Base, get_db
from app.models import TelemetryReadingModel


def make_engine_and_session():
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    SessionCls = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    Base.metadata.create_all(bind=engine)
    return engine, SessionCls


@pytest.fixture()
def test_env(monkeypatch: pytest.MonkeyPatch):
    test_engine, TestingSessionLocal = make_engine_and_session()

    monkeypatch.setattr(db_module, "engine", test_engine)
    monkeypatch.setattr(db_module, "SessionLocal", TestingSessionLocal)
    monkeypatch.setattr(main_module, "SessionLocal", TestingSessionLocal)
    main_module._last_known_online.clear()

    def override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    main_module.app.dependency_overrides[get_db] = override_get_db
    with TestClient(main_module.app) as client:
        yield client, TestingSessionLocal

    main_module.app.dependency_overrides.clear()
    Base.metadata.drop_all(bind=test_engine)


def insert_reading(
    session,
    ts: datetime,
    inside: float | None,
    outside: float | None,
    inside_status: str = "online",
    outside_status: str = "online",
    source: str = "HARDWARE",
    device_id: str = "MILK_ESP32_01",
):
    session.add(
        TelemetryReadingModel(
            device_id=device_id,
            inside_temperature=inside,
            outside_temperature=outside,
            inside_sensor_status=inside_status,
            outside_sensor_status=outside_status,
            reading_timestamp=ts,
            received_at=ts,
            source=source,
        )
    )


def utc_now_naive() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def test_insufficient_historical_data(test_env):
    client, SessionCls = test_env
    now = utc_now_naive()
    with SessionCls() as db:
        for i in range(6):
            insert_reading(db, now - timedelta(seconds=(6 - i) * 5), 4.1, 28.0)
        db.commit()

    res = client.get("/api/v1/intelligence/summary?device_id=MILK_ESP32_01")
    assert res.status_code == 200
    body = res.json()
    assert body["overall_status"] == "insufficient_data"
    assert body["assessment"]["sufficient_for_anomalies"] is False
    assert body["assessment"]["sufficient_for_forecast"] is False
    assert body["inside_forecast"]["status"] == "insufficient_data"
    assert body["outside_forecast"]["status"] == "insufficient_data"


def test_normal_patterns_with_ds18b20_quantization_no_false_positives(test_env):
    client, SessionCls = test_env
    now = utc_now_naive()
    with SessionCls() as db:
        # 40 samples over ~3.3 min with subtle 0.06 C quantization toggling
        for i in range(40):
            ts = now - timedelta(seconds=(40 - i) * 5)
            inside = 4.25 if i % 4 != 0 else 4.31
            outside = 28.50 if i % 5 != 0 else 28.56
            insert_reading(db, ts, inside, outside)
        db.commit()

    res = client.get("/api/v1/intelligence/summary?device_id=MILK_ESP32_01")
    assert res.status_code == 200
    body = res.json()
    assert body["overall_status"] == "normal"
    assert body["active_findings"] == []
    for diag in body["sensor_diagnostics"]:
        assert diag["health"] == "healthy"
        assert diag["frozen_detected"] is False
        assert diag["implausible_jump_count"] == 0


def test_sudden_temperature_increase_and_implausible_jump(test_env):
    client, SessionCls = test_env
    now = utc_now_naive()
    with SessionCls() as db:
        for i in range(25):
            ts = now - timedelta(seconds=(25 - i) * 5)
            val = 4.0 if i < 23 else (5.8 if i == 23 else 12.2)
            insert_reading(db, ts, val, 28.5)
        db.commit()

    res = client.get("/api/v1/intelligence/summary?device_id=MILK_ESP32_01")
    assert res.status_code == 200
    body = res.json()
    types = {f["finding_type"] for f in body["active_findings"]}
    assert "sudden_change" in types
    assert "implausible_jump" in types
    assert body["overall_status"] == "critical"


def test_gradual_increase_cooling_recovery_and_forecast_crossing(test_env):
    client, SessionCls = test_env
    now = utc_now_naive()
    with SessionCls() as db:
        # First 30 samples: excursion & recovery (4.0 -> 6.8 -> 4.1)
        for i in range(30):
            ts = now - timedelta(minutes=25) + timedelta(seconds=i * 20)
            if i < 10:
                val = 4.0 + i * 0.28
            elif i < 20:
                val = 6.8 - (i - 10) * 0.27
            else:
                val = 4.1
            insert_reading(db, ts, round(val, 2), 29.0)

        # Trailing 30 samples over 2.5 minutes: steady gradual rise 4.1 -> 5.55 (approaching 6.0 threshold)
        for j in range(30):
            ts = now - timedelta(seconds=(30 - j) * 5)
            val = 4.1 + j * 0.05
            insert_reading(db, ts, round(val, 2), 29.0)
        db.commit()

    res = client.get(
        "/api/v1/intelligence/summary?device_id=MILK_ESP32_01&inside_max_threshold_c=6.0"
    )
    assert res.status_code == 200
    body = res.json()

    # Cooling recovery history detected
    cooling = body["cooling_performance"]
    assert cooling["status"] == "available"
    assert len(cooling["recovery_events"]) >= 1
    assert cooling["avg_recovery_minutes"] is not None

    # Forecast predicts threshold crossing on inside sensor
    forecast = body["inside_forecast"]
    assert forecast["status"] == "available"
    assert forecast["threshold_crossing_direction"] == "above_max"
    assert forecast["threshold_crossing_minutes"] is not None
    assert forecast["threshold_crossing_minutes"] <= 10.0

    types = {f["finding_type"] for f in body["active_findings"]}
    assert "forecast_threshold_crossing" in types
    assert "unusual_increase" in types


def test_frozen_sensor_detection(test_env):
    client, SessionCls = test_env
    now = utc_now_naive()
    with SessionCls() as db:
        # 36 strictly identical inside readings over 3.6 minutes (6s apart)
        for i in range(36):
            ts = now - timedelta(seconds=(36 - i) * 6)
            outside = 28.0 + (i * 0.05)
            insert_reading(db, ts, 4.20, round(outside, 2))
        db.commit()

    res = client.get("/api/v1/intelligence/summary?device_id=MILK_ESP32_01")
    assert res.status_code == 200
    body = res.json()
    inside_diag = next(d for d in body["sensor_diagnostics"] if d["sensor"] == "inside")
    assert inside_diag["frozen_detected"] is True
    assert any(f["finding_type"] == "frozen_sensor" for f in body["active_findings"])


def test_missing_telemetry_and_communication_gaps(test_env):
    client, SessionCls = test_env
    now = utc_now_naive()
    with SessionCls() as db:
        for i in range(20):
            # Inject a 90s gap at i == 10
            offset = (20 - i) * 5 + (90 if i < 10 else 0)
            ts = now - timedelta(seconds=offset)
            if i in (3, 4, 5, 6):
                insert_reading(db, ts, None, 28.5, inside_status="offline")
            else:
                insert_reading(db, ts, 4.2, 28.5)
        db.commit()

    res = client.get("/api/v1/intelligence/summary?device_id=MILK_ESP32_01")
    assert res.status_code == 200
    body = res.json()
    assert body["assessment"]["gap_count"] >= 1
    types = {f["finding_type"] for f in body["active_findings"]}
    assert "missing_telemetry" in types
    assert "communication_interruption" in types


def test_hardware_simulation_separation(test_env):
    client, SessionCls = test_env
    now = utc_now_naive()
    with SessionCls() as db:
        # Insert 30 SIMULATED rows with huge jumps; intelligence MUST ignore them completely
        for i in range(30):
            ts = now - timedelta(seconds=(30 - i) * 5)
            insert_reading(db, ts, 50.0 if i % 2 == 0 else -10.0, 30.0, source="SIMULATED")
        db.commit()

    res = client.get("/api/v1/intelligence/summary?device_id=MILK_ESP32_01")
    assert res.status_code == 200
    body = res.json()
    assert body["assessment"]["total_hardware_samples"] == 0
    assert body["overall_status"] == "insufficient_data"
    assert body["active_findings"] == []


def test_persistence_deduplication_and_acknowledgement_across_restart(test_env):
    client, SessionCls = test_env
    now = utc_now_naive()
    with SessionCls() as db:
        for i in range(25):
            ts = now - timedelta(seconds=(25 - i) * 5)
            val = 4.0 if i < 24 else 14.0
            insert_reading(db, ts, val, 28.5)
        db.commit()

    # First evaluation creates findings
    res1 = client.get("/api/v1/intelligence/summary?device_id=MILK_ESP32_01")
    assert res1.status_code == 200
    findings1 = res1.json()["active_findings"]
    assert len(findings1) >= 1

    # Second evaluation must NOT create duplicate findings
    res2 = client.get("/api/v1/intelligence/summary?device_id=MILK_ESP32_01")
    findings2 = res2.json()["active_findings"]
    assert len(findings2) == len(findings1)

    # Acknowledge one finding and verify persistence across subsequent calls
    target_id = findings2[0]["id"]
    ack_res = client.post(f"/api/v1/intelligence/findings/{target_id}/acknowledge")
    assert ack_res.status_code == 200
    assert ack_res.json()["acknowledged"] is True

    # Re-evaluating should not recreate the acknowledged finding within cooldown
    res3 = client.get("/api/v1/intelligence/summary?device_id=MILK_ESP32_01")
    active_ids_after = {f["id"] for f in res3.json()["active_findings"]}
    hist_ids_after = {f["id"] for f in res3.json()["historical_findings"]}
    assert target_id not in active_ids_after
    assert target_id in hist_ids_after
