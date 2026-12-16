import { randomInt } from "crypto";
import { NextResponse } from "next/server";
import { query } from "@/lib/db";

export const runtime = "nodejs";

export async function POST(request: Request) {
  let body: { email?: unknown };
  try {
    body = await request.json() as { email?: unknown };
  } catch {
    return NextResponse.json({ error: "Permintaan tidak valid." }, { status: 400 });
  }

  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ error: "Masukkan alamat email yang valid." }, { status: 400 });
  }

  const brevoApiKey = process.env.BREVO_API_KEY?.trim();
  const brevoSenderEmail = process.env.BREVO_SENDER_EMAIL?.trim();
  const brevoSenderName = process.env.BREVO_SENDER_NAME?.trim() || "WattRoom";

  if (!brevoApiKey || !brevoSenderEmail) {
    return NextResponse.json(
      { error: "Konfigurasi Brevo belum lengkap. Isi BREVO_API_KEY dan BREVO_SENDER_EMAIL di .env.local." },
      { status: 500 },
    );
  }

  const code = randomInt(100000, 1000000).toString();

  try {
    const brevoRes = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        accept: "application/json",
        "content-type": "application/json",
        "api-key": brevoApiKey,
      },
      body: JSON.stringify({
        sender: { name: brevoSenderName, email: brevoSenderEmail },
        to: [{ email }],
        subject: "Kode OTP WattRoom",
        textContent: `Kode OTP WattRoom Anda adalah ${code}. Kode ini berlaku selama 5 menit.`,
        htmlContent: `<div style="font-family:Arial,sans-serif;color:#24292f"><h2>Kode OTP WattRoom</h2><p>Gunakan kode berikut untuk menyelesaikan login Anda:</p><div style="font-size:32px;font-weight:bold;letter-spacing:8px;padding:12px 0">${code}</div><p>Kode berlaku selama 5 menit. Jangan bagikan kode ini kepada siapa pun.</p></div>`,
      }),
    });

    if (!brevoRes.ok) {
      const errText = await brevoRes.text();
      console.error("Brevo gagal mengirim email OTP:", brevoRes.status, errText);
      return NextResponse.json(
        { error: "Brevo gagal mengirim OTP. Periksa BREVO_API_KEY dan BREVO_SENDER_EMAIL di .env.local." },
        { status: 502 },
      );
    }
  } catch (error) {
    console.error("Gagal menghubungi API Brevo:", error);
    return NextResponse.json(
      { error: "Gagal terhubung ke layanan Brevo untuk mengirim OTP." },
      { status: 502 },
    );
  }

  // Persist OTP log to PostgreSQL otp_verifications table
  try {
    const userRes = await query<{ id: number }>(
      `SELECT id FROM users WHERE LOWER(email) = $1 LIMIT 1`,
      [email]
    );
    const userId = userRes.rows[0]?.id ?? null;

    await query(
      `UPDATE otp_verifications
       SET is_used = true
       WHERE LOWER(email) = $1 AND is_used = false`,
      [email]
    );

    await query(
      `INSERT INTO otp_verifications (user_id, email, otp_code, purpose, expires_at, is_used)
       VALUES ($1, $2, $3, 'login', NOW() + INTERVAL '5 minutes', false)`,
      [userId, email, code]
    );
  } catch (dbErr) {
    console.error("Gagal menyimpan log OTP ke PostgreSQL:", dbErr);
    return NextResponse.json(
      { error: "Gagal menyimpan kode OTP ke database." },
      { status: 500 },
    );
  }

  return NextResponse.json({ sent: true });
}
