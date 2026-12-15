-- Dubai service charges, quarterly.
--
-- Every Dubai unit is charged a service fee by its owners' association, billed
-- once a quarter. The master already carries the rate per square foot and the
-- annual amount it implies; what was missing was the pair of accounts the
-- charge belongs in and a record of how far it has already been paid.
--
-- The accounts follow the pattern Pakistan's rent tax already uses — an expense
-- for the charge and a provision for what is owed on it:
--
--   INCOME TAX (RENT PK)            expense    <-- charge
--   PROVISION INCOME TAX (RENT PK)  liability  <-- owed
--
-- PROVISION SERVICE CHARGES DXB was created as an EXPENSE under EXPENSES,
-- which cannot hold a provision: a provision is what is owed, so it belongs on
-- the liability side. It has never been posted to, so it is moved rather than
-- replaced, and the expense it was standing in for is created beside the other
-- Dubai rental expenses.

do $$
declare
  v_company uuid;
  v_liab uuid;
  v_rental_exp uuid;
  v_provision uuid;
  v_expense uuid;
begin
  for v_company in select id from core.companies loop
    select id into v_liab from accounting.chart_of_accounts
     where company_id = v_company and is_group and deleted_at is null
       and upper(trim(account_name)) = 'LIABILITIES' limit 1;
    select id into v_rental_exp from accounting.chart_of_accounts
     where company_id = v_company and is_group and deleted_at is null
       and upper(trim(account_name)) = 'RENTAL EXPENSES DXB' limit 1;

    -- The provision becomes a liability, under LIABILITIES.
    select id into v_provision from accounting.chart_of_accounts
     where company_id = v_company and deleted_at is null
       and upper(trim(account_name)) = 'PROVISION SERVICE CHARGES DXB' limit 1;

    if v_provision is not null and v_liab is not null then
      -- Refuse to move an account that has been posted to: its postings would
      -- silently change sides. None has, but a later company might differ.
      if not exists (select 1 from accounting.journal_entry_lines where account_id = v_provision) then
        update accounting.chart_of_accounts
           set account_type = 'liability', parent_id = v_liab, is_group = false, is_active = true
         where id = v_provision;
      end if;
    end if;

    -- The charge itself, beside DEWA, INTERNET and the rest.
    if v_rental_exp is not null
       and not exists (
         select 1 from accounting.chart_of_accounts
          where company_id = v_company and deleted_at is null
            and upper(trim(account_name)) = 'SERVICE CHARGES DXB') then
      -- created_by is NOT NULL and there is no session user inside a
      -- migration, so the account is attributed to whoever built this
      -- company's chart.
      insert into accounting.chart_of_accounts
        (company_id, account_code, account_name, parent_id, account_type, is_group, is_active, created_by)
      values
        (v_company,
         accounting.fn_next_coa_code(v_company),
         'SERVICE CHARGES DXB',
         v_rental_exp, 'expense', false, true,
         (select created_by from accounting.chart_of_accounts
           where company_id = v_company and created_by is not null
           order by created_at limit 1))
      returning id into v_expense;
    end if;
  end loop;
end $$;

-- How far each property's service charges have already been settled. Dubai's
-- were paid by the holiday-home agent up to the end of 2026, so the first
-- charge SSA raises itself is Q1 2027 — and the date says so on the property
-- rather than living in somebody's memory.
alter table assets.assets
  add column if not exists service_charges_paid_to date;

comment on column assets.assets.service_charges_paid_to is
  'Service charges are settled up to this date; quarters ending on or before it are not raised again.';
