# MilkChill Monitor — ESP32 Firmware (Arduino IDE 2.x)

Arduino IDE 2.x sketch for reading two DS18B20 temperature sensors on `GPIO 4`, displaying live temperatures on an SSD1306 128×64 I2C OLED (`0x3C`), and sending validated JSON telemetry every 5 seconds to `POST /api/v1/telemetry`.

## Wiring

- **DS18B20 Sensor 1 (Inside)** & **DS18B20 Sensor 2 (Outside)**: shared `DATA` on `GPIO 4` (with 4.7 kΩ pull-up resistor to `3.3V`)
- **SSD1306 OLED (128×64, I2C `0x3C`)**: `SDA -> GPIO 21`, `SCL -> GPIO 22`
- **Network**: 2.4 GHz Wi-Fi hotspot or router

## Required Arduino IDE 2.x Libraries

Install via **Sketch → Include Library → Manage Libraries…**:
1. `OneWire` (by Jim Studt / Paul Stoffregen)
2. `DallasTemperature` (by Miles Burton)
3. `Adafruit SSD1306` (by Adafruit)
4. `Adafruit GFX Library` (by Adafruit)

Board package: **esp32** by Espressif Systems (via Arduino Boards Manager).

## Configuration

1. Copy `config.example.h` to `config.h` in `firmware/milkchill_esp32/`.
2. Set `WIFI_SSID` and `WIFI_PASSWORD` to your 2.4 GHz hotspot/router credentials.
3. Find your laptop's LAN IPv4 address (`ipconfig` on Windows) and update `BACKEND_URL`:
   ```c
   #define BACKEND_URL "http://192.168.X.X:8000/api/v1/telemetry"
   ```
4. Leave `DEVICE_API_KEY` as `""` (matching the current FastAPI backend).
5. If inside and outside sensors appear swapped on the OLED/dashboard, set `#define SWAP_DS18B20_INDEXES true`.
