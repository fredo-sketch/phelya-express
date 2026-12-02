"use client";

import { useEffect, useState } from "react";
import { Field, Input, Select, Textarea } from "@/components/ui/field";

export const ALAMAT_KOSONG = { kec: "", kel: "", kodepos: "" };

/**
 * Alamat bertingkat: Kecamatan -> Kelurahan -> kode pos otomatis, lalu baris jalan.
 * Kota dipilih di luar komponen ini (mempengaruhi tarif). Saat kota berganti, induk mengosongkan kec/kel/kodepos.
 */
export default function AlamatLengkap({ kota, kec, kel, kodepos, jalan, onChange, err = {}, labelJalan = "Alamat jalan", placeholderJalan = "Nama jalan, nomor rumah, RT/RW" }) {
  const [daftarKec, setDaftarKec] = useState({ kota: "", data: [], gagal: false });
  const [daftarKel, setDaftarKel] = useState({ kunci: "", data: [] });

  useEffect(() => {
    if (!kota) return;
    let batal = false;
    fetch(`/api/wilayah?kota=${encodeURIComponent(kota)}`)
      .then((r) => r.json())
      .then((j) => !batal && setDaftarKec({ kota, data: j.ok ? j.kecamatan : [], gagal: !j.ok }))
      .catch(() => !batal && setDaftarKec({ kota, data: [], gagal: true }));
    return () => {
      batal = true;
    };
  }, [kota]);

  useEffect(() => {
    if (!kota || !kec) return;
    let batal = false;
    const kunci = `${kota}|${kec}`;
    fetch(`/api/wilayah?kota=${encodeURIComponent(kota)}&kecamatan=${encodeURIComponent(kec)}`)
      .then((r) => r.json())
      .then((j) => !batal && setDaftarKel({ kunci, data: j.ok ? j.kelurahan : [] }))
      .catch(() => !batal && setDaftarKel({ kunci, data: [] }));
    return () => {
      batal = true;
    };
  }, [kota, kec]);

  const memuatKec = daftarKec.kota !== kota;
  const kecList = memuatKec ? [] : daftarKec.data;
  const memuatKel = !!kec && daftarKel.kunci !== `${kota}|${kec}`;
  const kelList = !kec || memuatKel ? [] : daftarKel.data;
  const info = kecList.find((k) => k.nama === kec);

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Kecamatan" required error={err.kec || (daftarKec.gagal ? "Gagal memuat kecamatan. Muat ulang halaman." : "")}>
          {(p) => (
            <Select {...p} value={kec} invalid={!!err.kec} disabled={memuatKec} onChange={(e) => onChange({ kec: e.target.value, kel: "", kodepos: "" })}>
              <option value="">{memuatKec ? "Memuat kecamatan..." : "Pilih kecamatan"}</option>
              {kecList.map((k) => <option key={k.nama} value={k.nama}>{k.nama}</option>)}
            </Select>
          )}
        </Field>
        <Field label="Kelurahan / Desa" required error={err.kel}>
          {(p) => (
            <Select
              {...p}
              value={kel}
              invalid={!!err.kel}
              disabled={!kec || memuatKel}
              onChange={(e) => {
                const k = kelList.find((x) => x.nama === e.target.value);
                onChange({ kel: e.target.value, kodepos: k?.kodePos ?? "" });
              }}
            >
              <option value="">{!kec ? "Pilih kecamatan dulu" : memuatKel ? "Memuat kelurahan..." : "Pilih kelurahan"}</option>
              {kelList.map((k) => <option key={k.nama} value={k.nama}>{k.nama}</option>)}
            </Select>
          )}
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-[1fr_2fr]">
        <Field label="Kode pos" hint="Terisi otomatis">{(p) => <Input {...p} value={kodepos} readOnly placeholder="—" inputMode="numeric" />}</Field>
        <Field label="Kota / Provinsi">{(p) => <Input {...p} readOnly value={info ? `${info.kotaAdmin}, ${info.provinsi}` : ""} placeholder="Terisi otomatis setelah memilih kecamatan" />}</Field>
      </div>
      <Field label={labelJalan} required error={err.jalan}>
        {(p) => <Textarea {...p} value={jalan} invalid={!!err.jalan} onChange={(e) => onChange({ jalan: e.target.value })} placeholder={placeholderJalan} />}
      </Field>
    </div>
  );
}

/** Pesan galat untuk satu alamat bertingkat, dipakai validasi form. */
export function validasiAlamat({ jalan, kec, kel, kodepos }, min = 5) {
  const n = {};
  if (!kec) n.kec = "Pilih kecamatan.";
  if (!kel || !/^\d{5}$/.test(kodepos)) n.kel = "Pilih kelurahan agar kode pos terisi.";
  if (String(jalan ?? "").trim().length < min) n.jalan = `Alamat jalan minimal ${min} karakter.`;
  return n;
}
