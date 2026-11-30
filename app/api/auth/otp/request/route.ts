import { randomInt } from "crypto";
import nodemailer from "nodemailer";
import { NextResponse } from "next/server";
import { getOtpStore } from "@/lib/otpStore";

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

  const gmailUser = process.env.GMAIL_USER?.trim();
  const gmailAppPassword = process.env.GMAIL_APP_PASSWORD?.replace(/\s/g, "");
  if (!gmailUser || !gmailAppPassword) {
    return NextResponse.json(
      { error: "Konfigurasi Gmail belum lengkap. Isi GMAIL_USER dan GMAIL_APP_PASSWORD di .env.local." },
      { status: 500 },
    );
  }

  const code = randomInt(100000, 1000000).toString();
  const transporter = nodemailer.createTransport({
    service: "gmail",
    auth: { user: gmailUser, pass: gmailAppPassword },
  });

  try {
    await transporter.sendMail({
      from: `"WattRoom" <${gmailUser}>`,
      to: email,
      subject: "Kode OTP WattRoom",
      text: `Kode OTP WattRoom Anda adalah ${code}. Kode ini berlaku selama 5 menit.`,
      html: `<div style="font-family:Arial,sans-serif;color:#24292f"><h2>Kode OTP WattRoom</h2><p>Gunakan kode berikut untuk menyelesaikan login Anda:</p><div style="font-size:32px;font-weight:bold;letter-spacing:8px;padding:12px 0">${code}</div><p>Kode berlaku selama 5 menit. Jangan bagikan kode ini kepada siapa pun.</p></div>`,
    });
  } catch (error) {
    console.error("Gagal mengirim email OTP:", error);
    return NextResponse.json(
      { error: "Gmail gagal mengirim OTP. Periksa alamat pengirim dan App Password Gmail di .env.local." },
      { status: 502 },
    );
  }

  const store = getOtpStore();
  const now = Date.now();
  for (const [storedEmail, record] of store) {
    if (record.expiresAt <= now) store.delete(storedEmail);
  }
  store.set(email, { code, expiresAt: now + 5 * 60 * 1000 });

  return NextResponse.json({ sent: true });
}
