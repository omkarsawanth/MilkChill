from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

import app.database as db_module
import app.main as main_module
from app.database import Base, get_db


@pytest.fixture()
def client(monkeypatch: pytest.MonkeyPatch):
    test_engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    TestingSessionLocal = sessionmaker(bind=test_engine, autoflush=False, autocommit=False)
    Base.metadata.create_all(bind=test_engine)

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

    with TestClient(main_module.app) as test_client:
        yield test_client

    main_module.app.dependency_overrides.clear()
    Base.metadata.drop_all(bind=test_engine)


def utc_iso_now(offset_seconds: int = 0) -> str:
    dt = datetime.now(timezone.utc) + timedelta(seconds=offset_seconds)
    return dt.isoformat().replace("+00:00", "Z")


def test_health_endpoint(client: TestClient):
    res = client.get("/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert body["database"] == "connected"


def test_hardware_ready_only_after_both_sensors_valid(client: TestClient):
    # First reading: only inside sensor is online, outside sensor is offline
    res1 = client.post(
        "/api/v1/telemetry",
        json={
            "device_id": "MILK_ESP32_01",
            "inside_temperature": 4.2,
            "outside_temperature": None,
            "inside_sensor_status": "online",
            "outside_sensor_status": "offline",
            "timestamp": utc_iso_now(-2),
        },
    )
    assert res1.status_code == 201
    device1 = res1.json()["device"]
    assert device1["esp32_online"] is True
    assert device1["seen_valid_inside"] is True
    assert device1["seen_valid_outside"] is False
    assert device1["hardware_ready"] is False
    assert device1["data_source"] == "OFFLINE"

    # Second reading: both sensors valid -> hardware_ready becomes True and data_source is HARDWARE
    res2 = client.post(
        "/api/v1/telemetry",
        json={
            "device_id": "MILK_ESP32_01",
            "inside_temperature": 4.1,
            "outside_temperature": 28.5,
            "inside_sensor_status": "online",
            "outside_sensor_status": "online",
            "timestamp": utc_iso_now(),
        },
    )
    assert res2.status_code == 201
    device2 = res2.json()["device"]
    assert device2["seen_valid_inside"] is True
    assert device2["seen_valid_outside"] is True
    assert device2["hardware_ready"] is True
    assert device2["data_source"] == "HARDWARE"


def test_rejects_invalid_temperatures_and_timestamps(client: TestClient):
    # DS18B20 disconnect sentinel -127.0 while marked online must be rejected
    bad_temp = client.post(
        "/api/v1/telemetry",
        json={
            "device_id": "MILK_ESP32_01",
            "inside_temperature": -127.0,
            "outside_temperature": 28.0,
            "inside_sensor_status": "online",
            "outside_sensor_status": "online",
            "timestamp": utc_iso_now(),
        },
    )
    assert bad_temp.status_code == 422

    # Invalid timestamp format
    bad_ts = client.post(
        "/api/v1/telemetry",
        json={
            "device_id": "MILK_ESP32_01",
            "inside_temperature": 4.0,
            "outside_temperature": 28.0,
            "inside_sensor_status": "online",
            "outside_sensor_status": "online",
            "timestamp": "not-a-timestamp",
        },
    )
    assert bad_ts.status_code == 422

    # Future timestamp > 5 minutes ahead
    future_ts = client.post(
        "/api/v1/telemetry",
        json={
            "device_id": "MILK_ESP32_01",
            "inside_temperature": 4.0,
            "outside_temperature": 28.0,
            "inside_sensor_status": "online",
            "outside_sensor_status": "online",
            "timestamp": utc_iso_now(600),
        },
    )
    assert future_ts.status_code == 422


def test_websocket_snapshot_and_live_broadcast(client: TestClient):
    with client.websocket_connect("/ws/telemetry?device_id=MILK_ESP32_01") as ws:
        snapshot = ws.receive_json()
        assert snapshot["type"] == "snapshot"
        assert snapshot["device"]["data_source"] == "OFFLINE"

        post_res = client.post(
            "/api/v1/telemetry",
            json={
                "device_id": "MILK_ESP32_01",
                "inside_temperature": 3.9,
                "outside_temperature": 29.4,
                "inside_sensor_status": "online",
                "outside_sensor_status": "online",
                "timestamp": utc_iso_now(),
            },
        )
        assert post_res.status_code == 201

        broadcast = ws.receive_json()
        assert broadcast["type"] == "telemetry_update"
        assert broadcast["reading"]["inside_temperature"] == 3.9
        assert broadcast["reading"]["outside_temperature"] == 29.4
        assert broadcast["device"]["hardware_ready"] is True
        assert broadcast["device"]["data_source"] == "HARDWARE"

    history_res = client.get("/api/v1/telemetry/history?device_id=MILK_ESP32_01&hours=24")
    assert history_res.status_code == 200
    assert history_res.json()["count"] == 1


def test_disconnect_marks_device_offline(client: TestClient):
    res = client.post(
        "/api/v1/telemetry",
        json={
            "device_id": "MILK_ESP32_01",
            "inside_temperature": 4.4,
            "outside_temperature": 28.9,
            "inside_sensor_status": "online",
            "outside_sensor_status": "online",
            "timestamp": utc_iso_now(),
        },
    )
    assert res.status_code == 201
    assert res.json()["device"]["data_source"] == "HARDWARE"

    # Simulate elapsed time past heartbeat timeout by aging last_heartbeat in DB
    db = main_module.SessionLocal()
    try:
        from app.models import DeviceStatusModel

        row = db.get(DeviceStatusModel, "MILK_ESP32_01")
        assert row is not None
        row.last_heartbeat = datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(
            seconds=60
        )
        db.commit()
    finally:
        db.close()

    status_res = client.get("/api/v1/devices/MILK_ESP32_01/status")
    assert status_res.status_code == 200
    status_body = status_res.json()
    assert status_body["esp32_online"] is False
    assert status_body["hardware_ready"] is True
    assert status_body["data_source"] == "OFFLINE"
