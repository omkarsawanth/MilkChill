import type { TelemetryReading } from '../types/telemetry';

export const SIMULATED_DEVICE_ID = 'MILK_ESP32_01';

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

const round1 = (value: number): number => Math.round(value * 10) / 10;

/**
 * Generates a realistic 24-hour historical simulated series so the 1h, 6h, 12h,
 * and 24h views immediately display smooth, plausible chiller & ambient cycles.
 *
 * Inside range: ~2–8 °C (illustrative test range, not validated food-safety limits)
 * Outside range: ~24–35 °C (illustrative test range)
 */
export function seedHistoricalSimulatedReadings(nowMs: number = Date.now()): TelemetryReading[] {
  const readings: TelemetryReading[] = [];
  const totalHours = 24;
  const stepMs = 2 * 60 * 1000; // 2-minute resolution for 24h history (720 points)
  const startMs = nowMs - totalHours * 60 * 60 * 1000;

  let inside = 4.1;
  let outside = 28.4;

  for (let t = startMs; t <= nowMs - 4000; t += stepMs) {
    const hoursElapsed = (t - startMs) / (60 * 60 * 1000);
    // Simulate compressor chill cycles (~45 min period) + slight warm pulse at ~14h and ~21h
    const compressorCycle = Math.sin(hoursElapsed * 8.4) * 0.85;
    const lidOpeningBump =
      Math.abs(hoursElapsed - 14.2) < 0.35
        ? 1.8 * Math.cos(((hoursElapsed - 14.2) / 0.35) * (Math.PI / 2))
        : Math.abs(hoursElapsed - 21.4) < 0.25
          ? 1.4 * Math.cos(((hoursElapsed - 21.4) / 0.25) * (Math.PI / 2))
          : 0;

    const targetInside = 4.2 + compressorCycle + lidOpeningBump;
    inside = clamp(inside + (targetInside - inside) * 0.35 + (Math.random() - 0.5) * 0.2, 2.2, 7.6);

    // Diurnal ambient curve between ~24.8 °C and ~34.4 °C
    const diurnal = Math.sin((hoursElapsed / 24) * Math.PI * 2 - Math.PI / 3) * 4.1;
    const targetOutside = 29.2 + diurnal;
    outside = clamp(outside + (targetOutside - outside) * 0.25 + (Math.random() - 0.5) * 0.3, 24.1, 34.8);

    readings.push({
      id: `sim-${t}`,
      device_id: SIMULATED_DEVICE_ID,
      inside_temperature: round1(inside),
      outside_temperature: round1(outside),
      inside_sensor_status: 'online',
      outside_sensor_status: 'online',
      timestamp: new Date(t).toISOString(),
      source: 'SIMULATED',
      epochMs: t,
    });
  }

  return readings;
}

/**
 * Generates the next simulated reading (every 2 seconds) staying smoothly within
 * the illustrative 2–8 °C inside and 24–35 °C outside ranges.
 */
export function generateNextSimulatedReading(
  previous: TelemetryReading | undefined,
  nowMs: number = Date.now(),
): TelemetryReading {
  const prevInside = previous?.inside_temperature ?? 4.2;
  const prevOutside = previous?.outside_temperature ?? 28.6;

  // Gentle mean-reverting random walk with subtle chiller oscillation
  const phase = (nowMs / 1000) % 180;
  const cycleBias = Math.sin((phase / 180) * Math.PI * 2) * 0.08;
  const meanPullInside = (4.3 - prevInside) * 0.04;
  const nextInside = clamp(
    prevInside + meanPullInside + cycleBias + (Math.random() - 0.5) * 0.24,
    2.1,
    7.8,
  );

  const meanPullOutside = (29.0 - prevOutside) * 0.03;
  const nextOutside = clamp(
    prevOutside + meanPullOutside + (Math.random() - 0.5) * 0.3,
    24.2,
    34.8,
  );

  return {
    id: `sim-${nowMs}-${Math.random().toString(36).slice(2, 6)}`,
    device_id: SIMULATED_DEVICE_ID,
    inside_temperature: round1(nextInside),
    outside_temperature: round1(nextOutside),
    inside_sensor_status: 'online',
    outside_sensor_status: 'online',
    timestamp: new Date(nowMs).toISOString(),
    source: 'SIMULATED',
    epochMs: nowMs,
  };
}
