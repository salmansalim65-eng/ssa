-- The service charge rate, to four decimals.
--
-- An owners' association bills a FIXED sum each quarter and derives it from a
-- rate per square foot. Holding that rate to two decimals cannot reproduce
-- their figure: 501 CRESCENT is billed 4,927.09 a quarter, and 1,390 sqft at
-- 14.18 comes to 4,927.55 — out by 46 fils, and 1.41 a quarter across the nine
-- Dubai units, which is 5.64 a year the provision would be wrong by.
--
-- Four decimals settles seven of the nine exactly and the other two within a
-- single fils, taking the year's error to 8 fils. A generated column cannot be
-- altered in place, so the amount is dropped and rebuilt around the wider rate;
-- it is derived, so nothing is lost in doing so.

-- Two generated columns read the rate, so both come down and go back up. The
-- second, total_property_value, is rebuilt EXACTLY as it was — it adds the
-- rate itself to the property's value, which reads like an oversight (the
-- amount surely belongs there, not the per-foot rate), but changing what a
-- reported total means is not this migration's business.
alter table assets.assets
  drop column if exists service_charges_amount;

alter table assets.assets
  drop column if exists total_property_value;

alter table assets.assets
  alter column service_charges_rate type numeric(18, 4);

alter table assets.assets
  add column service_charges_amount numeric(18, 2)
    generated always as (coalesce(service_charges_rate, 0) * coalesce(area_sqft, 0)) stored;

alter table assets.assets
  add column total_property_value numeric(18, 2)
    generated always as (
      coalesce(current_value, 0)
      + coalesce(title_deed_value, 0)
      + coalesce(service_charges_rate, 0)
      + coalesce(other_charges, 0)
    ) stored;

comment on column assets.assets.service_charges_rate is
  'Service charge per unit of area, per year. Four decimals so a quarter of rate x area lands on the sum the association actually bills.';
