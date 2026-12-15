"use client";

import { useEffect, useState, useTransition } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { FormSection } from "@/components/ui/form-section";
import { Input } from "@/components/ui/input";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ACCOUNT_TYPES,
  accountSchema,
  type AccountFormValues,
  type AccountInput,
} from "@/features/accounting/chart-of-accounts/schemas";
import { AccountAttachmentField } from "@/components/accounting/account-attachment-field";
import { amountValue } from "@/lib/forms/amount";

const typeLabels: Record<(typeof ACCOUNT_TYPES)[number], string> = {
  asset: "Asset",
  liability: "Liability",
  income: "Income",
  expense: "Expense",
  equity: "Equity",
};

export interface ParentOption {
  id: string;
  account_code: string;
  account_name: string;
  account_type: (typeof ACCOUNT_TYPES)[number];
}

export interface CurrencyOption {
  id: string;
  code: string;
}

export interface CountryOption {
  code: string;
  name: string;
}

export interface CostCentreOption {
  id: string;
  name: string;
}

export interface ContraAccountOption {
  id: string;
  account_code: string;
  account_name: string;
}

export function AccountForm({
  defaultValues,
  parentOptions,
  currencies,
  countries,
  costCentres,
  contraAccounts,
  onSubmit,
  submitLabel,
  accountId,
  linkedProperty = false,
  canManageGroups = true,
}: {
  defaultValues: AccountInput;
  parentOptions: ParentOption[];
  currencies: CurrencyOption[];
  countries: CountryOption[];
  costCentres: CostCentreOption[];
  /** Equity / liability accounts the opening balance's other side may go to. */
  contraAccounts: ContraAccountOption[];
  onSubmit: (values: AccountInput) => Promise<{ error?: string } | undefined>;
  submitLabel: string;
  /** Present when editing an existing account — enables the document uploads. */
  accountId?: string;
  /** True when the account already has a linked property in the Assets module. */
  linkedProperty?: boolean;
  /** False when the viewer may not create or edit group accounts — the Group
   *  toggle is then locked (the server rejects the write either way). */
  canManageGroups?: boolean;
}) {
  const [isPending, startTransition] = useTransition();
  const [formError, setFormError] = useState<string | null>(null);

  const form = useForm<AccountFormValues, unknown, AccountInput>({
    resolver: zodResolver(accountSchema),
    defaultValues,
  });

  const isGroup = useWatch({ control: form.control, name: "isGroup" });
  const accountType = useWatch({ control: form.control, name: "accountType" });
  // Ticking Cash/Bank is what asks for the bank's own details, so the section
  // follows the checkbox rather than waiting for a save.
  const isBank = useWatch({ control: form.control, name: "isBank" });
  const selectedParentId = useWatch({ control: form.control, name: "parentId" });
  const scRate = useWatch({ control: form.control, name: "serviceChargesRate" });
  const scArea = useWatch({ control: form.control, name: "areaSqft" });
  const propertyCountry = useWatch({ control: form.control, name: "country" });
  // Rounded to the paisa: 10.53 × 485 lands on 5107.049999999999 in binary
  // floating point, and a money field should not read like that.
  const serviceChargesAmount =
    Math.round((Number(scRate) || 0) * (Number(scArea) || 0) * 100) / 100;
  const selectedParent = parentOptions.find((p) => p.id === selectedParentId);
  const lockAccountType = Boolean(selectedParent);

  // Accounts under the "PROPERTIES" group are managed as properties straight from
  // Chart of Accounts: the full property field set is surfaced and the account is
  // registered in the Assets module. The "This is a rental property" checkbox is
  // editable and only controls whether the property is offered in leases.
  // Matches the "PROPERTIES" group itself and any group nested under it — the
  // auto-created country sub-groups are named "DUBAI PROPERTIES", "PK PROPERTIES",
  // etc., so a name containing "PROPERTIES" is treated as a property parent. This
  // keeps the property fields + Rental toggle available for nested property
  // accounts (matching the server's ancestor-walking check).
  const parentName = (selectedParent?.account_name ?? "").trim().toUpperCase();
  const isPropertiesParent = parentName.includes("PROPERTIES");

  // The Details section (party info) is only relevant for Tenant / Customers /
  // Suppliers accounts, so it shows only under those groups. Match on a keyword
  // rather than an exact name so country/region sub-groups (e.g. "UAE SUPPLIERS",
  // "TRADE CUSTOMERS") still surface the party fields — same approach as the
  // PROPERTIES check above.
  const DETAILS_PARENT_KEYWORDS = ["TENANT", "CUSTOMER", "SUPPLIER"];
  const isDetailsParent = DETAILS_PARENT_KEYWORDS.some((k) => parentName.includes(k));

  const canBeRentalProperty = !isGroup && accountType === "asset";
  const showPropertyFields = canBeRentalProperty && (isPropertiesParent || linkedProperty);

  // Clear the rental flag when the account can no longer be a property (switched
  // to a group or a non-asset type).
  useEffect(() => {
    if (!canBeRentalProperty) form.setValue("isRentalProperty", false);
  }, [canBeRentalProperty, form]);

  function handleParentChange(value: string, onChange: (value: string) => void) {
    const parentId = value === "none" ? "" : value;
    onChange(parentId);
    const parent = parentOptions.find((p) => p.id === parentId);
    if (parent) form.setValue("accountType", parent.account_type);
  }

  function handleSubmit(values: AccountInput) {
    setFormError(null);
    startTransition(async () => {
      const result = await onSubmit(values);
      if (result?.error) setFormError(result.error);
    });
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(handleSubmit)} className="space-y-6">
        <FormSection title="Account information">
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              control={form.control}
              name="accountName"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Account name</FormLabel>
                  <FormControl>
                    <Input placeholder="e.g. Cash in Hand" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="parentId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Parent account</FormLabel>
                  <Select
                    onValueChange={(value) => handleParentChange(value, field.onChange)}
                    defaultValue={field.value || "none"}
                  >
                    <FormControl>
                      <SelectTrigger className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      <SelectItem value="none">No parent (root)</SelectItem>
                      {parentOptions.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.account_name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>
        </FormSection>

        <FormSection title="Classification">
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              control={form.control}
              name="accountType"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Account type</FormLabel>
                  <Select
                    onValueChange={field.onChange}
                    defaultValue={field.value}
                    disabled={lockAccountType}
                  >
                    <FormControl>
                      <SelectTrigger className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {ACCOUNT_TYPES.map((type) => (
                        <SelectItem key={type} value={type}>
                          {typeLabels[type]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {lockAccountType && (
                    <FormDescription>Inherited from the parent account.</FormDescription>
                  )}
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="currencyId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Restrict to currency</FormLabel>
                  <Select
                    onValueChange={(value) => field.onChange(value === "base" ? "" : value)}
                    defaultValue={field.value || "base"}
                  >
                    <FormControl>
                      <SelectTrigger className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      <SelectItem value="base">Company base currency</SelectItem>
                      {currencies.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.code}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormDescription>Only this currency can post to the account.</FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>
          <FormField
            control={form.control}
            name="isGroup"
            render={({ field }) => (
              <FormItem className="flex flex-row items-start gap-2.5 rounded-lg border p-3">
                <FormControl>
                  <Checkbox
                    checked={field.value}
                    onCheckedChange={field.onChange}
                    disabled={!canManageGroups}
                  />
                </FormControl>
                <div className="space-y-1 leading-none">
                  <FormLabel>Group / header account</FormLabel>
                  <FormDescription>
                    {canManageGroups
                      ? "Groups organize the tree and can have child accounts, but can't be posted to directly."
                      : "You don't have permission to manage group accounts."}
                  </FormDescription>
                </div>
              </FormItem>
            )}
          />
          {isGroup && (
            <FormField
              control={form.control}
              name="isTenantGroup"
              render={({ field }) => (
                <FormItem className="flex flex-row items-start gap-2.5 rounded-lg border p-3">
                  <FormControl>
                    <Checkbox checked={field.value} onCheckedChange={field.onChange} />
                  </FormControl>
                  <div className="space-y-1 leading-none">
                    <FormLabel>Tenant group</FormLabel>
                    <FormDescription>
                      Accounts under this group are the tenant master that leases pick tenants from.
                    </FormDescription>
                  </div>
                </FormItem>
              )}
            />
          )}
          {showPropertyFields && (
            <FormField
              control={form.control}
              name="isRentalProperty"
              render={({ field }) => (
                <FormItem className="flex flex-row items-start gap-2.5 rounded-lg border p-3">
                  <FormControl>
                    <Checkbox checked={field.value} onCheckedChange={field.onChange} />
                  </FormControl>
                  <div className="space-y-1 leading-none">
                    <FormLabel>This is a rental property</FormLabel>
                    <FormDescription>
                      Tick when this property is rented out — only rental properties are offered in
                      leases, filtered by country (UAE → UAE &amp; HH leases, Pakistan → PK leases).
                      The property is registered in Assets either way.
                    </FormDescription>
                    <FormMessage />
                  </div>
                </FormItem>
              )}
            />
          )}
        </FormSection>

        {/* What is needed to actually pay out of the account: which bank, whose
            name it is in, the number to quote. Kept with the account instead of
            in somebody's phone. */}
        {!isGroup && isBank && (
          <FormSection title="Bank details">
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField
                control={form.control}
                name="bankName"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Bank name</FormLabel>
                    <FormControl>
                      <Input placeholder="Meezan Bank" {...field} value={field.value ?? ""} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="bankAccountTitle"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Account title</FormLabel>
                    <FormDescription>The name the account is held in.</FormDescription>
                    <FormControl>
                      <Input {...field} value={field.value ?? ""} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="bankAccountNo"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Account no.</FormLabel>
                    <FormControl>
                      <Input className="font-mono" {...field} value={field.value ?? ""} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="bankIban"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>IBAN</FormLabel>
                    <FormControl>
                      <Input className="font-mono uppercase" placeholder="PK00MEZN0000000000000000" {...field} value={field.value ?? ""} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="bankBranch"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Branch</FormLabel>
                    <FormControl>
                      <Input {...field} value={field.value ?? ""} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="bankSwift"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>SWIFT / BIC</FormLabel>
                    <FormControl>
                      <Input className="font-mono uppercase" {...field} value={field.value ?? ""} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
          </FormSection>
        )}

        {!isGroup && isDetailsParent && (
          <FormSection title="Details">
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField
                control={form.control}
                name="idNumber"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>ID number</FormLabel>
                    <FormControl>
                      <Input placeholder="Passport / Emirates ID / CNIC" {...field} value={field.value ?? ""} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="contactPerson"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Contact person</FormLabel>
                    <FormControl>
                      <Input {...field} value={field.value ?? ""} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="phone"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Phone</FormLabel>
                    <FormControl>
                      <Input {...field} value={field.value ?? ""} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="email"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Email</FormLabel>
                    <FormControl>
                      <Input type="email" {...field} value={field.value ?? ""} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="country"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Country</FormLabel>
                    <Select
                      onValueChange={(v) => field.onChange(v === "none" ? "" : v)}
                      value={field.value || "none"}
                    >
                      <FormControl>
                        <SelectTrigger className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="none">Not set</SelectItem>
                        {countries.map((c) => (
                          <SelectItem key={c.code} value={c.code}>
                            {c.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormDescription>Used to filter tenants by country in leases.</FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
            {accountId ? (
              <div className="grid gap-4 border-t pt-4 sm:grid-cols-3">
                <AccountAttachmentField accountId={accountId} slot="id" label="ID attachment" />
                <AccountAttachmentField accountId={accountId} slot="police" label="Police verification" />
                <AccountAttachmentField accountId={accountId} slot="agreement" label="Rent agreement" />
              </div>
            ) : (
              <p className="border-t pt-4 text-xs text-muted-foreground">
                Save the account first to attach ID, police verification and rent agreement documents.
              </p>
            )}
          </FormSection>
        )}

        {/* Country for any other leaf account (party accounts and properties set
            it in their own sections above). Lets a balance be attributed to a
            country on the dashboard even without a cost centre. */}
        {!isGroup && !isDetailsParent && !showPropertyFields && (
          <FormSection title="Country">
            <FormField
              control={form.control}
              name="country"
              render={({ field }) => (
                <FormItem className="sm:max-w-xs">
                  <FormLabel>Country</FormLabel>
                  <Select
                    onValueChange={(v) => field.onChange(v === "none" ? "" : v)}
                    value={field.value || "none"}
                  >
                    <FormControl>
                      <SelectTrigger className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      <SelectItem value="none">Not set</SelectItem>
                      {countries.map((c) => (
                        <SelectItem key={c.code} value={c.code}>
                          {c.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormDescription>Attributes this account to a country in the dashboard balances.</FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
          </FormSection>
        )}

        {/* The cost centre this account's postings belong to. Optional — leave
            it unset for an account that has no cost centre of its own. */}
        {!isGroup && (
          <FormSection title="Cost centre">
            <FormField
              control={form.control}
              name="defaultCostCenterId"
              render={({ field }) => (
                <FormItem className="sm:max-w-xs">
                  <FormLabel>Default cost centre</FormLabel>
                  <Select
                    onValueChange={(v) => field.onChange(v === "none" ? "" : v)}
                    value={field.value || "none"}
                  >
                    <FormControl>
                      <SelectTrigger className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      <SelectItem value="none">Not set</SelectItem>
                      {costCentres.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormDescription>
                    Prefills the cost centre on vouchers, and stands in on the cost-centre reports
                    for entries posted without one. Leave it unset if this account has no cost centre.
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
          </FormSection>
        )}

        {showPropertyFields && (
          <FormSection title="Property details">
            <p className="text-xs text-muted-foreground">
              These describe the linked property in the Assets module. Set the country so a
              rental property appears in that country&apos;s leases.
            </p>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField
                control={form.control}
                name="country"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Country</FormLabel>
                    <Select
                      onValueChange={(v) => field.onChange(v === "none" ? "" : v)}
                      value={field.value || "none"}
                    >
                      <FormControl>
                        <SelectTrigger className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="none">Not set</SelectItem>
                        {countries.map((c) => (
                          <SelectItem key={c.code} value={c.code}>
                            {c.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormDescription>Which country&apos;s leases this property appears in.</FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="propertyType"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Property type</FormLabel>
                    <FormControl>
                      <Input placeholder="Apartment / Villa / Office" {...field} value={field.value ?? ""} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="propertyStatus"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Status</FormLabel>
                    <Select onValueChange={field.onChange} value={field.value}>
                      <FormControl>
                        <SelectTrigger className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="active">Active</SelectItem>
                        <SelectItem value="inactive">Inactive</SelectItem>
                        <SelectItem value="sold">Sold</SelectItem>
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="city"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>City</FormLabel>
                    <FormControl>
                      <Input {...field} value={field.value ?? ""} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="address"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Address</FormLabel>
                    <FormControl>
                      <Input {...field} value={field.value ?? ""} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="owner"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Owner</FormLabel>
                    <FormControl>
                      <Input {...field} value={field.value ?? ""} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="officialOwner"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Official owner</FormLabel>
                    <FormControl>
                      <Input {...field} value={field.value ?? ""} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="purchaseDate"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Purchase date</FormLabel>
                    <FormControl>
                      <Input type="date" {...field} value={field.value ?? ""} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <div className="grid grid-cols-2 gap-3">
                <FormField
                  control={form.control}
                  name="areaSqft"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Area</FormLabel>
                      <FormControl>
                        <Input type="number" step="0.01" {...field} value={amountValue(field.value)} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="areaUnit"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Unit</FormLabel>
                      <FormControl>
                        <Input placeholder="sqft / sqm / marla" {...field} value={field.value ?? ""} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
              <FormField
                control={form.control}
                name="purchaseValue"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Purchase value</FormLabel>
                    <FormControl>
                      <Input type="number" step="0.01" {...field} value={amountValue(field.value)} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="currentValue"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Current value</FormLabel>
                    <FormControl>
                      <Input type="number" step="0.01" {...field} value={amountValue(field.value)} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="titleDeedValue"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{propertyCountry === "PK" ? "Official value" : "Title deed value"}</FormLabel>
                    <FormControl>
                      <Input type="number" step="0.01" {...field} value={amountValue(field.value)} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              {propertyCountry === "AE" && (
                <>
                  <FormField
                    control={form.control}
                    name="serviceChargesRate"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Service charges rate</FormLabel>
                        <FormControl>
                          <Input type="number" step="0.0001" {...field} value={amountValue(field.value)} />
                        </FormControl>
                        <FormDescription>Per unit of area.</FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormItem>
                    <FormLabel>Service charges value</FormLabel>
                    <FormControl>
                      <Input type="number" readOnly value={serviceChargesAmount || ""} className="bg-muted/50" tabIndex={-1} />
                    </FormControl>
                    <FormDescription>Rate × area, calculated automatically.</FormDescription>
                  </FormItem>
                </>
              )}
              {propertyCountry === "PK" && (
                <FormField
                  control={form.control}
                  name="propertyTax"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Property tax</FormLabel>
                      <FormControl>
                        <Input type="number" step="0.01" {...field} value={amountValue(field.value)} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              )}
              <FormField
                control={form.control}
                name="otherCharges"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Other charges</FormLabel>
                    <FormControl>
                      <Input type="number" step="0.01" {...field} value={amountValue(field.value)} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="estimatedRent"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Estimated rent</FormLabel>
                    <FormControl>
                      <Input type="number" step="0.01" {...field} value={amountValue(field.value)} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
            <FormField
              control={form.control}
              name="propertyNotes"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Notes</FormLabel>
                  <FormControl>
                    <Input {...field} value={field.value ?? ""} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </FormSection>
        )}

        <FormSection title="Balances &amp; reporting">
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              control={form.control}
              name="openingBalance"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Opening balance</FormLabel>
                  <FormControl>
                    <Input
                      type="number"
                      step="0.01"
                      disabled={isGroup}
                      {...field}
                      value={amountValue(field.value)}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            {/* Where the other side goes. Opening Balance Equity is the account
                it belongs in while the balances are being entered; once they are
                all in, one journal moves that total to capital. */}
            <FormField
              control={form.control}
              name="openingBalanceContraId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Counter account</FormLabel>
                  <Select
                    onValueChange={(v) => field.onChange(v === "default" ? "" : v)}
                    value={field.value || "default"}
                    disabled={isGroup}
                  >
                    <FormControl>
                      <SelectTrigger className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      <SelectItem value="default">Opening Balance Equity (default)</SelectItem>
                      {contraAccounts.map((a) => (
                        <SelectItem key={a.id} value={a.id}>
                          {a.account_name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormDescription>
                    The other side of the opening balance. Leave it on Opening Balance Equity while
                    you enter the balances, then move that total to capital with one journal.
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField
              control={form.control}
              name="isCash"
              render={({ field }) => (
                <FormItem className="flex flex-row items-start gap-2.5 rounded-lg border p-3">
                  <FormControl>
                    <Checkbox checked={field.value} onCheckedChange={field.onChange} />
                  </FormControl>
                  <div className="space-y-1 leading-none">
                    <FormLabel>Cash account</FormLabel>
                    <FormDescription>Included in the Cash Book report.</FormDescription>
                  </div>
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="isBank"
              render={({ field }) => (
                <FormItem className="flex flex-row items-start gap-2.5 rounded-lg border p-3">
                  <FormControl>
                    <Checkbox checked={field.value} onCheckedChange={field.onChange} />
                  </FormControl>
                  <div className="space-y-1 leading-none">
                    <FormLabel>Bank account</FormLabel>
                    <FormDescription>Included in the Bank Book report.</FormDescription>
                  </div>
                </FormItem>
              )}
            />
          </div>
          {/* Only a liability can be long-term, and only a posting one carries a
              balance the forecast would otherwise reserve against. */}
          {!isGroup && accountType === "liability" && (
            <FormField
              control={form.control}
              name="isLongTerm"
              render={({ field }) => (
                <FormItem className="flex flex-row items-start gap-2.5 rounded-lg border p-3">
                  <FormControl>
                    <Checkbox checked={field.value} onCheckedChange={field.onChange} />
                  </FormControl>
                  <div className="space-y-1 leading-none">
                    <FormLabel>Long-term liability</FormLabel>
                    <FormDescription>
                      Not due back any time soon. The Cash Flow Forecast stops holding cash against it.
                    </FormDescription>
                  </div>
                </FormItem>
              )}
            />
          )}
        </FormSection>

        {formError && (
          <p className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
            {formError}
          </p>
        )}
        <div className="flex justify-end gap-2 border-t pt-4">
          <Button type="submit" disabled={isPending}>
            {isPending ? "Saving…" : submitLabel}
          </Button>
        </div>
      </form>
    </Form>
  );
}
