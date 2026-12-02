"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Check, ImagePlus, MapPin, PackageCheck, X } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import Button from "@/components/ui/button";
import MapPickerLoader from "@/components/tracking/map-picker-loader";
import AlamatLengkap, { validasiAlamat } from "@/components/ui/alamat-lengkap";
import CaraKirim from "@/components/ui/cara-kirim";
import { jarakHaversine, useHub } from "@/lib/use-hub";
import { useToast } from "@/components/ui/toast";
import { api, useOrders } from "@/components/order-store";
import RincianBiaya from "@/components/ui/rincian-biaya";
import { KOTA, LAYANAN, kotaById } from "@/lib/tariff";
import { useOngkir } from "@/lib/use-ongkir";
import { cn, rupiah } from "@/lib/format";

const LANGKAH = ["Cara Kirim", "Pengirim", "Penerima", "Detail Barang", "Layanan & Biaya"];
const TERAKHIR = LANGKAH.length - 1;
const HP_RE = /^(08|\+628)\d{8,11}$/;
const PETA_ALAMAT = { jalan: "Alamat", kec: "Kec", kel: "Kel", kodepos: "Pos" };
const MAKS_FOTO = 2 * 1024 * 1024;

export default function BuatPesanan() {
  const router = useRouter();
  const { toast } = useToast();
  const { me, tambahOrder } = useOrders();
  const fotoRef = useRef(null);

  const [step, setStep] = useState(0);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState({});
  const [f, setF] = useState({
    metode: "", // "jemput" (Pickup) atau "antar_sendiri" (Drop-off); sengaja kosong sampai dipilih
    pNama: me.nama, pHp: me.hp, pKota: "semarang", pAlamat: "", pKec: "", pKel: "", pPos: "", pPin: null,
    rNama: "", rHp: "", rKota: "jakarta", rAlamat: "", rKec: "", rKel: "", rPos: "", rPin: null,
    isi: "", berat: "1", catatan: "", layanan: "reguler",
    packing: "tidak",
  });
  const { hubDari, jemputMinBerat: minBeratHub } = useHub();
  const hubAsal = hubDari(f.pKota);
  const [packingList, setPackingList] = useState([]);
  const [aturan, setAturan] = useState(null);
  useEffect(() => {
    let batal = false;
    Promise.all([api("/api/packing"), api("/api/pengaturan")]).then(([p, a]) => {
      if (batal) return;
      if (p.ok) setPackingList(p.packing);
      if (a.ok) setAturan(a.pengaturan);
    });
    return () => {
      batal = true;
    };
  }, []);
  const [foto, setFoto] = useState(null); // { file, url }
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));

  // Ongkir dihitung server (fungsi database yang sama dengan saat pesanan dibuat)
  const beratKg = Number(f.berat);
  const minBerat = aturan?.jemputMinBerat ?? minBeratHub;
  const jemput = f.metode === "jemput";
  const jarakPin = jemput && f.pPin && hubAsal ? jarakHaversine([hubAsal.lat, hubAsal.lng], f.pPin) : null;
  const diLuarRadius = jarakPin != null && jarakPin > hubAsal.radiusKm;
  // Layanan baru dihitung (dan ditampilkan) setelah cara kirim dipilih
  const { rincian: ongkir, semua: semuaOngkir } = useOngkir({
    asal: f.pKota, tujuan: f.rKota, berat: f.berat, layanan: f.layanan, packing: f.packing, metode: f.metode || "antar_sendiri",
    jemputLat: jemput && f.pPin ? f.pPin[0] : null, jemputLng: jemput && f.pPin ? f.pPin[1] : null,
  });
  const setAlamat = (awalan) => (patch) =>
    setF((x) => {
      const baru = { ...x };
      for (const [k, v] of Object.entries(patch)) baru[awalan + PETA_ALAMAT[k]] = v;
      return baru;
    });

  function validasi(s) {
    const n = {};
    if (s === 0) {
      if (!f.metode) n.metode = "Pilih Pickup atau Drop-off terlebih dahulu.";
    }
    if (s === 1) {
      if (f.pNama.trim().length < 3) n.pNama = "Nama pengirim minimal 3 karakter.";
      if (!HP_RE.test(f.pHp.replace(/[\s-]/g, ""))) n.pHp = "Nomor HP tidak valid.";
      const a = validasiAlamat({ jalan: f.pAlamat, kec: f.pKec, kel: f.pKel, kodepos: f.pPos });
      if (a.kec) n.pKec = a.kec;
      if (a.kel) n.pKel = a.kel;
      if (a.jalan) n.pAlamat = a.jalan;
      if (jemput) {
        if (!f.pPin) n.pPin = "Tandai titik jemput di peta (wajib untuk Pickup).";
        else if (diLuarRadius) n.pPin = `Titik berjarak ${jarakPin.toFixed(1)} km dari ${hubAsal.nama}, melebihi batas ${hubAsal.radiusKm} km. Geser pin atau pilih Drop-off.`;
      }
    }
    if (s === 2) {
      if (f.rNama.trim().length < 3) n.rNama = "Nama penerima minimal 3 karakter.";
      if (!HP_RE.test(f.rHp.replace(/[\s-]/g, ""))) n.rHp = "Nomor HP tidak valid.";
      const a = validasiAlamat({ jalan: f.rAlamat, kec: f.rKec, kel: f.rKel, kodepos: f.rPos });
      if (a.kec) n.rKec = a.kec;
      if (a.kel) n.rKel = a.kel;
      if (a.jalan) n.rAlamat = a.jalan;
      if (f.rKota === f.pKota) n.rKota = "Kota tujuan tidak boleh sama dengan kota asal.";
    }
    if (s === 3) {
      if (f.isi.trim().length < 3) n.isi = "Isi paket wajib diisi.";
      const kg = Number(f.berat);
      if (!kg || kg <= 0) n.berat = "Berat harus lebih dari 0 kg.";
      else if (kg > 100) n.berat = "Berat maksimal 100 kg.";
      else if (jemput && kg < minBerat) n.berat = `Pickup minimal ${minBerat} kg. Ganti ke Drop-off untuk paket yang lebih ringan.`;
    }
    if (s === 4) {
      if (!ongkir.ok) n.layanan = ongkir.error || "Tunggu perhitungan biaya selesai.";
    }
    return n;
  }

  function lanjut() {
    const n = validasi(step);
    setErr(n);
    if (Object.keys(n).length === 0) setStep((s) => s + 1);
  }

  function pilihFoto(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setErr((x) => ({ ...x, foto: "Foto harus berformat JPG, PNG, atau WebP." }));
      e.target.value = "";
      return;
    }
    if (file.size > MAKS_FOTO) {
      setErr((x) => ({ ...x, foto: "Ukuran foto maksimal 2 MB." }));
      e.target.value = "";
      return;
    }
    if (foto) URL.revokeObjectURL(foto.url);
    setErr((x) => ({ ...x, foto: undefined }));
    setFoto({ file, url: URL.createObjectURL(file) });
  }

  function hapusFoto() {
    if (foto) URL.revokeObjectURL(foto.url);
    setFoto(null);
    if (fotoRef.current) fotoRef.current.value = "";
  }

  async function kirim() {
    if (loading) return;
    for (let i = 0; i <= TERAKHIR; i++) {
      const n = validasi(i);
      if (Object.keys(n).length) {
        setErr(n);
        setStep(i);
        return;
      }
    }
    setLoading(true);
    const h = await tambahOrder({
      pNama: f.pNama, pHp: f.pHp, pKota: f.pKota, pAlamat: f.pAlamat,
      rNama: f.rNama, rHp: f.rHp, rKota: f.rKota, rAlamat: f.rAlamat,
      isi: f.isi, berat: Number(f.berat), catatan: f.catatan, layanan: f.layanan,
      packing: f.packing, metode: f.metode,
      pKecamatan: f.pKec, pKelurahan: f.pKel, pKodepos: f.pPos,
      rKecamatan: f.rKec, rKelurahan: f.rKel, rKodepos: f.rPos,
      jemputLat: jemput ? f.pPin?.[0] : undefined, jemputLng: jemput ? f.pPin?.[1] : undefined,
      penerimaLat: f.rPin?.[0], penerimaLng: f.rPin?.[1],
    });
    setLoading(false);
    if (!h.ok) {
      toast({ type: "error", title: "Gagal membuat pesanan", description: h.error });
      return;
    }
    toast({ type: "success", title: "Pesanan berhasil dibuat", description: `Nomor resi ${h.resi}.` });
    router.push(`/dashboard/pesanan/${h.resi}`);
  }

  const kotaOpsi = KOTA.map((k) => <option key={k.id} value={k.id}>{k.nama}</option>);

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <h1 className="text-3xl font-black">Buat Pesanan</h1>
        <p className="text-muted">Pilih cara kirim dulu, lalu isi data pengiriman dalam 5 langkah singkat.</p>
      </div>

      <ol className="grid grid-cols-5 gap-2" aria-label="Langkah pembuatan pesanan">
        {LANGKAH.map((l, i) => (
          <li key={l} aria-current={i === step ? "step" : undefined} className="flex flex-col items-center gap-2 text-center">
            <span className={cn("flex size-9 items-center justify-center rounded-full text-sm font-extrabold transition", i < step ? "bg-primary text-white dark:text-[#1c1310]" : i === step ? "bg-accent text-white" : "bg-soft text-muted")}>
              {i < step ? <Check className="size-4" /> : i + 1}
            </span>
            <span className={cn("text-xs font-bold sm:text-sm", i === step ? "text-fg" : "text-muted")}>{l}</span>
          </li>
        ))}
      </ol>

      <div className="grid gap-6 lg:grid-cols-[1.5fr_1fr]">
        <Card className="p-5 sm:p-7">
          {step === 0 && (
            <div className="space-y-4">
              <div>
                <h2 className="text-xl font-black">Bagaimana paketmu sampai ke Phelya?</h2>
                <p className="text-sm text-muted">Pilih salah satu. Pilihan layanan dan biaya baru muncul di langkah terakhir.</p>
              </div>
              <Field label="Kota asal paket" required hint="Menentukan gudang yang melayani pengirimanmu.">
                {(p) => <Select {...p} value={f.pKota} onChange={(e) => setF((x) => ({ ...x, pKota: e.target.value, pKec: "", pKel: "", pPos: "", pPin: null }))}>{kotaOpsi}</Select>}
              </Field>
              <CaraKirim metode={f.metode} onPilih={(m) => { setErr({}); setF((x) => ({ ...x, metode: m })); }} hub={hubAsal} aturan={aturan} />
              {err.metode && <p role="alert" className="text-sm font-semibold text-danger">{err.metode}</p>}
              <div className="rounded-2xl bg-surface2 p-4 text-sm text-muted">
                <p className="font-bold text-fg">Tiga tahap perjalanan paket</p>
                <ol className="mt-1 list-decimal space-y-0.5 pl-5">
                  <li><b>First mile:</b> dari kamu ke gudang asal (dijemput kurir atau diantar sendiri).</li>
                  <li><b>Mid mile:</b> antar gudang, bisa singgah di beberapa kota.</li>
                  <li><b>Last mile:</b> dari gudang tujuan ke alamat penerima.</li>
                </ol>
              </div>
            </div>
          )}

          {step === 1 && (
            <div className="space-y-4">
              <h2 className="text-xl font-black">Data Pengirim</h2>
              <Field label="Nama pengirim" required error={err.pNama}>{(p) => <Input {...p} value={f.pNama} invalid={!!err.pNama} onChange={set("pNama")} />}</Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Nomor HP" required error={err.pHp}>{(p) => <Input {...p} type="tel" inputMode="tel" value={f.pHp} invalid={!!err.pHp} onChange={set("pHp")} />}</Field>
                <Field label="Kota asal" hint="Ubah di langkah Cara Kirim.">{(p) => <Input {...p} readOnly value={kotaById(f.pKota)?.nama ?? ""} />}</Field>
              </div>
              <AlamatLengkap kota={f.pKota} kec={f.pKec} kel={f.pKel} kodepos={f.pPos} jalan={f.pAlamat} onChange={setAlamat("p")} err={{ kec: err.pKec, kel: err.pKel, jalan: err.pAlamat }} labelJalan="Alamat pengirim (jalan)" />
              {jemput ? (
                <div className="space-y-2 rounded-2xl border border-line bg-surface2 p-4">
                  <p className="flex items-center gap-2 text-sm font-bold"><MapPin className="size-4 text-accent" aria-hidden />Tandai titik jemput di peta <span className="text-danger">*</span></p>
                  <MapPickerLoader kotaId={f.pKota} value={f.pPin} hub={hubAsal} onChange={(v) => { setErr((x) => ({ ...x, pPin: undefined })); setF((x) => ({ ...x, pPin: v })); }} />
                  <p className={cn("text-xs", err.pPin || diLuarRadius ? "font-semibold text-danger" : "text-muted")} role={err.pPin ? "alert" : undefined}>
                    {err.pPin ??
                      (diLuarRadius
                        ? `Titik berjarak ${jarakPin.toFixed(1)} km dari ${hubAsal.nama}, melebihi batas ${hubAsal.radiusKm} km. Paket ini harus di-drop off ke gudang.`
                        : f.pPin
                          ? `Titik dipilih, ${jarakPin != null ? `${jarakPin.toFixed(1)} km dari ${hubAsal.nama}` : "menghitung jarak..."}.`
                          : `Klik peta untuk menaruh pin di dalam lingkaran (radius ${hubAsal?.radiusKm ?? "..."} km dari gudang).`)}
                  </p>
                  {diLuarRadius && (
                    <Button size="sm" variant="secondary" onClick={() => { setErr({}); setF((x) => ({ ...x, metode: "antar_sendiri", pPin: null })); }}>Ganti ke Drop-off</Button>
                  )}
                </div>
              ) : (
                hubAsal && (
                  <div className="flex items-start gap-3 rounded-2xl border border-line bg-surface2 p-4 text-sm">
                    <MapPin className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
                    <p><b>Drop-off di {hubAsal.nama}</b><br /><span className="text-muted">{hubAsal.alamat}</span></p>
                  </div>
                )
              )}
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <h2 className="text-xl font-black">Data Penerima</h2>
              <Field label="Nama penerima" required error={err.rNama}>{(p) => <Input {...p} value={f.rNama} invalid={!!err.rNama} onChange={set("rNama")} />}</Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Nomor HP" required error={err.rHp}>{(p) => <Input {...p} type="tel" inputMode="tel" value={f.rHp} invalid={!!err.rHp} onChange={set("rHp")} />}</Field>
                <Field label="Kota tujuan" required error={err.rKota}>{(p) => <Select {...p} value={f.rKota} invalid={!!err.rKota} onChange={(e) => setF((x) => ({ ...x, rKota: e.target.value, rKec: "", rKel: "", rPos: "", rPin: null }))}>{kotaOpsi}</Select>}</Field>
              </div>
              <AlamatLengkap kota={f.rKota} kec={f.rKec} kel={f.rKel} kodepos={f.rPos} jalan={f.rAlamat} onChange={setAlamat("r")} err={{ kec: err.rKec, kel: err.rKel, jalan: err.rAlamat }} labelJalan="Alamat tujuan (jalan)" />
              <div>
                <p className="mb-2 flex items-center gap-2 text-sm font-bold"><MapPin className="size-4 text-accent" aria-hidden />Tandai titik tujuan di peta (opsional)</p>
                <MapPickerLoader kotaId={f.rKota} value={f.rPin} onChange={(v) => setF((x) => ({ ...x, rPin: v }))} />
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <h2 className="text-xl font-black">Detail Barang</h2>
              <Field label="Isi paket" required error={err.isi}>{(p) => <Input {...p} value={f.isi} invalid={!!err.isi} onChange={set("isi")} placeholder="Contoh: Pakaian batik" />}</Field>
              <Field label="Berat (kg)" required error={err.berat} hint="Dibulatkan ke atas per kilogram.">{(p) => <Input {...p} type="number" min="0.1" step="0.1" inputMode="decimal" value={f.berat} invalid={!!err.berat} onChange={set("berat")} />}</Field>
                            {jemput && Number(f.berat) > 0 && Number(f.berat) < minBerat && (
                <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-danger/40 bg-danger/10 p-3 text-sm">
                  <span>Pickup minimal <b>{minBerat} kg</b>. Paket yang lebih ringan harus di-drop off ke gudang.</span>
                  <Button size="sm" variant="secondary" onClick={() => setF((x) => ({ ...x, metode: "antar_sendiri", pPin: null }))}>Ganti ke Drop-off</Button>
                </div>
              )}
              <Field label="Catatan untuk kurir">{(p) => <Textarea {...p} value={f.catatan} onChange={set("catatan")} placeholder="Opsional, mis. barang mudah pecah" />}</Field>
              <Field label="Foto barang (JPG/PNG/WebP, maks. 2 MB)" error={err.foto}>
                {(p) => (
                  <div>
                    <input ref={fotoRef} {...p} type="file" accept="image/jpeg,image/png,image/webp" onChange={pilihFoto} className="sr-only" />
                    {foto ? (
                      <div className="flex items-center gap-4 rounded-xl bg-surface2 p-3">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={foto.url} alt="Pratinjau foto barang" className="size-20 rounded-lg object-cover" />
                        <div className="min-w-0 flex-1 text-sm"><p className="truncate font-bold">{foto.file.name}</p><p className="text-muted">{(foto.file.size / 1024).toFixed(0)} KB</p></div>
                        <button type="button" onClick={hapusFoto} aria-label="Hapus foto" className="inline-flex size-9 items-center justify-center rounded-full bg-soft"><X className="size-4" /></button>
                      </div>
                    ) : (
                      <button type="button" onClick={() => fotoRef.current?.click()} className="flex w-full items-center justify-center gap-3 rounded-xl border-2 border-dashed border-line bg-surface2 px-4 py-7 text-sm text-muted transition hover:border-primary">
                        <ImagePlus className="size-5 text-primary" aria-hidden /> Pilih foto barang
                      </button>
                    )}
                  </div>
                )}
              </Field>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-4">
              <h2 className="text-xl font-black">Pilih Layanan</h2>
              <div className="space-y-3" role="radiogroup" aria-label="Layanan pengiriman">
                {Object.values(LAYANAN).map((l) => {
                  const hasil = semuaOngkir?.[l.id] ?? { ok: false, error: "Menghitung ongkir..." };
                  const on = f.layanan === l.id;
                  return (
                    <label key={l.id} className={cn("flex cursor-pointer items-center gap-4 rounded-2xl border-2 p-4 transition", on ? "border-accent bg-accent-soft/40" : "border-line hover:border-primary", !hasil.ok && "opacity-60")}>
                      <input type="radio" name="layanan" value={l.id} checked={on} onChange={set("layanan")} className="size-5 accent-[var(--accent)]" />
                      <span className="flex-1">
                        <span className="block font-extrabold">{l.nama}</span>
                        <span className="block text-sm text-muted">{hasil.ok ? `Estimasi ${hasil.estimasi}` : hasil.error}</span>
                      </span>
                      {hasil.ok && <span className="font-black">{rupiah(hasil.ongkir)}</span>}
                    </label>
                  );
                })}
              </div>

              <div>
                <h3 className="mb-2 text-base font-black">Packing tambahan</h3>
                <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Packing tambahan">
                  {packingList.map((pk) => (
                    <label key={pk.id} className={cn("flex cursor-pointer items-center gap-3 rounded-2xl border-2 p-3.5 transition", f.packing === pk.id ? "border-accent bg-accent-soft/40" : "border-line hover:border-primary")}>
                      <input type="radio" name="packing" value={pk.id} checked={f.packing === pk.id} onChange={set("packing")} className="size-5 accent-[var(--accent)]" />
                      <span className="flex-1">
                        <span className="block font-extrabold">{pk.nama}</span>
                        <span className="block text-xs text-muted">{pk.deskripsi}</span>
                      </span>
                      <span className="text-sm font-black">{pk.harga ? `+ ${rupiah(pk.harga)}` : "Gratis"}</span>
                    </label>
                  ))}
                  {packingList.length === 0 && <p className="text-sm text-muted">Memuat pilihan packing...</p>}
                </div>
              </div>

              {err.layanan && <p role="alert" className="text-sm font-semibold text-danger">{err.layanan}</p>}
            </div>
          )}

          <div className="mt-8 flex items-center justify-between gap-3 border-t border-line pt-5">
            <Button variant="ghost" icon={ArrowLeft} onClick={() => { setErr({}); setStep((s) => s - 1); }} disabled={step === 0 || loading}>Kembali</Button>
            {step < TERAKHIR ? (
              <Button iconRight={ArrowRight} onClick={lanjut}>Lanjut</Button>
            ) : (
              <Button icon={PackageCheck} loading={loading} onClick={kirim} disabled={!ongkir.ok}>{loading ? "Membuat pesanan..." : "Buat Pesanan"}</Button>
            )}
          </div>
        </Card>

        <aside className="lg:sticky lg:top-24 lg:self-start">
          <Card className="p-5 sm:p-6" aria-live="polite">
            <h2 className="text-lg font-black">Ringkasan Biaya</h2>
            <dl className="mt-4 space-y-3 text-sm">
              <div className="flex justify-between"><dt className="text-muted">Rute</dt><dd className="font-bold">{kotaById(f.pKota)?.nama} → {kotaById(f.rKota)?.nama}</dd></div>
              <div className="flex justify-between"><dt className="text-muted">Berat</dt><dd className="font-bold">{f.berat || 0} kg</dd></div>
              <div className="flex justify-between"><dt className="text-muted">Layanan</dt><dd className="font-bold">{step === TERAKHIR ? LAYANAN[f.layanan].nama : "Dipilih di akhir"}</dd></div>
              <div className="flex justify-between"><dt className="text-muted">Cara kirim</dt><dd className="font-bold">{!f.metode ? "Belum dipilih" : jemput ? "Pickup" : "Drop-off"}</dd></div>
              {step === TERAKHIR && ongkir.ok && (
                <>
                  <div className="flex justify-between"><dt className="text-muted">Zona</dt><dd className="font-bold">{ongkir.zona.nama.split("·")[0].trim()}</dd></div>
                  <div className="flex justify-between"><dt className="text-muted">Estimasi</dt><dd className="font-bold">{ongkir.estimasi}</dd></div>
                </>
              )}
            </dl>
            <div className="mt-5 border-t border-line pt-4">
              {step === TERAKHIR && ongkir.ok ? (
                <RincianBiaya ongkir={ongkir.ongkir} packing={ongkir.packing} packingNama={packingList.find((x) => x.id === f.packing)?.nama} tampilJemput={jemput} jemput={ongkir.jemput.biaya} jemputKm={ongkir.jemput.jarakKm} diskon={ongkir.diskon} total={ongkir.total} />
              ) : (
                <>
                  <p className="text-sm text-muted">Total biaya</p>
                  <p className="text-3xl font-black text-primary">—</p>
                  {step < TERAKHIR ? <p className="mt-1 text-xs text-muted">Biaya muncul setelah kamu memilih layanan di langkah terakhir.</p> : ongkir.error && <p className="mt-1 text-xs text-danger">{ongkir.error}</p>}
                </>
              )}
              <p className="mt-3 text-xs text-muted">Perkiraan biaya. Total resmi dihitung ulang oleh server saat pesanan dibuat.</p>
            </div>
          </Card>
        </aside>
      </div>
    </div>
  );
}
