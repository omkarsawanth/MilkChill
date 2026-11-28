#ifndef CONFIG_H
#define CONFIG_H

// ============================================================================
// MilkChill Monitor - ESP32 Hardware Configuration Template
// Copy this file to "config.h" in the same folder before compiling in
// Arduino IDE 2.x. Never commit config.h with real Wi-Fi or API credentials.
// ============================================================================

// --- 2.4 GHz Wi-Fi Credentials (Mobile Hotspot or Router) ---
// NOTE: ESP32 supports 2.4 GHz Wi-Fi only (802.11 b/g/n).
#define WIFI_SSID "YOUR_2_4GHZ_WIFI_SSID"
#define WIFI_PASSWORD "YOUR_WIFI_PASSWORD"

// --- Device Identity ---
// Must match 1-64 alphanumeric, underscore, or hyphen characters.
#define DEVICE_ID "MILK_ESP32_01"

// --- Backend Telemetry Endpoint ---
// Local LAN testing (replace 192.168.1.50 with your laptop's IPv4 address):
//   "http://192.168.1.50:8000/api/v1/telemetry"
// Production HTTPS cloud deployment:
//   "https://api.your-domain.com/api/v1/telemetry"
#define BACKEND_URL "http://192.168.1.50:8000/api/v1/telemetry"

// --- Device Authentication ---
// The existing FastAPI backend does not currently enforce an API key on
// POST /api/v1/telemetry. Leave empty ("") for the current backend.
// If you enable X-API-Key middleware in production, enter the secret here.
#define DEVICE_API_KEY ""

// --- HTTPS / TLS Configuration (for https:// BACKEND_URL only) ---
// Paste your server/root CA certificate in PEM format for production HTTPS.
// Leave nullptr only for temporary self-signed TLS testing.
#define TLS_ROOT_CA nullptr

// --- Hardware Pin Configuration (Existing MilkChill Wiring) ---
#define ONE_WIRE_BUS 4
#define OLED_SDA_PIN 21
#define OLED_SCL_PIN 22
#define OLED_I2C_ADDRESS 0x3C
#define SCREEN_WIDTH 128
#define SCREEN_HEIGHT 64

// Set to true if your inside and outside DS18B20 sensors enumerate in
// reverse order on the shared GPIO 4 OneWire bus.
#define SWAP_DS18B20_INDEXES false

// --- Timing & NTP ---
#define SENSOR_READ_INTERVAL_MS 2000UL
#define TELEMETRY_INTERVAL_MS 5000UL
#define WIFI_RECONNECT_INTERVAL_MS 10000UL
#define HTTP_TIMEOUT_MS 4000

#define NTP_SERVER_1 "pool.ntp.org"
#define NTP_SERVER_2 "time.nist.gov"

#endif
