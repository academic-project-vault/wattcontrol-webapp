import { NextResponse } from "next/server";
import { requireAuthUser } from "@/lib/auth";
import { query } from "@/lib/db";
import { fetchEnergyState } from "@/lib/energyRepo";

async function handleUpdate(
  request: Request,
  context: { params: { id: string } }
) {
  const auth = requireAuthUser();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const roomId = Number(context.params.id);
    if (!Number.isInteger(roomId)) {
      return NextResponse.json({ error: "ID kamar tidak valid." }, { status: 400 });
    }

    const body = await request.json();
    const fields: string[] = [];
    const values: unknown[] = [];

    if (body.roomNumber !== undefined) {
      values.push(String(body.roomNumber).trim());
      fields.push(`room_number = $${values.length}`);
    }
    if (body.status !== undefined) {
      const normalized = body.status === "Kosong" || body.status === "kosong" ? "kosong" : "terisi";
      values.push(normalized);
      fields.push(`status = $${values.length}`);
    }
    if (body.tenantName !== undefined) {
      values.push(String(body.tenantName).trim());
      fields.push(`tenant_name = $${values.length}`);
    }
    if (body.whatsapp !== undefined) {
      values.push(String(body.whatsapp).trim());
      fields.push(`tenant_whatsapp = $${values.length}`);
    }
    if (body.currentMeter !== undefined) {
      values.push(Number(body.currentMeter) || 0);
      fields.push(`last_meter_kwh = $${values.length}`);
    }

    if (fields.length > 0) {
      fields.push(`updated_at = NOW()`);
      values.push(roomId);
      const idParam = values.length;
      values.push(auth.userId);
      const userParam = values.length;

      const updateRes = await query(
        `UPDATE rooms SET ${fields.join(", ")} WHERE id = $${idParam} AND user_id = $${userParam} RETURNING id`,
        values
      );
      if (updateRes.rowCount === 0) {
        return NextResponse.json({ error: "Kamar tidak ditemukan." }, { status: 404 });
      }
    }

    const state = await fetchEnergyState(auth.userId);
    return NextResponse.json({ rooms: state.rooms });
  } catch (error) {
    console.error("UPDATE /api/rooms/[id] error:", error);
    return NextResponse.json({ error: "Gagal memperbarui kamar." }, { status: 500 });
  }
}

export async function PATCH(
  request: Request,
  context: { params: { id: string } }
) {
  return handleUpdate(request, context);
}

export async function PUT(
  request: Request,
  context: { params: { id: string } }
) {
  return handleUpdate(request, context);
}

export async function DELETE(
  _request: Request,
  context: { params: { id: string } }
) {
  const auth = requireAuthUser();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const roomId = Number(context.params.id);
    if (!Number.isInteger(roomId)) {
      return NextResponse.json({ error: "ID kamar tidak valid." }, { status: 400 });
    }

    const delRes = await query(
      `DELETE FROM rooms WHERE id = $1 AND user_id = $2 RETURNING id`,
      [roomId, auth.userId]
    );
    if (delRes.rowCount === 0) {
      return NextResponse.json({ error: "Kamar tidak ditemukan." }, { status: 404 });
    }

    const state = await fetchEnergyState(auth.userId);
    return NextResponse.json({ rooms: state.rooms, bills: state.bills });
  } catch (error) {
    console.error("DELETE /api/rooms/[id] error:", error);
    return NextResponse.json({ error: "Gagal menghapus kamar." }, { status: 500 });
  }
}
