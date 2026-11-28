import asyncio
from contextlib import asynccontextmanager
import logging

from fastapi import Depends, FastAPI, HTTPException, Query, WebSocket, WebSocketDisconnect, status
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.config import get_settings
from app.database import SessionLocal, get_db, init_db
from app.models import DeviceStatusModel
from app.schemas import (
    IntelligenceFindingOut,
    IntelligenceSummaryOut,
    TelemetryHistoryResponse,
    TelemetryIngestRequest,
    TelemetryIngestResponse,
)
from app.services.intelligence_service import (
    acknowledge_all_findings,
    acknowledge_finding,
    evaluate_device_intelligence,
    list_intelligence_findings,
)
from app.services.telemetry_service import (
    get_device_status,
    get_telemetry_history,
    ingest_telemetry,
    serialize_device_status,
)
from app.websocket_manager import ws_manager

logger = logging.getLogger("milkchill.api")
settings = get_settings()

# Tracks online state per device to emit an immediate WebSocket transition on disconnect.
_last_known_online: dict[str, bool] = {}


async def heartbeat_monitor_loop() -> None:
    db_error_logged = False
    while True:
        try:
            await asyncio.sleep(settings.heartbeat_check_interval_seconds)
            with SessionLocal() as db:
                devices = db.scalars(select(DeviceStatusModel)).all()
                db_error_logged = False
                for row in devices:
                    status_out = serialize_device_status(
                        row,
                        row.device_id,
                        settings.heartbeat_timeout_seconds,
                    )
                    prev = _last_known_online.get(row.device_id)
                    if prev is True and not status_out.esp32_online:
                        await ws_manager.broadcast_json(
                            {
                                "type": "device_status",
                                "device": status_out.model_dump(),
                            }
                        )
                    _last_known_online[row.device_id] = status_out.esp32_online
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            if not db_error_logged:
                logger.warning("Heartbeat monitor check paused (DB unavailable): %s", exc)
                db_error_logged = True


@asynccontextmanager
async def lifespan(_app: FastAPI):
    try:
        init_db()
        logger.info("Database schema verified successfully.")
    except Exception as exc:
        logger.error("Database initialization failed: %s", exc)

    monitor_task = asyncio.create_task(heartbeat_monitor_loop())
    try:
        yield
    finally:
        monitor_task.cancel()
        try:
            await monitor_task
        except asyncio.CancelledError:
            pass


app = FastAPI(
    title=settings.app_name,
    version="0.2.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
def health_check(db: Session = Depends(get_db)) -> dict[str, object]:
    db_ok = False
    try:
        db.execute(text("SELECT 1"))
        db_ok = True
    except Exception as exc:
        logger.warning("Health check DB query failed: %s", exc)

    return {
        "status": "ok" if db_ok else "degraded",
        "database": "connected" if db_ok else "unavailable",
        "websocket_clients": ws_manager.active_count,
    }


@app.post(
    "/api/v1/telemetry",
    response_model=TelemetryIngestResponse,
    status_code=status.HTTP_201_CREATED,
)
async def post_telemetry(
    payload: TelemetryIngestRequest,
    db: Session = Depends(get_db),
) -> TelemetryIngestResponse:
    reading_out, device_out = ingest_telemetry(
        db=db,
        payload=payload,
        timeout_seconds=settings.heartbeat_timeout_seconds,
    )
    _last_known_online[device_out.device_id] = device_out.esp32_online

    await ws_manager.broadcast_json(
        {
            "type": "telemetry_update",
            "reading": reading_out.model_dump(),
            "device": device_out.model_dump(),
        }
    )

    try:
        summary_out = evaluate_device_intelligence(
            db=db,
            device_id=device_out.device_id,
            persist_findings=True,
        )
        await ws_manager.broadcast_json(
            {
                "type": "intelligence_update",
                "summary": summary_out.model_dump(),
            }
        )
    except Exception as exc:
        logger.warning("Intelligence evaluation skipped: %s", exc)

    return TelemetryIngestResponse(reading=reading_out, device=device_out)


@app.get("/api/v1/telemetry/history", response_model=TelemetryHistoryResponse)
def fetch_telemetry_history(
    device_id: str = Query(default=settings.default_device_id, min_length=1, max_length=64),
    hours: int = Query(default=24, ge=1, le=168),
    limit: int = Query(default=1000, ge=1, le=5000),
    db: Session = Depends(get_db),
) -> TelemetryHistoryResponse:
    readings = get_telemetry_history(db=db, device_id=device_id, hours=hours, limit=limit)
    return TelemetryHistoryResponse(
        device_id=device_id,
        hours=hours,
        count=len(readings),
        readings=readings,
    )


@app.get("/api/v1/devices/{device_id}/status")
def fetch_device_status(
    device_id: str,
    db: Session = Depends(get_db),
):
    return get_device_status(
        db=db,
        device_id=device_id,
        timeout_seconds=settings.heartbeat_timeout_seconds,
    )


@app.get("/api/v1/intelligence/summary", response_model=IntelligenceSummaryOut)
def fetch_intelligence_summary(
    device_id: str = Query(default=settings.default_device_id, min_length=1, max_length=64),
    hours: int = Query(default=24, ge=1, le=168),
    inside_min_threshold_c: float = Query(default=2.0),
    inside_max_threshold_c: float = Query(default=6.0),
    outside_max_threshold_c: float = Query(default=35.0),
    db: Session = Depends(get_db),
) -> IntelligenceSummaryOut:
    return evaluate_device_intelligence(
        db=db,
        device_id=device_id,
        hours=hours,
        inside_min_threshold_c=inside_min_threshold_c,
        inside_max_threshold_c=inside_max_threshold_c,
        outside_max_threshold_c=outside_max_threshold_c,
        persist_findings=True,
    )


@app.get("/api/v1/intelligence/findings", response_model=list[IntelligenceFindingOut])
def fetch_intelligence_findings(
    device_id: str = Query(default=settings.default_device_id, min_length=1, max_length=64),
    limit: int = Query(default=100, ge=1, le=500),
    db: Session = Depends(get_db),
) -> list[IntelligenceFindingOut]:
    return list_intelligence_findings(db=db, device_id=device_id, limit=limit)


@app.post(
    "/api/v1/intelligence/findings/{finding_id}/acknowledge",
    response_model=IntelligenceFindingOut,
)
def post_acknowledge_finding(
    finding_id: int,
    db: Session = Depends(get_db),
) -> IntelligenceFindingOut:
    updated = acknowledge_finding(db=db, finding_id=finding_id)
    if updated is None:
        raise HTTPException(status_code=404, detail="Intelligence finding not found")
    return updated


@app.post("/api/v1/intelligence/findings/acknowledge-all")
def post_acknowledge_all_findings(
    device_id: str = Query(default=settings.default_device_id, min_length=1, max_length=64),
    db: Session = Depends(get_db),
) -> dict[str, int]:
    count = acknowledge_all_findings(db=db, device_id=device_id)
    return {"acknowledged_count": count}


@app.websocket("/ws/telemetry")
async def websocket_telemetry(
    websocket: WebSocket,
    device_id: str = Query(default=settings.default_device_id),
) -> None:
    await ws_manager.connect(websocket)
    try:
        try:
            with SessionLocal() as db:
                device_out = get_device_status(
                    db=db,
                    device_id=device_id,
                    timeout_seconds=settings.heartbeat_timeout_seconds,
                )
                readings = get_telemetry_history(db=db, device_id=device_id, hours=24, limit=1000)
        except Exception as exc:
            logger.warning("WebSocket initial snapshot DB fallback: %s", exc)
            device_out = serialize_device_status(
                None,
                device_id,
                settings.heartbeat_timeout_seconds,
            )
            readings = []

        await websocket.send_json(
            {
                "type": "snapshot",
                "device": device_out.model_dump(),
                "readings": [r.model_dump() for r in readings],
            }
        )

        while True:
            # Keep socket alive; respond cleanly to optional ping text frames
            message = await websocket.receive_text()
            if message == "ping":
                await websocket.send_json({"type": "pong"})
    except WebSocketDisconnect:
        await ws_manager.disconnect(websocket)
    except Exception:
        await ws_manager.disconnect(websocket)
