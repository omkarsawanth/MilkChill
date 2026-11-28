<div align="center">

# ❄️ MilkChill Monitor

### Real-Time Cold-Chain IoT Telemetry, Predictive Diagnostics & Edge-to-Cloud Thermal Monitoring

[![Frontend](https://img.shields.io/badge/Frontend-React%2019%20%7C%20TypeScript%20%7C%20Tailwind%20v4-0284c7?style=for-the-badge)](./frontend)
[![Backend](https://img.shields.io/badge/Backend-FastAPI%20%7C%20WebSockets%20%7C%20MySQL%208-0b162c?style=for-the-badge)](./backend)
[![Edge](https://img.shields.io/badge/Firmware-ESP32%20%7C%20Arduino%20IDE%202.x-d97706?style=for-the-badge)](./firmware/milkchill_esp32)
[![Tests](https://img.shields.io/badge/Backend%20Tests-13%20Passed-16a34a?style=for-the-badge)](./backend/tests)

*From a dual-probe DS18B20 OneWire bus and local 128×64 OLED display on an ESP32, through FastAPI validation and MySQL 8 persistence, to live WebSocket dashboards and explainable 30-minute thermal forecasting.*

</div>

---

## Table of Contents

- [Overview & Core Capabilities](#-overview--core-capabilities)
- [Web Application Screenshots](#-web-application-screenshots)
- [How It Works & Communicates](#-how-it-works--communicates)
- [How Data Is Stored & Isolated](#-how-data-is-stored--isolated)
- [Predictive Monitoring & Diagnostics Engine](#-predictive-monitoring--diagnostics-engine)
- [Mathematical Models & Decision Equations](#-mathematical-models--decision-equations)
- [Hardware Configuration (ESP32 + Arduino IDE 2.x)](#-hardware-configuration-esp32--arduino-ide-2x)
- [Observed Results & Verification](#-observed-results--verification)
- [Quick Start](#-quick-start)
- [Repository Layout](#-repository-layout)

---

## 🧭 Overview & Core Capabilities

**MilkChill Monitor** tracks the internal chilling temperature of a milk container alongside its surrounding ambient environment in real time. The platform is engineered around three principles:

1. **Edge Resilience**: The ESP32 samples both DS18B20 sensors every **2 seconds** and renders temperatures locally on an SSD1306 OLED (`0x3C`) **independently of Wi-Fi or internet availability**.
2. **Strict Data Integrity**: Simulated readings (used for offline UI testing) and real `HARDWARE` readings from the ESP32 are **never mixed**. Hardware mode activates only after valid readings arrive from **both** sensors, and automatically switches to `OFFLINE` if the device heartbeat times out.
3. **Explainable Intelligence**: Rather than opaque black-box alerts, the diagnostic engine (`milkchill-diag-v1.0`) pairs rolling statistics, gap-aware segment splitting, and recency-weighted linear trend projections with human-readable evidence and confidence intervals.

---

## 📸 Web Application Screenshots

### Live Monitoring Dashboard
Real-time inside & outside temperature cards, 1h/6h/12h/24h Recharts trend graph, device & sensor bus health, thermal differential (`ΔT`), and live data-source badge.

![MilkChill Monitor Live Dashboard](docs/screenshots/dashboard.png)

### Predictive Monitoring & Intelligent Diagnostics (`HARDWARE` MySQL Telemetry)
Dedicated intelligence workspace displaying hardware data sufficiency assessment, per-sensor diagnostics, 30-minute forecasts with 95% prediction intervals, cooling recovery metrics, and persisted findings.

![MilkChill Monitor Intelligence Page](docs/screenshots/intelligence.png)

### Thermal Analytics & Historical Telemetry Log
Interval comparison charts (`Analytics`) and an accessible, container-responsive telemetry table with CSV export (`Temperature History`).

| Thermal Analytics | Temperature History |
| :---: | :---: |
| ![Thermal Analytics](docs/screenshots/analytics.png) | ![Temperature History](docs/screenshots/history.png) |

### Device Management & Telemetry Contract
Hardware GPIO wiring reference, live WebSocket & dual-sensor readiness checklist, and expected `POST /api/v1/telemetry` payload contract.

![Device Management](docs/screenshots/device-management.png)

---

## 🔄 How It Works & Communicates

### System Architecture

```mermaid
flowchart LR
  subgraph Edge["ESP32 Hardware Node (Arduino IDE 2.x)"]
    S1["DS18B20 #1 (Inside)\nGPIO 4 OneWire"] --> MCU["ESP32 MCU\n2s read / 5s upload"]
    S2["DS18B20 #2 (Outside)\nGPIO 4 OneWire"] --> MCU
    MCU --> OLED["SSD1306 128x64 OLED\nI2C 0x3C (GPIO 21/22)"]
  end

  subgraph Cloud["FastAPI Backend (Python 3.11)"]
    API["POST /api/v1/telemetry\nPydantic & ISO-8601 Validation"]
    DIAG["Intelligence Engine\nmilkchill-diag-v1.0"]
    HB["Heartbeat Monitor Loop\n15s Offline Watchdog"]
    WS["WebSocket Manager\n/ws/telemetry"]
  end

  DB[("MySQL 8\nmilkchill_monitor")]
  UI["React + TypeScript + Recharts\nIndustrial IoT Dashboard"]

  MCU -- "HTTP/HTTPS POST (5s)\n2.4 GHz Hotspot + NTP UTC" --> API
  API --> DB
  API --> DIAG
  DIAG --> DB
  HB --> DB
  API -- "telemetry_update" --> WS
  DIAG -- "intelligence_update" --> WS
  HB -- "device_status (OFFLINE)" --> WS
  WS <-- "Live JSON Stream" --> UI
```

### Real-Time Communication Protocol

```mermaid
sequenceDiagram
  participant ESP as ESP32 (MILK_ESP32_01)
  participant API as FastAPI Backend
  participant SQL as MySQL 8
  participant WS as WebSocket Clients (React)

  ESP->>ESP: Read DS18B20 #1 & #2 every 2s, update OLED
  ESP->>API: POST /api/v1/telemetry (every 5s, NTP UTC ISO-8601)
  API->>API: Validate bounds (-55..125 °C) & timestamp skew
  API->>SQL: Insert telemetry_readings + upsert device_status
  API-->>ESP: 201 Created
  API->>WS: Broadcast telemetry_update (reading + device readiness)
  API->>SQL: Run evaluate_device_intelligence() & sync findings
  API->>WS: Broadcast intelligence_update (forecasts + diagnostics)
  Note over API,WS: If >15s elapses without heartbeat, Heartbeat Loop broadcasts OFFLINE
```

### Mode Transition Rules (Never Mixing Data)

- **`SIMULATED` Mode**: Generates test readings every 2 seconds in client memory (`~2–8 °C` inside, `~24–35 °C` outside) when no live dual-sensor hardware stream is active.
- **`HARDWARE` Mode**: Activates **only** when the backend confirms `seen_valid_inside == true` **and** `seen_valid_outside == true` with an active heartbeat. Simulation stops immediately and real ESP32 readings take over.
- **`OFFLINE` State**: If the ESP32 stops sending heartbeats for more than `15` seconds, the backend broadcasts `esp32_online: false` and the dashboard switches to `OFFLINE` **without falling back to or mixing in simulated data**.

---

## 🗄️ How Data Is Stored & Isolated

All production telemetry is persisted in **MySQL 8** (`milkchill_monitor`, schema defined in [backend/schema.sql](backend/schema.sql) and [backend/app/models.py](backend/app/models.py)) using three normalized tables:

| Table | Purpose | Key Columns & Indexing |
| :--- | :--- | :--- |
| **`telemetry_readings`** | Immutable time-series log of every validated ESP32 packet | `device_id`, `inside_temperature`, `outside_temperature`, `inside_sensor_status`, `outside_sensor_status`, `reading_timestamp` (UTC), `received_at`, `source='HARDWARE'`, indexed on `(device_id, reading_timestamp)` |
| **`device_status`** | Current heartbeat and dual-sensor readiness state per ESP32 | `device_id` (PK), `last_heartbeat`, `seen_valid_inside`, `seen_valid_outside`, `hardware_ready`, `last_inside_temperature`, `last_outside_temperature` |
| **`intelligence_findings`** | Deduplicated anomalies, sensor diagnostics, and predictive warnings | `finding_key`, `category` (`anomaly` / `diagnostic` / `predictive_warning`), `severity`, `explanation`, `algorithm_version`, `detected_at`, `last_seen_at`, `acknowledged`, `acknowledged_at` |

### Validation & Data Hygiene
- **Physical Bounds**: Rejects `NaN`, `Inf`, `DEVICE_DISCONNECTED_C` (`-127.0`), and temperatures outside the DS18B20 datasheet range (`-55.0` to `+125.0 °C`) with HTTP `422`.
- **Timestamp Integrity**: Rejects malformed timestamps or timestamps more than `5` minutes in the future; normalizes all timestamps to UTC.
- **Deduplication**: Repeated telemetry cycles update `last_seen_at` on active unacknowledged findings (`finding_key`) and respect a 15-minute cooldown after operator acknowledgement instead of flooding duplicate alerts.

---

## 🧠 Predictive Monitoring & Diagnostics Engine

Implemented in [backend/app/services/intelligence_service.py](backend/app/services/intelligence_service.py) (`milkchill-diag-v1.0`), strictly querying `source == 'HARDWARE'` rows from MySQL:

| Capability | Method & Guardrails |
| :--- | :--- |
| **Anomaly Detection** | Splits continuous segments at telemetry gaps `> 60s` so rate calculations never divide across outages. Detects unusual inside warming (`>= +0.25 °C/min`), volatility spikes (`σ >= max(0.8 °C, 2.5 × baseline_σ)`), sudden steps (`>= 1.5 °C` in `<= 30s`), and missing/offline streams. |
| **Sensor Diagnostics** | Flags implausible EMI/wiring jumps (`>= 5.0 °C` in `<= 20s`), frozen sensors (`0.00 °C` variance over `>= 30` consecutive samples AND `>= 180s`, avoiding false alarms on `0.0625 °C` DS18B20 LSB quantization), communication gaps (`> max(20s, 3 × median_cadence)`), and monotonic drift (`>= 36` samples over `>= 15 min`, `R² >= 0.65`, sign consistency `>= 70%`). *Software diagnostics assess signal plausibility only and do not verify physical calibration.* |
| **Cooling Performance** | Tracks inside/outside differential (`ΔT`), 5-minute OLS cooling/warming rate (`°C/min`), trend classification, and historical excursion recovery time. *Explicitly distinguished from compressor power or refrigeration COP efficiency.* |
| **30-Min Forecasting** | Separate inside and outside projections (`+5`, `+10`, `+15`, `+30 min`) using exponentially recency-weighted OLS (`10 min` half-life) with residual 95% prediction intervals (minimum `±0.15 °C` half-width floor) and threshold-crossing warnings. Refuses predictions (`insufficient_data`) below `24` continuous samples / `120s` span. |

---

## 📐 Mathematical Models & Decision Equations

Every temperature decision, mode transition, anomaly trigger, and forecast in MilkChill Monitor is governed by deterministic equations across the firmware, frontend simulator, and backend diagnostics service (`milkchill-diag-v1.0`).

### 1. Sensor Validity & System Mode Decision
12-bit DS18B20 readings have a quantization step of $\Delta T_{\mathrm{LSB}} = \frac{1}{16}^\circ\mathrm{C} = 0.0625^\circ\mathrm{C}$. A sample $T$ is accepted as valid only if:

```math
\mathrm{valid}(T) \iff \text{status} = \text{"online"} \land \mathrm{finite}(T) \land T \neq -127.0 \land -55.0 \le T \le 125.0
```

System online status and active data source are decided from heartbeat age ($t_{\mathrm{now}} - t_{\mathrm{heartbeat}}$) and dual-sensor readiness:

```math
\text{ESP32 Online} = (t_{\mathrm{now}} - t_{\mathrm{heartbeat}} \le 15\text{ s}), \qquad \text{Hardware Ready} = \text{Valid Inside} \land \text{Valid Outside}
```

```math
\text{Data Source} =
\begin{cases}
\text{SIMULATED} & \text{if simulation is enabled and hardware is not locked} \\
\text{HARDWARE} & \text{if ESP32 Online and Hardware Ready} \\
\text{OFFLINE} & \text{otherwise (never falls back to simulated data)}
\end{cases}
```

### 2. Simulated Temperature Generation (2-Second Cadence)
When simulation is active ([frontend/src/services/simulator.ts](frontend/src/services/simulator.ts)), inside and outside temperatures evolve via bounded mean-reverting random walks around $4.3^\circ\mathrm{C}$ and $29.0^\circ\mathrm{C}$:

```math
T_{\mathrm{in}}(t + 2\text{s}) = \mathrm{clamp}\left(T_{\mathrm{in}}(t) + 0.04\big(4.3 - T_{\mathrm{in}}(t)\big) + 0.08\sin\left(\frac{2\pi (t \bmod 180)}{180}\right) + \mathcal{U}(-0.12, 0.12),\ 2.1,\ 7.8\right)
```

```math
T_{\mathrm{out}}(t + 2\text{s}) = \mathrm{clamp}\left(T_{\mathrm{out}}(t) + 0.03\big(29.0 - T_{\mathrm{out}}(t)\big) + \mathcal{U}(-0.15, 0.15),\ 24.2,\ 34.8\right)
```

### 3. Thermal Differential, Rate of Change & Cooling Recovery
For timestamps paired within $\le 10\text{ s}$, the container thermal gradient is $\Delta T_i = T_{\mathrm{outside},i} - T_{\mathrm{inside},i}$.

To prevent telemetry outages from skewing derivatives, time-series points are split into continuous segments wherever $\Delta t > 60\text{ s}$. Within the trailing $5$-minute continuous window ($x_k = (t_k - t_0)/60$ in minutes), the Ordinary Least Squares (OLS) temperature rate $m$ ($^\circ\mathrm{C/min}$) and fit $R^2$ are:

```math
m = \frac{\sum_k (x_k - \bar{x})(y_k - \bar{y})}{\sum_k (x_k - \bar{x})^2}, \qquad R^2 = \frac{\big(\sum_k (x_k - \bar{x})(y_k - \bar{y})\big)^2}{\sum_k (x_k - \bar{x})^2 \sum_k (y_k - \bar{y})^2}
```

Cooling trend classification:

```math
\text{Trend} =
\begin{cases}
\text{cooling} & m_{\mathrm{inside}} \le -0.05^\circ\mathrm{C/min} \\
\text{warming} & m_{\mathrm{inside}} \ge +0.05^\circ\mathrm{C/min} \\
\text{steady} & \lvert m_{\mathrm{inside}} \rvert < 0.05^\circ\mathrm{C/min}
\end{cases}
```

When a warming excursion ($T_k - T_{\min,12} \ge 0.8^\circ\mathrm{C}$ or $T_k > T_{\max}$) cools back below $\max(T_{\mathrm{baseline}} + 0.25,\ T_{\max})$ with at least a $0.5^\circ\mathrm{C}$ drop from its peak:

```math
t_{\mathrm{recovery}} = \frac{t_{\mathrm{recovered}} - t_{\mathrm{peak}}}{60}\ (\text{min}), \qquad r_{\mathrm{cool}} = \frac{T_{\mathrm{recovered}} - T_{\mathrm{peak}}}{t_{\mathrm{recovery}}}\ (^\circ\mathrm{C/min})
```

### 4. Anomaly & Sensor Diagnostic Threshold Rules
Using sample standard deviation $\sigma = \sqrt{\frac{1}{N-1}\sum_{k=1}^{N}(y_k - \bar{y})^2}$ over the trailing $N \le 20$ samples vs. prior baseline:

| Detection Rule | Mathematical Decision Criterion |
| :--- | :--- |
| **Unexpected Fluctuation** | $\sigma_{\mathrm{recent}} \ge \max(0.8^\circ\mathrm{C}, 2.5 \sigma_{\mathrm{baseline}})$ |
| **Unusual Inside Rise** ($5\text{ min}, N \ge 6$) | $m_{\mathrm{short}} \ge +0.25^\circ\mathrm{C/min}$ or both $\bar{y}_{\mathrm{recent}} - \bar{y}_{\mathrm{baseline}} \ge \max(1.5^\circ\mathrm{C}, 3\sigma_{\mathrm{baseline}})$ and $m_{\mathrm{short}} \gt 0.08^\circ\mathrm{C/min}$ |
| **Sudden Step Change** | $\Delta t \le 30\text{ s}$ and $\lvert y_i - y_{i-1} \rvert \ge 1.5^\circ\mathrm{C}$ |
| **Implausible Jump (Fault)** | $\Delta t \le 20\text{ s}$ and $\lvert y_i - y_{i-1} \rvert \ge 5.0^\circ\mathrm{C}$ |
| **Frozen Sensor** | $\max(y) - \min(y) = 0.00^\circ\mathrm{C}$ across $N \ge 30$ consecutive samples and $\Delta t \ge 180\text{ s}$ |
| **Potential Sensor Drift** ($N \ge 36, \ge 15\text{ min}$) | $\lvert m_{\mathrm{full}} \rvert \ge 0.02^\circ\mathrm{C/min}$, $R^2 \ge 0.65$, and $\max(p_+, p_-) \ge 0.70$ |
| **Communication Interruption** | $\Delta t \gt \max(20\text{ s}, 3 \times \mathrm{median}(\Delta t))$ |

### 5. Short-Term Forecasting & 95% Prediction Interval
On a trailing continuous segment ($\le 30\text{ min}$, $N \ge 24$, span $\ge 120\text{ s}$) with relative time $x_k = (t_k - t_{\mathrm{end}})/60 \le 0$, exponential recency weights with a $10$-minute half-life give recent thermal dynamics higher influence:

```math
w_k = \exp\left(\ln(0.5)\cdot\frac{|x_k|}{10}\right)
```

Weighted linear regression parameters:

```math
\bar{x}_w = \frac{\sum w_k x_k}{\sum w_k}, \quad \bar{y}_w = \frac{\sum w_k y_k}{\sum w_k}, \quad \hat{\beta}_1 = \frac{\sum w_k(x_k - \bar{x}_w)(y_k - \bar{y}_w)}{\sum w_k(x_k - \bar{x}_w)^2}, \quad \hat{\beta}_0 = \bar{y}_w - \hat{\beta}_1\bar{x}_w
```

For each horizon $h \in \lbrace 5, 10, 15, 30 \rbrace\text{ min}$, the projected temperature and 95% prediction interval (with a $0.15^\circ\mathrm{C}$ residual floor) are:

```math
\hat{y}(h) = \hat{\beta}_0 + \hat{\beta}_1 h, \qquad \sigma_{\mathrm{res}} = \max\left(0.15,\ \sqrt{\frac{\sum_{k=1}^{n}(y_k - (\hat{\beta}_0 + \hat{\beta}_1 x_k))^2}{\max(1, n - 2)}}\right)
```

```math
\mathrm{PI}_{95}(h) = \hat{y}(h) \pm 1.96\,\sigma_{\mathrm{res}}\sqrt{1 + \frac{1}{n} + \frac{(h - \bar{x})^2}{\max\left(1,\ \sum_{k=1}^{n}(x_k - \bar{x})^2\right)}}
```

If $\hat{\beta}_1$ moves toward an active limit $T_{\mathrm{limit}}$ ($T_{\max}$ or $T_{\min}$), the estimated crossing time is $t_{\mathrm{cross}} = \frac{T_{\mathrm{limit}} - y_{\mathrm{latest}}}{\hat{\beta}_1}$, triggering a `predictive_warning` whenever $0 \lt t_{\mathrm{cross}} \le 30\text{ min}$.

---

## 🔌 Hardware Configuration (ESP32 + Arduino IDE 2.x)

| Component | Interface | ESP32 Pin / Address | Notes |
| :--- | :--- | :--- | :--- |
| **DS18B20 Sensor 1 (Inside)** | 1-Wire Digital | `GPIO 4` (`DATA`) | 4.7 kΩ pull-up to `3.3V` |
| **DS18B20 Sensor 2 (Outside)** | 1-Wire Digital | `GPIO 4` (`DATA`) | Shared OneWire bus; index swap supported in `config.h` |
| **SSD1306 OLED (128×64)** | I2C (`0x3C`) | `SDA = GPIO 21`, `SCL = GPIO 22` | Updates every 2s regardless of Wi-Fi status |
| **Wi-Fi Uplink** | 802.11 b/g/n (2.4 GHz) | Internal RF | Auto-reconnects; syncs UTC via NTP (`pool.ntp.org`, `time.nist.gov`); supports HTTP LAN & HTTPS TLS (`TLS_ROOT_CA`) |

---

## 📊 Observed Results & Verification

### 1. Live Hardware Chilling Session Results (MySQL `milkchill_monitor`)
Captured from physical `MILK_ESP32_01` telemetry stored in MySQL:
- **Hardware Telemetry Volume**: `766` validated packets (`0` invalid/null values) spanning `148.2` minutes (`~2.47` hours) at a `5.0s` median sampling cadence.
- **Thermal Range Observed**: Inside container chilled from `25.81 °C` down to **`3.81 °C`**, while outside ambient ranged from **`24.88 °C` to `32.69 °C`**.
- **Thermal Differential**: Latest `ΔT (Outside - Inside)` reached **`21.13 °C`** (`mean ΔT = 6.94 °C`), with a trailing 5-minute cooling rate of `-0.045 °C/min`.
- **Diagnostics Executed**: Inside DS18B20 classified `healthy` across all `766` samples; engine accurately identified real hotspot/power gaps (`8` gaps, max `2404s`) and transient outside steps without fabricating cooling recovery cycles (`0` cycles observed).

> *Note: Short-term 30-minute forecasts are statistical trend projections with 95% prediction intervals and have not yet been backtested against independent multi-day milk-chilling cycles.*

### 2. Automated Software Verification
- **Backend (`pytest`)**: `.\.venv\Scripts\pytest.exe -v` in `backend/` (isolated in-memory SQLite session override) — **13 passed** (`5` telemetry/WebSocket/heartbeat tests + `8` Phase 9 intelligence tests covering normal quantization, sudden/implausible jumps, gradual rise & forecast crossing, frozen sensors, missing data/gaps, insufficient data, hardware/simulation isolation, and persistence/acknowledgement).
- **Frontend (`TypeScript` + `Vite` + `ESLint`)**: `npm run build` (`tsc -b && vite build`) and `npm run lint` (`eslint .`) — **passed with exit code `0`**.

---

## 🚀 Quick Start

### 1. Backend (FastAPI + MySQL 8)
```powershell
cd backend
copy .env.example .env
# Edit .env with your MySQL credentials
python -m venv .venv
.\.venv\Scripts\pip.exe install -r requirements.txt
.\.venv\Scripts\uvicorn.exe app.main:app --host 0.0.0.0 --port 8000 --reload
```

### 2. Frontend (React + Vite)
```powershell
cd frontend
npm install
cd ..
npm run dev
```
Open `http://localhost:5173/` in your browser.

### 3. ESP32 Firmware (Arduino IDE 2.x)
1. Copy `firmware/milkchill_esp32/config.example.h` to `firmware/milkchill_esp32/config.h`.
2. Fill in your 2.4 GHz `WIFI_SSID`, `WIFI_PASSWORD`, and laptop LAN IP in `BACKEND_URL`.
3. Install `OneWire`, `DallasTemperature`, `Adafruit SSD1306`, and `Adafruit GFX Library` in Arduino IDE 2.x.
4. Open `firmware/milkchill_esp32/milkchill_esp32.ino` and upload to your ESP32.

---

## 📁 Repository Layout

```text
MilkChill/
├── backend/
│   ├── app/
│   │   ├── services/
│   │   │   ├── telemetry_service.py      # Ingestion, heartbeat & readiness state
│   │   │   └── intelligence_service.py   # Phase 9 diagnostics, cooling & forecasts
│   │   ├── config.py                     # Env settings & MySQL URL builder
│   │   ├── database.py                   # SQLAlchemy engine & auto-schema init
│   │   ├── main.py                       # FastAPI REST + WebSocket server
│   │   ├── models.py                     # ORM tables (telemetry, device, findings)
│   │   ├── schemas.py                    # Pydantic validation & DTOs
│   │   └── websocket_manager.py          # Multi-client WS broadcast manager
│   ├── tests/
│   │   ├── test_telemetry.py             # Ingestion, WS & offline tests
│   │   └── test_intelligence.py          # Phase 9 diagnostics & forecast tests
│   ├── schema.sql                        # MySQL 8 DDL
│   ├── requirements.txt
│   └── .env.example
├── firmware/
│   └── milkchill_esp32/
│       ├── milkchill_esp32.ino           # Arduino IDE 2.x ESP32 sketch
│       ├── config.example.h              # Credential-free config template
│       └── README.md
├── frontend/
│   └── src/
│       ├── components/                   # Header, Sidebar, Cards, Chart, Status
│       ├── hooks/useTelemetryStore.ts    # WS + Simulation + Intelligence state
│       ├── pages/                        # Dashboard, Analytics, History, Intelligence, Alerts, Device, Settings
│       ├── services/simulator.ts         # Isolated 2s test telemetry generator
│       └── types/telemetry.ts
├── docs/screenshots/                     # Live web app screenshots
├── package.json                          # Root convenience npm scripts
└── README.md
```
