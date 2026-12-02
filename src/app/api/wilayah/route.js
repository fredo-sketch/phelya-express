import { NextResponse } from "next/server";
import { supabaseAnon } from "@/lib/supabase/server";
import { galat } from "@/lib/api/guard";

/**
 * Wilayah bertingkat untuk alamat.
 *  ?kota=semarang                 -> daftar kecamatan
 *  ?kota=semarang&kecamatan=Genuk -> daftar kelurahan + kode pos
 */
export async function GET(request) {
  const q = new URL(request.url).searchParams;
  const kota = String(q.get("kota") ?? "");
  const kec = q.get("kecamatan");
  if (!/^[a-z0-9_-]{2,40}$/.test(kota)) return galat("Pilih kota terlebih dahulu.", 422);
  const db = supabaseAnon();
  const cache = { "Cache-Control": "public, max-age=3600" };

  if (!kec) {
    const { data, error } = await db.from("wilayah").select("kecamatan, provinsi, kota_admin").eq("kota_id", kota).limit(2000);
    if (error) return galat("Gagal memuat kecamatan.", 500);
    const unik = new Map();
    for (const r of data) unik.set(r.kecamatan, { nama: r.kecamatan, kotaAdmin: r.kota_admin, provinsi: r.provinsi });
    const kecamatan = [...unik.values()].sort((a, b) => a.nama.localeCompare(b.nama, "id"));
    return NextResponse.json({ ok: true, kecamatan }, { headers: cache });
  }
  const { data, error } = await db.from("wilayah").select("kelurahan, kode_pos, kota_admin, provinsi").eq("kota_id", kota).eq("kecamatan", String(kec)).limit(500);
  if (error) return galat("Gagal memuat kelurahan.", 500);
  const kelurahan = data.map((r) => ({ nama: r.kelurahan, kodePos: r.kode_pos })).sort((a, b) => a.nama.localeCompare(b.nama, "id"));
  return NextResponse.json({ ok: true, kelurahan, kotaAdmin: data[0]?.kota_admin ?? null, provinsi: data[0]?.provinsi ?? null }, { headers: cache });
}
