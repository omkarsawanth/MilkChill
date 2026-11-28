# MilkChill Monitor

Industrial IoT web application for monitoring milk chilling container temperatures using an ESP32 and dual DS18B20 sensors.

## Project Structure

- `frontend/` — React + TypeScript + Vite + Tailwind CSS + Recharts + Lucide UI
- `backend/` — Python FastAPI + WebSockets + MySQL backend

## Hardware Configuration (Arduino IDE 2.x)

- **MCU**: ESP32 development board (2.4 GHz mobile hotspot)
- **DS18B20 Sensor 1 (Inside Container)**: OneWire DATA on `GPIO 4`
- **DS18B20 Sensor 2 (Outside Ambient)**: OneWire DATA on `GPIO 4`
- **OLED Display**: SSD1306 128×64 I2C (`0x3C`), `SDA = GPIO 21`, `SCL = GPIO 22`

## Running the Application

### 1. Frontend
```powershell
npm run dev
```

### 2. Backend (FastAPI + MySQL + WebSockets)
```powershell
cd backend
copy .env.example .env
# Edit .env with your MySQL credentials
.\.venv\Scripts\uvicorn.exe app.main:app --host 0.0.0.0 --port 8000 --reload
```
