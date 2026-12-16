import { NextResponse } from "next/server";
import { withTransaction } from "@/lib/db";
import { attachSessionCookie } from "@/lib/auth";
import { DEFAULT_SETTINGS } from "@/lib/energyService";

export const runtime = "nodejs";

export async function POST(request: Request) {
  let body: { email?: unknown; code?: unknown; fullName?: unknown };
  try {
    body = await request.json() as { email?: unknown; code?: unknown; fullName?: unknown };
  } catch {
    return NextResponse.json({ error: "Permintaan tidak valid." }, { status: 400 });
  }

  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const code = typeof body.code === "string" ? body.code : "";
  const fullNameInput = typeof body.fullName === "string" ? body.fullName.trim() : "";

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !/^\d{6}$/.test(code)) {
    return NextResponse.json({ error: "Email atau kode OTP tidak valid." }, { status: 400 });
  }

  try {
    const result = await withTransaction(async (client) => {
      const otpRes = await client.query<{ id: number; otp_code: string }>(
        `SELECT id, otp_code
         FROM otp_verifications
         WHERE LOWER(email) = $1
           AND is_used = false
           AND expires_at > NOW()
         ORDER BY created_at DESC
         LIMIT 1
         FOR UPDATE`,
        [email]
      );

      const record = otpRes.rows[0];
      if (!record) return { status: "not_found" as const };
      if (record.otp_code !== code) return { status: "mismatch" as const };

      await client.query(
        `UPDATE otp_verifications SET is_used = true WHERE id = $1`,
        [record.id]
      );

      // Find or create user account for this email
      let userRes = await client.query<{ id: number; full_name: string; email: string; role: string }>(
        `SELECT id, full_name, email, role FROM users WHERE LOWER(email) = $1 LIMIT 1`,
        [email]
      );

      let user = userRes.rows[0];
      if (!user) {
        const displayName = fullNameInput || email.split("@")[0] || "Pengelola";
        const inserted = await client.query<{ id: number; full_name: string; email: string; role: string }>(
          `INSERT INTO users (full_name, email, password_hash, role)
           VALUES ($1, $2, '', 'admin')
           RETURNING id, full_name, email, role`,
          [displayName, email]
        );
        user = inserted.rows[0];
      } else if (fullNameInput && fullNameInput !== user.full_name) {
        const updated = await client.query<{ id: number; full_name: string; email: string; role: string }>(
          `UPDATE users SET full_name = $1, updated_at = NOW() WHERE id = $2
           RETURNING id, full_name, email, role`,
          [fullNameInput, user.id]
        );
        user = updated.rows[0];
      }

      // Ensure default app_settings exists for this user_id (without creating any dummy rooms)
      await client.query(
        `INSERT INTO app_settings (
           user_id, standard_quota_kwh, warning_threshold_kwh,
           rate_per_kwh, total_power_va, wa_message_template
         )
         VALUES ($1, $2, $3, $4, 2200, $5)
         ON CONFLICT (user_id) DO NOTHING`,
        [
          user.id,
          DEFAULT_SETTINGS.defaultQuota,
          80,
          DEFAULT_SETTINGS.tariffPerKwh,
          DEFAULT_SETTINGS.waTemplate,
        ]
      );

      return {
        status: "verified" as const,
        user: {
          id: user.id,
          name: user.full_name,
          email: user.email,
          role: user.role,
        },
      };
    });

    if (result.status === "not_found") {
      return NextResponse.json({ error: "Kode OTP tidak ditemukan atau sudah kedaluwarsa." }, { status: 400 });
    }
    if (result.status === "mismatch") {
      return NextResponse.json({ error: "Kode OTP salah." }, { status: 400 });
    }

    const response = NextResponse.json({
      verified: true,
      user: result.user,
    });
    return attachSessionCookie(response, result.user);
  } catch (dbErr) {
    console.error("Gagal memverifikasi OTP di PostgreSQL:", dbErr);
    return NextResponse.json({ error: "Gagal memverifikasi kode OTP." }, { status: 500 });
  }
}
