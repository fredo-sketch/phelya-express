import { NextResponse } from "next/server";
import { supabaseAnon } from "@/lib/supabase/server";
import { galat } from "@/lib/api/guard";

/** Daftar gudang aktif beserta kota yang dilayani dan radius jemput (km). Radius null = memakai batas global dari pengaturan. */
export async function GET() {
  const db = supabaseAnon();
  const [h, k, p] = await Promise.all([
    db.from("hubs").select("id, nama, kota_id, alamat, lat, lng, radius_jemput_km").eq("aktif", true),
    db.from("kota").select("id, hub_id"),
    db.from("pengaturan").select("jemput_maks_km, jemput_min_berat").eq("id", 1).maybeSingle(),
  ]);
  if (h.error || k.error) return galat("Gagal memuat gudang.", 500);
  const maksGlobal = p.data?.jemput_maks_km ?? 10;
  const hubs = h.data.map((x) => ({
    id: x.id, nama: x.nama, kota: x.kota_id, alamat: x.alamat, lat: Number(x.lat), lng: Number(x.lng),
    radiusKm: x.radius_jemput_km ?? maksGlobal,
  }));
  const hubKota = Object.fromEntries(k.data.map((x) => [x.id, x.hub_id]));
  return NextResponse.json({ ok: true, hubs, hubKota, jemputMinBerat: p.data?.jemput_min_berat ?? 1 }, { headers: { "Cache-Control": "public, max-age=300" } });
}
