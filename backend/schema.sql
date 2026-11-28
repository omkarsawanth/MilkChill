-- MilkChill Monitor MySQL 8 Schema

CREATE DATABASE IF NOT EXISTS milkchill_monitor
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE milkchill_monitor;

CREATE TABLE IF NOT EXISTS telemetry_readings (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  device_id VARCHAR(64) NOT NULL,
  inside_temperature DOUBLE NULL,
  outside_temperature DOUBLE NULL,
  inside_sensor_status VARCHAR(16) NOT NULL,
  outside_sensor_status VARCHAR(16) NOT NULL,
  reading_timestamp DATETIME(3) NOT NULL,
  received_at DATETIME(3) NOT NULL,
  source VARCHAR(16) NOT NULL DEFAULT 'HARDWARE',
  INDEX idx_telemetry_device_time (device_id, reading_timestamp),
  INDEX idx_telemetry_timestamp (reading_timestamp)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS device_status (
  device_id VARCHAR(64) PRIMARY KEY,
  last_heartbeat DATETIME(3) NULL,
  inside_sensor_status VARCHAR(16) NOT NULL DEFAULT 'offline',
  outside_sensor_status VARCHAR(16) NOT NULL DEFAULT 'offline',
  seen_valid_inside TINYINT(1) NOT NULL DEFAULT 0,
  seen_valid_outside TINYINT(1) NOT NULL DEFAULT 0,
  hardware_ready TINYINT(1) NOT NULL DEFAULT 0,
  last_inside_temperature DOUBLE NULL,
  last_outside_temperature DOUBLE NULL,
  updated_at DATETIME(3) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS intelligence_findings (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  finding_key VARCHAR(128) NOT NULL,
  device_id VARCHAR(64) NOT NULL,
  data_source VARCHAR(16) NOT NULL DEFAULT 'HARDWARE',
  category VARCHAR(32) NOT NULL,
  finding_type VARCHAR(64) NOT NULL,
  sensor VARCHAR(16) NOT NULL,
  severity VARCHAR(16) NOT NULL,
  title VARCHAR(160) NOT NULL,
  explanation TEXT NOT NULL,
  metric_value DOUBLE NULL,
  baseline_value DOUBLE NULL,
  algorithm_version VARCHAR(32) NOT NULL,
  detected_at DATETIME(3) NOT NULL,
  last_seen_at DATETIME(3) NOT NULL,
  acknowledged TINYINT(1) NOT NULL DEFAULT 0,
  acknowledged_at DATETIME(3) NULL,
  INDEX idx_findings_device_ack (device_id, acknowledged),
  INDEX idx_findings_key (finding_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
