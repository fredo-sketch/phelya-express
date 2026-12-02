"use client";

import { useEffect, useMemo } from "react";
import L from "leaflet";
import { MapContainer, TileLayer, Polyline, Marker, Tooltip, useMap } from "react-leaflet";
import { keadaan, daftarGudang } from "@/lib/simulasi";

const bulat = (warna, isi, ukuran = 34) =>
  L.divIcon({
    className: "",
    iconSize: [ukuran, ukuran],
    iconAnchor: [ukuran / 2, ukuran / 2],
    html: `<div style="width:${ukuran}px;height:${ukuran}px;border-radius:9999px;background:${warna};border:3px solid #fff;box-shadow:0 6px 14px rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center;font-size:${Math.round(ukuran * 0.45)}px">${isi}</div>`,
  });
const kotak = (warna, isi) =>
  L.divIcon({
    className: "",
    iconSize: [30, 30],
    iconAnchor: [15, 15],
    html: `<div style="width:30px;height:30px;border-radius:8px;background:${warna};border:2px solid #fff;display:flex;align-items:center;justify-content:center;font-size:15px;box-shadow:0 4px 10px rgba(0,0,0,.35)">${isi}</div>`,
  });

function Sesuaikan({ titik }) {
  const map = useMap();
  useEffect(() => {
    map.fitBounds(L.latLngBounds(titik), { padding: [40, 40] });
    // dikunci pada rute (bukan posisi truk) supaya peta tidak bergeser sendiri
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, titik.length]);
  return null;
}

/** Peta simulasi: seluruh rute, gudang yang disinggahi, dan truk yang bergerak sesuai jam virtual (`el` detik). */
export default function SimMap({ sim, el, height = 340 }) {
  const kead = useMemo(() => keadaan(sim, el), [sim, el]);
  const semua = useMemo(() => sim.legs.flatMap((l) => l.jalur), [sim]);
  const gudang = useMemo(() => daftarGudang(sim, el), [sim, el]);
  const awal = semua[0];
  const akhir = semua[semua.length - 1];

  return (
    <div style={{ height }} className="overflow-hidden rounded-2xl ring-1 ring-line">
      <MapContainer center={awal} zoom={8} scrollWheelZoom={false} style={{ height: "100%", width: "100%" }}>
        <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" />
        <Sesuaikan titik={semua} />
        {sim.legs.filter((l) => l.jenis !== "proses").map((l) => (
          <Polyline key={l.urut} positions={l.jalur} pathOptions={{ color: "#B6ACAD", weight: 5, dashArray: "2 10", lineCap: "round" }} />
        ))}
        <Polyline positions={kead.lewat} pathOptions={{ color: "#01757A", weight: 6, lineCap: "round" }} />
        <Marker position={awal} icon={bulat("#01757A", "📦")}>
          <Tooltip direction="top">Asal paket</Tooltip>
        </Marker>
        <Marker position={akhir} icon={bulat("#E57734", "📍")}>
          <Tooltip direction="top">Alamat penerima</Tooltip>
        </Marker>
        {gudang.map((g) => (
          <Marker key={g.nama} position={[g.lat, g.lng]} icon={kotak(g.status === "menuju" ? "#8C7F80" : g.status === "sekarang" ? "#E57734" : "#01757A", g.status === "lewat" ? "✔" : "🏭")}>
            <Tooltip direction="top">{g.nama}{g.status === "lewat" ? " (sudah dilewati)" : g.status === "sekarang" ? " (sedang diproses)" : ""}</Tooltip>
          </Marker>
        ))}
        <Marker position={kead.titik} icon={bulat(kead.selesai ? "#01757A" : "#3E2922", kead.selesai ? "✅" : "🚚", 38)} zIndexOffset={900}>
          <Tooltip direction="top" permanent offset={[0, -16]}>{kead.label}</Tooltip>
        </Marker>
      </MapContainer>
    </div>
  );
}
