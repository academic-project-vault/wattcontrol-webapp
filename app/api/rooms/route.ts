import { NextResponse } from "next/server";
import { requireAuthUser } from "@/lib/auth";
import { query } from "@/lib/db";
import { fetchEnergyState } from "@/lib/energyRepo";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = requireAuthUser();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { rooms } = await fetchEnergyState(auth.userId);
    return NextResponse.json({ rooms });
  } catch (error) {
    console.error("GET /api/rooms error:", error);
    return NextResponse.json(
      { error: "Gagal mengambil data kamar." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const auth = requireAuthUser();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await request.json();
    const roomNumber = String(body.roomNumber || "").trim();
    const status = body.status === "Kosong" || body.status === "kosong" ? "kosong" : "terisi";
    const tenantName = status === "kosong" ? "" : String(body.tenantName || "").trim();
    const whatsapp = status === "kosong" ? "" : String(body.whatsapp || "").trim();
    const lastMeter = Number(body.currentMeter ?? body.previousMeter ?? 0);

    if (!roomNumber) {
      return NextResponse.json({ error: "Nomor kamar wajib diisi." }, { status: 400 });
    }

    const res = await query(
      `INSERT INTO rooms (user_id, room_number, status, tenant_name, tenant_whatsapp, last_meter_kwh)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id`,
      [auth.userId, roomNumber, status, tenantName, whatsapp, isNaN(lastMeter) ? 0 : lastMeter]
    );

    const state = await fetchEnergyState(auth.userId);
    const created = state.rooms.find((r) => r.id === String(res.rows[0].id));
    return NextResponse.json({ room: created, rooms: state.rooms }, { status: 201 });
  } catch (error: unknown) {
    console.error("POST /api/rooms error:", error);
    const message =
      error instanceof Error && error.message.includes("unique")
        ? "Nomor kamar sudah terdaftar di akun ini."
        : "Gagal menambahkan kamar.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
