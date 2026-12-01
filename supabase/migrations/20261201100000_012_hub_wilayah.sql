-- 012: gudang (hub/DC), jalur antar gudang, wilayah bertingkat sampai kode pos, kolom alamat terstruktur.
-- Data gudang dan jalur adalah DUMMY untuk demo (alamat gudang fiktif).
-- Aturan jemput kini dihitung dari gudang kota asal (bukan kantor tunggal), sehingga bisa ditentukan
-- mana yang bisa dijemput (titik jemput dalam radius gudang) dan mana yang harus diantar ke gudang.

-- ===== Gudang =====
create table public.hubs (
  id text primary key check (id ~ '^[a-z0-9_-]+$'),
  nama text not null unique check (length(trim(nama)) >= 3),
  kota_id text not null references public.kota(id),
  alamat text not null check (length(trim(alamat)) >= 5),
  lat numeric(9,6) not null check (lat between -90 and 90),
  lng numeric(9,6) not null check (lng between -180 and 180),
  radius_jemput_km integer check (radius_jemput_km is null or radius_jemput_km between 1 and 100),
  aktif boolean not null default true
);
create index hubs_kota_idx on public.hubs (kota_id);

-- Tiap kota dilayani satu gudang (kota kecil memakai gudang terdekat)
alter table public.kota add column hub_id text references public.hubs(id);
create index kota_hub_idx on public.kota (hub_id) where hub_id is not null;

insert into public.hubs (id, nama, kota_id, alamat, lat, lng, radius_jemput_km) values
 ('semarang-dc','Semarang DC','semarang','Jl. Kaligawe Raya No. 88, Genuk, Kota Semarang 50118',-6.950000,110.470000,null),
 ('jakarta-cakung-dc','Jakarta Timur Cakung 2 DC','jakarta','Jl. Raya Cakung Cilincing No. 21, Cakung, Jakarta Timur 13910',-6.175000,106.940000,25),
 ('bogor-dc','Bogor DC','bogor','Jl. Raya Tajur No. 14, Bogor Timur, Kota Bogor 16143',-6.560000,106.800000,null),
 ('bandung-dc','Bandung DC','bandung','Jl. Soekarno-Hatta No. 520, Bandung Kidul, Kota Bandung 40286',-6.940000,107.680000,null),
 ('surabaya-dc','Surabaya DC','surabaya','Jl. Raya Rungkut Industri No. 30, Rungkut, Kota Surabaya 60293',-7.330000,112.780000,null);

update public.kota set hub_id = case id
  when 'semarang' then 'semarang-dc' when 'tegal' then 'semarang-dc' when 'solo' then 'semarang-dc' when 'yogyakarta' then 'semarang-dc'
  when 'jakarta' then 'jakarta-cakung-dc'
  when 'bogor' then 'bogor-dc'
  when 'bandung' then 'bandung-dc' when 'cirebon' then 'bandung-dc'
  when 'surabaya' then 'surabaya-dc' when 'malang' then 'surabaya-dc' when 'denpasar' then 'surabaya-dc'
  end;
alter table public.kota alter column hub_id set not null;

-- Jalur antar gudang (dua arah). Tidak semua rute lewat Jakarta: Semarang <-> Surabaya langsung.
create table public.hub_link (
  dari text not null references public.hubs(id),
  ke text not null references public.hubs(id),
  jalur jsonb not null check (jsonb_typeof(jalur) = 'array' and jsonb_array_length(jalur) >= 2),
  jarak_km integer not null check (jarak_km > 0),
  primary key (dari, ke),
  check (dari <> ke)
);
create index hub_link_ke_idx on public.hub_link (ke);

insert into public.hub_link (dari, ke, jalur, jarak_km) values
 ('semarang-dc','jakarta-cakung-dc','[[-6.95,110.47],[-6.9,110.2],[-6.89,109.67],[-6.87,109.14],[-6.71,108.56],[-6.35,107.3],[-6.175,106.94]]',450),
 ('jakarta-cakung-dc','bogor-dc','[[-6.175,106.94],[-6.3,106.88],[-6.45,106.84],[-6.56,106.8]]',60),
 ('jakarta-cakung-dc','bandung-dc','[[-6.175,106.94],[-6.3,107.15],[-6.55,107.45],[-6.94,107.68]]',150),
 ('semarang-dc','surabaya-dc','[[-6.95,110.47],[-6.95,111.2],[-7.1,111.9],[-7.33,112.78]]',350);

insert into public.hub_link (dari, ke, jalur, jarak_km)
select ke, dari, (select jsonb_agg(e order by o desc) from jsonb_array_elements(jalur) with ordinality t(e, o)), jarak_km
  from public.hub_link;

-- Rute terpendek (jumlah gudang) antara dua gudang, mis. Bogor -> Jakarta -> Semarang
create or replace function public.rute_hub(p_asal text, p_tujuan text) returns text[]
language sql stable set search_path = '' as $$
  with recursive r(path, last) as (
    select array[p_asal], p_asal
    union all
    select r.path || l.ke, l.ke from r join public.hub_link l on l.dari = r.last where not (l.ke = any(r.path))
  )
  select path from r where last = p_tujuan order by cardinality(path) limit 1
$$;

-- ===== Wilayah bertingkat (provinsi > kota > kecamatan > kelurahan + kode pos) =====
-- Sumber data: Kepmendagri No 300.2.2-2138 Tahun 2025 (cahyadsn/wilayah dan wilayah_kodepos, MIT). Diisi di migration 013.
create table public.wilayah (
  id integer generated always as identity primary key,
  kota_id text not null references public.kota(id),
  provinsi text not null,
  kota_admin text not null,
  kecamatan text not null,
  kelurahan text not null,
  kode_pos text not null check (kode_pos ~ '^[0-9]{5}$'),
  unique (kota_id, kota_admin, kecamatan, kelurahan)
);
create index wilayah_kec_idx on public.wilayah (kota_id, kecamatan);

-- ===== Hak akses: data referensi publik baca saja =====
revoke all on public.hubs, public.hub_link, public.wilayah from anon, authenticated;
grant select on public.hubs, public.wilayah to anon, authenticated;
alter table public.hubs enable row level security;
alter table public.hub_link enable row level security;   -- tanpa policy: hanya fungsi database
alter table public.wilayah enable row level security;
create policy hubs_read on public.hubs for select to anon, authenticated using (aktif);
create policy wilayah_read on public.wilayah for select to anon, authenticated using (true);
revoke execute on function public.rute_hub(text, text) from public, anon, authenticated;

-- ===== Kolom alamat terstruktur pada pesanan =====
-- Dibiarkan boleh null supaya pesanan lama tetap valid; pesanan baru wajib lengkap (dipaksa fungsi buat_order*).
alter table public.orders
  add column pengirim_kecamatan text,
  add column pengirim_kelurahan text,
  add column pengirim_kodepos text,
  add column penerima_kecamatan text,
  add column penerima_kelurahan text,
  add column penerima_kodepos text,
  add column penerima_lat numeric(9,6),
  add column penerima_lng numeric(9,6),
  add constraint orders_kodepos_pengirim_cek check (pengirim_kodepos is null or pengirim_kodepos ~ '^[0-9]{5}$'),
  add constraint orders_kodepos_penerima_cek check (penerima_kodepos is null or penerima_kodepos ~ '^[0-9]{5}$'),
  add constraint orders_penerima_titik_cek check ((penerima_lat is null) = (penerima_lng is null)
    and (penerima_lat is null or (penerima_lat between -90 and 90 and penerima_lng between -180 and 180)));

-- Menyusun alamat lengkap sampai kode pos, sekaligus memastikan kecamatan/kelurahan/kode pos cocok dengan data wilayah
create or replace function public.alamat_lengkap(p_jalan text, p_kota text, p_kec text, p_kel text, p_kodepos text)
returns text
language plpgsql stable set search_path = '' as $$
declare w public.wilayah;
begin
  if length(trim(coalesce(p_jalan, ''))) < 5 then
    raise exception 'Alamat jalan minimal 5 karakter (nama jalan, nomor, RT/RW).' using errcode = '22023'; end if;
  select * into w from public.wilayah
   where kota_id = p_kota and kecamatan = p_kec and kelurahan = p_kel and kode_pos = p_kodepos limit 1;
  if not found then
    raise exception 'Kecamatan, kelurahan, dan kode pos belum lengkap atau tidak sesuai. Pilih dari daftar.' using errcode = '22023'; end if;
  return trim(p_jalan) || ', Kel. ' || w.kelurahan || ', Kec. ' || w.kecamatan || ', ' || w.kota_admin || ', ' || w.provinsi || ' ' || w.kode_pos;
end $$;
revoke execute on function public.alamat_lengkap(text, text, text, text, text) from public, anon, authenticated;

-- ===== Biaya & aturan jemput: titik jemput harus berada dalam radius gudang kota asal =====
create or replace function public.hitung_biaya(
  p_asal text, p_tujuan text, p_berat numeric, p_layanan text,
  p_packing text default 'tidak', p_metode text default 'antar_sendiri',
  p_jemput_lat numeric default null, p_jemput_lng numeric default null, p_member boolean default false)
returns table (zona_id smallint, zona_nama text, jarak_km integer, tertagih integer, ongkir integer, estimasi text,
               packing_biaya integer, jemput_jarak_km numeric, jemput_biaya integer, diskon integer, total integer)
language plpgsql stable set search_path = '' as $$
#variable_conflict use_column
declare
  h record; s public.pengaturan; pk public.packing_options; hb public.hubs;
  v_km numeric := 0; v_jemput integer := 0; v_diskon integer := 0; v_maks integer;
begin
  select * into h from public.hitung_ongkir(p_asal, p_tujuan, p_berat, p_layanan);
  select * into s from public.pengaturan where id = 1;
  select * into pk from public.packing_options where id = coalesce(p_packing, 'tidak') and aktif;
  if not found then raise exception 'Pilihan packing tidak valid.' using errcode = '22023'; end if;
  if p_metode is null or p_metode not in ('jemput','antar_sendiri') then
    raise exception 'Pilih Pickup atau Drop-off terlebih dahulu.' using errcode = '22023'; end if;

  if p_metode = 'jemput' then
    if not coalesce(p_member, false) then
      raise exception 'Pickup hanya tersedia untuk pelanggan membership. Pilih Drop-off ke gudang.' using errcode = '22023'; end if;
    if p_berat < s.jemput_min_berat then
      raise exception 'Pickup minimal % kg. Pilih Drop-off ke gudang untuk paket lebih ringan.', s.jemput_min_berat
        using errcode = '22023'; end if;
    if p_jemput_lat is null or p_jemput_lng is null or p_jemput_lat not between -90 and 90
       or p_jemput_lng not between -180 and 180 then
      raise exception 'Tandai titik jemput di peta.' using errcode = '22023'; end if;
    select b.* into hb from public.hubs b join public.kota k on k.hub_id = b.id where k.id = p_asal and b.aktif;
    if not found then raise exception 'Gudang untuk kota asal belum tersedia.' using errcode = '22023'; end if;
    v_km := round(public.jarak_haversine_km(hb.lat, hb.lng, p_jemput_lat, p_jemput_lng)::numeric, 2);
    v_maks := coalesce(hb.radius_jemput_km, s.jemput_maks_km);
    if v_km > v_maks then
      raise exception 'Titik jemput berjarak % km dari %, melebihi batas % km. Pilih Drop-off ke gudang.', v_km, hb.nama, v_maks
        using errcode = '22023'; end if;
    v_jemput := s.jemput_biaya_dasar + s.jemput_biaya_per_km * ceil(v_km)::integer;
  end if;

  if coalesce(p_member, false) and s.diskon_member_persen > 0 then
    v_diskon := round(h.ongkir * s.diskon_member_persen / 100)::integer;
  end if;

  return query select h.zona_id, h.zona_nama, h.jarak_km, h.tertagih, h.ongkir, h.estimasi,
                      pk.harga, v_km, v_jemput, v_diskon, h.ongkir + pk.harga + v_jemput - v_diskon;
end $$;
