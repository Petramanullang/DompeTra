-- Menggabungkan dompet "GoPay Tabungan" ke "GoPay". Jalankan sekali di Supabase > SQL Editor.
do $$
declare v_tujuan bigint; v_asal bigint;
begin
  select id into v_tujuan from public.accounts where name = 'GoPay';
  if v_tujuan is null then raise exception 'Dompet GoPay tidak ditemukan'; end if;
  update public.accounts set aliases = '{gopay,go-pay,gopay tabungan,tabungan by jago,gopay tabungan by jago}' where id = v_tujuan;

  select id into v_asal from public.accounts where name = 'GoPay Tabungan';
  if v_asal is null then return; end if;
  -- Pindah dana di antara keduanya tidak berarti lagi setelah menjadi satu dompet.
  delete from public.transactions where kind = 'transfer'
    and account_id in (v_asal, v_tujuan) and to_account_id in (v_asal, v_tujuan);
  update public.transactions set account_id = v_tujuan where account_id = v_asal;
  update public.transactions set to_account_id = v_tujuan where to_account_id = v_asal;
  update public.debts set account_id = v_tujuan where account_id = v_asal;
  update public.debt_payments set account_id = v_tujuan where account_id = v_asal;
  delete from public.accounts where id = v_asal;
end $$;
select name, balance from public.account_balances order by sort;
