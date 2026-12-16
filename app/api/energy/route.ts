import { NextResponse } from "next/server";
import { requireAuthUser } from "@/lib/auth";
import { fetchEnergyState } from "@/lib/energyRepo";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = requireAuthUser();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const state = await fetchEnergyState(auth.userId);
    return NextResponse.json(state);
  } catch (error) {
    console.error("GET /api/energy error:", error);
    return NextResponse.json(
      { error: "Gagal memuat data energi dari database." },
      { status: 500 }
    );
  }
}
