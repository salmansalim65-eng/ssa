import { Suspense } from "react";

import { redirect } from "next/navigation";

import { PageHeader } from "@/components/ui/page-header";
import { AssetSaleForm } from "@/components/sales/asset-sale-form";
import { fixedAssetAccounts, type FixedAssetChartRow } from "@/lib/accounts/fixed-asset-accounts";
import { hasPermission } from "@/lib/auth/permissions";
import { createClient } from "@/lib/supabase/server";
import { mapVoucherCurrencies, type RawCompanyCurrency } from "@/lib/vouchers/currencies";
import { getCurrentCompanyId } from "@/lib/vouchers/engine";

export default async function NewAssetSalePage() {
  const canCreate = await hasPermission("asset_sales", "create");
  if (!canCreate) redirect("/sales");

  const supabase = await createClient();
  const companyId = await getCurrentCompanyId();

  const [{ data: accounts }, { data: assetRows }, { data: companyCurrencies }, { data: costCenters }] =
    await Promise.all([
      // Postable (non-group) accounts, offered as searchable pickers by name.
      supabase
        .schema("accounting")
        .from("chart_of_accounts")
        .select("id, account_name")
        .eq("company_id", companyId)
        .eq("is_group", false)
        .eq("is_active", true)
        .is("deleted_at", null)
        .order("account_name"),
      // Every fixed asset in the chart — properties, vehicles, investments —
      // so anything that was bought can be sold. The Asset Register holds
      // property only, which used to leave vehicles out of the picker.
      supabase
        .schema("accounting")
        .from("chart_of_accounts")
        .select("id, account_name, parent_id, is_group, is_bank, is_cash")
        .eq("company_id", companyId)
        .eq("account_type", "asset")
        .eq("is_active", true)
        .is("deleted_at", null)
        .order("account_name"),
      supabase
        .schema("core")
        .from("company_currencies")
        .select("is_base_currency, currencies:currency_id(id, code)")
        .eq("company_id", companyId)
        .eq("is_active", true),
      supabase
        .schema("accounting")
        .from("cost_centers")
        .select("id, name")
        .eq("company_id", companyId)
        .eq("is_active", true)
        .is("deleted_at", null)
        .order("name"),
    ]);

  const assetAccounts = fixedAssetAccounts((assetRows as FixedAssetChartRow[]) ?? []);

  const saleDay = new Date().toISOString().slice(0, 10);
  // Base-currency-first so the form defaults to the system base currency.
  const currencyOptions = await mapVoucherCurrencies(
    companyId,
    saleDay,
    companyCurrencies as unknown as RawCompanyCurrency[],
  );

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Assets & Property"
        title="New Sale Asset Voucher"
        description="Record a property disposal and its accounting entries."
        backHref="/sales"
      />
      <Suspense>
        <AssetSaleForm
          accounts={accounts ?? []}
          assetAccounts={assetAccounts}
          currencies={currencyOptions}
          costCenters={costCenters ?? []}
        />
      </Suspense>
    </div>
  );
}
