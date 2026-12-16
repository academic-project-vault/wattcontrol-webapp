import { NextResponse } from "next/server";
import { requireAuthUser } from "@/lib/auth";
import { query } from "@/lib/db";
import { fetchEnergyState } from "@/lib/energyRepo";

export async function PATCH(
  request: Request,
  context: { params: { id: string } }
) {
  const auth = requireAuthUser();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const billId = Number(context.params.id);
    if (!Number.isInteger(billId)) {
      return NextResponse.json({ error: "ID tagihan tidak valid." }, { status: 400 });
    }

    const body = await request.json();

    if (typeof body.paid === "boolean") {
      const res = await query(
        `UPDATE monthly_bills
         SET payment_status = $1
         WHERE id = $2 AND user_id = $3
         RETURNING id`,
        [body.paid ? "LUNAS" : "BELUM LUNAS", billId, auth.userId]
      );
      if (res.rowCount === 0) {
        return NextResponse.json({ error: "Tagihan tidak ditemukan." }, { status: 404 });
      }
    }

    if (body.isWaSent === true) {
      const res = await query(
        `UPDATE monthly_bills
         SET is_wa_sent = true, wa_sent_at = NOW()
         WHERE id = $1 AND user_id = $2
         RETURNING id`,
        [billId, auth.userId]
      );
      if (res.rowCount === 0) {
        return NextResponse.json({ error: "Tagihan tidak ditemukan." }, { status: 404 });
      }
    }

    const state = await fetchEnergyState(auth.userId);
    return NextResponse.json({ bills: state.bills });
  } catch (error) {
    console.error("PATCH /api/bills/[id] error:", error);
    return NextResponse.json(
      { error: "Gagal memperbarui status tagihan." },
      { status: 500 }
    );
  }
}
