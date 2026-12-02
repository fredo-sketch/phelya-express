import { supabaseAnon } from "@/lib/supabase/server";
import { petaLacak } from "@/lib/api/mappers";

/**
 * Pelacakan publik via RPC lacak_resi (data pribadi sudah disamarkan di database). Mengembalikan null jika tidak ada.
 * Sebelum membaca riwayat, simulasi disinkronkan supaya langkah yang sudah lewat (gudang yang disinggahi) ikut tampil.
 * `order.sim` berisi rencana perjalanan untuk peta (null untuk pesanan lama tanpa simulasi).
 */
export async function ambilLacak(resi) {
  const kode = String(resi ?? "").trim().toUpperCase();
  if (!/^[A-Z0-9]{6,20}$/.test(kode)) return null;
  const db = supabaseAnon();
  await db.rpc("sim_sinkron", { p_resi: kode });
  const [lacak, sim] = await Promise.all([db.rpc("lacak_resi", { p_resi: kode }), db.rpc("sim_data", { p_resi: kode })]);
  if (lacak.error || !lacak.data) return null;
  return { ...petaLacak(lacak.data), sim: sim.data ?? null };
}
