"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { ActionResult } from "@/lib/actions/action-result";
import {
  adminAttachPurchaseAction,
  adminDetachPurchaseAction,
  adminGrantEntitlementAction,
  adminMarkCustomerAction,
  adminRestoreEntitlementAction,
  adminRevokeEntitlementAction,
} from "@/lib/actions/commerce";

/**
 * Admin action forms sharing one discipline: every mutation needs a
 * two-click confirm and a written reason (the server requires and audits
 * it). First click reveals the reason field; nothing fires until the
 * admin confirms with a reason of at least 5 characters.
 */

const ENTITLEMENT_KEYS = ["founder_access", "creator_access", "legacy_access"] as const;
type EntitlementKey = (typeof ENTITLEMENT_KEYS)[number];

const selectClass = "border-input bg-background h-9 w-full rounded-md border px-2 text-sm";

function narrowEntitlementKey(key: string): EntitlementKey | null {
  return ENTITLEMENT_KEYS.find((known) => known === key) ?? null;
}

/**
 * Reusable reveal → reason → confirm control. `onConfirm` receives the
 * trimmed reason and, when `extraInput` is configured, the extra value.
 */
function ReasonConfirmAction({
  triggerLabel,
  confirmLabel,
  description,
  destructive = false,
  extraInput,
  successMessage = "Done.",
  onConfirm,
}: {
  triggerLabel: string;
  confirmLabel?: string;
  description?: string;
  destructive?: boolean;
  extraInput?: { label: string; placeholder?: string };
  successMessage?: string;
  onConfirm: (reason: string, extraValue: string) => Promise<ActionResult<unknown>>;
}) {
  const router = useRouter();
  const reasonId = React.useId();
  const extraId = React.useId();
  const [open, setOpen] = React.useState(false);
  const [reason, setReason] = React.useState("");
  const [extra, setExtra] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [status, setStatus] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const submit = async () => {
    if (reason.trim().length < 5) {
      setError("A reason of at least 5 characters is required.");
      return;
    }
    if (extraInput && extra.trim() === "") {
      setError(`${extraInput.label} is required.`);
      return;
    }
    setBusy(true);
    setError(null);
    const result = await onConfirm(reason.trim(), extra.trim());
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setOpen(false);
    setReason("");
    setExtra("");
    setStatus(successMessage);
    router.refresh();
  };

  return (
    <div className="space-y-1">
      {!open ? (
        <Button
          size="sm"
          variant={destructive ? "destructive" : "outline"}
          disabled={busy}
          onClick={() => {
            setOpen(true);
            setStatus(null);
            setError(null);
          }}
        >
          {triggerLabel}
        </Button>
      ) : (
        <div className="w-64 space-y-2 rounded-md border p-3 text-left">
          {description ? <p className="text-muted-foreground text-xs">{description}</p> : null}
          {extraInput ? (
            <div className="space-y-1.5">
              <Label htmlFor={extraId}>{extraInput.label}</Label>
              <Input
                id={extraId}
                value={extra}
                maxLength={200}
                placeholder={extraInput.placeholder}
                onChange={(event) => setExtra(event.target.value)}
              />
            </div>
          ) : null}
          <div className="space-y-1.5">
            <Label htmlFor={reasonId}>Reason (required)</Label>
            <Textarea
              id={reasonId}
              rows={2}
              maxLength={500}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant={destructive ? "destructive" : "default"}
              disabled={busy}
              onClick={submit}
            >
              {busy ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
              ) : null}
              {confirmLabel ?? `Confirm: ${triggerLabel}`}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() => {
                setOpen(false);
                setError(null);
              }}
            >
              Cancel
            </Button>
          </div>
        </div>
      )}
      <span aria-live="polite" className="text-muted-foreground block text-xs">
        {busy ? "Working…" : (status ?? "")}
      </span>
      {error ? (
        <p role="alert" className="text-destructive text-xs">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** Row actions for a commerce customer mapping. */
export function CustomerAdminActions({ customerId }: { customerId: string }) {
  return (
    <div className="flex flex-col gap-2">
      <ReasonConfirmAction
        triggerLabel="Mark needs review"
        confirmLabel="Confirm mark"
        description="Parks this customer mapping for human review. Keeps the current account link."
        successMessage="Marked for review."
        onConfirm={(reason) =>
          adminMarkCustomerAction({ customerId, matchStatus: "needs_review", reason })
        }
      />
      <ReasonConfirmAction
        triggerLabel="Detach"
        confirmLabel="Confirm detach"
        destructive
        description="Removes the account link from this customer mapping. Purchases stay put."
        successMessage="Customer detached."
        onConfirm={(reason) =>
          adminMarkCustomerAction({ customerId, matchStatus: "detached", reason })
        }
      />
    </div>
  );
}

/** Row actions for a purchase: attach to a user, or detach its mapping. */
export function PurchaseAdminActions({
  purchaseId,
  isAttached,
}: {
  purchaseId: string;
  isAttached: boolean;
}) {
  return (
    <div className="flex flex-col gap-2">
      {!isAttached ? (
        <ReasonConfirmAction
          triggerLabel="Attach"
          confirmLabel="Confirm attach"
          description="Connects this purchase to a Clerk user. Only unattached, paid purchases can be attached."
          extraInput={{ label: "Clerk user id", placeholder: "user_…" }}
          successMessage="Purchase attached."
          onConfirm={(reason, clerkUserId) =>
            adminAttachPurchaseAction({ purchaseId, clerkUserId, reason })
          }
        />
      ) : (
        <ReasonConfirmAction
          triggerLabel="Detach"
          confirmLabel="Confirm detach"
          destructive
          description="Removes this purchase's account link. Entitlements are not changed by this."
          successMessage="Purchase detached."
          onConfirm={(reason) => adminDetachPurchaseAction({ purchaseId, reason })}
        />
      )}
    </div>
  );
}

/** Standalone grant form for the entitlements page. */
export function GrantEntitlementForm() {
  const router = useRouter();
  const userId = React.useId();
  const keyId = React.useId();
  const reasonId = React.useId();
  const [clerkUserId, setClerkUserId] = React.useState("");
  const [entitlementKey, setEntitlementKey] = React.useState<EntitlementKey>("founder_access");
  const [reason, setReason] = React.useState("");
  const [confirming, setConfirming] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [status, setStatus] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const submit = async () => {
    if (clerkUserId.trim() === "") {
      setError("Clerk user id is required.");
      return;
    }
    if (reason.trim().length < 5) {
      setError("A reason of at least 5 characters is required.");
      return;
    }
    if (!confirming) {
      setConfirming(true);
      setError(null);
      return;
    }
    setBusy(true);
    setError(null);
    const result = await adminGrantEntitlementAction({
      clerkUserId: clerkUserId.trim(),
      entitlementKey,
      reason: reason.trim(),
    });
    setBusy(false);
    setConfirming(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setStatus(`Granted ${entitlementKey} to ${clerkUserId.trim()}.`);
    setClerkUserId("");
    setReason("");
    router.refresh();
  };

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-1.5">
          <Label htmlFor={userId}>Clerk user id</Label>
          <Input
            id={userId}
            value={clerkUserId}
            maxLength={200}
            placeholder="user_…"
            onChange={(event) => {
              setClerkUserId(event.target.value);
              setConfirming(false);
            }}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={keyId}>Entitlement</Label>
          <select
            id={keyId}
            className={selectClass}
            value={entitlementKey}
            onChange={(event) => {
              setEntitlementKey(event.target.value as EntitlementKey);
              setConfirming(false);
            }}
          >
            {ENTITLEMENT_KEYS.map((key) => (
              <option key={key} value={key}>
                {key}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={reasonId}>Reason (required)</Label>
          <Input
            id={reasonId}
            value={reason}
            maxLength={500}
            onChange={(event) => {
              setReason(event.target.value);
              setConfirming(false);
            }}
          />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" disabled={busy} onClick={submit}>
          {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : null}
          {confirming ? "Confirm grant" : "Grant entitlement"}
        </Button>
        {confirming ? (
          <Button
            size="sm"
            variant="ghost"
            disabled={busy}
            onClick={() => setConfirming(false)}
          >
            Cancel
          </Button>
        ) : null}
        <span aria-live="polite" className="text-muted-foreground text-xs">
          {busy
            ? "Granting…"
            : confirming
              ? "Click again to confirm this grant."
              : (status ?? "")}
        </span>
      </div>
      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Row actions for one entitlement: revoke/suspend when it is active or
 * pending, restore when it has been revoked, suspended, or expired.
 * Unknown keys get no actions — the server only accepts the catalog keys.
 */
export function EntitlementAdminActions({
  clerkUserId,
  entitlementKey,
  status,
}: {
  clerkUserId: string;
  entitlementKey: string;
  status: string;
}) {
  const [mode, setMode] = React.useState<"revoke" | "suspend">("suspend");
  const key = narrowEntitlementKey(entitlementKey);
  if (!key) {
    return <span className="text-muted-foreground text-xs">No actions for this key.</span>;
  }

  if (status === "active" || status === "pending") {
    return (
      <div className="flex flex-col gap-2">
        <label className="flex items-center gap-2 text-xs">
          <span className="text-muted-foreground">Mode</span>
          <select
            aria-label={`Revoke mode for ${entitlementKey} of ${clerkUserId}`}
            className={`${selectClass} h-8 w-auto`}
            value={mode}
            onChange={(event) => setMode(event.target.value as "revoke" | "suspend")}
          >
            <option value="suspend">Suspend (reversible)</option>
            <option value="revoke">Revoke (decision)</option>
          </select>
        </label>
        <ReasonConfirmAction
          triggerLabel={mode === "suspend" ? "Suspend" : "Revoke"}
          confirmLabel={mode === "suspend" ? "Confirm suspend" : "Confirm revoke"}
          destructive
          description={
            mode === "suspend"
              ? "Pauses access while under review. Restorable at any time."
              : "Removes access as a decision. User content is never touched."
          }
          successMessage={mode === "suspend" ? "Suspended." : "Revoked."}
          onConfirm={(reason) =>
            adminRevokeEntitlementAction({ clerkUserId, entitlementKey: key, reason, mode })
          }
        />
      </div>
    );
  }

  return (
    <ReasonConfirmAction
      triggerLabel="Restore"
      confirmLabel="Confirm restore"
      description="Re-grants this entitlement as an audited admin action."
      successMessage="Restored."
      onConfirm={(reason) =>
        adminRestoreEntitlementAction({ clerkUserId, entitlementKey: key, reason })
      }
    />
  );
}
