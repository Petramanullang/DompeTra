-- Pembaruan untuk database yang sudah dipasang: atur saldo sekarang dan baca riwayat transaksi.
-- Jalankan seluruh isinya satu kali di Supabase > SQL Editor. Data yang ada tidak dihapus.
begin;
-- Saldo diatur ke angka nyata pada satu saat. Catatan sebelum saat itu tetap ada di laporan,
-- tetapi tidak mengubah saldo. before_balance menandai catatan pada hari yang sama.
alter table public.accounts add column if not exists balance_set_at timestamptz;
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
    (a.opening_balance + coalesce(m.delta, 0))::bigint as balance, a.balance_set_at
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


insert into public.accounts (name, aliases, sort) values
  ('SeaBank', '{seabank,sea bank}', 25),
  ('GoPay Tabungan', '{tabungan by jago,gopay tabungan,gopay tabungan by jago}', 27)
on conflict (name) do nothing;
commit;
