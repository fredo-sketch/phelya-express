"use client";

import L from "leaflet";
import { MapContainer, TileLayer, Marker, Circle, Tooltip, useMapEvents, useMap } from "react-leaflet";
import { useEffect } from "react";
import { kotaById } from "@/lib/tariff";

const ikonGudang = L.divIcon({
  className: "",
  iconSize: [30, 30],
  iconAnchor: [15, 15],
  html: `<div style="width:30px;height:30px;border-radius:8px;background:#3E2922;border:2px solid #fff;display:flex;align-items:center;justify-content:center;font-size:15px;box-shadow:0 4px 10px rgba(0,0,0,.35)">🏭</div>`,
});

const ikon = L.divIcon({
  className: "",
  iconSize: [34, 34],
  iconAnchor: [17, 34],
  html: `<div style="width:34px;height:34px;border-radius:9999px 9999px 9999px 0;transform:rotate(-45deg);background:#E57734;border:3px solid #fff;box-shadow:0 6px 14px rgba(0,0,0,.35)"></div>`,
});

function Klik({ onPick }) {
  useMapEvents({ click: (e) => onPick([e.latlng.lat, e.latlng.lng]) });
  return null;
}

function Terbang({ lat, lng, zoom }) {
  const map = useMap();
  useEffect(() => {
    map.flyTo([lat, lng], zoom, { duration: 0.8 });
  }, [lat, lng, zoom, map]);
  return null;
}

/**
 * Peta pilih lokasi: klik untuk menaruh pin. Kota yang dipilih menjadi pusat peta.
 * Bila `hub` diberikan, gudang digambar bersama lingkaran radius jemput dan peta berpusat di gudang.
 */
export default function MapPicker({ kotaId, value, onChange, height = 260, hub = null }) {
  const k = kotaById(kotaId) ?? kotaById("semarang");
  const pusat = hub ? [hub.lat, hub.lng] : [k.lat, k.lng];
  const zoom = hub ? (hub.radiusKm > 15 ? 10 : 11) : 12;
  return (
    <div style={{ height }} className="overflow-hidden rounded-2xl ring-1 ring-line">
      <MapContainer center={pusat} zoom={12} scrollWheelZoom={false} style={{ height: "100%", width: "100%" }}>
        <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" />
        <Terbang lat={pusat[0]} lng={pusat[1]} zoom={zoom} />
        <Klik onPick={onChange} />
        {hub && (
          <>
            <Circle center={[hub.lat, hub.lng]} radius={hub.radiusKm * 1000} pathOptions={{ color: "#E57734", weight: 2, fillOpacity: 0.08, dashArray: "6 6" }} interactive={false} />
            <Marker position={[hub.lat, hub.lng]} icon={ikonGudang} interactive={false}>
              <Tooltip permanent direction="top" offset={[0, -14]}>{hub.nama}</Tooltip>
            </Marker>
          </>
        )}
        {value && <Marker position={value} icon={ikon} />}
      </MapContainer>
    </div>
  );
}
