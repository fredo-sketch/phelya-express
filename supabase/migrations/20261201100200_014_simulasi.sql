-- 014: simulasi pengiriman (demo) per pesanan, dibuat otomatis setiap ada pesanan baru.
-- Rute: [antar_sendiri | first_mile] -> proses di gudang asal -> (mid_mile -> proses di tiap gudang transit) -> last_mile.
-- Waktu simulasi memakai jam virtual: posisi dihitung dari waktu (tanpa worker). Jarak dan durasi DUMMY.
-- Setiap langkah yang sudah lewat ditulis menjadi baris tracking_events (sim_langkah terisi) saat sim_sinkron dipanggil,
-- sehingga Riwayat Pengiriman di semua halaman (publik, pelanggan, kurir, admin) ikut menampilkan gudang yang disinggahi.

create table public.shipment_legs (
  id bigint generated always as identity primary key,
  resi text not null references public.orders(resi) on delete cascade,
  urut smallint not null check (urut >= 1),
  jenis text not null check (jenis in ('first_mile','antar_sendiri','proses','mid_mile','last_mile')),
  dari_nama text not null,
  ke_nama text not null,
  dari_lat numeric(9,6) not null,
  dari_lng numeric(9,6) not null,
  ke_lat numeric(9,6) not null,
  ke_lng numeric(9,6) not null,
  jalur jsonb not null check (jsonb_typeof(jalur) = 'array' and jsonb_array_length(jalur) >= 2),
  mulai_s integer not null check (mulai_s >= 0),
  durasi_s integer not null check (durasi_s > 0),
  unique (resi, urut)
);

-- Jam virtual: waktu_virtual = anchor_elapsed_s + (now() - anchor_at) * kecepatan
create table public.simulasi_pengiriman (
  resi text primary key references public.orders(resi) on delete cascade,
  anchor_at timestamptz not null default now(),
  anchor_elapsed_s numeric(12,3) not null default 0 check (anchor_elapsed_s >= 0),
  kecepatan numeric(6,2) not null default 1 check (kecepatan between 1 and 600),
  total_s integer not null check (total_s > 0),
  langkah_terakhir integer not null default -1,
  dibuat timestamptz not null default now()
);

alter table public.tracking_events add column sim_langkah integer;
create unique index tracking_events_sim_uniq on public.tracking_events (resi, sim_langkah) where sim_langkah is not null;

-- Dua tabel ini hanya diakses lewat fungsi database (tanpa policy)
revoke all on public.shipment_legs, public.simulasi_pengiriman from anon, authenticated;
alter table public.shipment_legs enable row level security;
alter table public.simulasi_pengiriman enable row level security;

-- ===== Rencana simulasi dibuat otomatis saat pesanan dibuat =====
create or replace function public.sim_buat_rencana() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  o public.orders := new;
  ka public.kota; kt public.kota; ha public.hubs; ht public.hubs; hx public.hubs; hy public.hubs;
  v_rute text[]; v_link public.hub_link;
  v_t integer := 0; v_urut smallint := 0; v_dur integer; v_km numeric; i integer;
  v_h bigint := abs(hashtext(new.resi)::bigint);
  s_lat numeric; s_lng numeric; d_lat numeric; d_lng numeric;
begin
  select * into ka from public.kota where id = o.pengirim_kota;
  select * into kt from public.kota where id = o.penerima_kota;
  select * into ha from public.hubs where id = ka.hub_id;
  select * into ht from public.hubs where id = kt.hub_id;
  if ha.id is null or ht.id is null then return null; end if;
  v_rute := public.rute_hub(ha.id, ht.id);
  if v_rute is null then return null; end if;

  -- Titik awal: titik jemput (Pickup) atau posisi dummy pengirim di kotanya (Drop-off)
  if o.metode_serah = 'jemput' and o.jemput_lat is not null then
    s_lat := o.jemput_lat; s_lng := o.jemput_lng;
  else
    s_lat := ka.lat + ((v_h % 100) / 100.0 - 0.5) * 0.04;
    s_lng := ka.lng + (((v_h / 100) % 100) / 100.0 - 0.5) * 0.04;
  end if;
  d_lat := coalesce(o.penerima_lat, kt.lat + (((v_h / 10000) % 100) / 100.0 - 0.5) * 0.04);
  d_lng := coalesce(o.penerima_lng, kt.lng + (((v_h / 1000000) % 100) / 100.0 - 0.5) * 0.04);

  -- 1) first mile (kurir menjemput) atau pengirim mengantar sendiri ke gudang asal
  v_km := public.jarak_haversine_km(s_lat, s_lng, ha.lat, ha.lng)::numeric;
  v_dur := greatest(25, least(90, round(20 + v_km * 5)::integer));
  v_urut := v_urut + 1;
  insert into public.shipment_legs (resi, urut, jenis, dari_nama, ke_nama, dari_lat, dari_lng, ke_lat, ke_lng, jalur, mulai_s, durasi_s)
  values (o.resi, v_urut, case when o.metode_serah = 'jemput' then 'first_mile' else 'antar_sendiri' end,
          ka.nama, ha.nama, s_lat, s_lng, ha.lat, ha.lng,
          jsonb_build_array(jsonb_build_array(s_lat, s_lng), jsonb_build_array(ha.lat, ha.lng)), v_t, v_dur);
  v_t := v_t + v_dur;

  -- 2) proses di tiap gudang pada rute, dan mid mile antar gudang
  for i in 1 .. cardinality(v_rute) loop
    select * into hx from public.hubs where id = v_rute[i];
    v_urut := v_urut + 1;
    insert into public.shipment_legs (resi, urut, jenis, dari_nama, ke_nama, dari_lat, dari_lng, ke_lat, ke_lng, jalur, mulai_s, durasi_s)
    values (o.resi, v_urut, 'proses', hx.nama, hx.nama, hx.lat, hx.lng, hx.lat, hx.lng,
            jsonb_build_array(jsonb_build_array(hx.lat, hx.lng), jsonb_build_array(hx.lat, hx.lng)), v_t, 20);
    v_t := v_t + 20;

    if i < cardinality(v_rute) then
      select * into v_link from public.hub_link where dari = v_rute[i] and ke = v_rute[i + 1];
      select * into hy from public.hubs where id = v_rute[i + 1];
      v_dur := greatest(40, round(v_link.jarak_km * 0.4)::integer);
      v_urut := v_urut + 1;
      insert into public.shipment_legs (resi, urut, jenis, dari_nama, ke_nama, dari_lat, dari_lng, ke_lat, ke_lng, jalur, mulai_s, durasi_s)
      values (o.resi, v_urut, 'mid_mile', hx.nama, hy.nama, hx.lat, hx.lng, hy.lat, hy.lng, v_link.jalur, v_t, v_dur);
      v_t := v_t + v_dur;
    end if;
  end loop;

  -- 3) last mile: gudang tujuan -> alamat penerima
  v_km := public.jarak_haversine_km(ht.lat, ht.lng, d_lat, d_lng)::numeric;
  v_dur := greatest(25, least(90, round(20 + v_km * 5)::integer));
  v_urut := v_urut + 1;
  insert into public.shipment_legs (resi, urut, jenis, dari_nama, ke_nama, dari_lat, dari_lng, ke_lat, ke_lng, jalur, mulai_s, durasi_s)
  values (o.resi, v_urut, 'last_mile', ht.nama, kt.nama, ht.lat, ht.lng, d_lat, d_lng,
          jsonb_build_array(jsonb_build_array(ht.lat, ht.lng), jsonb_build_array(d_lat, d_lng)), v_t, v_dur);
  v_t := v_t + v_dur;

  insert into public.simulasi_pengiriman (resi, total_s) values (o.resi, v_t);
  return null;
end $$;

create trigger orders_sim_rencana after insert on public.orders
  for each row execute function public.sim_buat_rencana();

-- ===== Daftar kejadian (awal dan akhir tiap leg) beserta teks riwayatnya =====
create or replace function public.sim_events(p_resi text)
returns table (idx integer, offs integer, judul text, lokasi text, deskripsi text)
language sql stable security definer set search_path = '' as $$
  with l as (
    select g.*, not exists (select 1 from public.shipment_legs m
                             where m.resi = g.resi and m.jenis = 'mid_mile' and m.urut > g.urut) as terakhir
      from public.shipment_legs g where g.resi = p_resi)
  select (l.urut - 1) * 2, l.mulai_s,
    case l.jenis when 'first_mile' then 'Paket dijemput kurir'
                 when 'antar_sendiri' then 'Menunggu paket diantar ke gudang'
                 when 'proses' then 'Paket diproses di lokasi sortir'
                 when 'mid_mile' then 'Paket dikirim ke ' || l.ke_nama
                 else 'Kurir mengantar paket ke penerima' end,
    l.dari_nama,
    case l.jenis when 'first_mile' then 'Kurir Phelya membawa paket dari alamat pengirim menuju ' || l.ke_nama || '.'
                 when 'antar_sendiri' then 'Pengirim mengantar paket ke ' || l.ke_nama || '.'
                 when 'proses' then 'Paket sedang diproses di ' || l.dari_nama || '.'
                 when 'mid_mile' then 'Paket dikirim dari ' || l.dari_nama || ' ke ' || l.ke_nama || ' via darat.'
                 else 'Kurir Phelya membawa paket dari ' || l.dari_nama || ' ke alamat penerima.' end
    from l
  union all
  select (l.urut - 1) * 2 + 1, l.mulai_s + l.durasi_s,
    case l.jenis when 'first_mile' then 'Paket tiba di lokasi sortir'
                 when 'antar_sendiri' then 'Paket diterima di gudang'
                 when 'proses' then 'Paket telah disortir'
                 when 'mid_mile' then case when l.terakhir then 'Paket tiba di gudang tujuan' else 'Paket tiba di lokasi transit' end
                 else 'Paket tiba di alamat penerima' end,
    case l.jenis when 'proses' then l.dari_nama else l.ke_nama end,
    case l.jenis when 'first_mile' then 'Paket diterima di ' || l.ke_nama || '.'
                 when 'antar_sendiri' then 'Paket diterima di ' || l.ke_nama || '.'
                 when 'proses' then 'Paket telah disortir di ' || l.dari_nama || '.'
                 when 'mid_mile' then 'Paket tiba di ' || l.ke_nama || '.'
                 else 'Paket tiba di alamat penerima. Menunggu serah terima oleh kurir.' end
    from l
$$;

-- ===== Sinkronkan: tulis langkah yang sudah lewat ke tracking_events (idempoten) =====
create or replace function public.sim_sinkron(p_resi text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  s public.simulasi_pengiriman; v_el numeric; v_max integer; v_resi text := upper(trim(p_resi));
begin
  select * into s from public.simulasi_pengiriman where resi = v_resi for update;
  if not found then return; end if;
  select max(e.idx) into v_max from public.sim_events(v_resi) e;
  if v_max is null or s.langkah_terakhir >= v_max then return; end if;
  v_el := s.anchor_elapsed_s + extract(epoch from (now() - s.anchor_at)) * s.kecepatan;

  with baru as (
    insert into public.tracking_events (resi, waktu, judul, lokasi, deskripsi, sim_langkah)
    select v_resi,
           s.anchor_at + (((e.offs - s.anchor_elapsed_s) / s.kecepatan)::double precision * interval '1 second'),
           e.judul, e.lokasi, e.deskripsi, e.idx
      from public.sim_events(v_resi) e
     where e.idx > s.langkah_terakhir and e.offs <= v_el
     order by e.idx
    on conflict (resi, sim_langkah) where sim_langkah is not null do nothing
    returning sim_langkah)
  update public.simulasi_pengiriman p
     set langkah_terakhir = coalesce((select max(b.sim_langkah) from baru b), p.langkah_terakhir)
   where p.resi = v_resi;
end $$;

-- ===== Data simulasi untuk peta. Titik rumah pengirim/penerima dibulatkan (privasi pelacakan publik) =====
create or replace function public.sim_data(p_resi text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'server_now', now(), 'anchor_at', s.anchor_at, 'anchor_elapsed_s', s.anchor_elapsed_s,
    'kecepatan', s.kecepatan, 'total_s', s.total_s,
    'legs', coalesce((
      select jsonb_agg(jsonb_build_object(
        'urut', g.urut, 'jenis', g.jenis, 'dari_nama', g.dari_nama, 'ke_nama', g.ke_nama,
        'mulai_s', g.mulai_s, 'durasi_s', g.durasi_s,
        'jalur', case g.jenis
          when 'mid_mile' then g.jalur
          when 'first_mile' then jsonb_build_array(jsonb_build_array(round(g.dari_lat, 2), round(g.dari_lng, 2)), jsonb_build_array(g.ke_lat, g.ke_lng))
          when 'antar_sendiri' then jsonb_build_array(jsonb_build_array(round(g.dari_lat, 2), round(g.dari_lng, 2)), jsonb_build_array(g.ke_lat, g.ke_lng))
          when 'last_mile' then jsonb_build_array(jsonb_build_array(g.dari_lat, g.dari_lng), jsonb_build_array(round(g.ke_lat, 2), round(g.ke_lng, 2)))
          else jsonb_build_array(jsonb_build_array(g.dari_lat, g.dari_lng), jsonb_build_array(g.ke_lat, g.ke_lng)) end
      ) order by g.urut)
      from public.shipment_legs g where g.resi = s.resi), '[]'::jsonb))
  from public.simulasi_pengiriman s where s.resi = upper(trim(p_resi))
$$;

-- ===== Admin: ubah kecepatan simulasi atau ulang dari awal (untuk demo) =====
create or replace function public.sim_atur(p_resi text, p_kecepatan numeric default null, p_ulang boolean default false)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_resi text := upper(trim(p_resi)); s public.simulasi_pengiriman; v_el numeric;
begin
  if not public.is_admin() then raise exception 'Hanya admin yang dapat mengatur simulasi.' using errcode = '42501'; end if;
  if not coalesce(p_ulang, false) and (p_kecepatan is null or p_kecepatan < 1 or p_kecepatan > 600) then
    raise exception 'Kecepatan simulasi harus 1 sampai 600.' using errcode = '22023'; end if;
  perform public.sim_sinkron(v_resi);   -- tulis dulu semua langkah yang sudah lewat dengan kecepatan lama
  select * into s from public.simulasi_pengiriman where resi = v_resi for update;
  if not found then raise exception 'Pesanan ini tidak memiliki simulasi.' using errcode = 'P0002'; end if;

  if coalesce(p_ulang, false) then
    delete from public.tracking_events where resi = v_resi and sim_langkah is not null;
    update public.simulasi_pengiriman set anchor_at = now(), anchor_elapsed_s = 0, kecepatan = 1, langkah_terakhir = -1
     where resi = v_resi;
  else
    v_el := s.anchor_elapsed_s + extract(epoch from (now() - s.anchor_at)) * s.kecepatan;
    update public.simulasi_pengiriman set anchor_elapsed_s = least(v_el, total_s), anchor_at = now(), kecepatan = p_kecepatan
     where resi = v_resi;
  end if;
  return public.sim_data(v_resi);
end $$;

revoke execute on function public.sim_buat_rencana(), public.sim_events(text), public.sim_sinkron(text),
  public.sim_data(text), public.sim_atur(text, numeric, boolean) from public, anon, authenticated;
grant execute on function public.sim_sinkron(text), public.sim_data(text) to anon, authenticated;
grant execute on function public.sim_atur(text, numeric, boolean) to authenticated;
