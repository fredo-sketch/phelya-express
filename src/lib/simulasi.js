// Simulasi pengiriman (demo). Posisi dihitung dari jam virtual yang disimpan di database:
//   waktu_virtual = anchor_elapsed_s + (waktu_server_sekarang - anchor_at) * kecepatan
// Tidak ada worker: tiap klien menghitung posisi dari data yang sama, jadi semua tampilan selalu searah.

export const NAMA_FASE = {
  first_mile: "First mile",
  antar_sendiri: "First mile",
  proses: "Di gudang",
  mid_mile: "Mid mile",
  last_mile: "Last mile",
};

const rad = (d) => (d * Math.PI) / 180;
function km(a, b) {
  const h = Math.sin(rad(b[0] - a[0]) / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(rad(b[1] - a[1]) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
}

/** Selisih jam server dan jam perangkat (ms), diukur saat data diterima. */
export const hitungSelisih = (sim, klienMs = Date.now()) => Date.parse(sim.server_now) - klienMs;

/** Detik virtual yang sudah berjalan (0..total_s). */
export function detikVirtual(sim, selisih, klienMs = Date.now()) {
  const dt = (klienMs + selisih - Date.parse(sim.anchor_at)) / 1000;
  return Math.max(0, Math.min(sim.total_s, Number(sim.anchor_elapsed_s) + dt * Number(sim.kecepatan)));
}

/** Titik pada polyline setelah menempuh fraksi `f` (0..1) dari panjangnya; juga mengembalikan bagian yang sudah dilewati. */
function sepanjang(jalur, f) {
  if (f <= 0) return { titik: jalur[0], lewat: [jalur[0]] };
  const ruas = [];
  let total = 0;
  for (let i = 1; i < jalur.length; i++) {
    const d = km(jalur[i - 1], jalur[i]);
    ruas.push(d);
    total += d;
  }
  if (f >= 1 || total === 0) return { titik: jalur[jalur.length - 1], lewat: jalur };
  let sisa = f * total;
  const lewat = [jalur[0]];
  for (let i = 0; i < ruas.length; i++) {
    if (sisa <= ruas[i]) {
      const t = ruas[i] === 0 ? 0 : sisa / ruas[i];
      const a = jalur[i];
      const b = jalur[i + 1];
      const titik = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      return { titik, lewat: [...lewat, titik] };
    }
    sisa -= ruas[i];
    lewat.push(jalur[i + 1]);
  }
  return { titik: jalur[jalur.length - 1], lewat };
}

/**
 * Keadaan paket pada detik virtual `el`:
 * { selesai, leg, idx, titik, lewat (garis yang sudah ditempuh), gudangDilewati (nama), label }
 */
export function keadaan(sim, el) {
  const legs = sim.legs;
  const selesai = el >= sim.total_s;
  let idx = legs.findIndex((l) => el < l.mulai_s + l.durasi_s);
  if (idx < 0) idx = legs.length - 1;
  const leg = legs[idx];
  const f = selesai ? 1 : Math.max(0, Math.min(1, (el - leg.mulai_s) / leg.durasi_s));
  const { titik, lewat: sebagian } = sepanjang(leg.jalur, f);
  const lewat = [];
  for (let i = 0; i < idx; i++) lewat.push(...legs[i].jalur);
  lewat.push(...sebagian);

  let label;
  if (selesai) label = "Paket tiba di alamat penerima";
  else if (leg.jenis === "proses") label = `Diproses di ${leg.dari_nama}`;
  else if (leg.jenis === "mid_mile") label = `Dikirim ke ${leg.ke_nama}`;
  else if (leg.jenis === "first_mile") label = `Dijemput kurir, menuju ${leg.ke_nama}`;
  else if (leg.jenis === "antar_sendiri") label = `Pengirim mengantar ke ${leg.ke_nama}`;
  else label = "Kurir mengantar ke penerima";
  return { selesai, leg, idx, titik, lewat, label };
}

/** Gudang pada rute berurutan: [{ nama, lat, lng, status: "lewat" | "sekarang" | "menuju" }] */
export function daftarGudang(sim, el) {
  const kead = keadaan(sim, el);
  return sim.legs
    .map((l, i) => ({ l, i }))
    .filter(({ l }) => l.jenis === "proses")
    .map(({ l, i }) => ({
      nama: l.dari_nama,
      lat: l.jalur[0][0],
      lng: l.jalur[0][1],
      status: kead.selesai || i < kead.idx ? "lewat" : i === kead.idx ? "sekarang" : "menuju",
    }));
}

/** Tahap perjalanan untuk chip: first / mid / last mile beserta statusnya. */
export function tahap(sim, el) {
  const kead = keadaan(sim, el);
  const urut = ["first", "mid", "last"];
  const faseLeg = (j) => (j === "first_mile" || j === "antar_sendiri" ? "first" : j === "mid_mile" ? "mid" : j === "last_mile" ? "last" : null);
  // Saat diproses di gudang, tahap mengikuti perjalanan yang baru selesai
  const aktif = faseLeg(kead.leg.jenis) ?? faseLeg(sim.legs[Math.max(0, kead.idx - 1)].jenis) ?? "first";
  return urut.map((k) => ({
    id: k,
    nama: { first: "First mile", mid: "Mid mile", last: "Last mile" }[k],
    status: kead.selesai || urut.indexOf(k) < urut.indexOf(aktif) ? "selesai" : k === aktif ? "jalan" : "menunggu",
  }));
}
