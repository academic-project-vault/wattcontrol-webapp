import { NextResponse } from "next/server";
import { requireAuthUser } from "@/lib/auth";
import { query } from "@/lib/db";
import { fetchEnergyState } from "@/lib/energyRepo";

export async function PUT(request: Request) {
  const auth = requireAuthUser();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await request.json();
    const ratePerKwh = Number(body.tariffPerKwh ?? 1444.7);
    const standardQuota = Number(body.defaultQuota ?? 100);
    const warningThreshold = Number((standardQuota * 0.8).toFixed(2));
    const waTemplate = String(body.waTemplate || "");

    await query(
      `INSERT INTO app_settings (
         user_id, standard_quota_kwh, warning_threshold_kwh,
         rate_per_kwh, total_power_va, wa_message_template, updated_at
       )
       VALUES ($1, $2, $3, $4, 2200, $5, NOW())
       ON CONFLICT (user_id)
       DO UPDATE SET
         standard_quota_kwh = EXCLUDED.standard_quota_kwh,
         warning_threshold_kwh = EXCLUDED.warning_threshold_kwh,
         rate_per_kwh = EXCLUDED.rate_per_kwh,
         wa_message_template = EXCLUDED.wa_message_template,
         updated_at = NOW()`,
      [auth.userId, standardQuota, warningThreshold, ratePerKwh, waTemplate]
    );

    const state = await fetchEnergyState(auth.userId);
    return NextResponse.json({ settings: state.settings });
  } catch (error) {
    console.error("PUT /api/settings error:", error);
    return NextResponse.json(
      { error: "Gagal menyimpan pengaturan." },
      { status: 500 }
    );
  }
}
