import { NextResponse } from "next/server";
import { requireAuthUser } from "@/lib/auth";
import { withTransaction } from "@/lib/db";
import { fetchEnergyState } from "@/lib/energyRepo";
import { DEFAULT_SETTINGS } from "@/lib/energyService";

export async function POST() {
  const auth = requireAuthUser();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const state = await withTransaction(async (client) => {
      // Only reset data owned by the currently authenticated user
      await client.query(`DELETE FROM monthly_bills WHERE user_id = $1`, [auth.userId]);
      await client.query(`DELETE FROM rooms WHERE user_id = $1`, [auth.userId]);
      await client.query(
        `UPDATE app_settings
         SET standard_quota_kwh = $1,
             warning_threshold_kwh = 80,
             rate_per_kwh = $2,
             total_power_va = 2200,
             wa_message_template = $3,
             updated_at = NOW()
         WHERE user_id = $4`,
        [
          DEFAULT_SETTINGS.defaultQuota,
          DEFAULT_SETTINGS.tariffPerKwh,
          DEFAULT_SETTINGS.waTemplate,
          auth.userId,
        ]
      );

      return fetchEnergyState(auth.userId, client);
    });

    return NextResponse.json(state);
  } catch (error) {
    console.error("POST /api/settings/reset error:", error);
    return NextResponse.json(
      { error: "Gagal mereset data akun." },
      { status: 500 }
    );
  }
}
