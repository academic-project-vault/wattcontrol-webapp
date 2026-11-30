import { NextResponse } from "next/server";
import { getOtpStore } from "@/lib/otpStore";

export const runtime = "nodejs";

export async function POST(request: Request) {
  let body: { email?: unknown; code?: unknown };
  try {
    body = await request.json() as { email?: unknown; code?: unknown };
  } catch {
    return NextResponse.json({ error: "Permintaan tidak valid." }, { status: 400 });
  }

  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const code = typeof body.code === "string" ? body.code : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !/^\d{6}$/.test(code)) {
    return NextResponse.json({ error: "Email atau kode OTP tidak valid." }, { status: 400 });
  }

  const store = getOtpStore();
  const record = store.get(email);
  if (!record || record.expiresAt <= Date.now()) {
    store.delete(email);
    return NextResponse.json({ error: "Kode OTP tidak ditemukan atau sudah kedaluwarsa." }, { status: 400 });
  }

  if (record.code !== code) {
    return NextResponse.json({ error: "Kode OTP salah." }, { status: 400 });
  }

  store.delete(email);
  return NextResponse.json({ verified: true });
}
