import { wajibMasuk, galat, sukses, dariDb, bacaJson } from "@/lib/api/guard";

/** Admin mengatur simulasi pengiriman (demo): ubah kecepatan atau ulang dari awal. */
export async function POST(request, { params }) {
  const g = await wajibMasuk("admin");
  if (g.respon) return g.respon;
  const { resi } = await params;
  const b = await bacaJson(request);
  const ulang = b.ulang === true;
  const kecepatan = Number(b.kecepatan);
  if (!ulang && !(kecepatan >= 1 && kecepatan <= 600)) return galat("Kecepatan simulasi harus 1 sampai 600.", 422);
  const { data, error } = await g.supabase.rpc("sim_atur", { p_resi: resi, p_kecepatan: ulang ? null : kecepatan, p_ulang: ulang });
  if (error) return dariDb(error);
  return sukses({ sim: data });
}
