-- Dompetku: jalankan seluruh isi berkas ini satu kali di Supabase > SQL Editor.
-- Aman dijalankan ulang: tabel dan data yang sudah ada tidak dihapus.

create table if not exists public.accounts (
  id bigint generated always as identity primary key,
  name text not null unique,
  opening_balance bigint not null default 0,
  aliases text[] not null default '{}',
  sort int not null default 100,
  archived boolean not null default false
);

create table if not exists public.categories (
  id bigint generated always as identity primary key,
  name text not null unique,
  kind text not null check (kind in ('expense','income')),
  keywords text[] not null default '{}',
  monthly_limit bigint check (monthly_limit > 0),
  sort int not null default 100
);

create table if not exists public.drafts (
  id uuid primary key default gen_random_uuid(),
  chat_id bigint not null,
  message_id bigint,
  payload jsonb not null,
  status text not null default 'open' check (status in ('open','saved','cancelled')),
  created_at timestamptz not null default now()
);

create table if not exists public.transactions (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('expense','income','transfer')),
  amount bigint not null check (amount > 0),
  occurred_on date not null,
  category_id bigint references public.categories(id) on delete set null,
  account_id bigint not null references public.accounts(id),
  to_account_id bigint references public.accounts(id),
  merchant text,
  note text,
  source text not null default 'web',
  receipt jsonb,
  file_id text,
  file_unique_id text,
  draft_id uuid references public.drafts(id) on delete set null,
  created_at timestamptz not null default now(),
  check ((kind = 'transfer') = (to_account_id is not null)),
  check (to_account_id is distinct from account_id)
);
create index if not exists transactions_date_idx on public.transactions (occurred_on desc, id desc);
create index if not exists transactions_file_idx on public.transactions (file_unique_id);
create index if not exists transactions_draft_idx on public.transactions (draft_id);

create table if not exists public.receipt_items (
  id bigint generated always as identity primary key,
  transaction_id bigint not null references public.transactions(id) on delete cascade,
  name text not null,
  qty numeric not null default 1,
  line_total bigint not null,
  -- Bagian saya dari baris ini setelah tagihan dibagi per item, sebelum pajak dan diskon.
  own_total bigint not null
);
create index if not exists receipt_items_tx_idx on public.receipt_items (transaction_id);

-- they_owe = orang lain berutang kepada saya, i_owe = saya berutang.
-- account_id kosong berarti tidak ada uang yang berpindah saat dicatat.
create table if not exists public.debts (
  id bigint generated always as identity primary key,
  person text not null,
  direction text not null check (direction in ('they_owe','i_owe')),
  amount bigint not null check (amount > 0),
  occurred_on date not null,
  due_on date,
  account_id bigint references public.accounts(id),
  note text,
  draft_id uuid references public.drafts(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists debts_draft_idx on public.debts (draft_id);

create table if not exists public.debt_payments (
  id bigint generated always as identity primary key,
  debt_id bigint not null references public.debts(id) on delete cascade,
  amount bigint not null check (amount > 0),
  paid_on date not null,
  account_id bigint references public.accounts(id),
  draft_id uuid references public.drafts(id) on delete set null
);
create index if not exists debt_payments_debt_idx on public.debt_payments (debt_id);
create index if not exists debt_payments_draft_idx on public.debt_payments (draft_id);

create table if not exists public.telegram_updates (
  update_id bigint primary key,
  received_at timestamptz not null default now()
);
create table if not exists public.chat_state (
  chat_id bigint primary key,
  state jsonb not null,
  updated_at timestamptz not null default now()
);
create table if not exists public.sent_log (
  key text primary key,
  sent_at timestamptz not null default now()
);
create table if not exists public.login_tokens (
  hash text primary key,
  expires_at timestamptz not null
);

-- Saldo diatur ke angka nyata pada satu saat. Catatan sebelum saat itu tetap ada di laporan,
-- tetapi tidak mengubah saldo. before_balance menandai catatan pada hari yang sama.
alter table public.accounts add column if not exists balance_set_at timestamptz;
alter table public.accounts add column if not exists interest jsonb;
alter table public.transactions add column if not exists before_balance boolean not null default false;
alter table public.debts add column if not exists before_balance boolean not null default false;
alter table public.debt_payments add column if not exists created_at timestamptz not null default now();

drop view if exists public.debt_status cascade;
create view public.debt_status with (security_invoker = true) as
  select d.*, coalesce(p.paid, 0)::bigint as paid, (d.amount - coalesce(p.paid, 0))::bigint as remaining
  from public.debts d
  left join (select debt_id, sum(amount) as paid from public.debt_payments group by debt_id) p on p.debt_id = d.id;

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
create index if not exists transactions_account_idx on public.transactions (account_id);
create index if not exists transactions_to_account_idx on public.transactions (to_account_id);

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

-- Bunga harian otomatis. Isi kolom interest:
--   {"rate":2.5,"highRate":3.5,"highFrom":150000000,"from":"2026-12-30"}
-- rate dalam persen per tahun; from = hari pertama bunga dicatat dengan aturan ini.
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

-- Membayar utang mulai dari catatan paling lama.
create or replace function public.pay_debt(
  p_person text, p_direction text, p_amount bigint, p_account bigint, p_date date, p_draft uuid default null
) returns bigint language plpgsql set search_path = '' as $$
declare d record; v_left bigint := p_amount; v_pay bigint; v_open bigint;
begin
  if p_amount is null or p_amount <= 0 then raise exception 'NOMINAL_TIDAK_SAH'; end if;
  perform 1 from public.debts where lower(person) = lower(p_person) and direction = p_direction order by id for update;
  select coalesce(sum(remaining), 0) into v_open from public.debt_status
    where lower(person) = lower(p_person) and direction = p_direction;
  if p_amount > v_open then raise exception 'LEBIH_DARI_SISA:%', v_open; end if;
  for d in select id, remaining from public.debt_status
    where lower(person) = lower(p_person) and direction = p_direction and remaining > 0 order by occurred_on, id
  loop
    exit when v_left = 0;
    v_pay := least(v_left, d.remaining);
    insert into public.debt_payments (debt_id, amount, paid_on, account_id, draft_id)
      values (d.id, v_pay, p_date, p_account, p_draft);
    v_left := v_left - v_pay;
  end loop;
  return v_open - p_amount;
end $$;

-- Menyimpan draf secara utuh. Tombol yang ditekan dua kali tidak menggandakan data.
create or replace function public.commit_draft(p_id uuid) returns jsonb language plpgsql set search_path = '' as $$
declare
  v_row public.drafts; p jsonb; s jsonb; v_tx bigint; v_own bigint; v_split bigint := 0; v_left bigint;
  v_acc bigint; v_date date; v_bb boolean; v_rows jsonb := '[]'::jsonb;
begin
  select * into v_row from public.drafts where id = p_id for update;
  if not found then raise exception 'DRAF_TIDAK_ADA'; end if;
  if v_row.status <> 'open' then return jsonb_build_object('status', v_row.status, 'fresh', false); end if;
  p := v_row.payload;
  v_acc := (p->>'accountId')::bigint;
  v_date := (p->>'date')::date;
  v_bb := coalesce((p->>'beforeBalance')::boolean, false);

  if p->>'kind' = 'debt' then
    insert into public.debts (person, direction, amount, occurred_on, due_on, account_id, note, before_balance, draft_id)
      values (p->>'person', p->>'direction', (p->>'amount')::bigint, v_date, (p->>'dueOn')::date, v_acc, p->>'note', v_bb, p_id);
  elsif p->>'kind' = 'balance' then
    -- Keadaan sebelumnya ikut disimpan supaya bisa diurungkan.
    for s in select * from jsonb_array_elements(p->'balances') loop
      select v_rows || (s || jsonb_build_object('prevOpening', a.opening_balance, 'prevSetAt', a.balance_set_at)) into v_rows
        from public.accounts a where a.id = (s->>'accountId')::bigint for update;
      if not found then raise exception 'DOMPET_TIDAK_ADA'; end if;
      update public.accounts set opening_balance = (s->>'amount')::bigint, balance_set_at = now() where id = (s->>'accountId')::bigint;
    end loop;
    update public.drafts set payload = jsonb_set(p, '{balances}', v_rows) where id = p_id;
  elsif p->>'kind' = 'batch' then
    insert into public.transactions (kind, amount, occurred_on, category_id, account_id, to_account_id, merchant, source, file_id, before_balance, draft_id)
      select r->>'kind', (r->>'amount')::bigint, (r->>'date')::date, (r->>'categoryId')::bigint, (r->>'accountId')::bigint, (r->>'toAccountId')::bigint,
        r->>'name', 'photo', p->>'fileId', coalesce((r->>'beforeBalance')::boolean, false), p_id
      from jsonb_array_elements(p->'rows') r where r->>'skip' is null;
  elsif p->>'kind' = 'debt_payment' then
    v_left := public.pay_debt(p->>'person', p->>'direction', (p->>'amount')::bigint, v_acc, v_date, p_id);
  else
    for s in select * from jsonb_array_elements(coalesce(p->'splits', '[]'::jsonb)) loop
      insert into public.debts (person, direction, amount, occurred_on, account_id, note, before_balance, draft_id)
        values (s->>'person', 'they_owe', (s->>'amount')::bigint, v_date, v_acc,
          'Bagi tagihan ' || coalesce(p->>'merchant', p->>'note', ''), v_bb, p_id);
      v_split := v_split + (s->>'amount')::bigint;
    end loop;
    v_own := (p->>'amount')::bigint - v_split;
    if v_own < 0 then raise exception 'BAGIAN_MELEBIHI_TOTAL'; end if;
    if v_own > 0 then
      insert into public.transactions (kind, amount, occurred_on, category_id, account_id, to_account_id,
          merchant, note, source, receipt, file_id, file_unique_id, before_balance, draft_id)
        values (p->>'kind', v_own, v_date, (p->>'categoryId')::bigint, v_acc, (p->>'toAccountId')::bigint,
          p->>'merchant', p->>'note', coalesce(p->>'source', 'text'), p->'receipt', p->>'fileId', p->>'fileUniqueId', v_bb, p_id)
        returning id into v_tx;
      insert into public.receipt_items (transaction_id, name, qty, line_total, own_total)
        select v_tx, i->>'name', coalesce((i->>'qty')::numeric, 1), (i->>'lineTotal')::bigint,
          coalesce((i->>'ownTotal')::bigint, (i->>'lineTotal')::bigint)
        from jsonb_array_elements(coalesce(p->'items', '[]'::jsonb)) i;
    end if;
  end if;
  update public.drafts set status = 'saved' where id = p_id;
  return jsonb_build_object('status', 'saved', 'fresh', true, 'transaction_id', v_tx, 'debt_left', v_left);
end $$;

create or replace function public.undo_draft(p_id uuid) returns text language plpgsql set search_path = '' as $$
declare v_status text; p jsonb; s jsonb;
begin
  select status, payload into v_status, p from public.drafts where id = p_id for update;
  if v_status is distinct from 'saved' then return 'not_saved'; end if;
  if exists (select 1 from public.debt_payments p join public.debts d on d.id = p.debt_id
             where d.draft_id = p_id and p.draft_id is distinct from p_id) then
    return 'has_payments';
  end if;
  if p->>'kind' = 'balance' then
    for s in select * from jsonb_array_elements(p->'balances') loop
      update public.accounts set opening_balance = (s->>'prevOpening')::bigint, balance_set_at = (s->>'prevSetAt')::timestamptz
        where id = (s->>'accountId')::bigint;
    end loop;
  end if;
  delete from public.debt_payments where draft_id = p_id;
  delete from public.debts where draft_id = p_id;
  delete from public.transactions where draft_id = p_id;
  update public.drafts set status = 'cancelled' where id = p_id;
  return 'undone';
end $$;

create or replace function public.period_totals(p_from date, p_to date)
returns table (income bigint, expense bigint, tx_count bigint) language sql stable set search_path = '' as $$
  select coalesce(sum(amount) filter (where kind = 'income'), 0)::bigint,
         coalesce(sum(amount) filter (where kind = 'expense'), 0)::bigint,
         count(*) filter (where kind <> 'transfer')
  from public.transactions where occurred_on between p_from and p_to;
$$;

create or replace function public.category_totals(p_from date, p_to date)
returns table (category_id bigint, name text, kind text, monthly_limit bigint, total bigint, tx_count bigint)
language sql stable set search_path = '' as $$
  select c.id, coalesce(c.name, 'Tanpa kategori'), t.kind, c.monthly_limit, sum(t.amount)::bigint, count(*)
  from public.transactions t left join public.categories c on c.id = t.category_id
  where t.occurred_on between p_from and p_to and t.kind <> 'transfer'
  group by c.id, c.name, t.kind, c.monthly_limit order by 5 desc;
$$;

create or replace function public.daily_expense(p_from date, p_to date)
returns table (day date, total bigint) language sql stable set search_path = '' as $$
  select occurred_on, sum(amount)::bigint from public.transactions
  where kind = 'expense' and occurred_on between p_from and p_to group by 1 order by 1;
$$;

-- Dipakai tanya jawab. Bila kata kunci hanya cocok dengan item struk, yang dihitung
-- adalah bagian item itu setelah pajak, diskon, dan pembagian tagihan.
create or replace function public.search_transactions(
  p_from date, p_to date, p_kind text default null, p_category bigint default null,
  p_account bigint default null, p_keyword text default null
) returns table (id bigint, occurred_on date, kind text, label text, category text, amount bigint)
language sql stable set search_path = '' as $$
  with base as (
    select t.*, c.name as cname, ti.items_sum,
      coalesce(p_keyword, '') = '' or strpos(lower(concat_ws(' ', t.merchant, t.note, c.name)), lower(p_keyword)) > 0 as direct
    from public.transactions t
    left join public.categories c on c.id = t.category_id
    left join lateral (select sum(own_total) as items_sum from public.receipt_items r where r.transaction_id = t.id) ti on true
    where t.occurred_on between p_from and p_to
      and (p_kind is null or t.kind = p_kind)
      and (p_category is null or t.category_id = p_category)
      and (p_account is null or t.account_id = p_account or t.to_account_id = p_account)
  )
  select b.id, b.occurred_on, b.kind, coalesce(b.merchant, b.note, b.cname, 'Transaksi'), b.cname, b.amount
  from base b where b.direct
  union all
  select b.id, b.occurred_on, b.kind, r.name || coalesce(' di ' || b.merchant, ''), b.cname,
    round(r.own_total * b.amount::numeric / nullif(b.items_sum, 0))::bigint
  from base b join public.receipt_items r on r.transaction_id = b.id
  where not b.direct and strpos(lower(r.name), lower(p_keyword)) > 0 and b.items_sum > 0 and r.own_total <> 0
  order by 2 desc, 1 desc;
$$;

-- Hanya server aplikasi (secret key) yang boleh mengakses data.
do $$ declare t text; begin
  foreach t in array array['accounts','categories','drafts','transactions','receipt_items','debts','debt_payments',
    'telegram_updates','chat_state','sent_log','login_tokens'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
  foreach t in array array['debt_status','account_balances'] loop
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to service_role', t);
  end loop;
  foreach t in array array['pay_debt(text,text,bigint,bigint,date,uuid)','commit_draft(uuid)','undo_draft(uuid)',
    'period_totals(date,date)','category_totals(date,date)','daily_expense(date,date)',
    'search_transactions(date,date,text,bigint,bigint,text)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', t);
    execute format('grant execute on function public.%s to service_role', t);
  end loop;
end $$;
grant usage on schema public to service_role;
alter table public.interest_log enable row level security;
revoke all on public.interest_log from anon, authenticated;
grant select, insert, update, delete on public.interest_log to service_role;
revoke all on function public.daily_interest(bigint,jsonb), public.accrue_interest(date) from public, anon, authenticated;
grant execute on function public.daily_interest(bigint,jsonb), public.accrue_interest(date) to service_role;

alter table public.balance_snapshots enable row level security;
revoke all on public.balance_snapshots, public.account_legs from anon, authenticated;
grant select, insert, update, delete on public.balance_snapshots to service_role;
grant select on public.account_legs to service_role;
revoke all on function public.balances_at(date[]), public.record_snapshot() from public, anon, authenticated;
grant execute on function public.balances_at(date[]), public.record_snapshot() to service_role;


insert into public.accounts (name, aliases, sort) values
  ('Tunai', '{cash,tunai,kontan}', 10),
  ('Bank Jago', '{jago,qris,debit}', 20),
  ('SeaBank', '{seabank,sea bank}', 25),
  ('GoPay', '{gopay,go-pay,gopay tabungan,tabungan by jago,gopay tabungan by jago}', 30),
  ('DANA', '{dana}', 40),
  ('Bibit', '{bibit,reksadana}', 50)
on conflict (name) do nothing;

insert into public.categories (name, kind, keywords, sort) values
  ('Makan dan minum', 'expense', '{makan,minum,sarapan,kopi,nasi,ayam,bakso,mie,mi ayam,warteg,jajan,snack,roti,gofood,grabfood,shopeefood,teh,es,martabak,seblak,geprek,boba,resto,kafe}', 10),
  ('Belanja harian', 'expense', '{belanja,indomaret,alfamart,sabun,sampo,odol,deterjen,galon,beras,telur,sayur,pasar,supermarket,minimarket}', 20),
  ('Transportasi', 'expense', '{bensin,pertalite,pertamax,ojek,gojek,grab,gocar,goride,parkir,tol,krl,mrt,transjakarta,busway,kereta,bus,angkot,servis motor}', 30),
  ('Kos dan tagihan', 'expense', '{kos,kost,kontrakan,listrik,air,token listrik,wifi,internet,pulsa,paket data,kuota}', 40),
  ('Kuliah', 'expense', '{ukt,buku,fotokopi,print,ngeprint,jilid,alat tulis,modul,praktikum,seminar}', 50),
  ('Langganan digital', 'expense', '{netflix,spotify,youtube premium,domain,hosting,vps,claude,chatgpt,icloud,google one}', 60),
  ('Hiburan', 'expense', '{nonton,bioskop,game,steam,top up game,konser,liburan}', 70),
  ('Kesehatan', 'expense', '{obat,apotek,dokter,klinik,vitamin}', 80),
  ('Pakaian dan perawatan', 'expense', '{baju,celana,sepatu,jaket,cukur,potong rambut,laundry,skincare}', 90),
  ('Donasi dan hadiah', 'expense', '{donasi,sedekah,persembahan,perpuluhan,kado,hadiah,sumbangan}', 100),
  ('Lainnya', 'expense', '{}', 999),
  ('Gaji dan honor', 'income', '{gaji,honor,upah,asisten lab}', 10),
  ('Kiriman orang tua', 'income', '{kiriman,uang saku,uang bulanan}', 20),
  ('Freelance', 'income', '{freelance,klien,proyek}', 30),
  ('Pemasukan lain', 'income', '{bonus,cashback,refund,bunga,jual}', 999)
on conflict (name) do nothing;

-- Suku bunga SeaBank sejak 1 Agustus 2026.
update public.accounts set interest = jsonb_build_object('rate', 2.5, 'highRate', 3.5, 'highFrom', 150000000,
  'from', coalesce((balance_set_at at time zone 'Asia/Jakarta')::date + 1, (now() at time zone 'Asia/Jakarta')::date))
where name = 'SeaBank' and interest is null;
