import { NextResponse } from "next/server";
import { requireAuthUser } from "@/lib/auth";
import { withTransaction } from "@/lib/db";
import { fetchEnergyState } from "@/lib/energyRepo";

export async function POST(request: Request) {
  const auth = requireAuthUser();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await request.json();
    const readings: { id: string; currentMeter: number }[] = Array.isArray(body.readings)
      ? body.readings
      : [];

    if (readings.length === 0) {
      return NextResponse.json(
        { error: "Data pembacaan meteran tidak boleh kosong." },
        { status: 400 }
      );
    }

    const now = new Date();
    const periodMonth = Number(body.periodMonth) || now.getMonth() + 1;
    const periodYear = Number(body.periodYear) || now.getFullYear();

    const state = await withTransaction(async (client) => {
      const settingsRes = await client.query(
        `SELECT standard_quota_kwh, warning_threshold_kwh, rate_per_kwh
         FROM app_settings
         WHERE user_id = $1
         LIMIT 1`,
        [auth.userId]
      );
      const s = settingsRes.rows[0];
      const quotaLimit = s ? Number(s.standard_quota_kwh) : 100;
      const warningThreshold = s ? Number(s.warning_threshold_kwh) : 80;
      const ratePerKwh = s ? Number(s.rate_per_kwh) : 1444.7;

      for (const item of readings) {
        const roomId = Number(item.id);
        const currentMeter = Number(item.currentMeter);
        if (!Number.isInteger(roomId) || isNaN(currentMeter)) continue;

        // Strictly verify room ownership (user_id)
        const roomRes = await client.query(
          `SELECT id, status, last_meter_kwh
           FROM rooms
           WHERE id = $1 AND user_id = $2
           FOR UPDATE`,
          [roomId, auth.userId]
        );
        const room = roomRes.rows[0];
        if (!room || room.status !== "terisi") continue;

        const existingBillRes = await client.query(
          `SELECT id, previous_meter_kwh, payment_status
           FROM monthly_bills
           WHERE room_id = $1 AND user_id = $2 AND period_month = $3 AND period_year = $4`,
          [roomId, auth.userId, periodMonth, periodYear]
        );
        const existingBill = existingBillRes.rows[0];

        const previousMeter = existingBill
          ? Number(existingBill.previous_meter_kwh)
          : Number(room.last_meter_kwh);

        const usageKwh = Math.max(
          0,
          Number((currentMeter - previousMeter).toFixed(2))
        );

        let usageStatus: "AMAN" | "SIAGA" | "OVER LIMIT" = "AMAN";
        if (usageKwh > quotaLimit) {
          usageStatus = "OVER LIMIT";
        } else if (usageKwh > warningThreshold) {
          usageStatus = "SIAGA";
        }

        const excessKwh = Math.max(
          0,
          Number((usageKwh - quotaLimit).toFixed(2))
        );
        const fineAmount = Number((excessKwh * ratePerKwh).toFixed(2));
        const paymentStatus =
          usageStatus === "OVER LIMIT"
            ? existingBill?.payment_status === "LUNAS"
              ? "LUNAS"
              : "BELUM LUNAS"
            : "LUNAS";

        await client.query(
          `INSERT INTO monthly_bills (
             user_id, room_id, period_month, period_year,
             previous_meter_kwh, current_meter_kwh, usage_kwh,
             quota_limit, excess_kwh, fine_amount,
             usage_status, payment_status, recorded_at
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, NOW())
           ON CONFLICT (room_id, period_month, period_year)
           DO UPDATE SET
             current_meter_kwh = EXCLUDED.current_meter_kwh,
             usage_kwh = EXCLUDED.usage_kwh,
             quota_limit = EXCLUDED.quota_limit,
             excess_kwh = EXCLUDED.excess_kwh,
             fine_amount = EXCLUDED.fine_amount,
             usage_status = EXCLUDED.usage_status,
             payment_status = CASE
               WHEN EXCLUDED.usage_status = 'OVER LIMIT' AND monthly_bills.payment_status = 'LUNAS' THEN 'LUNAS'
               ELSE EXCLUDED.payment_status
             END,
             recorded_at = NOW()`,
          [
            auth.userId,
            roomId,
            periodMonth,
            periodYear,
            previousMeter,
            currentMeter,
            usageKwh,
            quotaLimit,
            excessKwh,
            fineAmount,
            usageStatus,
            paymentStatus,
          ]
        );

        await client.query(
          `UPDATE rooms
           SET last_meter_kwh = $1, updated_at = NOW()
           WHERE id = $2 AND user_id = $3`,
          [currentMeter, roomId, auth.userId]
        );
      }

      return fetchEnergyState(auth.userId, client);
    });

    return NextResponse.json(state);
  } catch (error) {
    console.error("POST /api/meter-readings error:", error);
    return NextResponse.json(
      { error: "Gagal menyimpan pencatatan meteran." },
      { status: 500 }
    );
  }
}
