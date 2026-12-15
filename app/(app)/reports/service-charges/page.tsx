import Link from "next/link";

import {
  TABLE_TOTAL_ROW,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { PageHeader } from "@/components/ui/page-header";
import { CsvExportButton } from "@/components/reports/csv-export-button";
import { PrintButton } from "@/components/vouchers/print-button";
import { getCurrentCompanyId } from "@/lib/vouchers/engine";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatMoney } from "@/lib/format";
import {
  firstUnsettledQuarter,
  quarterLabel,
  quarterlyCharge,
  resolveServiceChargeAccounts,
  SERVICE_CHARGE_EXPENSE_ACCOUNT,
  SERVICE_CHARGE_PROVISION_ACCOUNT,
} from "@/lib/assets/service-charges";

function money(n: number) {
  return `AED ${formatMoney(n)}`;
}

/**
 * What each Dubai property is charged for upkeep, and where that stands.
 *
 * Three different things are worth seeing side by side, and they come from
 * three different places: what the MASTER says a quarter costs (area × rate),
 * what SSA has actually CHARGED itself (postings to the expense account), and
 * what is still OWED on it (the provision's balance). A property whose master
 * rate drifts from the association's invoice shows up as the first two
 * disagreeing; one that has been charged but not paid shows in the third.
 */
export default async function ServiceChargesReportPage() {
  const supabase = await createClient();
  const companyId = await getCurrentCompanyId();

  const [{ data: assetRows }, { data: costCenters }, { data: accounts }] = await Promise.all([
    supabase
      .schema("assets")
      .from("assets")
      .select("id, asset_code, asset_name, area_sqft, area_unit, service_charges_rate, service_charges_paid_to")
      .eq("company_id", companyId)
      .eq("country", "AE")
      .is("deleted_at", null)
      .order("asset_name"),
    supabase
      .schema("accounting")
      .from("cost_centers")
      .select("id, name, asset_id")
      .eq("company_id", companyId)
      .is("deleted_at", null),
    supabase
      .schema("accounting")
      .from("chart_of_accounts")
      .select("id, account_name")
      .eq("company_id", companyId)
      .is("deleted_at", null),
  ]);

  const { expenseId, provisionId } = resolveServiceChargeAccounts(
    (accounts ?? []) as { id: string; account_name: string | null }[],
  );

  // Only the two accounts matter here, so the ledger is asked for those alone
  // rather than scanned whole.
  const wanted = [expenseId, provisionId].filter(Boolean) as string[];
  const { data: ledger } = wanted.length
    ? await supabase
        .schema("reporting")
        .from("v_ledger_entries")
        .select("account_id, cost_center_id, doc_debit_amount, doc_credit_amount")
        .eq("company_id", companyId)
        .in("account_id", wanted)
    : { data: [] };

  type Agg = { charged: number; provision: number };
  const byCostCentre = new Map<string, Agg>();
  for (const l of (ledger ?? []) as {
    account_id: string;
    cost_center_id: string | null;
    doc_debit_amount: number;
    doc_credit_amount: number;
  }[]) {
    const cc = l.cost_center_id ?? "";
    const a = byCostCentre.get(cc) ?? { charged: 0, provision: 0 };
    const dr = Number(l.doc_debit_amount) || 0;
    const cr = Number(l.doc_credit_amount) || 0;
    // The expense is charged by debiting it; the provision is owed while it
    // carries a credit balance, and a payment against it debits it back down.
    if (l.account_id === expenseId) a.charged += dr - cr;
    if (l.account_id === provisionId) a.provision += cr - dr;
    byCostCentre.set(cc, a);
  }

  const costCentreByAsset = new Map(
    (costCenters ?? []).filter((c) => c.asset_id).map((c) => [c.asset_id as string, c as { id: string; name: string }]),
  );

  const rows = ((assetRows ?? []) as {
    id: string;
    asset_code: string;
    asset_name: string;
    area_sqft: number | null;
    area_unit: string | null;
    service_charges_rate: number | null;
    service_charges_paid_to: string | null;
  }[]).map((a) => {
    const cc = costCentreByAsset.get(a.id) ?? null;
    const agg = cc ? byCostCentre.get(cc.id) : undefined;
    const area = Number(a.area_sqft ?? 0);
    const rate = Number(a.service_charges_rate ?? 0);
    const quarter = quarterlyCharge(area, rate);
    const next = firstUnsettledQuarter(a.service_charges_paid_to);
    return {
      id: a.id,
      code: a.asset_code,
      name: a.asset_name,
      costCentre: cc?.name ?? null,
      area,
      areaUnit: a.area_unit ?? "sqft",
      rate,
      quarter,
      annual: Math.round(area * rate * 100) / 100,
      paidTo: a.service_charges_paid_to,
      next: quarterLabel(next.year, next.quarter),
      charged: agg?.charged ?? 0,
      owed: agg?.provision ?? 0,
    };
  });

  const total = rows.reduce(
    (t, r) => ({
      quarter: t.quarter + r.quarter,
      annual: t.annual + r.annual,
      charged: t.charged + r.charged,
      owed: t.owed + r.owed,
    }),
    { quarter: 0, annual: 0, charged: 0, owed: 0 },
  );

  const csvRows = rows.map((r, i) => [
    String(i + 1),
    r.code,
    r.name,
    r.costCentre ?? "",
    String(r.area),
    String(r.rate),
    r.quarter.toFixed(2),
    r.annual.toFixed(2),
    r.paidTo ?? "",
    r.next,
    r.charged.toFixed(2),
    r.owed.toFixed(2),
  ]);

  const accountsMissing = !expenseId || !provisionId;

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Reports"
        title="Service Charges"
        description="What each Dubai property is charged for upkeep each quarter, how far it is settled, and what is still owed on it."
        className="print:hidden"
        actions={
          <>
            {rows.length > 0 && (
              <CsvExportButton
                filename="service-charges.csv"
                headers={[
                  "S.No", "Code", "Property", "Cost Center", "Area", "Rate",
                  "Per Quarter", "Per Year", "Paid To", "Next Quarter", "Charged", "Owed",
                ]}
                rows={csvRows}
              />
            )}
            <PrintButton />
          </>
        }
      />

      {accountsMissing && (
        <p className="rounded-lg border border-warning/40 bg-warning/10 px-4 py-3 text-sm">
          Charged and Owed read nothing until the chart has both{" "}
          <span className="font-medium">{SERVICE_CHARGE_EXPENSE_ACCOUNT}</span> and{" "}
          <span className="font-medium">{SERVICE_CHARGE_PROVISION_ACCOUNT}</span>.
        </p>
      )}

      <div className="overflow-hidden rounded-lg border bg-card shadow-xs">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="w-12 text-right">S.No</TableHead>
              <TableHead>Property</TableHead>
              <TableHead className="text-right">Area</TableHead>
              <TableHead className="text-right">Rate</TableHead>
              <TableHead className="text-right">Per quarter</TableHead>
              <TableHead className="text-right">Per year</TableHead>
              <TableHead>Paid to</TableHead>
              <TableHead>Next quarter</TableHead>
              <TableHead className="text-right">Charged</TableHead>
              <TableHead className="text-right">Owed</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r, i) => (
              <TableRow key={r.id}>
                <TableCell className="text-right font-mono text-xs tabular-nums text-muted-foreground">{i + 1}</TableCell>
                <TableCell className="font-medium">
                  <Link href={`/assets/${r.id}`} className="text-primary hover:underline" title={r.code}>
                    {r.name}
                  </Link>
                  {!r.costCentre && (
                    <span className="ml-2 text-xs text-destructive">no cost centre</span>
                  )}
                </TableCell>
                <TableCell className="text-right font-mono tabular-nums text-muted-foreground">
                  {r.area ? `${r.area.toLocaleString()} ${r.areaUnit}` : "—"}
                </TableCell>
                <TableCell className="text-right font-mono tabular-nums text-muted-foreground">
                  {r.rate ? r.rate.toFixed(2) : "—"}
                </TableCell>
                <TableCell className="text-right font-mono tabular-nums">{money(r.quarter)}</TableCell>
                <TableCell className="text-right font-mono tabular-nums text-muted-foreground">{money(r.annual)}</TableCell>
                <TableCell className="text-muted-foreground">{r.paidTo ? formatDate(r.paidTo) : "—"}</TableCell>
                <TableCell className="font-medium">{r.next}</TableCell>
                <TableCell className="text-right font-mono tabular-nums">
                  {Math.abs(r.charged) < 0.005 ? "—" : money(r.charged)}
                </TableCell>
                <TableCell
                  className={`text-right font-mono tabular-nums ${r.owed > 0.005 ? "font-medium text-destructive" : ""}`}
                >
                  {Math.abs(r.owed) < 0.005 ? "—" : money(r.owed)}
                </TableCell>
              </TableRow>
            ))}
            {rows.length === 0 && (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={10} className="py-10 text-center text-muted-foreground">
                  No Dubai properties yet.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
          {rows.length > 0 && (
            <tfoot>
              <TableRow className={TABLE_TOTAL_ROW}>
                <TableCell colSpan={4} className="font-medium">
                  Total — {rows.length} propert{rows.length === 1 ? "y" : "ies"}
                </TableCell>
                <TableCell className="text-right font-mono font-semibold tabular-nums">{money(total.quarter)}</TableCell>
                <TableCell className="text-right font-mono font-semibold tabular-nums">{money(total.annual)}</TableCell>
                <TableCell colSpan={2} />
                <TableCell className="text-right font-mono font-semibold tabular-nums">
                  {Math.abs(total.charged) < 0.005 ? "—" : money(total.charged)}
                </TableCell>
                <TableCell className="text-right font-mono font-semibold tabular-nums">
                  {Math.abs(total.owed) < 0.005 ? "—" : money(total.owed)}
                </TableCell>
              </TableRow>
            </tfoot>
          )}
        </Table>
      </div>
    </div>
  );
}
