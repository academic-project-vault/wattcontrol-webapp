-- WattControl / WattRoom Seeder Data
-- Demo data is scoped STRICTLY to the demo account (admin@wattroom.id).
-- Newly registered users start with 0 rooms, 0 bills, and their own default app_settings row.

-- 1. Demo Account
INSERT INTO users (full_name, email, password_hash, role, whatsapp_number)
VALUES (
  'Ibu Kos (Demo)',
  'admin@wattroom.id',
  'wattroom_salt_v1:8c6976e5b5410415bde908bd4dee15dfb167a9c873fc4bb8a81f6f2ab448a918',
  'admin',
  '081200000000'
)
ON CONFLICT (email) DO NOTHING;

-- 2. Default App Settings for Demo Account
INSERT INTO app_settings (
  user_id,
  standard_quota_kwh,
  warning_threshold_kwh,
  rate_per_kwh,
  total_power_va,
  wa_message_template
)
SELECT
  u.id,
  100,
  80,
  1444.70,
  2200,
  E'Pemberitahuan Kelebihan Pemakaian Listrik - WattRoom\n\nHalo {nama} ({kamar}),\nBerikut rekap penggunaan energi listrik kamar kamu bulan ini:\n\n• Batas Kuota Standar : {kuota}\n• Pemakaian Terkini   : {total}\n• Kelebihan Daya      : +{kelebihan}\n\nAtas kelebihan pemakaian di atas batas standar, dikenakan cas denda sebesar:\n👉 {denda}\n\nMohon nominal denda ini ditransfer bersamaan dengan pembayaran sewa kos bulan ini. Terima kasih!'
FROM users u
WHERE u.email = 'admin@wattroom.id'
ON CONFLICT (user_id) DO NOTHING;

-- 3. Demo Rooms (7 Kamar Kos bound to admin@wattroom.id)
INSERT INTO rooms (user_id, room_number, status, tenant_name, tenant_whatsapp, last_meter_kwh)
SELECT
  u.id, v.room_number, v.status, v.tenant_name, v.tenant_whatsapp, v.last_meter_kwh
FROM users u
CROSS JOIN (
  VALUES
    ('Kamar 01', 'terisi', 'Budi', '081234567890', 1465.50),
    ('Kamar 02', 'terisi', 'Andi', '085712345678', 1385.00),
    ('Kamar 03', 'terisi', 'Rian', '081987654321', 1212.00),
    ('Kamar 04', 'terisi', 'Eko',  '081399887766',   22.00),
    ('Kamar 05', 'terisi', 'Siti', '082144332211',  210.00),
    ('Kamar 06', 'terisi', 'Dewi', '081298765432',  592.00),
    ('Kamar 07', 'kosong', '',     '',              500.00)
) AS v(room_number, status, tenant_name, tenant_whatsapp, last_meter_kwh)
WHERE u.email = 'admin@wattroom.id'
ON CONFLICT (user_id, room_number) DO NOTHING;

-- 4. Demo Monthly Bills (bound to admin@wattroom.id)
INSERT INTO monthly_bills (
  user_id, room_id, period_month, period_year,
  previous_meter_kwh, current_meter_kwh, usage_kwh,
  quota_limit, excess_kwh, fine_amount,
  usage_status, payment_status, is_wa_sent, wa_sent_at
)
SELECT
  r.user_id,
  r.id,
  v.period_month,
  v.period_year,
  v.prev_kwh,
  v.curr_kwh,
  (v.curr_kwh - v.prev_kwh),
  100,
  GREATEST(0, (v.curr_kwh - v.prev_kwh) - 100),
  ROUND(GREATEST(0, (v.curr_kwh - v.prev_kwh) - 100) * 1444.70, 2),
  CASE
    WHEN (v.curr_kwh - v.prev_kwh) > 100 THEN 'OVER LIMIT'
    WHEN (v.curr_kwh - v.prev_kwh) >= 81 THEN 'SIAGA'
    ELSE 'AMAN'
  END,
  v.payment_status,
  v.is_wa_sent,
  CASE WHEN v.is_wa_sent THEN NOW() ELSE NULL END
FROM (
  VALUES
    ('Kamar 01', 12, 2026, 1420.50, 1465.50, 'LUNAS',       false),
    ('Kamar 02', 12, 2026, 1300.00, 1385.00, 'LUNAS',       false),
    ('Kamar 03', 12, 2026, 1100.00, 1212.00, 'BELUM LUNAS', false),
    ('Kamar 04', 12, 2026,   10.00,   22.00, 'LUNAS',       false),
    ('Kamar 05', 12, 2026,  105.00,  210.00, 'BELUM LUNAS', false),
    ('Kamar 06', 12, 2026,  500.00,  592.00, 'LUNAS',       false),
    ('Kamar 01', 11, 2026, 1310.50, 1420.50, 'LUNAS',       true)
) AS v(room_number, period_month, period_year, prev_kwh, curr_kwh, payment_status, is_wa_sent)
JOIN users u ON u.email = 'admin@wattroom.id'
JOIN rooms r ON r.user_id = u.id AND r.room_number = v.room_number
ON CONFLICT (room_id, period_month, period_year) DO NOTHING;
