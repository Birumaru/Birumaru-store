-- Birumaru Store: skema Supabase
-- Jalankan seluruh file ini di Supabase > SQL Editor > New query > Run.

-- 1. TABEL ------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null default '',
  role text not null default 'customer' check (role in ('customer','admin')),
  created_at timestamptz not null default now()
);

create table public.orders (
  id text primary key check (id ~ '^BMS-[A-Z0-9]{6,12}$'),
  user_id uuid default auth.uid() references auth.users(id) on delete set null,
  type text not null check (type in ('topup','joki')),
  detail text not null,
  riot_id text not null,
  amount integer not null check (amount > 0),
  payment_method text not null,
  sender_name text not null,
  note text,
  status text not null default 'Menunggu konfirmasi admin'
    check (status in ('Menunggu konfirmasi admin','Pembayaran diterima','Sedang diproses','Selesai','Dibatalkan')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index orders_user_idx on public.orders (user_id);
create index orders_created_idx on public.orders (created_at desc);

-- 2. FUNGSI & TRIGGER -------------------------------------------------------
create function public.is_admin() returns boolean
language sql security definer set search_path = public stable as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin')
$$;

create function public.my_role() returns text
language sql security definer set search_path = public stable as $$
  select role from public.profiles where id = auth.uid()
$$;

-- Profil dibuat otomatis saat pengguna mendaftar
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, name)
  values (new.id, coalesce(new.raw_user_meta_data->>'name', ''));
  return new;
end $$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

create function public.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

create trigger orders_touch
before update on public.orders
for each row execute function public.touch_updated_at();

-- Cek status publik: hanya mengembalikan status, tanpa data pribadi
create function public.get_order_status(p_id text)
returns table (status text, updated_at timestamptz)
language sql security definer set search_path = public stable as $$
  select o.status, o.updated_at from public.orders o where o.id = upper(p_id)
$$;
revoke all on function public.get_order_status(text) from public;
grant execute on function public.get_order_status(text) to anon, authenticated;

-- 3. ROW LEVEL SECURITY -----------------------------------------------------
alter table public.profiles enable row level security;
alter table public.orders enable row level security;

create policy "profil: baca sendiri atau admin" on public.profiles
  for select to authenticated using (id = auth.uid() or public.is_admin());

-- Pengguna boleh mengubah profilnya sendiri, tetapi tidak boleh mengubah role
create policy "profil: ubah sendiri tanpa ganti role" on public.profiles
  for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid() and role = public.my_role());

create policy "order: buat sendiri" on public.orders
  for insert to authenticated
  with check (user_id = auth.uid() and status = 'Menunggu konfirmasi admin');

create policy "order: baca sendiri atau admin" on public.orders
  for select to authenticated using (user_id = auth.uid() or public.is_admin());

create policy "order: admin ubah" on public.orders
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "order: admin hapus" on public.orders
  for delete to authenticated using (public.is_admin());

-- 4. REALTIME (panel admin ter-update otomatis) -----------------------------
alter publication supabase_realtime add table public.orders;

-- 5. JADIKAN AKUNMU ADMIN ---------------------------------------------------
-- Daftar dulu lewat website, lalu jalankan baris ini (ganti emailnya):
-- update public.profiles set role = 'admin'
-- where id = (select id from auth.users where email = 'emailkamu@example.com');
