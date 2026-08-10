# Purchase Claiming

The self-serve path for a buyer whose purchase did not auto-match —
typically because they bought on Whop before creating a PageTurner AI
account, or with an email they had not yet verified.

UI: `/dashboard/account/purchases` lists connected purchases, claimable
purchases, and entitlement status. `/welcome/founder` (the future
checkout redirect target) routes signed-in users here.

## Server verification chain (`claimPurchase`)

The browser contributes exactly one thing: the purchase id. Everything
else is derived server-side:

1. Authenticated Clerk user (`currentUser()` — never a client-supplied
   id).
2. The user's **verified** email addresses, read from the Clerk
   session server-side.
3. The purchase exists and is `succeeded`.
4. The purchase's customer email (normalized) exactly matches one of
   those verified emails.
5. The customer mapping is compatible — a customer row linked to a
   different user refuses (as an opaque not-found).
6. The product mapping exists and grants an entitlement.
7. **The decisive step**: inside a transaction with row locks, a
   guarded `UPDATE … SET clerk_user_id = $me WHERE id = $purchase AND
clerk_user_id IS NULL`. Two concurrent claims cannot both win — the
   loser's update matches zero rows and the claim fails with a
   conflict. (Tested with concurrent claims.)

On success, atomically: purchase attached, customer matched
(`manual_claim`), entitlement granted, audit row written.

## Privacy

`listClaimablePurchases` only surfaces purchases whose customer email
exactly matches the caller's own verified emails and which are linked
to no one. Failure responses are uniform not-founds — the endpoint
cannot be used to probe whether someone else's purchase exists, and no
other buyer's details ever appear (tested: error text never contains
the target email).

## Unclaimable situations

Already claimed by another account → opaque not-found; the buyer's
recovery path is support with their Whop receipt, resolved by an admin
(detach/attach with reason). Purchase refunded/disputed → not
claimable (status is not `succeeded`).
