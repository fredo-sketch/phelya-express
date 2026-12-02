"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { Building2, Check, Gauge, RotateCcw, Truck } from "lucide-react";
import Timeline from "@/components/tracking/timeline";
import TrackMapLoader from "@/components/tracking/track-map-loader";
import SimMapLoader from "@/components/tracking/sim-map-loader";
import Button from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { daftarGudang, detikVirtual, hitungSelisih, keadaan, tahap } from "@/lib/simulasi";
import { cn } from "@/lib/format";

const Ctx = createContext(null);

/**
 * Menyediakan data pelacakan yang selalu segar untuk satu resi: riwayat (termasuk gudang yang disinggahi)
 * dan simulasi perjalanan. Polling ke /api/lacak/[resi] tiap 4 detik sampai simulasi selesai.
 * `awal` (opsional) = hasil render server supaya halaman langsung terisi.
 */
export function LiveProvider({ resi, awal = null, children }) {
  const [order, setOrder] = useState(awal);
  const [selisih, setSelisih] = useState(awal?.sim ? hitungSelisih(awal.sim) : 0);
  const [now, setNow] = useState(() => Date.now());
  const [selesai, setSelesai] = useState(!!awal?.sim && detikVirtual(awal.sim, hitungSelisih(awal.sim)) >= awal.sim.total_s);

  const terima = useCallback((o) => {
    setOrder(o);
    if (o.sim) setSelisih(hitungSelisih(o.sim));
    setSelesai(!!o.sim && detikVirtual(o.sim, hitungSelisih(o.sim)) >= o.sim.total_s);
  }, []);

  const muat = useCallback(async () => {
    try {
      const res = await fetch(`/api/lacak/${encodeURIComponent(resi)}`, { cache: "no-store" });
      const j = await res.json();
      if (j.ok) terima(j.order);
    } catch {
      // koneksi putus: coba lagi pada putaran berikutnya
    }
  }, [resi, terima]);

  // Halaman yang disembunyikan (Activity) membersihkan efek ini, jadi polling berhenti otomatis saat tidak terlihat.
  useEffect(() => {
    const awalMuat = setTimeout(muat, 0);
    const t = selesai ? null : setInterval(() => !document.hidden && muat(), 4000);
    return () => {
      clearTimeout(awalMuat);
      if (t) clearInterval(t);
    };
  }, [muat, selesai]);

  const sim = order?.sim ?? null;
  const berjalan = !!sim && !selesai;
  useEffect(() => {
    if (!berjalan) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [berjalan]);

  const el = sim ? detikVirtual(sim, selisih, now) : 0;
  const value = useMemo(() => ({ order, sim, el, muat, terima }), [order, sim, el, muat, terima]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useLive = () => useContext(Ctx);

/** Peta: simulasi bergerak bila pesanan punya simulasi, selain itu peta statis lama. */
export function LivePeta({ asal, tujuan, status, height }) {
  const { sim, el } = useLive();
  if (!sim) return <TrackMapLoader asal={asal} tujuan={tujuan} status={status} height={height} />;
  return <SimMapLoader sim={sim} el={el} height={height} />;
}

/** Keterangan di bawah peta: tahap perjalanan, kegiatan saat ini, dan gudang yang dilewati. */
export function LiveRute() {
  const { sim, el } = useLive();
  if (!sim) return <p className="mt-3 text-xs text-muted">Posisi pada peta adalah simulasi berdasarkan status terakhir paket.</p>;
  const kead = keadaan(sim, el);
  const gudang = daftarGudang(sim, el);
  const chips = tahap(sim, el);
  return (
    <div className="mt-4 space-y-3">
      <div className="flex flex-wrap items-center gap-2" aria-label="Tahap perjalanan">
        {chips.map((c) => (
          <span key={c.id} className={cn("inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-extrabold", c.status === "jalan" ? "bg-accent text-white" : c.status === "selesai" ? "bg-primary text-white dark:text-[#1c1310]" : "bg-soft text-muted")}>
            {c.status === "selesai" ? <Check className="size-3.5" aria-hidden /> : c.status === "jalan" ? <Truck className="size-3.5" aria-hidden /> : null}
            {c.nama}
          </span>
        ))}
      </div>
      <p className="text-sm font-bold" aria-live="polite">{kead.label}</p>
      <ol className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted" aria-label="Gudang yang dilewati">
        {gudang.map((g, i) => (
          <li key={g.nama} className="inline-flex items-center gap-1">
            {i > 0 && <span aria-hidden>→</span>}
            <Building2 className={cn("size-3.5", g.status === "lewat" ? "text-primary" : g.status === "sekarang" ? "text-accent" : "text-muted")} aria-hidden />
            <span className={cn(g.status === "sekarang" && "font-extrabold text-fg", g.status === "lewat" && "text-fg")}>{g.nama}</span>
          </li>
        ))}
      </ol>
      <p className="text-xs text-muted">Simulasi demo: jarak dan waktu perjalanan adalah data dummy.</p>
    </div>
  );
}

/** Riwayat pengiriman yang selalu diperbarui. Sebelum data pertama tiba dipakai `awal` dari induk. */
export function LiveRiwayat({ awal, status }) {
  const { order } = useLive();
  const events = order?.timeline?.length ? order.timeline : awal;
  return <Timeline events={events} status={status} />;
}

/** Kontrol demo untuk admin: percepat atau ulang simulasi. */
export function KontrolSimulasi({ resi }) {
  const { sim, terima, order } = useLive();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  if (!sim) return null;

  async function kirim(body) {
    setBusy(true);
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(resi)}/simulasi`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const j = await res.json();
      if (!j.ok) throw new Error(j.error);
      // ambil ulang riwayat lengkap karena langkah lama bisa terhapus (ulang)
      const baru = await fetch(`/api/lacak/${encodeURIComponent(resi)}`, { cache: "no-store" }).then((r) => r.json());
      if (baru.ok) terima(baru.order);
      else terima({ ...order, sim: j.sim });
    } catch (e) {
      toast({ type: "error", title: "Simulasi gagal diatur", description: e.message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-4 rounded-2xl border border-line bg-surface2 p-3.5">
      <p className="mb-2 flex items-center gap-2 text-sm font-extrabold"><Gauge className="size-4 text-accent" aria-hidden />Kontrol simulasi (demo)</p>
      <div className="flex flex-wrap items-center gap-2">
        {[1, 5, 20, 60].map((k) => (
          <Button key={k} size="sm" variant={Number(sim.kecepatan) === k ? "primary" : "secondary"} disabled={busy} onClick={() => kirim({ kecepatan: k })}>×{k}</Button>
        ))}
        <Button size="sm" variant="ghost" icon={RotateCcw} disabled={busy} onClick={() => kirim({ ulang: true })}>Ulang dari awal</Button>
      </div>
      <p className="mt-2 text-xs text-muted">Kecepatan saat ini ×{Number(sim.kecepatan)}. Perjalanan penuh sekitar {Math.max(1, Math.round(sim.total_s / 60 / Number(sim.kecepatan)))} menit pada kecepatan ini.</p>
    </div>
  );
}
