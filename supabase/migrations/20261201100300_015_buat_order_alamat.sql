-- 015: buat_order / buat_order_admin memakai alamat bertingkat sampai kode pos.
-- Alamat jemput = alamat pengirim (tidak ada input terpisah lagi). Pickup wajib titik peta; Drop-off tidak.
-- Alamat lengkap disusun di database (alamat_lengkap) dan divalidasi terhadap tabel wilayah.

drop function public.buat_order(text,text,text,text,text,text,text,text,text,numeric,text,text,boolean,text,text,text,numeric,numeric);
drop function public.buat_order_admin(text,uuid,uuid,text,text,text,text,text,text,text,text,text,numeric,text,text,text,text,text,numeric,numeric,text);

create or replace function public.buat_order(
  p_pengirim_nama text, p_pengirim_hp text, p_pengirim_kota text, p_pengirim_alamat text,
  p_penerima_nama text, p_penerima_hp text, p_penerima_kota text, p_penerima_alamat text,
  p_isi text, p_berat numeric, p_catatan text, p_layanan text, p_cod boolean default false,
  p_packing text default 'tidak', p_metode text default null,
  p_jemput_lat numeric default null, p_jemput_lng numeric default null,
  p_pengirim_kecamatan text default null, p_pengirim_kelurahan text default null, p_pengirim_kodepos text default null,
  p_penerima_kecamatan text default null, p_penerima_kelurahan text default null, p_penerima_kodepos text default null,
  p_penerima_lat numeric default null, p_penerima_lng numeric default null)
returns public.orders
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  h record; v_o public.orders; v_resi text; v_est timestamptz; v_kota text;
  v_alp text; v_alt text;
begin
  if v_uid is null then raise exception 'Anda harus login.' using errcode = '28000'; end if;
  if public.auth_role() <> 'pelanggan' then
    raise exception 'Hanya akun pelanggan yang dapat membuat pesanan.' using errcode = '42501'; end if;
  if p_metode is null or p_metode not in ('jemput','antar_sendiri') then
    raise exception 'Pilih Pickup atau Drop-off terlebih dahulu.' using errcode = '22023'; end if;
  if (p_penerima_lat is null) <> (p_penerima_lng is null) then
    raise exception 'Titik peta penerima tidak lengkap.' using errcode = '22023'; end if;

  v_alp := public.alamat_lengkap(p_pengirim_alamat, p_pengirim_kota, p_pengirim_kecamatan, p_pengirim_kelurahan, p_pengirim_kodepos);
  v_alt := public.alamat_lengkap(p_penerima_alamat, p_penerima_kota, p_penerima_kecamatan, p_penerima_kelurahan, p_penerima_kodepos);

  select * into h from public.hitung_biaya(p_pengirim_kota, p_penerima_kota, p_berat, p_layanan,
                                           p_packing, p_metode, p_jemput_lat, p_jemput_lng, true);
  v_resi := 'PEX' || to_char(now() at time zone 'Asia/Jakarta', 'YYMMDD')
            || lpad((nextval('public.resi_seq') % 10000)::text, 4, '0');
  v_est := now() + case p_layanan
      when 'same_day' then interval '8 hours'
      when 'kilat' then (greatest(1, h.zona_id - 1) || ' days')::interval
      when 'kargo' then ((h.zona_id + 1) || ' days')::interval
      else (h.zona_id || ' days')::interval end;

  insert into public.orders (resi, owner_id, sumber, pengirim_nama, pengirim_hp, pengirim_kota, pengirim_alamat,
      pengirim_kecamatan, pengirim_kelurahan, pengirim_kodepos,
      penerima_nama, penerima_hp, penerima_kota, penerima_alamat,
      penerima_kecamatan, penerima_kelurahan, penerima_kodepos, penerima_lat, penerima_lng,
      isi, berat, catatan,
      layanan_id, zona_id, jarak_km, ongkir, packing_id, packing_biaya, metode_serah,
      jemput_alamat, jemput_lat, jemput_lng, jemput_jarak_km, jemput_biaya, diskon, total,
      bayar, bayar_metode, status, estimasi)
  values (v_resi, v_uid, 'online', trim(p_pengirim_nama), p_pengirim_hp, p_pengirim_kota, v_alp,
      p_pengirim_kecamatan, p_pengirim_kelurahan, p_pengirim_kodepos,
      trim(p_penerima_nama), p_penerima_hp, p_penerima_kota, v_alt,
      p_penerima_kecamatan, p_penerima_kelurahan, p_penerima_kodepos, p_penerima_lat, p_penerima_lng,
      trim(p_isi), p_berat, nullif(trim(p_catatan), ''), p_layanan, h.zona_id, h.jarak_km, h.ongkir,
      coalesce(p_packing, 'tidak'), h.packing_biaya,
      p_metode, case when p_metode = 'jemput' then v_alp end,
      case when p_metode = 'jemput' then p_jemput_lat end, case when p_metode = 'jemput' then p_jemput_lng end,
      h.jemput_jarak_km, h.jemput_biaya, h.diskon, h.total,
      case when p_cod then 'cod' else 'menunggu' end, case when p_cod then 'cod' end,
      case when p_metode = 'jemput' then 'menunggu_kurir' else 'menunggu_antar' end, v_est)
  returning * into v_o;

  select nama into v_kota from public.kota where id = p_pengirim_kota;
  insert into public.tracking_events (resi, judul, lokasi, deskripsi, created_by)
  values (v_resi, 'Pesanan dibuat', v_kota,
          case when p_metode = 'jemput' then 'Pesanan diterima. Kurir akan menjemput paket ke alamat pengirim.'
               else 'Pesanan diterima. Pengirim akan mengantar paket ke gudang Phelya.' end, v_uid);
  perform public.notify_admins('order_baru', 'Pesanan baru ' || v_resi,
      case when p_metode = 'jemput' then 'Pesanan ' || v_resi || ' menunggu penugasan kurir jemput.'
           else 'Pesanan ' || v_resi || ' menunggu paket diantar ke gudang.' end,
      '/admin/order', v_resi, 'order:' || v_resi);
  return v_o;
end $$;

create or replace function public.buat_order_admin(
  p_tipe text, p_member_id uuid, p_umum_id uuid,
  p_pengirim_nama text, p_pengirim_hp text, p_pengirim_kota text, p_pengirim_alamat text,
  p_penerima_nama text, p_penerima_hp text, p_penerima_kota text, p_penerima_alamat text,
  p_isi text, p_berat numeric, p_catatan text, p_layanan text,
  p_packing text default 'tidak', p_metode text default null,
  p_jemput_lat numeric default null, p_jemput_lng numeric default null,
  p_bayar text default 'tunai',
  p_pengirim_kecamatan text default null, p_pengirim_kelurahan text default null, p_pengirim_kodepos text default null,
  p_penerima_kecamatan text default null, p_penerima_kelurahan text default null, p_penerima_kodepos text default null,
  p_penerima_lat numeric default null, p_penerima_lng numeric default null)
returns public.orders
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  h record; v_o public.orders; v_resi text; v_est timestamptz; v_umum uuid; v_owner uuid; v_kantor text;
  v_hp text := regexp_replace(coalesce(p_pengirim_hp, ''), '[\s-]', '', 'g');
  v_alp text; v_alt text;
begin
  if not public.is_admin() then raise exception 'Hanya admin yang dapat menambah order.' using errcode = '42501'; end if;
  if p_tipe not in ('member','umum') then raise exception 'Pilih jenis pelanggan.' using errcode = '22023'; end if;
  if p_bayar not in ('tunai','midtrans') then raise exception 'Pilih metode pembayaran.' using errcode = '22023'; end if;
  if p_metode is null or p_metode not in ('jemput','antar_sendiri') then
    raise exception 'Pilih Pickup atau Drop-off terlebih dahulu.' using errcode = '22023'; end if;
  if (p_penerima_lat is null) <> (p_penerima_lng is null) then
    raise exception 'Titik peta penerima tidak lengkap.' using errcode = '22023'; end if;

  v_alp := public.alamat_lengkap(p_pengirim_alamat, p_pengirim_kota, p_pengirim_kecamatan, p_pengirim_kelurahan, p_pengirim_kodepos);
  v_alt := public.alamat_lengkap(p_penerima_alamat, p_penerima_kota, p_penerima_kecamatan, p_penerima_kelurahan, p_penerima_kodepos);

  if p_tipe = 'member' then
    if not exists (select 1 from public.profiles where id = p_member_id and role = 'pelanggan' and aktif) then
      raise exception 'Pelanggan membership tidak ditemukan atau nonaktif.' using errcode = 'P0002'; end if;
    v_owner := p_member_id;
  else
    if v_hp !~ '^(08|\+628)[0-9]{8,11}$' then raise exception 'Nomor HP pelanggan tidak valid.' using errcode = '22023'; end if;
    if length(trim(coalesce(p_pengirim_nama, ''))) < 2 then
      raise exception 'Nama pelanggan wajib diisi.' using errcode = '22023'; end if;
    insert into public.pelanggan_umum (nama, hp, alamat, kota_id, dibuat_oleh)
    values (trim(p_pengirim_nama), v_hp, v_alp, p_pengirim_kota, v_uid)
    on conflict (hp) do update set nama = excluded.nama, alamat = excluded.alamat, kota_id = excluded.kota_id, aktif = true
    returning id into v_umum;
  end if;

  select * into h from public.hitung_biaya(p_pengirim_kota, p_penerima_kota, p_berat, p_layanan,
                                           p_packing, p_metode, p_jemput_lat, p_jemput_lng, p_tipe = 'member');
  select kantor_nama into v_kantor from public.pengaturan where id = 1;
  v_resi := 'PEX' || to_char(now() at time zone 'Asia/Jakarta', 'YYMMDD')
            || lpad((nextval('public.resi_seq') % 10000)::text, 4, '0');
  v_est := now() + case p_layanan
      when 'same_day' then interval '8 hours'
      when 'kilat' then (greatest(1, h.zona_id - 1) || ' days')::interval
      when 'kargo' then ((h.zona_id + 1) || ' days')::interval
      else (h.zona_id || ' days')::interval end;

  insert into public.orders (resi, owner_id, pelanggan_umum_id, sumber, dibuat_oleh,
      pengirim_nama, pengirim_hp, pengirim_kota, pengirim_alamat,
      pengirim_kecamatan, pengirim_kelurahan, pengirim_kodepos,
      penerima_nama, penerima_hp, penerima_kota, penerima_alamat,
      penerima_kecamatan, penerima_kelurahan, penerima_kodepos, penerima_lat, penerima_lng,
      isi, berat, catatan,
      layanan_id, zona_id, jarak_km, ongkir, packing_id, packing_biaya, metode_serah,
      jemput_alamat, jemput_lat, jemput_lng, jemput_jarak_km, jemput_biaya, diskon, total,
      bayar, bayar_metode, bayar_dikonfirmasi_at, bayar_dikonfirmasi_oleh, status, estimasi)
  values (v_resi, v_owner, v_umum, 'kantor', v_uid,
      trim(p_pengirim_nama), v_hp, p_pengirim_kota, v_alp,
      p_pengirim_kecamatan, p_pengirim_kelurahan, p_pengirim_kodepos,
      trim(p_penerima_nama), regexp_replace(coalesce(p_penerima_hp, ''), '[\s-]', '', 'g'), p_penerima_kota, v_alt,
      p_penerima_kecamatan, p_penerima_kelurahan, p_penerima_kodepos, p_penerima_lat, p_penerima_lng,
      trim(p_isi), p_berat, nullif(trim(p_catatan), ''),
      p_layanan, h.zona_id, h.jarak_km, h.ongkir, coalesce(p_packing, 'tidak'), h.packing_biaya, p_metode,
      case when p_metode = 'jemput' then v_alp end,
      case when p_metode = 'jemput' then p_jemput_lat end, case when p_metode = 'jemput' then p_jemput_lng end,
      h.jemput_jarak_km, h.jemput_biaya, h.diskon, h.total,
      case when p_bayar = 'tunai' then 'lunas' else 'menunggu' end, p_bayar,
      case when p_bayar = 'tunai' then now() end, case when p_bayar = 'tunai' then v_uid end,
      'menunggu_kurir', v_est)
  returning * into v_o;

  insert into public.tracking_events (resi, judul, lokasi, deskripsi, created_by)
  values (v_resi, 'Pesanan dibuat di kantor', v_kantor,
          case when p_metode = 'jemput' then 'Pesanan diinput admin. Kurir akan menjemput paket.'
               else 'Pesanan diinput admin dan paket diterima langsung di kantor.' end, v_uid);
  if v_owner is not null then
    perform public.notify_user(v_owner, 'status_berubah', 'Pesanan ' || v_resi,
        'Admin membuat pesanan ' || v_resi || ' untuk Anda.', '/dashboard/pesanan/' || v_resi, v_resi, 'order:' || v_resi);
  end if;
  return v_o;
end $$;

-- Hak akses fungsi baru mengikuti fungsi lama
revoke execute on function public.buat_order(text,text,text,text,text,text,text,text,text,numeric,text,text,boolean,text,text,numeric,numeric,text,text,text,text,text,text,numeric,numeric) from public, anon;
grant execute on function public.buat_order(text,text,text,text,text,text,text,text,text,numeric,text,text,boolean,text,text,numeric,numeric,text,text,text,text,text,text,numeric,numeric) to authenticated;
revoke execute on function public.buat_order_admin(text,uuid,uuid,text,text,text,text,text,text,text,text,text,numeric,text,text,text,text,numeric,numeric,text,text,text,text,text,text,text,numeric,numeric) from public, anon;
grant execute on function public.buat_order_admin(text,uuid,uuid,text,text,text,text,text,text,text,text,text,numeric,text,text,text,text,numeric,numeric,text,text,text,text,text,text,text,numeric,numeric) to authenticated;
