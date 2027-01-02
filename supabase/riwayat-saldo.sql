-- Pembaruan: melihat saldo pada tanggal, bulan, atau tahun tertentu.
-- Jalankan seluruh isinya satu kali di Supabase > SQL Editor. Data yang ada tidak diubah.
begin;

-- Riwayat saldo yang pernah diatur, supaya saldo pada tanggal mana pun bisa dihitung.
create table if not exists public.balance_snapshots (
  account_id bigint not null references public.accounts(id) on delete cascade,
  set_at timestamptz not null,
  amount bigint not null,
  primary key (account_id, set_at)
);

-- Dicatat otomatis setiap kali saldo diatur, dari bot maupun website. Saat diurungkan, catatannya ikut dihapus.
create or replace function public.record_snapshot() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and old.balance_set_at is not null
     and (new.balance_set_at is null or new.balance_set_at < old.balance_set_at) then
    delete from public.balance_snapshots where account_id = new.id
      and set_at > coalesce(new.balance_set_at, '-infinity'::timestamptz);
  end if;
  if new.balance_set_at is not null then
    insert into public.balance_snapshots (account_id, set_at, amount) values (new.id, new.balance_set_at, new.opening_balance)
      on conflict (account_id, set_at) do update set amount = excluded.amount;
  end if;
  return new;
end $$;
drop trigger if exists accounts_snapshot on public.accounts;
create trigger accounts_snapshot after insert or update of opening_balance, balance_set_at on public.accounts
  for each row execute function public.record_snapshot();

-- Semua perubahan uang per dompet. d = tanggal kejadian, ts = waktu dicatat.
create or replace view public.account_legs with (security_invoker = true) as
  select account_id, occurred_on as d, created_at as ts, before_balance as bb,
    case when kind = 'income' then amount else -amount end as delta from public.transactions
  union all
  select to_account_id, occurred_on, created_at, before_balance, amount from public.transactions where kind = 'transfer'
  union all
  select account_id, occurred_on, created_at, before_balance, case when direction = 'i_owe' then amount else -amount end
    from public.debts where account_id is not null
  union all
  select p.account_id, p.paid_on, p.created_at, false, case when d.direction = 'they_owe' then p.amount else -p.amount end
    from public.debt_payments p join public.debts d on d.id = p.debt_id where p.account_id is not null;

-- Saldo pada akhir tiap tanggal.
--   maju   : saldo terakhir yang diatur sampai tanggal itu, ditambah perubahan sesudahnya
--   mundur : saldo belum pernah diatur sampai tanggal itu, jadi dihitung mundur dari yang pertama sesudahnya
--   catatan: saldo dompet belum pernah diatur, jadi hanya jumlah catatannya
--   kosong : tanggalnya sebelum catatan pertama mana pun
create or replace function public.balances_at(p_dates date[])
returns table (day date, account_id bigint, balance bigint, basis text, anchor_on date)
language sql stable set search_path = '' as $$
  with s as (
    select b.account_id, b.set_at, b.amount, (b.set_at at time zone 'Asia/Jakarta')::date as d from public.balance_snapshots b
  ), awal as (
    select least((select min(l.d) from public.account_legs l), (select min(s.d) from s)) as d
  )
  select t.day, a.id,
    case when awal.d is null or t.day < awal.d then null
      when maju.set_at is not null then maju.amount + coalesce((
        select sum(l.delta) from public.account_legs l where l.account_id = a.id and l.d <= t.day
          and (l.d > maju.d or (l.d = maju.d and not l.bb and l.ts > maju.set_at))), 0)
      when mundur.set_at is not null then mundur.amount - coalesce((
        select sum(l.delta) from public.account_legs l where l.account_id = a.id and l.d > t.day
          and (l.d < mundur.d or (l.d = mundur.d and (l.bb or l.ts <= mundur.set_at)))), 0)
      else a.opening_balance + coalesce((select sum(l.delta) from public.account_legs l where l.account_id = a.id and l.d <= t.day), 0)
    end::bigint,
    case when awal.d is null or t.day < awal.d then 'kosong' when maju.set_at is not null then 'maju'
      when mundur.set_at is not null then 'mundur' else 'catatan' end,
    coalesce(maju.d, mundur.d)
  from (select distinct unnest(p_dates) as day) t
  cross join public.accounts a cross join awal
  left join lateral (select * from s where s.account_id = a.id and s.d <= t.day order by s.set_at desc limit 1) maju on true
  left join lateral (select * from s where s.account_id = a.id and s.d > t.day order by s.set_at limit 1) mundur on true
  order by 1, a.sort, a.id;
$$;

-- Mengisi riwayat dari saldo yang sudah pernah diatur sebelum tabel ini ada.
insert into public.balance_snapshots (account_id, set_at, amount)
  select id, balance_set_at, opening_balance from public.accounts where balance_set_at is not null
on conflict do nothing;
insert into public.balance_snapshots (account_id, set_at, amount)
  select a.id, d.created_at, (b->>'amount')::bigint
  from public.drafts d cross join lateral jsonb_array_elements(d.payload->'balances') b
  join public.accounts a on a.id = (b->>'accountId')::bigint
  where d.status = 'saved' and d.payload->>'kind' = 'balance' and d.created_at < a.balance_set_at
on conflict do nothing;

alter table public.balance_snapshots enable row level security;
revoke all on public.balance_snapshots, public.account_legs from anon, authenticated;
grant select, insert, update, delete on public.balance_snapshots to service_role;
grant select on public.account_legs to service_role;
revoke all on function public.balances_at(date[]), public.record_snapshot() from public, anon, authenticated;
grant execute on function public.balances_at(date[]), public.record_snapshot() to service_role;
commit;
