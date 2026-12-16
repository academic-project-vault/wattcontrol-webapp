-- WattControl / WattRoom Multi-Tenant PostgreSQL Schema
-- Every tenant resource (rooms, monthly_bills, app_settings) is isolated by user_id

-- 1. Users (Accounts / Pengelola Kos)
CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  full_name VARCHAR(120) NOT NULL,
  email VARCHAR(150) UNIQUE NOT NULL,
  password_hash TEXT NOT NULL DEFAULT '',
  role VARCHAR(30) NOT NULL DEFAULT 'admin',
  whatsapp_number VARCHAR(30) DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. OTP Verifications (Login + OTP flow)
CREATE TABLE IF NOT EXISTS otp_verifications (
  id SERIAL PRIMARY KEY,
  user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  email VARCHAR(150) NOT NULL,
  otp_code VARCHAR(10) NOT NULL,
  purpose VARCHAR(30) NOT NULL DEFAULT 'login',
  expires_at TIMESTAMPTZ NOT NULL,
  is_used BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_otp_email_active
  ON otp_verifications (email, is_used, expires_at DESC);

-- 3. Rooms (Master Data Kamar - isolated per user_id)
CREATE TABLE IF NOT EXISTS rooms (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  room_number VARCHAR(50) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'terisi' CHECK (status IN ('terisi', 'kosong')),
  tenant_name VARCHAR(120) NOT NULL DEFAULT '',
  tenant_whatsapp VARCHAR(30) NOT NULL DEFAULT '',
  last_meter_kwh NUMERIC(10, 2) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, room_number)
);

CREATE INDEX IF NOT EXISTS idx_rooms_user_id
  ON rooms (user_id, id ASC);

-- 4. Monthly Bills (Riwayat Catat Meter & Tagihan - isolated per user_id)
CREATE TABLE IF NOT EXISTS monthly_bills (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  room_id INTEGER NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  period_month SMALLINT NOT NULL CHECK (period_month BETWEEN 1 AND 12),
  period_year SMALLINT NOT NULL CHECK (period_year >= 2020),
  previous_meter_kwh NUMERIC(10, 2) NOT NULL,
  current_meter_kwh NUMERIC(10, 2) NOT NULL,
  usage_kwh NUMERIC(10, 2) NOT NULL,
  quota_limit NUMERIC(10, 2) NOT NULL DEFAULT 100,
  excess_kwh NUMERIC(10, 2) NOT NULL DEFAULT 0,
  fine_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  usage_status VARCHAR(20) NOT NULL CHECK (usage_status IN ('AMAN', 'SIAGA', 'OVER LIMIT')),
  payment_status VARCHAR(20) NOT NULL DEFAULT 'BELUM LUNAS' CHECK (payment_status IN ('BELUM LUNAS', 'LUNAS')),
  is_wa_sent BOOLEAN NOT NULL DEFAULT false,
  wa_sent_at TIMESTAMPTZ,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (room_id, period_month, period_year)
);

CREATE INDEX IF NOT EXISTS idx_monthly_bills_user_period
  ON monthly_bills (user_id, period_year DESC, period_month DESC, recorded_at DESC);

-- 5. App Settings (Konfigurasi Dinamis per user_id)
CREATE TABLE IF NOT EXISTS app_settings (
  id SERIAL PRIMARY KEY,
  user_id INTEGER UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  standard_quota_kwh NUMERIC(10, 2) NOT NULL DEFAULT 100,
  warning_threshold_kwh NUMERIC(10, 2) NOT NULL DEFAULT 80,
  rate_per_kwh NUMERIC(10, 2) NOT NULL DEFAULT 1444.70,
  total_power_va INTEGER NOT NULL DEFAULT 2200,
  wa_message_template TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
