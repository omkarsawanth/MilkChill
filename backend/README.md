# MilkChill Monitor — FastAPI Backend

Python FastAPI + WebSockets + MySQL backend for ESP32 telemetry ingestion and live dashboard broadcasting.

## Setup

1. Create `.env` from `.env.example` and configure your MySQL 8 credentials:
   ```powershell
   copy .env.example .env
   ```
2. Install dependencies inside the virtual environment:
   ```powershell
   python -m venv .venv
   .\.venv\Scripts\pip.exe install -r requirements.txt
   ```
3. Run the API & WebSocket server:
   ```powershell
   .\.venv\Scripts\uvicorn.exe app.main:app --host 0.0.0.0 --port 8000 --reload
   ```

## Endpoints

- `GET /health` — Server and database connectivity status
- `POST /api/v1/telemetry` — ESP32 telemetry ingestion (validates DS18B20 bounds and ISO-8601 timestamps)
- `GET /api/v1/telemetry/history` — Historical telemetry query (`device_id`, `hours`, `limit`)
- `GET /api/v1/devices/{device_id}/status` — Heartbeat online/offline and dual-sensor hardware readiness
- `WS /ws/telemetry` — Live dashboard snapshot, telemetry updates, and disconnect notifications

## Automated Tests

```powershell
.\.venv\Scripts\pytest.exe -v
```
