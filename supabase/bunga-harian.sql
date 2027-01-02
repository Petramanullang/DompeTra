-- Pembaruan: bunga harian otomatis untuk SeaBank.
-- Jalankan seluruh isinya satu kali di Supabase > SQL Editor, setelah riwayat-saldo.sql.
begin;

alter table public.accounts add column if not exists interest jsonb;

create or replace view public.account_balances with (security_invoker = true) as
  select a.id, a.name, a.opening_balance, a.aliases, a.sort, a.archived,
    (a.opening_balance + coalesce(m.delta, 0))::bigint as balance, a.balance_set_at, a.interest
  from public.accounts a
  left join lateral (
    select sum(x.delta) as delta from (
      select case when kind = 'income' then amount else -amount end as delta, occurred_on as d, created_at as ts, before_balance as bb
        from public.transactions where account_id = a.id
      union all
      select amount, occurred_on, created_at, before_balance from public.transactions where kind = 'transfer' and to_account_id = a.id
      union all
      select case when direction = 'i_owe' then amount else -amount end, occurred_on, created_at, before_balance from public.debts where account_id = a.id
      union all
      select case when d.direction = 'they_owe' then p.amount else -p.amount end, p.paid_on, p.created_at, false
        from public.debt_payments p join public.debts d on d.id = p.debt_id where p.account_id = a.id
    ) x
    where a.balance_set_at is null
      or x.d > (a.balance_set_at at time zone 'Asia/Jakarta')::date
      or (x.d = (a.balance_set_at at time zone 'Asia/Jakarta')::date and not x.bb and x.ts > a.balance_set_at)
  ) m on true;

-- Bunga harian otomatis. Isi kolom interest:
--   {"rate":2.5,"highRate":3.5,"highFrom":150000000,"from":"2026-12-30"}
-- rate dalam persen per tahun; from = hari pertama bunga dicatat dengan aturan ini.
alter table public.accounts add column if not exists interest jsonb;
create table if not exists public.interest_log (
  account_id bigint not null references public.accounts(id) on delete cascade,
  day date not null,
  amount bigint not null,
  transaction_id bigint references public.transactions(id) on delete set null,
  primary key (account_id, day)
);

-- Bunga dari saldo akhir hari sebelumnya, dibagi 365, dibulatkan ke bawah.
-- PPh final 20% hanya bila saldonya di atas Rp7.500.000.
create or replace function public.daily_interest(p_balance bigint, p_rule jsonb) returns bigint
language sql immutable set search_path = '' as $$
  select case when coalesce(p_balance, 0) <= 0 then 0 else floor(
    p_balance * (case when p_balance >= coalesce((p_rule->>'highFrom')::numeric, 'infinity'::numeric)
      then (p_rule->>'highRate')::numeric else (p_rule->>'rate')::numeric end) / 100 / 365
    * (case when p_balance > 7500000 then 0.8 else 1 end))::bigint end;
$$;

-- Aman dijalankan berkali-kali: satu hari hanya dicatat sekali, dan hari yang terlewat disusulkan.
-- Bunga 7 hari terakhir dihitung ulang bila ada transaksi yang baru dicatat belakangan, kecuali
-- yang sudah kamu ubah atau hapus sendiri.
create or replace function public.accrue_interest(p_today date default (now() at time zone 'Asia/Jakarta')::date)
returns int language plpgsql set search_path = '' as $$
declare a record; h date; v_base bigint; v_new bigint; v_cat bigint; v_tx bigint; v_log public.interest_log; v_n int := 0; v_ada boolean;
begin
  perform pg_advisory_xact_lock(hashtext('accrue_interest'));
  for a in select id, name, interest, (balance_set_at at time zone 'Asia/Jakarta')::date as atur
    from public.accounts where interest is not null and not archived order by id
  loop
    for h in select g::date from generate_series(greatest((a.interest->>'from')::date, p_today - 31), p_today, interval '1 day') g order by g
    loop
      select * into v_log from public.interest_log where account_id = a.id and day = h;
      v_ada := found;
      continue when v_ada and (h < p_today - 7 or (v_log.transaction_id is null and v_log.amount > 0));
      select b.balance into v_base from public.balances_at(array[h - 1]) b where b.account_id = a.id;
      v_new := public.daily_interest(v_base, a.interest);
      if v_ada and v_log.transaction_id is not null then
        if v_new > 0 and v_new <> v_log.amount then
          update public.transactions set amount = v_new where id = v_log.transaction_id and amount = v_log.amount and source = 'bunga';
          if found then update public.interest_log set amount = v_new where account_id = a.id and day = h; end if;
        end if;
        continue;
      end if;
      v_tx := null;
      if v_new > 0 then
        select id into v_cat from public.categories where name = 'Bunga tabungan';
        if v_cat is null then
          insert into public.categories (name, kind, keywords, sort) values ('Bunga tabungan', 'income', '{bunga}', 40) returning id into v_cat;
        end if;
        -- Bunga cair sebelum saldo sempat diatur pada hari yang sama, jadi sudah termasuk di saldo itu.
        insert into public.transactions (kind, amount, occurred_on, category_id, account_id, merchant, source, before_balance)
          values ('income', v_new, h, v_cat, a.id, 'Bunga ' || a.name, 'bunga', a.atur is not distinct from h) returning id into v_tx;
        v_n := v_n + 1;
      end if;
      insert into public.interest_log (account_id, day, amount, transaction_id) values (a.id, h, v_new, v_tx)
        on conflict (account_id, day) do update set amount = excluded.amount, transaction_id = excluded.transaction_id;
    end loop;
  end loop;
  return v_n;
end $$;

alter table public.interest_log enable row level security;
revoke all on public.interest_log from anon, authenticated;
grant select, insert, update, delete on public.interest_log to service_role;
revoke all on function public.daily_interest(bigint,jsonb), public.accrue_interest(date) from public, anon, authenticated;
grant execute on function public.daily_interest(bigint,jsonb), public.accrue_interest(date) to service_role;

-- SeaBank sejak 1 Agustus 2026: 2,5% untuk saldo di bawah Rp150 juta, 3,5% untuk selebihnya.
-- Bunga dicatat mulai sehari setelah saldo terakhir diatur.
update public.accounts set interest = jsonb_build_object('rate', 2.5, 'highRate', 3.5, 'highFrom', 150000000,
  'from', coalesce((balance_set_at at time zone 'Asia/Jakarta')::date + 1, (now() at time zone 'Asia/Jakarta')::date))
where name = 'SeaBank' and interest is null;

select public.accrue_interest() as hari_dicatat;
commit;
select occurred_on as tanggal, merchant as catatan, amount as bunga from public.transactions where source = 'bunga' order by 1;
