"use client";

import { useEffect, useState } from "react";

let cache = null;
let janji = null;

function muat() {
  janji ??= fetch("/api/hub")
    .then((r) => r.json())
    .then((j) => (cache = j.ok ? j : null))
    .catch(() => null)
    .finally(() => (janji = null));
  return janji;
}

/** Jarak garis lurus dua titik (km), sama dengan jarak_haversine_km di database. */
export function jarakHaversine(a, b) {
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b[0] - a[0]);
  const dLng = rad(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
}

/** Data gudang (cache di memori). `hubDari(kotaId)` memberi gudang yang melayani kota tersebut. */
export function useHub() {
  const [data, setData] = useState(cache);
  useEffect(() => {
    if (cache) return;
    let batal = false;
    muat().then((j) => !batal && j && setData(j));
    return () => {
      batal = true;
    };
  }, []);
  const hubDari = (kotaId) => data?.hubs.find((h) => h.id === data.hubKota?.[kotaId]) ?? null;
  return { hubs: data?.hubs ?? [], jemputMinBerat: data?.jemputMinBerat ?? 1, hubDari, siap: !!data };
}
