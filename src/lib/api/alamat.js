const teks = (v) => String(v ?? "").trim();
const angka = (v) => (v == null || v === "" ? null : Number(v));

/**
 * Membaca alamat bertingkat dari body request. Alamat lengkap disusun dan divalidasi di database
 * (alamat_lengkap), jadi di sini hanya cek bentuk dasar supaya pesan galat cepat dan jelas.
 * Mengembalikan { data } atau { galat } (string).
 */
export function bacaAlamat(b) {
  const d = {
    pKec: teks(b.pKecamatan), pKel: teks(b.pKelurahan), pPos: teks(b.pKodepos),
    rKec: teks(b.rKecamatan), rKel: teks(b.rKelurahan), rPos: teks(b.rKodepos),
    jLat: angka(b.jemputLat), jLng: angka(b.jemputLng),
    rLat: angka(b.penerimaLat), rLng: angka(b.penerimaLng),
  };
  if (!d.pKec || !d.pKel || !/^\d{5}$/.test(d.pPos)) return { galat: "Lengkapi alamat pengirim sampai kecamatan, kelurahan, dan kode pos." };
  if (!d.rKec || !d.rKel || !/^\d{5}$/.test(d.rPos)) return { galat: "Lengkapi alamat penerima sampai kecamatan, kelurahan, dan kode pos." };
  if ((d.rLat == null) !== (d.rLng == null)) return { galat: "Titik peta penerima tidak lengkap." };
  for (const v of [d.jLat, d.jLng, d.rLat, d.rLng]) if (v != null && !Number.isFinite(v)) return { galat: "Koordinat tidak valid." };
  return { data: d };
}

/** Parameter RPC untuk kolom alamat bertingkat (dipakai buat_order dan buat_order_admin). */
export function paramAlamat(d, metode) {
  return {
    p_jemput_lat: metode === "jemput" ? d.jLat : null, p_jemput_lng: metode === "jemput" ? d.jLng : null,
    p_pengirim_kecamatan: d.pKec, p_pengirim_kelurahan: d.pKel, p_pengirim_kodepos: d.pPos,
    p_penerima_kecamatan: d.rKec, p_penerima_kelurahan: d.rKel, p_penerima_kodepos: d.rPos,
    p_penerima_lat: d.rLat, p_penerima_lng: d.rLng,
  };
}
