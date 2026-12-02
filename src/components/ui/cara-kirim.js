"use client";

import { MapPin, Store, Truck } from "lucide-react";
import { cn, rupiah } from "@/lib/format";

/**
 * Pilihan Pickup / Drop-off. Tidak ada pilihan awal: pengguna wajib memilih dulu.
 * `metode` bernilai "jemput" (Pickup), "antar_sendiri" (Drop-off), atau "" (belum memilih).
 */
export default function CaraKirim({ metode, onPilih, hub, aturan, pickupBoleh = true, alasanPickup = "", name = "metode" }) {
  const kartu = (aktif, mati) =>
    cn("flex items-start gap-3 rounded-2xl border-2 p-4 transition", aktif ? "border-accent bg-accent-soft/40" : "border-line", mati ? "cursor-not-allowed opacity-60" : "cursor-pointer hover:border-primary");
  return (
    <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Cara paket sampai ke Phelya">
      <label className={kartu(metode === "jemput", !pickupBoleh)}>
        <input type="radio" name={name} value="jemput" checked={metode === "jemput"} disabled={!pickupBoleh} onChange={() => onPilih("jemput")} className="mt-1 size-5 accent-[var(--accent)]" />
        <span className="flex-1">
          <span className="flex items-center gap-2 font-extrabold"><Truck className="size-4" aria-hidden />Pickup (dijemput kurir)</span>
          <span className="block text-xs text-muted">
            {!pickupBoleh
              ? alasanPickup
              : `Kurir menjemput paket ke alamatmu. Titik jemput di peta wajib dan harus dalam radius${hub ? ` ${hub.radiusKm} km dari ${hub.nama}` : " gudang"}.${aturan ? ` Biaya ${rupiah(aturan.jemputBiayaDasar)} + ${rupiah(aturan.jemputBiayaPerKm)}/km.` : ""}`}
          </span>
        </span>
      </label>
      <label className={kartu(metode === "antar_sendiri")}>
        <input type="radio" name={name} value="antar_sendiri" checked={metode === "antar_sendiri"} onChange={() => onPilih("antar_sendiri")} className="mt-1 size-5 accent-[var(--accent)]" />
        <span className="flex-1">
          <span className="flex items-center gap-2 font-extrabold"><Store className="size-4" aria-hidden />Drop-off (antar ke gudang)</span>
          <span className="block text-xs text-muted">
            Antar sendiri paketmu ke gudang. Gratis, titik peta tidak wajib.
            {hub && (
              <span className="mt-1 flex items-start gap-1 font-semibold text-fg"><MapPin className="mt-0.5 size-3.5 shrink-0 text-accent" aria-hidden />{hub.nama}: {hub.alamat}</span>
            )}
          </span>
        </span>
      </label>
    </div>
  );
}
