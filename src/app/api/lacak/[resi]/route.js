import { NextResponse } from "next/server";
import { ambilLacak } from "@/lib/lacak";
import { galat } from "@/lib/api/guard";

/** Data pelacakan terbaru (riwayat + simulasi). Dipanggil berkala oleh peta/riwayat langsung. Publik, data pribadi sudah disamarkan. */
export async function GET(_request, { params }) {
  const { resi } = await params;
  const order = await ambilLacak(resi);
  if (!order) return galat("Nomor resi tidak ditemukan.", 404);
  return NextResponse.json({ ok: true, order }, { headers: { "Cache-Control": "no-store" } });
}
