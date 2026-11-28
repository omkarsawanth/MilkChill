
/*
 * MilkChill Monitor - ESP32 Telemetry Firmware
 * Arduino IDE 2.x
 *
 * Hardware:
 *   - ESP32 Development Board
 *   - 2 x DS18B20 temperature sensors on GPIO 4
 *   - SSD1306 128x64 I2C OLED
 *       SDA = GPIO 21
 *       SCL = GPIO 22
 *       Address = 0x3C
 *
 * Additional diagnostics:
 *   - Prints ESP32 IP, gateway, subnet and MAC address
 *   - Tests TCP connection to FastAPI at 10.147.27.91:8000
 *   - Then attempts the normal HTTP telemetry POST
 *
 * Required config.h:
 *   - Wi-Fi credentials
 *   - BACKEND_URL
 *   - DEVICE_ID
 *   - Sensor and OLED pin definitions
 */

#include <Wire.h>
#include <WiFi.h>
#include <WiFiClient.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <OneWire.h>
#include <DallasTemperature.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include <time.h>
#include <math.h>
#include <string.h>

#include "config.h"

// --------------------------------------------------
// BACKEND TCP DIAGNOSTIC TARGET
// Keep these synchronized with BACKEND_URL in config.h.
// --------------------------------------------------

static const char BACKEND_TEST_HOST[] = "10.147.27.91";
static constexpr uint16_t BACKEND_TEST_PORT = 8000;

// --------------------------------------------------
// SENSOR VALIDATION
// --------------------------------------------------

static constexpr float DS18B20_MIN_VALID_C = -55.0f;
static constexpr float DS18B20_MAX_VALID_C = 125.0f;
static constexpr time_t MIN_VALID_EPOCH = 1700000000;

// --------------------------------------------------
// HARDWARE OBJECTS
// --------------------------------------------------

OneWire oneWire(ONE_WIRE_BUS);
DallasTemperature sensors(&oneWire);

Adafruit_SSD1306 display(
    SCREEN_WIDTH,
    SCREEN_HEIGHT,
    &Wire,
    -1
);

// --------------------------------------------------
// DATA STRUCTURES
// --------------------------------------------------

struct SensorReading {
    float insideTempC;
    float outsideTempC;
    bool insideOnline;
    bool outsideOnline;
};

// --------------------------------------------------
// GLOBAL VARIABLES
// --------------------------------------------------

bool oledReady = false;
bool ntpConfigured = false;
bool networkInfoPrinted = false;

unsigned long lastSensorReadMs = 0;
unsigned long lastTelemetryPostMs = 0;
unsigned long lastWifiAttemptMs = 0;

SensorReading currentReading = {
    0.0f,
    0.0f,
    false,
    false
};

char lastUploadStatus[24] = "INIT";

// --------------------------------------------------
// SENSOR VALIDATION
// --------------------------------------------------

bool isValidDs18b20Temp(float tempC) {

    if (isnan(tempC) || isinf(tempC)) {
        return false;
    }

    if (tempC == DEVICE_DISCONNECTED_C) {
        return false;
    }

    return (
        tempC >= DS18B20_MIN_VALID_C &&
        tempC <= DS18B20_MAX_VALID_C
    );
}

// --------------------------------------------------
// READ BOTH TEMPERATURE SENSORS
// --------------------------------------------------

void readTemperatures() {

    sensors.requestTemperatures();

    const int insideIndex =
        SWAP_DS18B20_INDEXES ? 1 : 0;

    const int outsideIndex =
        SWAP_DS18B20_INDEXES ? 0 : 1;

    const float rawInside =
        sensors.getTempCByIndex(insideIndex);

    const float rawOutside =
        sensors.getTempCByIndex(outsideIndex);

    currentReading.insideOnline =
        isValidDs18b20Temp(rawInside);

    currentReading.outsideOnline =
        isValidDs18b20Temp(rawOutside);

    currentReading.insideTempC =
        currentReading.insideOnline ? rawInside : 0.0f;

    currentReading.outsideTempC =
        currentReading.outsideOnline ? rawOutside : 0.0f;

    Serial.print(F("[SENSORS] Inside: "));

    if (currentReading.insideOnline) {

        Serial.print(currentReading.insideTempC, 2);
        Serial.print(F(" C (online)"));

    } else {

        Serial.print(F("OFFLINE (disconnected/invalid)"));
    }

    Serial.print(F(" | Outside: "));

    if (currentReading.outsideOnline) {

        Serial.print(currentReading.outsideTempC, 2);
        Serial.println(F(" C (online)"));

    } else {

        Serial.println(F("OFFLINE (disconnected/invalid)"));
    }
}

// --------------------------------------------------
// OLED DISPLAY
// --------------------------------------------------

void updateOledDisplay() {

    if (!oledReady) {
        return;
    }

    display.clearDisplay();
    display.setTextColor(SSD1306_WHITE);

    // Header
    display.setTextSize(1);
    display.setCursor(0, 0);
    display.print(F("MilkChill"));

    display.setCursor(74, 0);

    display.print(
        WiFi.status() == WL_CONNECTED
            ? F("WiFi:OK")
            : F("WiFi:--")
    );

    display.drawLine(
        0, 10,
        SCREEN_WIDTH - 1, 10,
        SSD1306_WHITE
    );

    // Inside temperature
    display.setCursor(0, 15);
    display.setTextSize(1);
    display.print(F("IN : "));

    display.setTextSize(2);
    display.setCursor(32, 13);

    if (currentReading.insideOnline) {

        display.print(currentReading.insideTempC, 1);
        display.setTextSize(1);
        display.print(F(" C"));

    } else {

        display.print(F("OFFLINE"));
    }

    // Outside temperature
    display.setTextSize(1);
    display.setCursor(0, 35);
    display.print(F("OUT: "));

    display.setTextSize(2);
    display.setCursor(32, 33);

    if (currentReading.outsideOnline) {

        display.print(currentReading.outsideTempC, 1);
        display.setTextSize(1);
        display.print(F(" C"));

    } else {

        display.print(F("OFFLINE"));
    }

    // Footer
    display.setTextSize(1);

    display.drawLine(
        0, 52,
        SCREEN_WIDTH - 1, 52,
        SSD1306_WHITE
    );

    display.setCursor(0, 55);
    display.print(F("API: "));
    display.print(lastUploadStatus);

    display.display();
}

// --------------------------------------------------
// PRINT NETWORK INFORMATION
// --------------------------------------------------

void printNetworkInformation() {

    Serial.println();
    Serial.println(F("========== NETWORK INFORMATION =========="));

    Serial.print(F("[WIFI] Connected SSID: "));
    Serial.println(WiFi.SSID());

    Serial.print(F("[WIFI] ESP32 IP Address: "));
    Serial.println(WiFi.localIP());

    Serial.print(F("[WIFI] Gateway: "));
    Serial.println(WiFi.gatewayIP());

    Serial.print(F("[WIFI] Subnet Mask: "));
    Serial.println(WiFi.subnetMask());

    Serial.print(F("[WIFI] MAC Address: "));
    Serial.println(WiFi.macAddress());

    Serial.print(F("[BACKEND] Target IP: "));
    Serial.println(BACKEND_TEST_HOST);

    Serial.print(F("[BACKEND] Target Port: "));
    Serial.println(BACKEND_TEST_PORT);

    Serial.println(F("========================================="));
    Serial.println();
}

// --------------------------------------------------
// DIRECT TCP CONNECTION TEST
// --------------------------------------------------

bool testBackendTcpConnection() {

    if (WiFi.status() != WL_CONNECTED) {

        Serial.println(
            F("[NETWORK] TCP test skipped: Wi-Fi disconnected")
        );

        return false;
    }

    Serial.println();
    Serial.println(
        F("[NETWORK] Testing backend TCP connection...")
    );

    Serial.print(F("[NETWORK] Connecting to "));
    Serial.print(BACKEND_TEST_HOST);
    Serial.print(F(":"));
    Serial.println(BACKEND_TEST_PORT);

    WiFiClient testClient;

    testClient.setTimeout(3000);

    bool connected = testClient.connect(
        BACKEND_TEST_HOST,
        BACKEND_TEST_PORT
    );

    if (connected) {

        Serial.println(
            F("[NETWORK] Backend TCP connection SUCCESS")
        );

        Serial.println(
            F("[NETWORK] Laptop port 8000 is reachable from ESP32")
        );

        testClient.stop();

        return true;

    } else {

        Serial.println(
            F("[NETWORK] Backend TCP connection FAILED")
        );

        Serial.println(
            F("[NETWORK] ESP32 could not establish TCP connection")
        );

        testClient.stop();

        return false;
    }
}

// --------------------------------------------------
// WI-FI AND NTP MANAGEMENT
// --------------------------------------------------

void ensureWifiAndNtp(unsigned long nowMs) {

    if (WiFi.status() == WL_CONNECTED) {

        if (!networkInfoPrinted) {

            printNetworkInformation();
            networkInfoPrinted = true;
        }

        if (!ntpConfigured) {

            configTime(
                0,
                0,
                NTP_SERVER_1,
                NTP_SERVER_2
            );

            ntpConfigured = true;

            Serial.println(
                F("[TIME] NTP sync requested (UTC)")
            );
        }

        return;
    }

    networkInfoPrinted = false;
    ntpConfigured = false;

    if (
        nowMs - lastWifiAttemptMs >= WIFI_RECONNECT_INTERVAL_MS ||
        lastWifiAttemptMs == 0
    ) {

        lastWifiAttemptMs = nowMs;

        Serial.print(F("[WIFI] Connecting to SSID: "));
        Serial.println(WIFI_SSID);

        WiFi.mode(WIFI_STA);
        WiFi.setAutoReconnect(true);

        WiFi.begin(
            WIFI_SSID,
            WIFI_PASSWORD
        );

        snprintf(
            lastUploadStatus,
            sizeof(lastUploadStatus),
            "WIFI WAIT"
        );
    }
}

// --------------------------------------------------
// UTC TIMESTAMP GENERATION
// --------------------------------------------------

bool getIso8601UtcTimestamp(
    char* buffer,
    size_t bufferLen
) {

    time_t nowEpoch = time(nullptr);

    if (nowEpoch < MIN_VALID_EPOCH) {
        return false;
    }

    struct tm utcTime;

    if (gmtime_r(&nowEpoch, &utcTime) == nullptr) {
        return false;
    }

    size_t written = strftime(
        buffer,
        bufferLen,
        "%Y-%m-%dT%H:%M:%SZ",
        &utcTime
    );

    return written > 0;
}

// --------------------------------------------------
// SEND TELEMETRY TO FASTAPI
// --------------------------------------------------

void sendTelemetryToBackend() {

    if (WiFi.status() != WL_CONNECTED) {

        snprintf(
            lastUploadStatus,
            sizeof(lastUploadStatus),
            "NO WIFI"
        );

        Serial.println(
            F("[HTTP] Skipped POST: Wi-Fi disconnected")
        );

        return;
    }

    // Check UTC time before sending telemetry
    char isoTimestamp[28];

    if (
        !getIso8601UtcTimestamp(
            isoTimestamp,
            sizeof(isoTimestamp)
        )
    ) {

        snprintf(
            lastUploadStatus,
            sizeof(lastUploadStatus),
            "NTP WAIT"
        );

        Serial.println(
            F("[TIME] Waiting for NTP UTC time sync")
        );

        return;
    }

    // Convert sensor readings to JSON values
    char insideStr[16];
    char outsideStr[16];

    if (currentReading.insideOnline) {

        snprintf(
            insideStr,
            sizeof(insideStr),
            "%.2f",
            currentReading.insideTempC
        );

    } else {

        snprintf(
            insideStr,
            sizeof(insideStr),
            "null"
        );
    }

    if (currentReading.outsideOnline) {

        snprintf(
            outsideStr,
            sizeof(outsideStr),
            "%.2f",
            currentReading.outsideTempC
        );

    } else {

        snprintf(
            outsideStr,
            sizeof(outsideStr),
            "null"
        );
    }

    // Prepare JSON payload
    char payload[320];

    int payloadLen = snprintf(
        payload,
        sizeof(payload),

        "{\"device_id\":\"%s\","
        "\"inside_temperature\":%s,"
        "\"outside_temperature\":%s,"
        "\"inside_sensor_status\":\"%s\","
        "\"outside_sensor_status\":\"%s\","
        "\"timestamp\":\"%s\"}",

        DEVICE_ID,

        insideStr,
        outsideStr,

        currentReading.insideOnline
            ? "online"
            : "offline",

        currentReading.outsideOnline
            ? "online"
            : "offline",

        isoTimestamp
    );

    if (
        payloadLen <= 0 ||
        payloadLen >= static_cast<int>(sizeof(payload))
    ) {

        snprintf(
            lastUploadStatus,
            sizeof(lastUploadStatus),
            "PAYLOAD ERR"
        );

        Serial.println(
            F("[HTTP] Failed to format JSON payload")
        );

        return;
    }

    // --------------------------------------------------
    // IMPORTANT: TEST TCP BEFORE HTTP POST
    // --------------------------------------------------

    bool tcpConnected = testBackendTcpConnection();

    if (tcpConnected) {

        snprintf(
            lastUploadStatus,
            sizeof(lastUploadStatus),
            "TCP OK"
        );

    } else {

        snprintf(
            lastUploadStatus,
            sizeof(lastUploadStatus),
            "TCP FAIL"
        );
    }

    // Continue with HTTP POST even if TCP diagnostic fails.
    // This allows us to compare both connection results.

    // --------------------------------------------------
    // HTTP CLIENT INITIALIZATION
    // --------------------------------------------------

    HTTPClient http;

    http.setTimeout(HTTP_TIMEOUT_MS);
    http.setReuse(false);

    const bool isHttps =
        strncmp(BACKEND_URL, "https://", 8) == 0;

    bool began = false;

    WiFiClient plainClient;
    WiFiClientSecure secureClient;

    if (isHttps) {

        if (TLS_ROOT_CA != nullptr) {

            secureClient.setCACert(TLS_ROOT_CA);

        } else {

            // Temporary TLS testing only.
            secureClient.setInsecure();
        }

        began = http.begin(
            secureClient,
            BACKEND_URL
        );

    } else {

        began = http.begin(
            plainClient,
            BACKEND_URL
        );
    }

    if (!began) {

        snprintf(
            lastUploadStatus,
            sizeof(lastUploadStatus),
            "URL ERR"
        );

        Serial.println(
            F("[HTTP] Invalid BACKEND_URL")
        );

        return;
    }

    // HTTP headers
    http.addHeader(
        "Content-Type",
        "application/json"
    );

    if (strlen(DEVICE_API_KEY) > 0) {

        http.addHeader(
            "X-API-Key",
            DEVICE_API_KEY
        );
    }

    // Print outgoing request
    Serial.println();
    Serial.println(F("========== TELEMETRY POST =========="));

    Serial.print(F("[HTTP] POST "));
    Serial.println(BACKEND_URL);

    Serial.print(F("[HTTP] Payload: "));
    Serial.println(payload);

    // Send HTTP POST
    const int statusCode = http.POST(
        reinterpret_cast<uint8_t*>(payload),
        static_cast<size_t>(payloadLen)
    );

    if (statusCode > 0) {

        Serial.print(F("[HTTP] Response code: "));
        Serial.println(statusCode);

        if (
            statusCode == HTTP_CODE_CREATED ||
            statusCode == HTTP_CODE_OK
        ) {

            snprintf(
                lastUploadStatus,
                sizeof(lastUploadStatus),
                "HTTP %d OK",
                statusCode
            );

            Serial.println(
                F("[HTTP] Telemetry successfully accepted")
            );

        } else {

            snprintf(
                lastUploadStatus,
                sizeof(lastUploadStatus),
                "HTTP %d",
                statusCode
            );

            String responseBody = http.getString();

            Serial.print(F("[HTTP] Response body: "));
            Serial.println(responseBody);
        }

    } else {

        snprintf(
            lastUploadStatus,
            sizeof(lastUploadStatus),
            "POST FAIL"
        );

        Serial.print(F("[HTTP] Request failed: "));

        Serial.println(
            http.errorToString(statusCode)
        );
    }

    http.end();

    Serial.println(F("===================================="));
    Serial.println();
}

// --------------------------------------------------
// SETUP
// --------------------------------------------------

void setup() {

    Serial.begin(115200);

    delay(500);

    Serial.println();
    Serial.println();
    Serial.println(
        F("========================================")
    );

    Serial.println(
        F("     MILKCHILL MONITOR ESP32")
    );

    Serial.println(
        F("     NETWORK DIAGNOSTIC FIRMWARE")
    );

    Serial.println(
        F("========================================")
    );

    // --------------------------------------------------
    // OLED INITIALIZATION
    // --------------------------------------------------

    Wire.begin(
        OLED_SDA_PIN,
        OLED_SCL_PIN
    );

    if (
        display.begin(
            SSD1306_SWITCHCAPVCC,
            OLED_I2C_ADDRESS
        )
    ) {

        oledReady = true;

        display.clearDisplay();

        display.setTextSize(1);
        display.setTextColor(SSD1306_WHITE);

        display.setCursor(0, 16);
        display.println(F("MilkChill Monitor"));

        display.setCursor(0, 30);
        display.println(F("Starting sensors..."));

        display.display();

        Serial.println(
            F("[OLED] SSD1306 initialized at 0x3C")
        );

    } else {

        Serial.println(
            F("[OLED] WARNING: SSD1306 initialization failed")
        );
    }

    // --------------------------------------------------
    // DS18B20 INITIALIZATION
    // --------------------------------------------------

    sensors.begin();

    sensors.setResolution(12);

    // Initial temperature conversion
    sensors.requestTemperatures();

    Serial.print(
        F("[SENSORS] DS18B20 devices detected on GPIO 4: ")
    );

    Serial.println(
        sensors.getDeviceCount()
    );

    // Initial sensor reading
    readTemperatures();

    updateOledDisplay();

    lastSensorReadMs = millis();

    // --------------------------------------------------
    // WIFI INITIALIZATION
    // --------------------------------------------------

    WiFi.mode(WIFI_STA);

    WiFi.setAutoReconnect(true);

    Serial.println(
        F("[WIFI] Starting Wi-Fi connection")
    );

    ensureWifiAndNtp(millis());
}

// --------------------------------------------------
// MAIN LOOP
// --------------------------------------------------

void loop() {

    const unsigned long nowMs = millis();

    // Maintain Wi-Fi and NTP
    ensureWifiAndNtp(nowMs);

    // Read sensors and update OLED every 2 seconds
    if (
        nowMs - lastSensorReadMs >= SENSOR_READ_INTERVAL_MS
    ) {

        lastSensorReadMs = nowMs;

        readTemperatures();

        updateOledDisplay();
    }

    // Send telemetry every 5 seconds
    if (
        nowMs - lastTelemetryPostMs >= TELEMETRY_INTERVAL_MS
    ) {

        lastTelemetryPostMs = nowMs;

        sendTelemetryToBackend();

        updateOledDisplay();
    }
}
