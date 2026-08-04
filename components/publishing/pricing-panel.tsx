"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { savePricingPlanAction } from "@/lib/actions/publishing";

export interface PricingPlanView {
  id: string;
  planName: string;
  format: string;
  currency: string;
  listPrice: number | null;
  estimatedRoyaltyRate: number | null;
  estimatedDeliveryCost: number | null;
  estimatedPrintCost: number | null;
  estimatedRoyaltyAmount: number | null;
  status: string;
}

/**
 * Pricing scenarios. The estimate is computed server-side from the
 * numbers the author entered, and every figure travels with the word
 * "estimate" and the formula that produced it.
 */
export function PricingPanel({
  projectId,
  plans,
  disclaimers,
}: {
  projectId: string;
  plans: PricingPlanView[];
  disclaimers: readonly string[];
}) {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [form, setForm] = React.useState({
    planName: "Standard price",
    format: "ebook" as "ebook" | "paperback",
    listPrice: "9.99",
    royaltyRate: "0.70",
    deliveryCost: "0.10",
    printCost: "3.50",
  });

  const save = async (status: "draft" | "reviewed" | "selected") => {
    setBusy(true);
    setError(null);
    const result = await savePricingPlanAction({
      projectId,
      planName: form.planName,
      format: form.format,
      marketplace: "amazon.com",
      currency: "USD",
      listPrice: Number.parseFloat(form.listPrice) || 0,
      estimatedRoyaltyRate: Number.parseFloat(form.royaltyRate) || 0,
      estimatedDeliveryCost:
        form.format === "ebook" ? Number.parseFloat(form.deliveryCost) || 0 : null,
      estimatedPrintCost:
        form.format === "paperback" ? Number.parseFloat(form.printCost) || 0 : null,
      minimumPriceReference: null,
      maximumPriceReference: null,
      status,
    });
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    router.refresh();
  };

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Scenario name">
          <Input
            value={form.planName}
            maxLength={100}
            onChange={(e) => setForm({ ...form, planName: e.target.value })}
          />
        </Field>
        <Field label="Format">
          <select
            value={form.format}
            onChange={(e) =>
              setForm({ ...form, format: e.target.value as "ebook" | "paperback" })
            }
            className="border-input bg-background h-9 w-full rounded-md border px-2 text-sm"
          >
            <option value="ebook">Ebook</option>
            <option value="paperback">Paperback</option>
          </select>
        </Field>
        <Field label="List price (USD)">
          <Input
            type="number"
            min={0}
            step="0.01"
            value={form.listPrice}
            onChange={(e) => setForm({ ...form, listPrice: e.target.value })}
          />
        </Field>
        <Field label="Royalty rate (0-1), from KDP's current terms">
          <Input
            type="number"
            min={0}
            max={1}
            step="0.01"
            value={form.royaltyRate}
            onChange={(e) => setForm({ ...form, royaltyRate: e.target.value })}
          />
        </Field>
        {form.format === "ebook" ? (
          <Field label="Estimated delivery cost">
            <Input
              type="number"
              min={0}
              step="0.01"
              value={form.deliveryCost}
              onChange={(e) => setForm({ ...form, deliveryCost: e.target.value })}
            />
          </Field>
        ) : (
          <Field label="Estimated printing cost (from KDP's calculator)">
            <Input
              type="number"
              min={0}
              step="0.01"
              value={form.printCost}
              onChange={(e) => setForm({ ...form, printCost: e.target.value })}
            />
          </Field>
        )}
      </div>
      <p className="text-muted-foreground text-xs">
        Formula:{" "}
        {form.format === "ebook"
          ? "royalty rate × (list price − estimated delivery cost)"
          : "royalty rate × list price − estimated printing cost"}
        . The rates are yours to enter from KDP&apos;s current terms — nothing here assumes
        them.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" disabled={busy} onClick={() => save("draft")}>
          {busy ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <Plus className="mr-2 h-4 w-4" />
          )}
          Save scenario
        </Button>
        <Button size="sm" disabled={busy} onClick={() => save("reviewed")}>
          Save as reviewed
        </Button>
      </div>
      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}

      <ul className="space-y-2">
        {plans.map((plan) => (
          <li
            key={plan.id}
            className="flex flex-wrap items-center gap-2 rounded-lg border p-3 text-sm"
          >
            <span className="font-medium">{plan.planName}</span>
            <Badge variant="outline">{plan.format}</Badge>
            <Badge
              variant={
                plan.status === "selected" || plan.status === "reviewed"
                  ? "default"
                  : "secondary"
              }
            >
              {plan.status}
            </Badge>
            <span className="text-muted-foreground">
              {plan.currency} {plan.listPrice?.toFixed(2)} · estimated royalty{" "}
              <strong>
                {plan.currency} {plan.estimatedRoyaltyAmount?.toFixed(2) ?? "—"}
              </strong>{" "}
              (estimate)
            </span>
          </li>
        ))}
      </ul>

      <ul className="text-muted-foreground list-disc pl-5 text-xs">
        {disclaimers.map((line, index) => (
          <li key={index}>{line}</li>
        ))}
      </ul>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  const id = React.useId();
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {React.isValidElement(children)
        ? React.cloneElement(children as React.ReactElement<{ id?: string }>, { id })
        : children}
    </div>
  );
}
