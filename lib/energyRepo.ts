import { query } from "@/lib/db";
import { DEFAULT_SETTINGS, type Bill, type Room, type Settings } from "@/lib/energyService";
import type { PoolClient } from "pg";

const MONTH_NAMES_ID = [
  "Jan", "Feb", "Mar", "Apr", "Mei", "Jun",
  "Jul", "Agu", "Sep", "Okt", "Nov", "Des",
];

export function formatPeriodLabel(month: number, year: number): string {
  const name = MONTH_NAMES_ID[month - 1] ?? String(month);
  return `${name} ${year}`;
}

export async function fetchEnergyState(
  userId: number,
  client?: PoolClient
): Promise<{
  settings: Settings;
  rooms: Room[];
  bills: Bill[];
}> {
  const run = client ? client.query.bind(client) : query;

  // Ensure settings row exists for this user
  let settingsRes = await run(
    `SELECT standard_quota_kwh, warning_threshold_kwh, rate_per_kwh, total_power_va, wa_message_template
     FROM app_settings
     WHERE user_id = $1
     LIMIT 1`,
    [userId]
  );

  if (settingsRes.rows.length === 0) {
    await run(
      `INSERT INTO app_settings (
         user_id, standard_quota_kwh, warning_threshold_kwh,
         rate_per_kwh, total_power_va, wa_message_template
       )
       VALUES ($1, $2, 80, $3, 2200, $4)
       ON CONFLICT (user_id) DO NOTHING`,
      [
        userId,
        DEFAULT_SETTINGS.defaultQuota,
        DEFAULT_SETTINGS.tariffPerKwh,
        DEFAULT_SETTINGS.waTemplate,
      ]
    );
    settingsRes = await run(
      `SELECT standard_quota_kwh, warning_threshold_kwh, rate_per_kwh, total_power_va, wa_message_template
       FROM app_settings
       WHERE user_id = $1
       LIMIT 1`,
      [userId]
    );
  }

  const sRow = settingsRes.rows[0];
  const settings: Settings = sRow
    ? {
        tariffPerKwh: Number(sRow.rate_per_kwh),
        defaultQuota: Number(sRow.standard_quota_kwh),
        waTemplate: String(sRow.wa_message_template),
      }
    : DEFAULT_SETTINGS;

  const roomsRes = await run(
    `SELECT
       r.id,
       r.room_number,
       r.status,
       r.tenant_name,
       r.tenant_whatsapp,
       r.last_meter_kwh,
       lb.previous_meter_kwh AS latest_prev_kwh
     FROM rooms r
     LEFT JOIN LATERAL (
       SELECT mb.previous_meter_kwh
       FROM monthly_bills mb
       WHERE mb.room_id = r.id AND mb.user_id = $1
       ORDER BY mb.period_year DESC, mb.period_month DESC, mb.recorded_at DESC
       LIMIT 1
     ) lb ON true
     WHERE r.user_id = $1
     ORDER BY r.id ASC`,
    [userId]
  );

  const rooms: Room[] = roomsRes.rows.map((r) => {
    const currentMeter = Number(r.last_meter_kwh);
    const previousMeter =
      r.latest_prev_kwh !== null && r.latest_prev_kwh !== undefined
        ? Number(r.latest_prev_kwh)
        : currentMeter;
    return {
      id: String(r.id),
      roomNumber: r.room_number,
      tenantName: r.tenant_name || "",
      whatsapp: r.tenant_whatsapp || "",
      status: r.status === "terisi" ? "Terisi" : "Kosong",
      previousMeter,
      currentMeter,
    };
  });

  const billsRes = await run(
    `SELECT
       mb.id,
       mb.room_id,
       r.room_number,
       r.tenant_name,
       r.tenant_whatsapp,
       mb.period_month,
       mb.period_year,
       mb.usage_kwh,
       mb.excess_kwh,
       mb.fine_amount,
       mb.payment_status,
       mb.is_wa_sent,
       mb.wa_sent_at,
       mb.recorded_at
     FROM monthly_bills mb
     JOIN rooms r ON r.id = mb.room_id AND r.user_id = $1
     WHERE mb.user_id = $1
       AND (mb.usage_status = 'OVER LIMIT' OR mb.fine_amount > 0)
     ORDER BY mb.period_year DESC, mb.period_month DESC, mb.recorded_at DESC, mb.id DESC`,
    [userId]
  );

  const bills: Bill[] = billsRes.rows.map((b) => ({
    id: String(b.id),
    period: formatPeriodLabel(Number(b.period_month), Number(b.period_year)),
    roomId: String(b.room_id),
    roomNumber: b.room_number,
    tenantName: b.tenant_name || "",
    whatsapp: b.tenant_whatsapp || "",
    usedKwh: Number(b.usage_kwh),
    excessKwh: Number(b.excess_kwh),
    totalFine: Math.round(Number(b.fine_amount)),
    paid: b.payment_status === "LUNAS",
    isWaSent: Boolean(b.is_wa_sent),
    waSentAt: b.wa_sent_at ? new Date(b.wa_sent_at).toISOString() : null,
    createdAt: new Date(b.recorded_at).toISOString(),
  }));

  return { settings, rooms, bills };
}
