import type { Metadata } from "next";
import Link from "next/link";
import { auth } from "@clerk/nextjs/server";
import { CheckCircle2, Clock } from "lucide-react";

import { getSessionVerifiedEmails } from "@/lib/actions/commerce";
import { hasEntitlement } from "@/lib/commerce/entitlement-service";
import { listClaimablePurchases } from "@/lib/commerce/identity-service";
import { FOUNDER_ACCESS } from "@/lib/commerce/types";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export const metadata: Metadata = {
  title: "Verify your purchase",
  description: "Connect your PageTurner AI Founder Bundle purchase to your account.",
};

/**
 * The post-checkout landing page. Arriving here NEVER grants or implies
 * access — no query parameter is read, and every state shown below is
 * derived server-side from the session and verified commerce records.
 */
export default async function FounderWelcomePage() {
  // Treat any auth failure as signed-out: this page is public, and in
  // hermetic e2e mode Clerk's middleware context does not exist.
  let userId: string | null = null;
  try {
    ({ userId } = await auth());
  } catch {
    userId = null;
  }

  let body: React.ReactNode;
  if (!userId) {
    body = (
      <Card>
        <CardHeader>
          <CardTitle asChild>
            <h2 className="text-lg">Next step: sign in or create your account</h2>
          </CardTitle>
          <CardDescription>
            Use the <strong>same email address</strong> you used for the purchase, and verify it
            — that is how your purchase finds your account.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2 sm:flex-row">
          <Button asChild>
            <Link href="/sign-up">Create your account</Link>
          </Button>
          <Button variant="outline" asChild>
            <Link href="/sign-in">Sign in</Link>
          </Button>
        </CardContent>
      </Card>
    );
  } else {
    const [founderActive, verifiedEmails] = await Promise.all([
      hasEntitlement(userId, FOUNDER_ACCESS),
      getSessionVerifiedEmails(),
    ]);
    const claimable = founderActive ? [] : await listClaimablePurchases(verifiedEmails);

    if (founderActive) {
      body = (
        <Card>
          <CardHeader>
            <CardTitle asChild>
              <h2 className="flex items-center gap-2 text-lg">
                <CheckCircle2 className="text-primary size-5" aria-hidden="true" />
                You&apos;re all set
              </h2>
            </CardTitle>
            <CardDescription>Your Founder access is active on this account.</CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild>
              <Link href="/dashboard">Go to your dashboard</Link>
            </Button>
          </CardContent>
        </Card>
      );
    } else if (claimable.length > 0) {
      body = (
        <Card>
          <CardHeader>
            <CardTitle asChild>
              <h2 className="text-lg">Your purchase is ready to connect</h2>
            </CardTitle>
            <CardDescription>
              We found a purchase matching one of your verified emails. Connect it to unlock
              your access.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild>
              <Link href="/dashboard/account/purchases">Connect your purchase</Link>
            </Button>
          </CardContent>
        </Card>
      );
    } else {
      body = (
        <Card>
          <CardHeader>
            <CardTitle asChild>
              <h2 className="flex items-center gap-2 text-lg">
                <Clock className="text-muted-foreground size-5" aria-hidden="true" />
                Your purchase hasn&apos;t reached us yet
              </h2>
            </CardTitle>
            <CardDescription>
              Whop&apos;s confirmation usually arrives within a minute or two.
            </CardDescription>
          </CardHeader>
          <CardContent className="text-sm">
            <ol className="text-muted-foreground list-decimal space-y-1 pl-5">
              <li>
                Make sure the email you used at checkout is a <strong>verified</strong> email on
                this account (
                <Link href="/dashboard/account" className="underline underline-offset-2">
                  account settings
                </Link>
                ).
              </li>
              <li>
                Wait a minute, then check{" "}
                <Link
                  href="/dashboard/account/purchases"
                  className="underline underline-offset-2"
                >
                  your purchases page
                </Link>{" "}
                — matching purchases appear there with a Connect button.
              </li>
              <li>
                Still missing? Contact support through the Whop purchase page, with your Whop
                receipt handy.
              </li>
            </ol>
          </CardContent>
        </Card>
      );
    }
  }

  return (
    <section className="mx-auto w-full max-w-2xl px-4 py-16 sm:px-6">
      <div className="text-center">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
          Thanks for your purchase — let&apos;s verify it.
        </h1>
        <p className="text-muted-foreground mt-4">
          Purchases are verified from Whop&apos;s confirmation to our server, usually within a
          minute or two. Access is unlocked by that verification — not by landing on this page.
        </p>
      </div>
      <div className="mt-10">{body}</div>
    </section>
  );
}
